import type { Page, Lead, Stats } from '@followtide/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, testConfig, useTestDatabase } from '../../test/harness.ts';
import { seedIfEmpty } from './seed.ts';

const { db, reset } = useTestDatabase();
const now = new Date('2026-12-16T02:00:00Z');
const app = createTestApp(db, testConfig, () => now);

beforeEach(reset);

describe('seedIfEmpty', () => {
  it('adds synthetic leads, sequences, enrolments and outcomes once', async () => {
    expect(await seedIfEmpty(db, 'PH', now)).toEqual({ leads: 20, sequences: 2 });
    expect(await seedIfEmpty(db, 'PH', now)).toBeUndefined();

    const stats = (await app.inject({ method: 'GET', url: '/api/stats' })).json<Stats>();
    expect(stats.leads).toMatchObject({ meeting_booked: 1, replied: 1, disqualified: 1 });
    // 10 webinar and 7 trial enrolments; booking, a reply and an unsubscribe stop three of them.
    expect(stats.enrollments).toEqual({ active: 14, completed: 0, stopped: 3 });

    const all = (await app.inject({ method: 'GET', url: '/api/leads?pageSize=100' })).json<
      Page<Lead>
    >();
    expect(all.total).toBe(20);
    for (const lead of all.items) {
      if (lead.email) expect(lead.email).toMatch(/@example\.(com|org|net)$/);
      if (lead.phone) expect(lead.phone).toMatch(/^(\+120255501\d\d|\+61491570\d{3})$/);
    }
  });

  it('leaves a database that already has leads alone', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/leads',
      payload: { firstName: 'Real', email: 'real@example.com' },
    });
    expect(await seedIfEmpty(db, 'PH', now)).toBeUndefined();
    const all = (await app.inject({ method: 'GET', url: '/api/leads' })).json<Page<Lead>>();
    expect(all.total).toBe(1);
  });
});
