import {
  sequenceInputSchema,
  sequenceListQuerySchema,
  sequenceUpdateSchema,
} from '@followtide/shared';
import type { FastifyInstance } from 'fastify';
import type { AppDependencies } from '../app.ts';
import { parseId } from '../http/params.ts';
import { createSequence, getSequence, listSequences, updateSequence } from './service.ts';

export function sequenceRoutes(app: FastifyInstance, { db }: AppDependencies) {
  app.get('/api/sequences', (request) =>
    listSequences(db, sequenceListQuerySchema.parse(request.query)),
  );

  app.post('/api/sequences', async (request, reply) => {
    const sequence = await createSequence(db, sequenceInputSchema.parse(request.body));
    return reply.code(201).send(sequence);
  });

  app.get('/api/sequences/:id', (request) => getSequence(db, parseId(request.params, 'Sequence')));

  app.patch('/api/sequences/:id', (request) =>
    updateSequence(
      db,
      parseId(request.params, 'Sequence'),
      sequenceUpdateSchema.parse(request.body),
    ),
  );
}
