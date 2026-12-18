import { messageListQuerySchema } from '@followtide/shared';
import type { FastifyInstance } from 'fastify';
import type { AppDependencies } from '../app.ts';
import { getStats, listMessages } from './service.ts';

export function reportingRoutes(app: FastifyInstance, { db }: AppDependencies) {
  app.get('/api/messages', (request) =>
    listMessages(db, messageListQuerySchema.parse(request.query)),
  );
  app.get('/api/stats', () => getStats(db));
}
