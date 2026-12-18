import {
  leadInputSchema,
  leadListQuerySchema,
  leadUpdateSchema,
  maxImportBytes,
} from '@followtide/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDependencies } from '../app.ts';
import { parseId } from '../http/params.ts';
import { importLeads } from './import.ts';
import { createLead, getLead, listLeads, updateLead } from './service.ts';

const importBodySchema = z.object({
  csv: z.string().max(maxImportBytes, 'The file is larger than 2 MB'),
  dryRun: z.boolean().default(false),
});

export function leadRoutes(app: FastifyInstance, { db, config }: AppDependencies) {
  const inputSchema = leadInputSchema(config.DEFAULT_PHONE_COUNTRY);
  const updateSchema = leadUpdateSchema(config.DEFAULT_PHONE_COUNTRY);

  app.get('/api/leads', (request) => listLeads(db, leadListQuerySchema.parse(request.query)));

  app.post('/api/leads', async (request, reply) => {
    const input = inputSchema.parse(request.body);
    const lead = await createLead(db, input, { timeZone: config.DEFAULT_TIMEZONE });
    return reply.code(201).send(lead);
  });

  // JSON escaping can roughly double the size of CSV text, so the body limit leaves room for it.
  app.post('/api/leads/import', { bodyLimit: maxImportBytes * 2 + 1024 }, (request) => {
    const { csv, dryRun } = importBodySchema.parse(request.body);
    return importLeads(db, csv, {
      defaultCountry: config.DEFAULT_PHONE_COUNTRY,
      defaultTimeZone: config.DEFAULT_TIMEZONE,
      dryRun,
    });
  });

  app.get('/api/leads/:id', (request) => getLead(db, parseId(request.params, 'Lead')));

  app.patch('/api/leads/:id', (request) =>
    updateLead(db, parseId(request.params, 'Lead'), updateSchema.parse(request.body)),
  );
}
