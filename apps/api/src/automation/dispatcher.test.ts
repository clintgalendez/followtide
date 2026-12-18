import type { LeadDetail } from '@followtide/shared';
import { asc, eq } from 'drizzle-orm';
import { pino } from 'pino';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLeadViaApi, createSequenceViaApi } from '../../test/factories.ts';
import { createTestApp, testConfig, testLinks, useTestDatabase } from '../../test/harness.ts';
import { enrollments, leads, messages } from '../db/schema.ts';
import { DeliveryError, type OutboundEmail, type OutboundSms } from '../providers/delivery.ts';
import { type DispatchOptions, dispatchQueued, failStuckMessages } from './dispatcher.ts';
import { planDueSteps } from './planner.ts';

const { db, reset } = useTestDatabase();
const now = new Date('2026-12-16T02:00:00Z');
const app = createTestApp(db, testConfig, () => now);
const minutes = (n: number) => new Date(now.getTime() + n * 60_000);

/** Senders that record what they were asked to send and can be told to fail. */
function fakeSenders() {
  const sent: (OutboundEmail | OutboundSms)[] = [];
  const state: { failWith?: DeliveryError } = {};
  let id = 0;
  const send = (message: OutboundEmail | OutboundSms) => {
    if (state.failWith) return Promise.reject(state.failWith);
    sent.push(message);
    id += 1;
    return Promise.resolve({ providerMessageId: `fake-${id}` });
  };
  return { sent, state, senders: { email: { send }, sms: { send } } };
}

let fake = fakeSenders();
const options = (overrides: Partial<DispatchOptions> = {}): DispatchOptions => ({
  senders: fake.senders,
  links: testLinks,
  ratePerMinute: { email: 60, sms: 30 },
  maxAttempts: 3,
  log: pino({ level: 'silent' }),
  random: () => 1,
  ...overrides,
});

beforeEach(async () => {
  await reset();
  fake = fakeSenders();
});

/** Enrols new leads in a one-step sequence and plans it, leaving one queued message per lead. */
async function queueMessages(count: number, channel: 'email' | 'sms' = 'email') {
  const step =
    channel === 'email'
      ? { channel, delayMinutes: 0, subject: 'Hi {{firstName}}', body: 'Hello {{firstName}}' }
      : { channel, delayMinutes: 0, body: 'Hello {{firstName}}' };
  const sequence = await createSequenceViaApi(app, {
    steps: [step],
    sendWindow: { days: [1, 2, 3, 4, 5, 6, 7], startMinute: 0, endMinute: 1440 },
  });
  const leadIds: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const phone = `+1 202 555 01${String(i).padStart(2, '0')}`;
    leadIds.push((await createLeadViaApi(app, { firstName: `Lead${i}`, phone })).id);
  }
  await app.inject({
    method: 'POST',
    url: `/api/sequences/${sequence.id}/enrollments`,
    payload: { leadIds },
  });
  await planDueSteps(db, now, testLinks);
  return leadIds;
}

const allMessages = () => db.select().from(messages).orderBy(asc(messages.createdAt));
const onlyMessage = async () => {
  const [message, ...rest] = await allMessages();
  if (!message || rest.length > 0) throw new Error('expected exactly one message');
  return message;
};
const leadDetail = async (id: string) =>
  (await app.inject({ method: 'GET', url: `/api/leads/${id}` })).json<LeadDetail>();

describe('dispatchQueued', () => {
  it('sends due messages, records them and marks new leads as contacted', async () => {
    const [leadId = ''] = await queueMessages(1);
    expect(await dispatchQueued(db, options(), now)).toEqual({
      sent: 1,
      retrying: 0,
      failed: 0,
      cancelled: 0,
    });

    expect(fake.sent).toHaveLength(1);
    const unsubscribeUrl = testLinks.unsubscribeUrl(leadId);
    expect(fake.sent[0]).toEqual({
      to: expect.stringMatching(/@example\.com$/) as unknown,
      subject: 'Hi Lead0',
      text: `Hello Lead0\n\n--\nTo stop receiving these emails, unsubscribe here: ${unsubscribeUrl}`,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    expect(await onlyMessage()).toMatchObject({
      status: 'sent',
      attempts: 1,
      sentAt: now,
      lockedAt: null,
      providerMessageId: 'fake-1',
    });
    const detail = await leadDetail(leadId);
    expect(detail.status).toBe('contacted');
    expect(detail.activities.map((a) => a.type)).toEqual(
      expect.arrayContaining(['message_sent', 'status_changed']),
    );
  });

  it('sends SMS through the SMS sender', async () => {
    await queueMessages(1, 'sms');
    await dispatchQueued(db, options(), now);
    expect(fake.sent).toEqual([{ to: '+12025550100', body: 'Hello Lead0 Reply STOP to opt out.' }]);
  });

  it('leaves messages that are not yet due', async () => {
    await queueMessages(1);
    await db.update(messages).set({ nextAttemptAt: minutes(5) });
    expect((await dispatchQueued(db, options(), now)).sent).toBe(0);
    expect((await dispatchQueued(db, options(), minutes(5))).sent).toBe(1);
  });

  it('retries retryable failures with backoff, then gives up', async () => {
    const [leadId = ''] = await queueMessages(1);
    fake.state.failWith = new DeliveryError('Mailbox busy', { retryable: true, code: 'smtp_451' });

    expect((await dispatchQueued(db, options(), now)).retrying).toBe(1);
    expect(await onlyMessage()).toMatchObject({
      status: 'queued',
      attempts: 1,
      error: 'Mailbox busy',
      nextAttemptAt: new Date(now.getTime() + 30_000),
    });

    expect((await dispatchQueued(db, options(), minutes(1))).retrying).toBe(1);
    expect((await onlyMessage()).nextAttemptAt).toEqual(new Date(minutes(1).getTime() + 60_000));

    expect((await dispatchQueued(db, options(), minutes(5))).failed).toBe(1);
    expect(await onlyMessage()).toMatchObject({ status: 'failed', attempts: 3 });
    expect((await leadDetail(leadId)).activities[0]).toMatchObject({ type: 'message_failed' });
  });

  it('fails permanent errors immediately', async () => {
    await queueMessages(1);
    fake.state.failWith = new DeliveryError('No such user', { retryable: false, code: 'smtp_550' });
    expect((await dispatchQueued(db, options(), now)).failed).toBe(1);
    expect(await onlyMessage()).toMatchObject({
      status: 'failed',
      attempts: 1,
      error: 'No such user',
    });
  });

  it('treats Twilio 21610 as an SMS opt-out and stops the lead’s sequences', async () => {
    const [leadId = ''] = await queueMessages(1, 'sms');
    fake.state.failWith = new DeliveryError('Twilio 400 error 21610', {
      retryable: false,
      code: 'twilio_21610',
    });
    await dispatchQueued(db, options(), now);

    const detail = await leadDetail(leadId);
    expect(detail.smsOptedOutAt).toBe(now.toISOString());
    expect(detail.enrollments[0]).toMatchObject({ status: 'completed' });
    expect(detail.activities.map((a) => a.type)).toContain('sms_opted_out');
  });

  it('cancels instead of sending when the lead opted out after the message was planned', async () => {
    const [leadId = ''] = await queueMessages(1);
    await db.update(leads).set({ emailUnsubscribedAt: now }).where(eq(leads.id, leadId));
    expect((await dispatchQueued(db, options(), now)).cancelled).toBe(1);
    expect(fake.sent).toEqual([]);
    expect(await onlyMessage()).toMatchObject({
      status: 'cancelled',
      error: 'Unsubscribed from email',
    });
  });

  it('cancels a sequence message whose enrolment was stopped', async () => {
    await queueMessages(1);
    await db.update(enrollments).set({ status: 'stopped' });
    expect((await dispatchQueued(db, options(), now)).cancelled).toBe(1);
    expect(fake.sent).toEqual([]);
  });

  it('respects the per-minute rate limit for each channel', async () => {
    await queueMessages(5);
    const limited = options({ ratePerMinute: { email: 2, sms: 30 } });
    expect((await dispatchQueued(db, limited, now)).sent).toBe(2);
    expect((await dispatchQueued(db, limited, minutes(0.5))).sent).toBe(0);
    expect((await dispatchQueued(db, limited, minutes(1.01))).sent).toBe(2);
  });

  it('lets concurrent dispatchers share the queue without sending anything twice', async () => {
    await queueMessages(20);
    const results = await Promise.all([1, 2, 3].map(() => dispatchQueued(db, options(), now)));
    expect(results.reduce((sum, r) => sum + r.sent, 0)).toBe(20);
    expect(fake.sent).toHaveLength(20);
    expect(new Set(fake.sent.map((m) => m.to)).size).toBe(20);
  });
});

describe('failStuckMessages', () => {
  it('fails messages abandoned mid-send without resending them', async () => {
    await queueMessages(1);
    await db.update(messages).set({ status: 'sending', lockedAt: minutes(-10) });

    expect(await failStuckMessages(db, now)).toBe(1);
    expect(await onlyMessage()).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/^Outcome unknown/) as unknown,
    });
    expect((await dispatchQueued(db, options(), now)).sent).toBe(0);
  });

  it('leaves messages that are still within their lease', async () => {
    await queueMessages(1);
    await db.update(messages).set({ status: 'sending', lockedAt: minutes(-1) });
    expect(await failStuckMessages(db, now)).toBe(0);
  });
});
