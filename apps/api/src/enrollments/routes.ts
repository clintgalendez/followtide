import { enrollmentInputSchema } from '@followtide/shared';
import type { FastifyInstance } from 'fastify';
import type { AppDependencies } from '../app.ts';
import { parseId } from '../http/params.ts';
import { enrollLeads, stopEnrollment } from './service.ts';

export function enrollmentRoutes(app: FastifyInstance, { db, now }: AppDependencies) {
  app.post('/api/sequences/:id/enrollments', (request) => {
    const { leadIds } = enrollmentInputSchema.parse(request.body);
    return enrollLeads(db, parseId(request.params, 'Sequence'), leadIds, now());
  });

  app.post('/api/enrollments/:id/stop', (request) =>
    stopEnrollment(db, parseId(request.params, 'Enrollment')),
  );
}
