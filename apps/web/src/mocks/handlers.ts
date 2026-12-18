import {
  type ImportResult,
  isFinishedLeadStatus,
  type Lead,
  type LeadDetail,
  leadInputSchema,
  leadListQuerySchema,
  leadUpdateSchema,
  type Page,
  parseLeadCsv,
} from '@followtide/shared';
import { http, HttpResponse } from 'msw';
import { z } from 'zod';
import { error, invalid } from './responses.ts';
import { addActivity, buildLead, type MockStore, stopEnrollments } from './store.ts';

const defaultCountry = 'PH';

function duplicateOf(
  store: MockStore,
  lead: { email?: string | null; phone?: string | null },
  except?: string,
) {
  for (const other of store.leads) {
    if (other.id === except) continue;
    if (lead.email && other.email === lead.email) {
      return error(409, 'duplicate_lead', 'A lead with this email address already exists', [
        { path: 'email', message: 'A lead with this email address already exists' },
      ]);
    }
    if (lead.phone && other.phone === lead.phone) {
      return error(409, 'duplicate_lead', 'A lead with this phone number already exists', [
        { path: 'phone', message: 'A lead with this phone number already exists' },
      ]);
    }
  }
  return undefined;
}

const detailOf = (store: MockStore, lead: Lead): LeadDetail => ({
  ...lead,
  enrollments: store.enrollments
    .filter((enrollment) => enrollment.leadId === lead.id)
    .map(
      ({ id, sequenceId, sequenceName, status, nextStep, nextRunAt, stopReason, createdAt }) => ({
        id,
        sequenceId,
        sequenceName,
        status,
        nextStep,
        nextRunAt,
        stopReason,
        createdAt,
      }),
    ),
  activities: store.activities
    .filter((activity) => activity.leadId === lead.id)
    .map(({ id, type, detail, occurredAt }) => ({ id, type, detail, occurredAt })),
});

/**
 * Handlers that behave like the real API for leads, validating with the same shared schemas.
 * shortcut: imports only create new leads and report matches as unchanged; the real API also
 * fills in missing details. Good enough for tests and the demo; mirror the API if that changes.
 */
export function leadHandlers(store: MockStore) {
  return [
    http.get('/api/leads', ({ request }) => {
      const query = leadListQuerySchema.safeParse(
        Object.fromEntries(new URL(request.url).searchParams),
      );
      if (!query.success) return invalid(query.error);
      const { q, status, tag, page, pageSize } = query.data;
      const needle = q?.toLowerCase();
      const matches = store.leads
        .filter((lead) => !status || lead.status === status)
        .filter((lead) => !tag || lead.tags.includes(tag))
        .filter(
          (lead) =>
            !needle ||
            [`${lead.firstName} ${lead.lastName ?? ''}`, lead.email, lead.company, lead.phone].some(
              (value) => value?.toLowerCase().includes(needle),
            ),
        )
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
      return HttpResponse.json({
        items: matches.slice((page - 1) * pageSize, page * pageSize),
        total: matches.length,
        page,
        pageSize,
      } satisfies Page<Lead>);
    }),

    http.get<{ id: string }>('/api/leads/:id', ({ params }) => {
      const lead = store.leads.find((candidate) => candidate.id === params.id);
      if (!lead) return error(404, 'not_found', 'Lead not found');
      return HttpResponse.json(detailOf(store, lead) satisfies LeadDetail);
    }),

    http.post('/api/leads', async ({ request }) => {
      const input = leadInputSchema(defaultCountry).safeParse(await request.json());
      if (!input.success) return invalid(input.error);
      const duplicate = duplicateOf(store, input.data);
      if (duplicate) return duplicate;
      const { timeZone, ...fields } = input.data;
      const lead = buildLead({
        ...fields,
        lastName: fields.lastName ?? null,
        email: fields.email ?? null,
        phone: fields.phone ?? null,
        company: fields.company ?? null,
        ...(timeZone && { timeZone }),
      });
      store.leads.push(lead);
      addActivity(store, lead.id, 'lead_created');
      return HttpResponse.json(lead, { status: 201 });
    }),

    http.patch<{ id: string }>('/api/leads/:id', async ({ params, request }) => {
      const lead = store.leads.find((candidate) => candidate.id === params.id);
      if (!lead) return error(404, 'not_found', 'Lead not found');
      const patch = leadUpdateSchema(defaultCountry).safeParse(await request.json());
      if (!patch.success) return invalid(patch.error);
      const duplicate = duplicateOf(store, patch.data, lead.id);
      if (duplicate) return duplicate;
      const { status, ...fields } = patch.data;
      if (status && status !== lead.status) {
        addActivity(store, lead.id, 'status_changed', { from: lead.status, to: status });
        lead.status = status;
        if (isFinishedLeadStatus(status)) {
          stopEnrollments(store, (enrollment) => enrollment.leadId === lead.id, status);
        }
      }
      Object.assign(lead, fields, { updatedAt: new Date().toISOString() });
      return HttpResponse.json(lead);
    }),

    http.post('/api/leads/import', async ({ request }) => {
      const body = z
        .object({ csv: z.string(), dryRun: z.boolean().default(false) })
        .safeParse(await request.json());
      if (!body.success) return invalid(body.error);
      const parsed = parseLeadCsv(body.data.csv, defaultCountry);
      if (!parsed.ok) return error(400, 'invalid_csv', parsed.error);
      const fresh = parsed.rows.filter(
        ({ lead }) =>
          !store.leads.some(
            (existing) =>
              (lead.email !== undefined && existing.email === lead.email) ||
              (lead.phone !== undefined && existing.phone === lead.phone),
          ),
      );
      if (!body.data.dryRun) {
        for (const { lead: input } of fresh) {
          const lead = buildLead({
            ...input,
            lastName: input.lastName ?? null,
            email: input.email ?? null,
            phone: input.phone ?? null,
            company: input.company ?? null,
            timeZone: input.timeZone ?? 'Asia/Manila',
            tags: input.tags ?? [],
            source: 'import',
          });
          store.leads.push(lead);
          addActivity(store, lead.id, 'lead_imported');
        }
      }
      return HttpResponse.json({
        dryRun: body.data.dryRun,
        totalRows: parsed.rows.length + parsed.rejected.length,
        created: fresh.length,
        updated: 0,
        unchanged: parsed.rows.length - fresh.length,
        rejected: parsed.rejected,
        ignoredColumns: parsed.ignoredColumns,
      } satisfies ImportResult);
    }),
  ];
}
