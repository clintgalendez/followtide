import { leadInputSchema, leadListQuerySchema, leadUpdateSchema } from '@followtide/shared';
import type { FastifyInstance } from 'fastify';
import type { AppDependencies } from '../app.ts';
import { parseId } from '../http/params.ts';
import { createLead, getLead, listLeads, updateLead } from './service.ts';

export function leadRoutes(app: FastifyInstance, { db, config }: AppDependencies) {
  const inputSchema = leadInputSchema(config.DEFAULT_PHONE_COUNTRY);
  const updateSchema = leadUpdateSchema(config.DEFAULT_PHONE_COUNTRY);

  app.get('/api/leads', (request) => listLeads(db, leadListQuerySchema.parse(request.query)));

  app.post('/api/leads', async (request, reply) => {
    const input = inputSchema.parse(request.body);
    const lead = await createLead(db, input, { timeZone: config.DEFAULT_TIMEZONE });
    return reply.code(201).send(lead);
  });

  app.get('/api/leads/:id', (request) => getLead(db, parseId(request.params, 'Lead')));

  app.patch('/api/leads/:id', (request) =>
    updateLead(db, parseId(request.params, 'Lead'), updateSchema.parse(request.body)),
  );
}
