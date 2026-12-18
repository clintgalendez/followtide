import type { FastifyInstance } from 'fastify';
import type { Lead } from '@followtide/shared';

let counter = 0;

/** Creates a lead through the API with unique synthetic contact details. */
export async function createLeadViaApi(
  app: FastifyInstance,
  overrides: Record<string, unknown> = {},
) {
  counter += 1;
  const res = await app.inject({
    method: 'POST',
    url: '/api/leads',
    payload: { firstName: `Test${counter}`, email: `lead${counter}@example.com`, ...overrides },
  });
  if (res.statusCode !== 201) throw new Error(`createLeadViaApi failed: ${res.body}`);
  return res.json<Lead>();
}
