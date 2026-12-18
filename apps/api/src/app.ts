import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Config } from './config.ts';
import type { Database } from './db/client.ts';
import { errorHandler, notFoundHandler } from './http/errors.ts';
import { healthRoutes } from './http/health.ts';
import { enrollmentRoutes } from './enrollments/routes.ts';
import { leadRoutes } from './leads/routes.ts';
import { sequenceRoutes } from './sequences/routes.ts';

export interface AppDependencies {
  config: Config;
  db: Database;
  /** Current time; injectable so scheduling can be tested at fixed instants. */
  now: () => Date;
}

export function buildApp(
  deps: AppDependencies,
  options: Pick<FastifyServerOptions, 'logger'> = {},
) {
  const app = Fastify({
    logger: options.logger ?? {
      level: deps.config.LOG_LEVEL,
      serializers: {
        // Query strings can carry personal data (search terms, tokens), so only the path is logged.
        req: (request: { method: string; url: string }) => ({
          method: request.method,
          path: request.url.split('?')[0],
        }),
      },
    },
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
  });

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  healthRoutes(app, deps.db);
  leadRoutes(app, deps);
  sequenceRoutes(app, deps);
  enrollmentRoutes(app, deps);

  return app;
}
