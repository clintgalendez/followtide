import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../db/client.ts';

export function healthRoutes(app: FastifyInstance, db: Database) {
  app.get('/healthz', () => ({ status: 'ok' }));

  app.get('/readyz', async (request, reply) => {
    try {
      await db.execute(sql`select 1`);
      return { status: 'ok' };
    } catch (err) {
      request.log.warn({ err }, 'readiness check failed');
      return reply
        .code(503)
        .send({ error: { code: 'not_ready', message: 'Database is unavailable' } });
    }
  });
}
