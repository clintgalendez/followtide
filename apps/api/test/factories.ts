import type { FastifyInstance } from 'fastify';
import type { Lead, Sequence } from '@followtide/shared';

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

/** A valid three-step sequence payload: email now, SMS after two days, email after five. */
export function sequencePayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Welcome series',
    steps: [
      {
        channel: 'email',
        delayMinutes: 0,
        subject: 'Welcome, {{firstName}}',
        body: 'Hi {{firstName}},\n\nThanks for your interest, {{company|your team}}.',
      },
      { channel: 'sms', delayMinutes: 2 * 24 * 60, body: 'Hi {{firstName}}, any questions?' },
      {
        channel: 'email',
        delayMinutes: 3 * 24 * 60,
        subject: 'Checking in',
        body: 'Hi {{firstName}}, just following up.',
      },
    ],
    ...overrides,
  };
}

export async function createSequenceViaApi(
  app: FastifyInstance,
  overrides: Record<string, unknown> = {},
) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/sequences',
    payload: sequencePayload(overrides),
  });
  if (res.statusCode !== 201) throw new Error(`createSequenceViaApi failed: ${res.body}`);
  return res.json<Sequence>();
}
