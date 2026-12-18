import type { MessageListItem, Page, Stats } from '@followtide/shared';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLeadViaApi, createSequenceViaApi } from '../../test/factories.ts';
import { createTestApp, testConfig, testLinks, useTestDatabase } from '../../test/harness.ts';
import { planDueSteps } from '../automation/planner.ts';
import { messages } from '../db/schema.ts';

const { db, reset } = useTestDatabase();
const now = new Date('2026-12-16T02:00:00Z');
const app = createTestApp(db, testConfig, () => now);

beforeEach(reset);

/** Two enrolled leads with their first email queued, plus a meeting invite for one of them. */
async function seed() {
  const sequence = await createSequenceViaApi(app, { name: 'Webinar follow-up' });
  const ana = await createLeadViaApi(app, { firstName: 'Ana', lastName: 'Reyes' });
  const marco = await createLeadViaApi(app, { firstName: 'Marco' });
  await app.inject({
    method: 'POST',
    url: `/api/sequences/${sequence.id}/enrollments`,
    payload: { leadIds: [ana.id, marco.id] },
  });
  await planDueSteps(db, now, testLinks);
  await app.inject({
    method: 'POST',
    url: `/api/leads/${marco.id}/meetings`,
    payload: { topic: 'Intro call', startTime: '2026-12-21T10:00:00+08:00' },
  });
  return { sequence, ana, marco };
}

const list = async (query = '') =>
  (await app.inject({ method: 'GET', url: `/api/messages${query}` })).json<Page<MessageListItem>>();

describe('GET /api/messages', () => {
  it('lists messages newest first with lead, sequence and step', async () => {
    const { sequence, ana } = await seed();
    const page = await list();
    expect(page.total).toBe(3);
    expect(page.items[0]).toMatchObject({
      leadName: 'Marco',
      sequenceId: null,
      sequenceName: null,
      stepPosition: null,
      subject: 'Invitation: Intro call',
    });
    expect(page.items.find((m) => m.leadId === ana.id)).toMatchObject({
      leadName: 'Ana Reyes',
      sequenceId: sequence.id,
      sequenceName: 'Webinar follow-up',
      stepPosition: 0,
      channel: 'email',
      status: 'queued',
      attempts: 0,
      sentAt: null,
    });
  });

  it('filters by status, channel and lead, and pages', async () => {
    const { ana } = await seed();
    await db
      .update(messages)
      .set({ status: 'sent', sentAt: now })
      .where(eq(messages.leadId, ana.id));

    expect((await list('?status=sent')).items.map((m) => m.leadName)).toEqual(['Ana Reyes']);
    expect((await list('?channel=sms')).total).toBe(0);
    expect((await list(`?leadId=${ana.id}`)).total).toBe(1);
    const firstPage = await list('?pageSize=2');
    expect([firstPage.items.length, firstPage.total]).toEqual([2, 3]);
    expect((await list('?pageSize=2&page=2')).items).toHaveLength(1);
  });

  it('rejects unknown filters', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/messages?status=lost' });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/stats', () => {
  it('counts every status, including those with nothing in them', async () => {
    const empty = (await app.inject({ method: 'GET', url: '/api/stats' })).json<Stats>();
    expect(empty.messages).toEqual({
      queued: 0,
      sending: 0,
      sent: 0,
      delivered: 0,
      failed: 0,
      cancelled: 0,
      skipped: 0,
    });

    await seed();
    const stats = (await app.inject({ method: 'GET', url: '/api/stats' })).json<Stats>();
    expect(stats.leads).toEqual({
      new: 1,
      contacted: 0,
      replied: 0,
      meeting_booked: 1,
      disqualified: 0,
    });
    expect(stats.enrollments).toEqual({ active: 1, completed: 0, stopped: 1 });
    // Marco's sequence email was cancelled when the meeting was booked.
    expect(stats.messages).toMatchObject({ queued: 2, cancelled: 1 });
  });
});
