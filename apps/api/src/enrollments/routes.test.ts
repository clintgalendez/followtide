import type {
  ApiErrorBody,
  Enrollment,
  EnrollmentResult,
  LeadDetail,
  Sequence,
} from '@followtide/shared';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLeadViaApi, createSequenceViaApi } from '../../test/factories.ts';
import { createTestApp, testConfig, testLinks, useTestDatabase } from '../../test/harness.ts';
import { planDueSteps } from '../automation/planner.ts';
import { messages } from '../db/schema.ts';

const { db, reset } = useTestDatabase();
// Wednesday 2026-12-16 10:00 in Manila, 02:00 in London.
const now = new Date('2026-12-16T02:00:00Z');
const app = createTestApp(db, testConfig, () => now);

beforeEach(reset);

async function enroll(sequenceId: string, leadIds: string[]) {
  return app.inject({
    method: 'POST',
    url: `/api/sequences/${sequenceId}/enrollments`,
    payload: { leadIds },
  });
}

async function leadDetail(id: string) {
  return (await app.inject({ method: 'GET', url: `/api/leads/${id}` })).json<LeadDetail>();
}

describe('POST /api/sequences/:id/enrollments', () => {
  it("schedules the first step inside the window in each lead's time zone", async () => {
    const sequence = await createSequenceViaApi(app);
    const manila = await createLeadViaApi(app, { timeZone: 'Asia/Manila' });
    const london = await createLeadViaApi(app, { timeZone: 'Europe/London' });

    const res = await enroll(sequence.id, [manila.id, london.id]);
    expect(res.statusCode).toBe(200);
    expect(res.json<EnrollmentResult>()).toEqual({ enrolled: 2, skipped: [] });

    const manilaDetail = await leadDetail(manila.id);
    expect(manilaDetail.enrollments).toEqual([
      expect.objectContaining({
        sequenceName: 'Welcome series',
        status: 'active',
        nextStep: 0,
        nextRunAt: '2026-12-16T02:00:00.000Z',
      }) as Enrollment,
    ]);
    expect(manilaDetail.activities[0]).toMatchObject({ type: 'enrolled' });
    expect((await leadDetail(london.id)).enrollments[0]?.nextRunAt).toBe(
      '2026-12-16T09:00:00.000Z',
    );
  });

  it('skips leads it cannot or should not enrol, and says why', async () => {
    const smsOnly = await createSequenceViaApi(app, {
      name: 'SMS only',
      steps: [{ channel: 'sms', delayMinutes: 0, body: 'Hi {{firstName}}' }],
    });
    const enrolled = await createLeadViaApi(app, { phone: '+1 202 555 0101' });
    const replied = await createLeadViaApi(app, { phone: '+1 202 555 0102' });
    await app.inject({
      method: 'PATCH',
      url: `/api/leads/${replied.id}`,
      payload: { status: 'replied' },
    });
    const emailOnly = await createLeadViaApi(app);
    const missing = '00000000-0000-4000-8000-000000000000';

    await enroll(smsOnly.id, [enrolled.id]);
    const res = await enroll(smsOnly.id, [enrolled.id, replied.id, emailOnly.id, missing]);
    expect(res.json<EnrollmentResult>()).toEqual({
      enrolled: 0,
      skipped: [
        { leadId: enrolled.id, reason: 'already_enrolled' },
        { leadId: replied.id, reason: 'lead_finished' },
        { leadId: emailOnly.id, reason: 'no_reachable_channel' },
        { leadId: missing, reason: 'not_found' },
      ],
    });
  });

  it('refuses enrolments into an archived sequence', async () => {
    const sequence = await createSequenceViaApi(app);
    const lead = await createLeadViaApi(app);
    await app.inject({
      method: 'PATCH',
      url: `/api/sequences/${sequence.id}`,
      payload: { status: 'archived' },
    });
    const res = await enroll(sequence.id, [lead.id]);
    expect(res.statusCode).toBe(409);
    expect(res.json<ApiErrorBody>().error.code).toBe('sequence_archived');
  });

  it('validates the request', async () => {
    const sequence = await createSequenceViaApi(app);
    expect((await enroll(sequence.id, [])).statusCode).toBe(400);
    expect((await enroll(sequence.id, ['not-a-uuid'])).statusCode).toBe(400);
  });
});

describe('stopping enrolments', () => {
  async function enrolledWithQueuedMessage() {
    const sequence = await createSequenceViaApi(app);
    const lead = await createLeadViaApi(app);
    await enroll(sequence.id, [lead.id]);
    await planDueSteps(db, now, testLinks);
    const [enrollment] = (await leadDetail(lead.id)).enrollments;
    if (!enrollment) throw new Error('expected an enrolment');
    return { sequence, lead, enrollment };
  }

  const messageStatuses = async (leadId: string) =>
    (await db.select().from(messages).where(eq(messages.leadId, leadId))).map((m) => m.status);

  it('stops manually, cancels queued messages and is safe to repeat', async () => {
    const { lead, enrollment } = await enrolledWithQueuedMessage();
    expect(await messageStatuses(lead.id)).toEqual(['queued']);

    const res = await app.inject({ method: 'POST', url: `/api/enrollments/${enrollment.id}/stop` });
    expect(res.statusCode).toBe(200);
    expect(res.json<Enrollment>()).toMatchObject({
      status: 'stopped',
      stopReason: 'manual',
      nextRunAt: null,
    });
    expect(await messageStatuses(lead.id)).toEqual(['cancelled']);

    const again = await app.inject({
      method: 'POST',
      url: `/api/enrollments/${enrollment.id}/stop`,
    });
    expect(again.json<Enrollment>()).toMatchObject({ status: 'stopped', stopReason: 'manual' });
    const unknown = await app.inject({
      method: 'POST',
      url: '/api/enrollments/00000000-0000-4000-8000-000000000000/stop',
    });
    expect(unknown.statusCode).toBe(404);
  });

  it.each(['replied', 'meeting_booked', 'disqualified'])(
    'stops when the lead status becomes %s',
    async (status) => {
      const { lead } = await enrolledWithQueuedMessage();
      await app.inject({ method: 'PATCH', url: `/api/leads/${lead.id}`, payload: { status } });
      const detail = await leadDetail(lead.id);
      expect(detail.enrollments[0]).toMatchObject({ status: 'stopped', stopReason: status });
      expect(await messageStatuses(lead.id)).toEqual(['cancelled']);
    },
  );

  it('stops every active enrolment when the sequence is archived', async () => {
    const { sequence, lead } = await enrolledWithQueuedMessage();
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/sequences/${sequence.id}`,
      payload: { status: 'archived' },
    });
    expect(res.json<Sequence>().enrollmentCounts).toEqual({ active: 0, completed: 0, stopped: 1 });
    expect((await leadDetail(lead.id)).enrollments[0]?.stopReason).toBe('sequence_archived');
  });
});
