import type { ApiErrorBody } from '@followtide/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createTestApp, testConfig, useTestDatabase } from '../test/harness.ts';
import { createDatabase } from './db/client.ts';
import { AppError } from './http/errors.ts';

const { db } = useTestDatabase();

describe('health checks', () => {
  it('reports liveness without touching the database', async () => {
    const app = createTestApp(db);
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('reports ready when the database answers', async () => {
    const app = createTestApp(db);
    const res = await app.inject({ method: 'GET', url: '/readyz' });
    expect(res.statusCode).toBe(200);
  });

  it('reports not ready when the database is unreachable', async () => {
    const unreachable = createDatabase('postgres://nobody:nothing@127.0.0.1:1/none');
    const app = createTestApp(unreachable.db, testConfig);
    const res = await app.inject({ method: 'GET', url: '/readyz' });
    await unreachable.pool.end();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      error: { code: 'not_ready', message: 'Database is unavailable' },
    });
  });
});

describe('error responses', () => {
  function appWithRoutes() {
    const app = createTestApp(db);
    app.post('/validate', (request) =>
      z.object({ name: z.string().min(1), age: z.number().int() }).parse(request.body),
    );
    app.get('/conflict', () => {
      throw new AppError(409, 'duplicate', 'Already exists');
    });
    app.get('/boom', () => {
      throw new Error('connection string postgres://secret@db leaked');
    });
    return app;
  }

  it('returns field-level issues for validation failures', async () => {
    const res = await appWithRoutes().inject({
      method: 'POST',
      url: '/validate',
      payload: { name: '', age: 1.5 },
    });
    expect(res.statusCode).toBe(400);
    const { error } = res.json<ApiErrorBody>();
    expect(error.code).toBe('validation_failed');
    expect(error.issues?.map((issue) => issue.path)).toEqual(['name', 'age']);
    expect(error.issues?.every((issue) => issue.message.length > 0)).toBe(true);
  });

  it('passes through application errors with their status and code', async () => {
    const res = await appWithRoutes().inject({ method: 'GET', url: '/conflict' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: { code: 'duplicate', message: 'Already exists' } });
  });

  it('hides the details of unexpected errors', async () => {
    const res = await appWithRoutes().inject({ method: 'GET', url: '/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: { code: 'internal_error', message: 'Internal server error' },
    });
    expect(res.body).not.toContain('secret');
  });

  it('reports malformed JSON as a client error', async () => {
    const res = await appWithRoutes().inject({
      method: 'POST',
      url: '/validate',
      headers: { 'content-type': 'application/json' },
      payload: '{"name":',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'FST_ERR_CTP_INVALID_JSON_BODY' } });
  });

  it('returns a JSON 404 for unknown routes without echoing the query string', async () => {
    const res = await appWithRoutes().inject({ method: 'GET', url: '/nope?token=abc' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: 'not_found', message: 'Route GET /nope not found' },
    });
  });

  it('echoes or generates a request id', async () => {
    const app = appWithRoutes();
    const echoed = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { 'x-request-id': 'abc-123' },
    });
    expect(echoed.headers['x-request-id']).toBe('abc-123');
    const generated = await app.inject({ method: 'GET', url: '/healthz' });
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
