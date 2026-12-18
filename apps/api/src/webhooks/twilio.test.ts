import type { LeadDetail } from '@followtide/shared';
import { eq } from 'drizzle-orm';
import { pino } from 'pino';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLeadViaApi, createSequenceViaApi } from '../../test/factories.ts';
import { createTestApp, testConfig, testLinks, useTestDatabase } from '../../test/harness.ts';
import { dispatchQueued } from '../automation/dispatcher.ts';
import { planDueSteps } from '../automation/planner.ts';
import { messages } from '../db/schema.ts';
import { twilioSignature } from './twilio-signature.ts';

const { db, reset } = useTestDatabase();
const now = new Date('2026-12-16T02:00:00Z');
const config = { ...testConfig, TWILIO_AUTH_TOKEN: 'test-auth-token' };
const app = createTestApp(db, config, () => now);

beforeEach(reset);

/** Posts a form exactly as Twilio would, signed with the configured auth token. */
function postFromTwilio(path: string, params: Record<string, string>, signature?: string) {
  return app.inject({
    method: 'POST',
    url: path,
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-twilio-signature':
        signature ??
        twilioSignature(config.TWILIO_AUTH_TOKEN, `${config.PUBLIC_BASE_URL}${path}`, params),
    },
    payload: new URLSearchParams(params).toString(),
  });
}

/** A lead with a phone, enrolled in an SMS-first sequence, with the first SMS already sent. */
async function leadWithSentSms() {
  const sequence = await createSequenceViaApi(app, {
    sendWindow: { days: [1, 2, 3, 4, 5, 6, 7], startMinute: 0, endMinute: 1440 },
    steps: [
      { channel: 'sms', delayMinutes: 0, body: 'Hi {{firstName}}' },
      { channel: 'sms', delayMinutes: 60, body: 'Following up' },
    ],
  });
  const lead = await createLeadViaApi(app, { phone: '+1 202 555 0143' });
  await app.inject({
    method: 'POST',
    url: `/api/sequences/${sequence.id}/enrollments`,
    payload: { leadIds: [lead.id] },
  });
  await planDueSteps(db, now, testLinks);
  const send = () => Promise.resolve({ providerMessageId: 'SM0001' });
  await dispatchQueued(
    db,
    {
      senders: { email: { send }, sms: { send } },
      links: testLinks,
      ratePerMinute: { email: 10, sms: 10 },
      maxAttempts: 3,
      log: pino({ level: 'silent' }),
    },
    now,
  );
  return lead;
}

const detail = async (id: string) =>
  (await app.inject({ method: 'GET', url: `/api/leads/${id}` })).json<LeadDetail>();
const messageBySid = async (sid: string) =>
  (await db.select().from(messages).where(eq(messages.providerMessageId, sid)))[0];

describe('POST /webhooks/twilio/status', () => {
  it('marks a sent message as delivered', async () => {
    await leadWithSentSms();
    const res = await postFromTwilio('/webhooks/twilio/status', {
      MessageSid: 'SM0001',
      MessageStatus: 'delivered',
    });
    expect(res.statusCode).toBe(204);
    expect(await messageBySid('SM0001')).toMatchObject({ status: 'delivered', deliveredAt: now });
  });

  it('records carrier failures, treating 21610 as an opt-out', async () => {
    const lead = await leadWithSentSms();
    await postFromTwilio('/webhooks/twilio/status', {
      MessageSid: 'SM0001',
      MessageStatus: 'undelivered',
      ErrorCode: '21610',
    });
    expect(await messageBySid('SM0001')).toMatchObject({
      status: 'failed',
      error: 'Carrier reported undelivered (error 21610)',
    });
    const after = await detail(lead.id);
    expect(after.smsOptedOutAt).toBe(now.toISOString());
    expect(after.enrollments[0]).toMatchObject({ status: 'stopped', stopReason: 'sms_opted_out' });
  });

  it('rejects requests without a valid signature and changes nothing', async () => {
    await leadWithSentSms();
    const forged = await postFromTwilio(
      '/webhooks/twilio/status',
      { MessageSid: 'SM0001', MessageStatus: 'delivered' },
      'forged-signature',
    );
    expect(forged.statusCode).toBe(403);
    expect((await messageBySid('SM0001'))?.status).toBe('sent');
  });

  it('accepts callbacks for messages it does not know', async () => {
    const res = await postFromTwilio('/webhooks/twilio/status', {
      MessageSid: 'SM9999',
      MessageStatus: 'delivered',
    });
    expect(res.statusCode).toBe(204);
  });

  it('is disabled until an auth token is configured', async () => {
    const unconfigured = createTestApp(db, testConfig, () => now);
    const res = await unconfigured.inject({
      method: 'POST',
      url: '/webhooks/twilio/status',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'MessageSid=SM1&MessageStatus=delivered',
    });
    expect(res.statusCode).toBe(503);
  });
});

describe('POST /webhooks/twilio/inbound', () => {
  it.each(['STOP', ' stop ', 'Unsubscribe'])('treats %j as an opt-out', async (body) => {
    const lead = await leadWithSentSms();
    const res = await postFromTwilio('/webhooks/twilio/inbound', {
      From: '+12025550143',
      Body: body,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/xml/);
    expect(res.body).toBe('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');

    const after = await detail(lead.id);
    expect(after.smsOptedOutAt).toBe(now.toISOString());
    expect(after.enrollments[0]).toMatchObject({ status: 'stopped', stopReason: 'sms_opted_out' });
    expect(after.status).toBe('contacted');
  });

  it('opts back in on START, and only logs it when the lead had opted out', async () => {
    const lead = await leadWithSentSms();
    await postFromTwilio('/webhooks/twilio/inbound', { From: '+12025550143', Body: 'START' });
    expect((await detail(lead.id)).activities.map((a) => a.type)).not.toContain('sms_opted_in');

    await postFromTwilio('/webhooks/twilio/inbound', { From: '+12025550143', Body: 'STOP' });
    await postFromTwilio('/webhooks/twilio/inbound', { From: '+12025550143', Body: 'START' });
    const after = await detail(lead.id);
    expect(after.smsOptedOutAt).toBeNull();
    expect(after.activities[0]?.type).toBe('sms_opted_in');
  });

  it('treats any other text as a reply that hands the lead to a person', async () => {
    const lead = await leadWithSentSms();
    await postFromTwilio('/webhooks/twilio/inbound', {
      From: '+12025550143',
      Body: 'Sounds good, can we talk Thursday?',
    });
    const after = await detail(lead.id);
    expect(after.status).toBe('replied');
    expect(after.smsOptedOutAt).toBeNull();
    expect(after.enrollments[0]).toMatchObject({ status: 'stopped', stopReason: 'replied' });
    expect(after.activities.find((a) => a.type === 'replied')?.detail).toEqual({
      channel: 'sms',
      body: 'Sounds good, can we talk Thursday?',
    });
    const queued = await db.select().from(messages).where(eq(messages.status, 'queued'));
    expect(queued).toEqual([]);
  });

  it('answers messages from unknown numbers without changing anything', async () => {
    const res = await postFromTwilio('/webhooks/twilio/inbound', {
      From: '+12025550199',
      Body: 'STOP',
    });
    expect(res.statusCode).toBe(200);
  });

  it('rejects unsigned inbound messages', async () => {
    const lead = await leadWithSentSms();
    const res = await postFromTwilio(
      '/webhooks/twilio/inbound',
      { From: '+12025550143', Body: 'STOP' },
      '',
    );
    expect(res.statusCode).toBe(403);
    expect((await detail(lead.id)).smsOptedOutAt).toBeNull();
  });
});
