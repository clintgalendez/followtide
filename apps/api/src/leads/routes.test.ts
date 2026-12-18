import type { ApiErrorBody, Lead, LeadDetail, Page } from '@followtide/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLeadViaApi } from '../../test/factories.ts';
import { createTestApp, useTestDatabase } from '../../test/harness.ts';

const { db, reset } = useTestDatabase();
const app = createTestApp(db);

beforeEach(reset);

async function list(query: string) {
  const res = await app.inject({ method: 'GET', url: `/api/leads?${query}` });
  expect(res.statusCode).toBe(200);
  return res.json<Page<Lead>>();
}

describe('POST /api/leads', () => {
  it('creates a lead with normalised details and records the creation', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/leads',
      payload: {
        firstName: 'Ana',
        lastName: 'Reyes',
        email: 'Ana.Reyes@Example.com',
        phone: '0917 123 4567',
        tags: ['Webinar'],
      },
    });
    expect(res.statusCode).toBe(201);
    const lead = res.json<Lead>();
    expect(lead).toMatchObject({
      firstName: 'Ana',
      email: 'ana.reyes@example.com',
      phone: '+639171234567',
      timeZone: 'Asia/Manila',
      status: 'new',
      source: 'manual',
      tags: ['webinar'],
      emailUnsubscribedAt: null,
    });

    const detail = await app.inject({ method: 'GET', url: `/api/leads/${lead.id}` });
    expect(detail.json<LeadDetail>().activities.map((a) => a.type)).toEqual(['lead_created']);
  });

  it('keeps an explicit time zone', async () => {
    const lead = await createLeadViaApi(app, { timeZone: 'Australia/Sydney' });
    expect(lead.timeZone).toBe('Australia/Sydney');
  });

  it.each([
    ['email', { email: 'SAME@example.com' }, { email: 'same@example.com' }],
    [
      'phone',
      { phone: '+1 202 555 0143' },
      { email: 'other@example.com', phone: '+1 (202) 555-0143' },
    ],
  ])('rejects a duplicate %s with 409', async (field, first, second) => {
    await createLeadViaApi(app, first);
    const res = await app.inject({
      method: 'POST',
      url: '/api/leads',
      payload: { firstName: 'Copy', ...second },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json<ApiErrorBody>().error.issues?.[0]?.path).toBe(field);
  });

  it('returns field-level errors for invalid input', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/leads',
      payload: { firstName: '', phone: '12345' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<ApiErrorBody>().error.issues?.map((i) => i.path)).toEqual([
      'firstName',
      'phone',
    ]);
  });
});

describe('GET /api/leads', () => {
  beforeEach(async () => {
    await createLeadViaApi(app, {
      firstName: 'Ana',
      lastName: 'Reyes',
      company: 'Harbor Labs',
      tags: ['webinar'],
    });
    await createLeadViaApi(app, {
      firstName: 'Ben',
      lastName: 'Okafor',
      email: 'ben@example.org',
      phone: '+1 202 555 0101',
    });
    await createLeadViaApi(app, {
      firstName: 'Carla',
      company: '100% Studio',
      tags: ['webinar', 'vip'],
    });
  });

  it('lists newest first with paging metadata', async () => {
    const page = await list('pageSize=2');
    expect(page.total).toBe(3);
    expect(page.items.map((l) => l.firstName)).toEqual(['Carla', 'Ben']);
    const second = await list('pageSize=2&page=2');
    expect(second.items.map((l) => l.firstName)).toEqual(['Ana']);
  });

  it.each([
    ['full name', 'ana reyes', ['Ana']],
    ['email', 'EXAMPLE.ORG', ['Ben']],
    ['company', 'harbor', ['Ana']],
    ['phone', '2025550101', ['Ben']],
    ['literal percent sign', '100%', ['Carla']],
  ])('searches by %s', async (_label, q, expected) => {
    const page = await list(`q=${encodeURIComponent(q)}`);
    expect(page.items.map((l) => l.firstName)).toEqual(expected);
  });

  it('filters by tag and status', async () => {
    expect((await list('tag=webinar')).items.map((l) => l.firstName)).toEqual(['Carla', 'Ana']);
    expect((await list('tag=vip')).total).toBe(1);
    expect((await list('status=replied')).total).toBe(0);
    expect((await list('status=new')).total).toBe(3);
  });

  it('rejects invalid filters', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/leads?status=bogus' });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/leads/:id', () => {
  it.each(['00000000-0000-4000-8000-000000000000', 'not-a-uuid'])(
    'returns 404 for %s',
    async (id) => {
      const res = await app.inject({ method: 'GET', url: `/api/leads/${id}` });
      expect(res.statusCode).toBe(404);
      expect(res.json<ApiErrorBody>().error.code).toBe('not_found');
    },
  );
});

describe('PATCH /api/leads/:id', () => {
  it('changes status and records it on the timeline', async () => {
    const lead = await createLeadViaApi(app);
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/leads/${lead.id}`,
      payload: { status: 'replied', company: 'Northwind' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<Lead>()).toMatchObject({ status: 'replied', company: 'Northwind' });

    const detail = (
      await app.inject({ method: 'GET', url: `/api/leads/${lead.id}` })
    ).json<LeadDetail>();
    expect(detail.activities.map((a) => [a.type, a.detail])).toEqual(
      expect.arrayContaining([
        ['status_changed', { from: 'new', to: 'replied' }],
        ['lead_updated', { fields: ['company'] }],
      ]),
    );
  });

  it('does not record anything when nothing changed', async () => {
    const lead = await createLeadViaApi(app, { company: 'Same' });
    await app.inject({
      method: 'PATCH',
      url: `/api/leads/${lead.id}`,
      payload: { company: 'Same' },
    });
    const detail = (
      await app.inject({ method: 'GET', url: `/api/leads/${lead.id}` })
    ).json<LeadDetail>();
    expect(detail.activities).toHaveLength(1);
  });

  it('refuses to remove the last contact method', async () => {
    const lead = await createLeadViaApi(app);
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/leads/${lead.id}`,
      payload: { email: null },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<ApiErrorBody>().error.issues?.[0]?.path).toBe('email');
  });

  it('allows switching contact method in one request', async () => {
    const lead = await createLeadViaApi(app);
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/leads/${lead.id}`,
      payload: { email: null, phone: '+61 491 570 156' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<Lead>()).toMatchObject({ email: null, phone: '+61491570156' });
  });

  it("rejects taking another lead's email", async () => {
    await createLeadViaApi(app, { email: 'taken@example.com' });
    const lead = await createLeadViaApi(app);
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/leads/${lead.id}`,
      payload: { email: 'Taken@example.com' },
    });
    expect(res.statusCode).toBe(409);
  });
});
