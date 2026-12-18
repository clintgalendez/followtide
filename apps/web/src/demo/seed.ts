import {
  demoLeads,
  demoOutcomes,
  demoSequences,
  type Lead,
  type Sequence,
  unreachableReason,
} from '@followtide/shared';
import { getResponse, type RequestHandler } from 'msw';
import { addActivity, type MockStore, stopEnrollments } from '../mocks/store.ts';

/** Sends a request straight to the handlers, so demo data passes the same validation as the API. */
async function call<T>(handlers: RequestHandler[], method: string, path: string, body: unknown) {
  const request = new Request(new URL(path, location.origin), {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const response = await getResponse(handlers, request);
  if (!response?.ok) {
    throw new Error(`Demo data: ${method} ${path} returned ${String(response?.status)}`);
  }
  return (await response.json()) as T;
}

/**
 * Stands in for the worker process: marks queued messages as sent, or skipped when the lead
 * cannot be reached, and records what the API would. Nothing leaves the browser.
 */
export function deliverQueued(store: MockStore) {
  const now = new Date().toISOString();
  for (const message of store.messages) {
    if (message.status !== 'queued') continue;
    const lead = store.leads.find((candidate) => candidate.id === message.leadId);
    if (!lead) continue;
    const reason = unreachableReason(lead, message.channel);
    if (reason) {
      Object.assign(message, { status: 'skipped', error: reason, nextAttemptAt: null });
      addActivity(store, lead.id, 'step_skipped', { channel: message.channel, reason });
      continue;
    }
    Object.assign(message, { status: 'sent', attempts: 1, sentAt: now, nextAttemptAt: null });
    addActivity(store, lead.id, 'message_sent', { channel: message.channel });
    if (lead.status === 'new') {
      lead.status = 'contacted';
      addActivity(store, lead.id, 'status_changed', { from: 'new', to: 'contacted' });
    }
  }
}

/** Fills an empty store with the same story as the local stack's demo data. */
export async function seedDemo(store: MockStore, handlers: RequestHandler[]) {
  const ids = new Map<string, string>();
  for (const demo of demoLeads) {
    const lead = await call<Lead>(handlers, 'POST', '/api/leads', demo);
    ids.set(demo.firstName, lead.id);
  }
  const id = (firstName: string) => ids.get(firstName) ?? '';

  for (const { enrolTag, sequence } of demoSequences) {
    const created = await call<Sequence>(handlers, 'POST', '/api/sequences', sequence);
    const tagged = demoLeads.filter((lead) => lead.tags.includes(enrolTag));
    await call(handlers, 'POST', `/api/sequences/${created.id}/enrollments`, {
      leadIds: tagged.map((lead) => id(lead.firstName)),
    });
  }
  deliverQueued(store);

  for (const { firstName, outcome } of demoOutcomes) {
    const lead = store.leads.find((candidate) => candidate.id === id(firstName));
    if (!lead) continue;
    if (outcome === 'email_unsubscribed' || outcome === 'sms_opted_out') {
      // The API records these from email links and Twilio webhooks, which have no /api route.
      const now = new Date().toISOString();
      if (outcome === 'email_unsubscribed') lead.emailUnsubscribedAt = now;
      else lead.smsOptedOutAt = now;
      addActivity(store, lead.id, outcome);
      stopEnrollments(store, (enrollment) => enrollment.leadId === lead.id, outcome);
    } else {
      await call(handlers, 'PATCH', `/api/leads/${lead.id}`, { status: outcome });
    }
  }
}
