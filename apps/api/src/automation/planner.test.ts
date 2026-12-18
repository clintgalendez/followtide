import type { LeadDetail } from '@followtide/shared';
import { asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLeadViaApi, createSequenceViaApi } from '../../test/factories.ts';
import { createTestApp, testConfig, testLinks, useTestDatabase } from '../../test/harness.ts';
import { enrollments, leads, messages } from '../db/schema.ts';
import { planDueSteps } from './planner.ts';

const { db, reset } = useTestDatabase();
// Wednesday 2026-12-16 10:00 in Manila.
const now = new Date('2026-12-16T02:00:00Z');
const app = createTestApp(db, testConfig, () => now);
const hours = (n: number) => new Date(now.getTime() + n * 3_600_000);

beforeEach(reset);

async function setUp(leadOverrides: Record<string, unknown> = {}) {
  const sequence = await createSequenceViaApi(app);
  const lead = await createLeadViaApi(app, {
    firstName: 'Ana',
    company: 'Harbor Labs',
    phone: '+1 202 555 0143',
    ...leadOverrides,
  });
  await app.inject({
    method: 'POST',
    url: `/api/sequences/${sequence.id}/enrollments`,
    payload: { leadIds: [lead.id] },
  });
  return { sequence, lead };
}

const messagesFor = (leadId: string) =>
  db.select().from(messages).where(eq(messages.leadId, leadId)).orderBy(asc(messages.createdAt));
const enrollmentFor = async (leadId: string) =>
  (await db.select().from(enrollments).where(eq(enrollments.leadId, leadId)))[0];

describe('planDueSteps', () => {
  it('queues the rendered message when the step is due and schedules the next step', async () => {
    const { lead } = await setUp();
    expect(await planDueSteps(db, hours(-1), testLinks)).toEqual({
      queued: 0,
      skipped: 0,
      completed: 0,
      stopped: 0,
    });

    expect(await planDueSteps(db, now, testLinks)).toEqual({
      queued: 1,
      skipped: 0,
      completed: 0,
      stopped: 0,
    });
    const [message] = await messagesFor(lead.id);
    expect(message).toMatchObject({
      channel: 'email',
      status: 'queued',
      toAddress: lead.email,
      subject: 'Welcome, Ana',
      body:
        'Hi Ana,\n\nThanks for your interest, Harbor Labs.' +
        `\n\n--\nTo stop receiving these emails, unsubscribe here: ${testLinks.unsubscribeUrl(lead.id)}`,
      nextAttemptAt: now,
    });
    // Step 2 is an SMS two days later: Friday 10:00 Manila, inside the window.
    expect(await enrollmentFor(lead.id)).toMatchObject({
      nextStep: 1,
      nextRunAt: new Date('2026-12-18T02:00:00Z'),
    });
  });

  it('records a skipped step the lead cannot receive and carries on', async () => {
    const { lead } = await setUp({ phone: undefined });
    await planDueSteps(db, now, testLinks);
    await planDueSteps(db, new Date('2026-12-18T02:00:00Z'), testLinks);

    const sent = await messagesFor(lead.id);
    expect(sent.map((m) => [m.channel, m.status, m.error])).toEqual([
      ['email', 'queued', null],
      ['sms', 'skipped', 'No phone number'],
    ]);
    expect(await enrollmentFor(lead.id)).toMatchObject({ nextStep: 2, status: 'active' });
    const detail = (
      await app.inject({ method: 'GET', url: `/api/leads/${lead.id}` })
    ).json<LeadDetail>();
    expect(detail.activities[0]).toMatchObject({
      type: 'step_skipped',
      detail: { channel: 'sms', reason: 'No phone number' },
    });
  });

  it('adds the opt-out instruction to every SMS', async () => {
    const { lead } = await setUp();
    await planDueSteps(db, now, testLinks);
    await planDueSteps(db, new Date('2026-12-18T02:00:00Z'), testLinks);
    const sms = (await messagesFor(lead.id)).find((m) => m.channel === 'sms');
    expect(sms?.body).toBe('Hi Ana, any questions? Reply STOP to opt out.');
  });

  it('completes the enrolment after the last step', async () => {
    const { lead } = await setUp();
    for (const at of [now, new Date('2026-12-18T02:00:00Z'), new Date('2026-12-23T02:00:00Z')]) {
      await planDueSteps(db, at, testLinks);
    }
    expect((await messagesFor(lead.id)).map((m) => m.channel)).toEqual(['email', 'sms', 'email']);
    expect(await enrollmentFor(lead.id)).toMatchObject({
      status: 'completed',
      nextRunAt: null,
      nextStep: 3,
    });
  });

  it('never creates a second message for the same step, even if the position is replayed', async () => {
    const { lead } = await setUp();
    await planDueSteps(db, now, testLinks);
    await db
      .update(enrollments)
      .set({ nextStep: 0, nextRunAt: now })
      .where(eq(enrollments.leadId, lead.id));

    expect((await planDueSteps(db, now, testLinks)).queued).toBe(0);
    expect(await messagesFor(lead.id)).toHaveLength(1);
  });

  it('stops rather than plans when the lead has finished', async () => {
    const { lead } = await setUp();
    await db.update(leads).set({ status: 'disqualified' }).where(eq(leads.id, lead.id));
    expect(await planDueSteps(db, now, testLinks)).toMatchObject({ queued: 0, stopped: 1 });
    expect(await enrollmentFor(lead.id)).toMatchObject({
      status: 'stopped',
      stopReason: 'disqualified',
    });
  });

  it('lets concurrent planners share the work without claiming the same enrolment', async () => {
    const sequence = await createSequenceViaApi(app);
    const ids: string[] = [];
    for (let i = 0; i < 30; i += 1) ids.push((await createLeadViaApi(app)).id);
    await app.inject({
      method: 'POST',
      url: `/api/sequences/${sequence.id}/enrollments`,
      payload: { leadIds: ids },
    });

    const results = await Promise.all([1, 2, 3, 4].map(() => planDueSteps(db, now, testLinks, 10)));
    expect(results.reduce((sum, r) => sum + r.queued, 0)).toBe(30);
    expect(await db.select().from(messages)).toHaveLength(30);
    // A double claim would advance some enrolment twice and skip a step.
    const positions = (await db.select().from(enrollments)).map((e) => e.nextStep);
    expect(new Set(positions)).toEqual(new Set([1]));
  });
});
