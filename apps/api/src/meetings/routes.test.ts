import type { ApiErrorBody, BookedMeeting, LeadDetail } from '@followtide/shared';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLeadViaApi, createSequenceViaApi } from '../../test/factories.ts';
import { createTestApp, testConfig, testLinks, useTestDatabase } from '../../test/harness.ts';
import { leads, messages } from '../db/schema.ts';
import type { MeetingProvider } from '../providers/meetings.ts';

const { db, reset } = useTestDatabase();
const now = new Date('2026-12-16T02:00:00Z');
const app = createTestApp(db, testConfig, () => now);

beforeEach(reset);

const book = (leadId: string, payload: Record<string, unknown>, target = app) =>
  target.inject({ method: 'POST', url: `/api/leads/${leadId}/meetings`, payload });
const detail = async (id: string) =>
  (await app.inject({ method: 'GET', url: `/api/leads/${id}` })).json<LeadDetail>();
const meetingPayload = { topic: 'Intro call', startTime: '2026-12-21T10:00:00+08:00' };

async function enrolledLead(fields: Record<string, unknown> = {}) {
  const sequence = await createSequenceViaApi(app);
  const lead = await createLeadViaApi(app, { timeZone: 'Asia/Manila', ...fields });
  await app.inject({
    method: 'POST',
    url: `/api/sequences/${sequence.id}/enrollments`,
    payload: { leadIds: [lead.id] },
  });
  return lead;
}

describe('POST /api/leads/:id/meetings', () => {
  it('books the meeting, marks the lead, stops sequences and queues an invite', async () => {
    const lead = await enrolledLead({ firstName: 'Ana' });
    const res = await book(lead.id, meetingPayload);

    expect(res.statusCode).toBe(201);
    const meeting = res.json<BookedMeeting>();
    expect(meeting).toMatchObject({
      provider: 'fake',
      topic: 'Intro call',
      startTime: '2026-12-21T02:00:00.000Z',
      durationMinutes: 30,
      invite: 'queued',
    });
    expect(meeting.joinUrl).toMatch(/^https:\/\/meetings\.example\.com\/j\/\d{11}$/);

    const after = await detail(lead.id);
    expect(after.status).toBe('meeting_booked');
    expect(after.enrollments[0]).toMatchObject({ status: 'stopped', stopReason: 'meeting_booked' });
    expect(after.activities.find((a) => a.type === 'meeting_booked')?.detail).toEqual(meeting);

    const [invite] = await db.select().from(messages).where(eq(messages.leadId, lead.id));
    expect(invite).toMatchObject({
      channel: 'email',
      status: 'queued',
      enrollmentId: null,
      toAddress: lead.email,
      subject: 'Invitation: Intro call',
      nextAttemptAt: now,
    });
    expect(invite?.body).toBe(
      [
        'Hi Ana,',
        '',
        'Here are the details for our call:',
        '',
        'Topic: Intro call',
        'When: Monday, December 21, 2026 at 10:00 AM GMT+8',
        'Duration: 30 minutes',
        `Join: ${meeting.joinUrl}`,
        '',
        'Talk soon.',
        '',
        '--',
        `To stop receiving these emails, unsubscribe here: ${testLinks.unsubscribeUrl(lead.id)}`,
      ].join('\n'),
    );
  });

  it.each([
    ['not_requested', { sendInvite: false }, {}],
    ['no_email', {}, { email: undefined, phone: '+1 202 555 0123' }],
  ])('records invite %s without queuing an email', async (outcome, payload, fields) => {
    const lead = await createLeadViaApi(app, fields);
    const res = await book(lead.id, { ...meetingPayload, ...payload });
    expect(res.json<BookedMeeting>().invite).toBe(outcome);
    expect(await db.select().from(messages)).toEqual([]);
  });

  it('respects an email unsubscribe', async () => {
    const lead = await createLeadViaApi(app);
    await db.update(leads).set({ emailUnsubscribedAt: now }).where(eq(leads.id, lead.id));
    const res = await book(lead.id, meetingPayload);
    expect(res.json<BookedMeeting>().invite).toBe('unsubscribed');
    expect(await db.select().from(messages)).toEqual([]);
  });

  it('refuses times in the past without calling the provider', async () => {
    let calls = 0;
    const counting: MeetingProvider = {
      createMeeting: () => {
        calls += 1;
        return Promise.reject(new Error('should not be called'));
      },
    };
    const lead = await createLeadViaApi(app);
    const res = await book(
      lead.id,
      { ...meetingPayload, startTime: '2026-12-16T01:59:00Z' },
      createTestApp(db, testConfig, () => now, counting),
    );
    expect(res.statusCode).toBe(400);
    expect(res.json<ApiErrorBody>().error.issues).toEqual([
      { path: 'startTime', message: 'Choose a time in the future' },
    ]);
    expect(calls).toBe(0);
  });

  it('returns 502 with the provider message and leaves the lead unchanged', async () => {
    const failing: MeetingProvider = {
      createMeeting: () =>
        Promise.reject(new Error('Zoom returned 400: Invalid meeting start time.')),
    };
    const lead = await enrolledLead();
    const res = await book(
      lead.id,
      meetingPayload,
      createTestApp(db, testConfig, () => now, failing),
    );

    expect(res.statusCode).toBe(502);
    expect(res.json<ApiErrorBody>().error).toEqual({
      code: 'meeting_provider_failed',
      message: 'Zoom returned 400: Invalid meeting start time.',
    });
    const after = await detail(lead.id);
    expect(after.status).toBe('new');
    expect(after.enrollments[0]?.status).toBe('active');
    expect(after.activities.map((a) => a.type)).not.toContain('meeting_booked');
  });

  it('validates the request and the lead', async () => {
    const lead = await createLeadViaApi(app);
    expect((await book(lead.id, { ...meetingPayload, durationMinutes: 600 })).statusCode).toBe(400);
    expect((await book(lead.id, { topic: 'Intro call' })).statusCode).toBe(400);
    expect((await book('00000000-0000-4000-8000-000000000000', meetingPayload)).statusCode).toBe(
      404,
    );
  });
});
