import type { ApiErrorBody, Sequence } from '@followtide/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createSequenceViaApi, sequencePayload } from '../../test/factories.ts';
import { createTestApp, useTestDatabase } from '../../test/harness.ts';

const { db, reset } = useTestDatabase();
const app = createTestApp(db);

beforeEach(reset);

describe('POST /api/sequences', () => {
  it('creates a sequence with ordered steps and the default send window', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/sequences',
      payload: sequencePayload(),
    });
    expect(res.statusCode).toBe(201);
    const sequence = res.json<Sequence>();
    expect(sequence).toMatchObject({
      name: 'Welcome series',
      status: 'active',
      sendWindow: { days: [1, 2, 3, 4, 5], startMinute: 540, endMinute: 1020 },
    });
    expect(sequence.steps.map((s) => [s.position, s.channel, s.delayMinutes, s.subject])).toEqual([
      [0, 'email', 0, 'Welcome, {{firstName}}'],
      [1, 'sms', 2880, null],
      [2, 'email', 4320, 'Checking in'],
    ]);
  });

  it('reports template problems against the step that has them', async () => {
    const payload = sequencePayload();
    payload.steps[1] = { channel: 'sms', delayMinutes: 0, body: 'Hi {{nickname}}' };
    const res = await app.inject({ method: 'POST', url: '/api/sequences', payload });
    expect(res.statusCode).toBe(400);
    expect(res.json<ApiErrorBody>().error.issues).toEqual([
      {
        path: 'steps.1.body',
        message: 'Unknown variable {{nickname}}; use firstName, lastName, fullName, company',
      },
    ]);
  });

  it('stores a custom send window', async () => {
    const sequence = await createSequenceViaApi(app, {
      sendWindow: { days: [6, 7], startMinute: 600, endMinute: 720 },
    });
    expect(sequence.sendWindow).toEqual({ days: [6, 7], startMinute: 600, endMinute: 720 });
  });
});

describe('GET /api/sequences', () => {
  it('lists sequences newest first and filters by status', async () => {
    const first = await createSequenceViaApi(app, { name: 'First' });
    await createSequenceViaApi(app, { name: 'Second' });
    await app.inject({
      method: 'PATCH',
      url: `/api/sequences/${first.id}`,
      payload: { status: 'archived' },
    });

    const all = (await app.inject({ method: 'GET', url: '/api/sequences' })).json<Sequence[]>();
    expect(all.map((s) => s.name)).toEqual(['Second', 'First']);
    expect(all[0]?.steps).toHaveLength(3);

    const active = (await app.inject({ method: 'GET', url: '/api/sequences?status=active' })).json<
      Sequence[]
    >();
    expect(active.map((s) => s.name)).toEqual(['Second']);
  });
});

describe('GET and PATCH /api/sequences/:id', () => {
  it('returns 404 for an unknown sequence', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    expect((await app.inject({ method: 'GET', url: `/api/sequences/${id}` })).statusCode).toBe(404);
    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/sequences/${id}`,
      payload: { name: 'x' },
    });
    expect(patch.statusCode).toBe(404);
  });

  it('renames and archives', async () => {
    const sequence = await createSequenceViaApi(app);
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/sequences/${sequence.id}`,
      payload: { name: 'Renamed', status: 'archived' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<Sequence>()).toMatchObject({ name: 'Renamed', status: 'archived' });
  });

  it('does not allow editing steps after creation', async () => {
    const sequence = await createSequenceViaApi(app);
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/sequences/${sequence.id}`,
      payload: { steps: [] },
    });
    expect(res.statusCode).toBe(400);
  });
});
