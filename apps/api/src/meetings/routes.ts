import { meetingInputSchema } from '@followtide/shared';
import type { FastifyInstance } from 'fastify';
import type { AppDependencies } from '../app.ts';
import { unsubscribeLinks } from '../compliance/unsubscribe-token.ts';
import { parseId } from '../http/params.ts';
import { bookMeeting } from './service.ts';

export function meetingRoutes(
  app: FastifyInstance,
  { db, config, now, meetings }: AppDependencies,
) {
  const links = unsubscribeLinks(config.PUBLIC_BASE_URL, config.UNSUBSCRIBE_SECRET);

  app.post('/api/leads/:id/meetings', async (request, reply) => {
    const leadId = parseId(request.params, 'Lead');
    const input = meetingInputSchema.parse(request.body);
    const meeting = await bookMeeting(
      { db, meetings, links, now, log: request.log },
      leadId,
      input,
    );
    return reply.code(201).send(meeting);
  });
}
