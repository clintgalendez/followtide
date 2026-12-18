import type { LeadDetail } from '@followtide/shared';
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

async function enrolledLeadWithQueuedEmail() {
  const sequence = await createSequenceViaApi(app);
  const lead = await createLeadViaApi(app);
  await app.inject({
    method: 'POST',
    url: `/api/sequences/${sequence.id}/enrollments`,
    payload: { leadIds: [lead.id] },
  });
  await planDueSteps(db, now, testLinks);
  const path = new URL(testLinks.unsubscribeUrl(lead.id)).pathname;
  return { lead, path };
}

const detail = async (id: string) =>
  (await app.inject({ method: 'GET', url: `/api/leads/${id}` })).json<LeadDetail>();

describe('unsubscribe links', () => {
  it('shows a confirmation page on GET without unsubscribing', async () => {
    const { lead, path } = await enrolledLeadWithQueuedEmail();
    const res = await app.inject({ method: 'GET', url: path });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.body).toContain('<form method="post">');
    expect((await detail(lead.id)).emailUnsubscribedAt).toBeNull();
  });

  it('unsubscribes on POST, stops sequences and cancels queued emails', async () => {
    const { lead, path } = await enrolledLeadWithQueuedEmail();
    const res = await app.inject({ method: 'POST', url: path });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("You're unsubscribed");

    const after = await detail(lead.id);
    expect(after.emailUnsubscribedAt).toBe(now.toISOString());
    expect(after.enrollments[0]).toMatchObject({
      status: 'stopped',
      stopReason: 'email_unsubscribed',
    });
    expect(after.activities.find((a) => a.type === 'email_unsubscribed')?.detail).toEqual({
      source: 'email_link',
    });
    const [message] = await db.select().from(messages).where(eq(messages.leadId, lead.id));
    expect(message?.status).toBe('cancelled');
  });

  it.each([
    ['application/x-www-form-urlencoded', 'List-Unsubscribe=One-Click'],
    [
      'multipart/form-data; boundary=b',
      '--b\r\nContent-Disposition: form-data; name="List-Unsubscribe"\r\n\r\nOne-Click\r\n--b--\r\n',
    ],
  ])('accepts RFC 8058 one-click requests sent as %s', async (contentType, payload) => {
    const { lead, path } = await enrolledLeadWithQueuedEmail();
    const res = await app.inject({
      method: 'POST',
      url: path,
      headers: { 'content-type': contentType },
      payload,
    });
    expect(res.statusCode).toBe(200);
    expect((await detail(lead.id)).emailUnsubscribedAt).toBe(now.toISOString());
  });

  it('is idempotent and says so on a second visit', async () => {
    const { lead, path } = await enrolledLeadWithQueuedEmail();
    await app.inject({ method: 'POST', url: path });
    await app.inject({ method: 'POST', url: path });
    const page = await app.inject({ method: 'GET', url: path });
    expect(page.body).toContain("You're unsubscribed");
    const unsubscribes = (await detail(lead.id)).activities.filter(
      (a) => a.type === 'email_unsubscribed',
    );
    expect(unsubscribes).toHaveLength(1);
  });

  it('rejects tampered tokens', async () => {
    const { lead, path } = await enrolledLeadWithQueuedEmail();
    const tampered = `${path.slice(0, -2)}xx`;
    expect((await app.inject({ method: 'GET', url: tampered })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: tampered })).statusCode).toBe(404);
    expect((await detail(lead.id)).emailUnsubscribedAt).toBeNull();
  });
});
