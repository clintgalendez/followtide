import type { ApiErrorBody, ImportResult, Lead, LeadDetail, Page } from '@followtide/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLeadViaApi } from '../../test/factories.ts';
import { createTestApp, useTestDatabase } from '../../test/harness.ts';

const { db, reset } = useTestDatabase();
const app = createTestApp(db);

beforeEach(reset);

async function importCsv(csv: string, dryRun = false) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/leads/import',
    payload: { csv, dryRun },
  });
  return res;
}

async function allLeads() {
  return (await app.inject({ method: 'GET', url: '/api/leads?pageSize=100' })).json<Page<Lead>>()
    .items;
}

const sample =
  'First name,Last name,Email,Phone,Company,Tags\n' +
  'Ana,Reyes,ana@example.com,,Harbor Labs,webinar\n' +
  'Ben,Okafor,,+1 202 555 0101,,\n' +
  'Nope,,not-an-email,,,\n';

describe('POST /api/leads/import', () => {
  it('imports valid rows, reports invalid ones and records the import', async () => {
    const res = await importCsv(sample);
    expect(res.statusCode).toBe(200);
    expect(res.json<ImportResult>()).toEqual({
      dryRun: false,
      totalRows: 3,
      created: 2,
      updated: 0,
      unchanged: 0,
      rejected: [{ line: 4, errors: ['Email: Enter a valid email address'] }],
      ignoredColumns: [],
    });

    const leads = await allLeads();
    expect(leads.map((l) => [l.firstName, l.source, l.timeZone]).sort()).toEqual([
      ['Ana', 'import', 'Asia/Manila'],
      ['Ben', 'import', 'Asia/Manila'],
    ]);
    const ana = leads.find((l) => l.firstName === 'Ana');
    const detail = (
      await app.inject({ method: 'GET', url: `/api/leads/${ana?.id ?? ''}` })
    ).json<LeadDetail>();
    expect(detail.activities.map((a) => a.type)).toEqual(['lead_imported']);
  });

  it('writes nothing on a dry run but returns the same summary', async () => {
    const dry = (await importCsv(sample, true)).json<ImportResult>();
    expect(dry).toMatchObject({ dryRun: true, created: 2, rejected: [{ line: 4 }] });
    expect(await allLeads()).toEqual([]);
  });

  it('updates matching leads, merges tags and fills in missing contact details', async () => {
    const existing = await createLeadViaApi(app, {
      firstName: 'Ana',
      email: 'ana@example.com',
      company: 'Old Co',
      tags: ['vip'],
    });
    const result = (
      await importCsv(
        'first name,email,phone,company,tags\n' +
          'Ana,ANA@example.com,+61 491 570 156,Harbor Labs,webinar\n',
      )
    ).json<ImportResult>();
    expect(result).toMatchObject({ created: 0, updated: 1, unchanged: 0 });

    const detail = (
      await app.inject({ method: 'GET', url: `/api/leads/${existing.id}` })
    ).json<LeadDetail>();
    expect(detail).toMatchObject({
      company: 'Harbor Labs',
      phone: '+61491570156',
      tags: ['vip', 'webinar'],
      source: 'manual',
    });
    expect(detail.activities[0]).toMatchObject({
      type: 'lead_updated',
      detail: { fields: ['company', 'phone', 'tags'], source: 'import' },
    });
  });

  it('counts rows that change nothing as unchanged', async () => {
    await importCsv(sample);
    const again = (await importCsv(sample)).json<ImportResult>();
    expect(again).toMatchObject({ created: 0, updated: 0, unchanged: 2 });
  });

  it('never replaces an existing email or phone', async () => {
    await createLeadViaApi(app, {
      firstName: 'Ana',
      email: 'ana@example.com',
      phone: '+1 202 555 0143',
    });
    const result = (
      await importCsv(
        'first name,email,phone\n' +
          'Ana,ana@example.com,+1 202 555 0199\n' +
          'Ana,ana.new@example.com,+1 202 555 0143\n',
      )
    ).json<ImportResult>();
    expect(result.rejected).toEqual([
      {
        line: 2,
        errors: ['Matches an existing lead by email, but that lead has a different phone number'],
      },
      {
        line: 3,
        errors: ['Matches an existing lead by phone, but that lead has a different email address'],
      },
    ]);
    expect(result).toMatchObject({ created: 0, updated: 0 });
  });

  it('rejects a row whose email and phone belong to different leads', async () => {
    await createLeadViaApi(app, { firstName: 'Ana', phone: '+1 202 555 0143' });
    await createLeadViaApi(app, { firstName: 'Ben', email: 'ben@example.org' });
    const result = (
      await importCsv('first name,email,phone\nMix,ben@example.org,+1 202 555 0143\n')
    ).json<ImportResult>();
    expect(result.rejected).toEqual([
      { line: 2, errors: ['Email and phone belong to two different existing leads'] },
    ]);
  });

  it('rejects a second row that targets the same existing lead', async () => {
    await createLeadViaApi(app, {
      firstName: 'Ana',
      email: 'ana@example.com',
      phone: '+1 202 555 0143',
    });
    const result = (
      await importCsv('first name,email,phone\nAna,ana@example.com,\nAnita,,+1 202 555 0143\n')
    ).json<ImportResult>();
    expect(result.rejected).toEqual([
      { line: 3, errors: ['Matches the same existing lead as line 2'] },
    ]);
  });

  it('rejects a file without required columns', async () => {
    const res = await importCsv('email\nana@example.com\n');
    expect(res.statusCode).toBe(400);
    expect(res.json<ApiErrorBody>().error).toEqual({
      code: 'invalid_csv',
      message: 'The file needs a "First name" column',
    });
  });

  it('rejects oversized files', async () => {
    const res = await importCsv('first name,email\n' + 'x'.repeat(2 * 1024 * 1024));
    expect(res.statusCode).toBe(400);
    expect(res.json<ApiErrorBody>().error.issues?.[0]).toMatchObject({ path: 'csv' });
  });
});
