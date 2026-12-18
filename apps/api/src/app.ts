import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Config } from './config.ts';
import type { Database } from './db/client.ts';
import { errorHandler, notFoundHandler } from './http/errors.ts';
import { healthRoutes } from './http/health.ts';
import { unsubscribeRoutes } from './compliance/unsubscribe-routes.ts';
import { enrollmentRoutes } from './enrollments/routes.ts';
import { leadRoutes } from './leads/routes.ts';
import { meetingRoutes } from './meetings/routes.ts';
import type { MeetingProvider } from './providers/meetings.ts';
import { reportingRoutes } from './reporting/routes.ts';
import { sequenceRoutes } from './sequences/routes.ts';
import { twilioWebhookRoutes } from './webhooks/twilio.ts';

export interface AppDependencies {
  config: Config;
  db: Database;
  /** Current time; injectable so scheduling can be tested at fixed instants. */
  now: () => Date;
  meetings: MeetingProvider;
}

export function buildApp(
  deps: AppDependencies,
  options: Pick<FastifyServerOptions, 'logger'> = {},
) {
  const app = Fastify({
    logger: options.logger ?? {
      level: deps.config.LOG_LEVEL,
      serializers: {
        // Query strings can carry personal data (search terms), and unsubscribe links carry a
        // token, so only the path is logged, with the token masked.
        req: (request: { method: string; url: string }) => ({
          method: request.method,
          path: request.url.split('?')[0]?.replace(/^\/unsubscribe\/[^/]+/, '/unsubscribe/:token'),
        }),
      },
    },
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
  });

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  // Twilio webhooks and the unsubscribe form post URL-encoded forms.
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_request, body, done) => {
      done(null, Object.fromEntries(new URLSearchParams(body as string)));
    },
  );
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);

  healthRoutes(app, deps.db);
  leadRoutes(app, deps);
  sequenceRoutes(app, deps);
  enrollmentRoutes(app, deps);
  meetingRoutes(app, deps);
  reportingRoutes(app, deps);
  twilioWebhookRoutes(app, deps);
  unsubscribeRoutes(app, deps);

  return app;
}
