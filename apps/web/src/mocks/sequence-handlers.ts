import {
  type EnrollmentResult,
  type EnrollmentSkipReason,
  enrollmentInputSchema,
  enrollmentStatuses,
  isFinishedLeadStatus,
  type Lead,
  leadStatuses,
  messageListQuerySchema,
  messageStatuses,
  renderTemplate,
  type Sequence,
  sequenceInputSchema,
  sequenceListQuerySchema,
  sequenceUpdateSchema,
  smsOptOutFooter,
  type Stats,
  templateValuesFor,
} from '@followtide/shared';
import { http, HttpResponse } from 'msw';
import { error, invalid } from './responses.ts';
import { addActivity, type MockStore, mockId, type StoredSequence } from './store.ts';

const withCounts = (store: MockStore, sequence: StoredSequence): Sequence => {
  const counts = { active: 0, completed: 0, stopped: 0 };
  for (const e of store.enrollments) if (e.sequenceId === sequence.id) counts[e.status] += 1;
  return { ...sequence, enrollmentCounts: counts };
};

function canReach(lead: Lead, sequence: StoredSequence) {
  return sequence.steps.some((step) =>
    step.channel === 'email'
      ? lead.email !== null && lead.emailUnsubscribedAt === null
      : lead.phone !== null && lead.smsOptedOutAt === null,
  );
}

/** Queues the first step's message the way the API's planner would, footer included. */
function queueFirstStep(store: MockStore, lead: Lead, sequence: StoredSequence) {
  const step = sequence.steps[0];
  if (!step) return;
  const values = templateValuesFor(lead);
  const body = renderTemplate(step.body, values);
  const now = new Date().toISOString();
  store.messages.unshift({
    id: mockId(),
    leadId: lead.id,
    leadName: lead.lastName ? `${lead.firstName} ${lead.lastName}` : lead.firstName,
    sequenceId: sequence.id,
    sequenceName: sequence.name,
    stepPosition: 0,
    channel: step.channel,
    toAddress: step.channel === 'email' ? lead.email : lead.phone,
    subject: step.subject === null ? null : renderTemplate(step.subject, values),
    body:
      step.channel === 'sms'
        ? `${body} ${smsOptOutFooter}`
        : `${body}\n\n--\nTo stop receiving these emails, unsubscribe here: https://example.com/unsubscribe`,
    status: 'queued',
    attempts: 0,
    error: null,
    nextAttemptAt: now,
    sentAt: null,
    deliveredAt: null,
    createdAt: now,
  });
}

const tally = <K extends string>(keys: readonly K[], values: K[]) => {
  const counts = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  for (const value of values) counts[value] += 1;
  return counts;
};

/** Handlers that behave like the real API for sequences, enrolments, the message log and stats. */
export function sequenceHandlers(store: MockStore) {
  return [
    http.get('/api/sequences', ({ request }) => {
      const query = sequenceListQuerySchema.safeParse(
        Object.fromEntries(new URL(request.url).searchParams),
      );
      if (!query.success) return invalid(query.error);
      const { status } = query.data;
      return HttpResponse.json(
        store.sequences
          .filter((sequence) => !status || sequence.status === status)
          .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((sequence) => withCounts(store, sequence)),
      );
    }),

    http.get<{ id: string }>('/api/sequences/:id', ({ params }) => {
      const sequence = store.sequences.find((candidate) => candidate.id === params.id);
      if (!sequence) return error(404, 'not_found', 'Sequence not found');
      return HttpResponse.json(withCounts(store, sequence));
    }),

    http.post('/api/sequences', async ({ request }) => {
      const input = sequenceInputSchema.safeParse(await request.json());
      if (!input.success) return invalid(input.error);
      const now = new Date().toISOString();
      const sequence: StoredSequence = {
        id: mockId(),
        name: input.data.name,
        status: 'active',
        sendWindow: input.data.sendWindow,
        steps: input.data.steps.map((step, position) => ({
          id: mockId(),
          position,
          channel: step.channel,
          delayMinutes: step.delayMinutes,
          subject: step.channel === 'email' ? step.subject : null,
          body: step.body,
        })),
        createdAt: now,
        updatedAt: now,
      };
      store.sequences.push(sequence);
      return HttpResponse.json(withCounts(store, sequence), { status: 201 });
    }),

    http.patch<{ id: string }>('/api/sequences/:id', async ({ params, request }) => {
      const sequence = store.sequences.find((candidate) => candidate.id === params.id);
      if (!sequence) return error(404, 'not_found', 'Sequence not found');
      const patch = sequenceUpdateSchema.safeParse(await request.json());
      if (!patch.success) return invalid(patch.error);
      if (patch.data.status === 'archived' && sequence.status === 'active') {
        for (const enrollment of store.enrollments) {
          if (enrollment.sequenceId !== sequence.id || enrollment.status !== 'active') continue;
          Object.assign(enrollment, {
            status: 'stopped',
            stopReason: 'sequence_archived',
            nextRunAt: null,
          });
          addActivity(store, enrollment.leadId, 'enrollment_stopped', {
            sequenceName: sequence.name,
            reason: 'sequence_archived',
          });
        }
        for (const message of store.messages) {
          if (message.sequenceId === sequence.id && message.status === 'queued') {
            message.status = 'cancelled';
            message.error = 'Sequence stopped';
          }
        }
      }
      Object.assign(sequence, patch.data, { updatedAt: new Date().toISOString() });
      return HttpResponse.json(withCounts(store, sequence));
    }),

    http.post<{ id: string }>('/api/sequences/:id/enrollments', async ({ params, request }) => {
      const sequence = store.sequences.find((candidate) => candidate.id === params.id);
      if (!sequence) return error(404, 'not_found', 'Sequence not found');
      if (sequence.status === 'archived') {
        return error(409, 'sequence_archived', 'Archived sequences cannot take new enrolments');
      }
      const input = enrollmentInputSchema.safeParse(await request.json());
      if (!input.success) return invalid(input.error);
      const result: EnrollmentResult = { enrolled: 0, skipped: [] };
      for (const leadId of input.data.leadIds) {
        const lead = store.leads.find((candidate) => candidate.id === leadId);
        let reason: EnrollmentSkipReason | undefined;
        if (!lead) reason = 'not_found';
        else if (isFinishedLeadStatus(lead.status)) reason = 'lead_finished';
        else if (
          store.enrollments.some((e) => e.leadId === leadId && e.sequenceId === sequence.id)
        ) {
          reason = 'already_enrolled';
        } else if (!canReach(lead, sequence)) reason = 'no_reachable_channel';
        if (reason || !lead) {
          result.skipped.push({ leadId, reason: reason ?? 'not_found' });
          continue;
        }
        const enrollment = {
          id: mockId(),
          leadId,
          sequenceId: sequence.id,
          sequenceName: sequence.name,
          status: 'active' as const,
          nextStep: 1,
          nextRunAt:
            sequence.steps.length > 1 ? new Date(Date.now() + 86_400_000).toISOString() : null,
          stopReason: null,
          createdAt: new Date().toISOString(),
        };
        store.enrollments.push(enrollment);
        addActivity(store, leadId, 'enrolled', { sequenceName: sequence.name });
        queueFirstStep(store, lead, sequence);
        result.enrolled += 1;
      }
      return HttpResponse.json(result, { status: 201 });
    }),

    http.get('/api/messages', ({ request }) => {
      const query = messageListQuerySchema.safeParse(
        Object.fromEntries(new URL(request.url).searchParams),
      );
      if (!query.success) return invalid(query.error);
      const { status, channel, leadId, page, pageSize } = query.data;
      const matches = store.messages.filter(
        (message) =>
          (!status || message.status === status) &&
          (!channel || message.channel === channel) &&
          (!leadId || message.leadId === leadId),
      );
      return HttpResponse.json({
        items: matches.slice((page - 1) * pageSize, page * pageSize),
        total: matches.length,
        page,
        pageSize,
      });
    }),

    http.get('/api/stats', () =>
      HttpResponse.json({
        leads: tally(
          leadStatuses,
          store.leads.map((lead) => lead.status),
        ),
        enrollments: tally(
          enrollmentStatuses,
          store.enrollments.map((e) => e.status),
        ),
        messages: tally(
          messageStatuses,
          store.messages.map((message) => message.status),
        ),
      } satisfies Stats),
    ),
  ];
}
