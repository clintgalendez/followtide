import {
  isFinishedLeadStatus,
  type Lead,
  type LeadDetail,
  type LeadInput,
  type LeadListQuery,
  type LeadUpdate,
  type Page,
} from '@followtide/shared';
import { and, arrayContains, count, desc, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { type Executor, single } from '../db/client.ts';
import { violatedUniqueConstraint } from '../db/errors.ts';
import { activities, leads } from '../db/schema.ts';
import { enrollmentsForLead, stopEnrollments } from '../enrollments/service.ts';
import { AppError, notFound } from '../http/errors.ts';

type LeadRow = typeof leads.$inferSelect;

export function toLead(row: LeadRow): Lead {
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    phone: row.phone,
    company: row.company,
    timeZone: row.timeZone,
    status: row.status,
    tags: row.tags,
    source: row.source,
    emailUnsubscribedAt: row.emailUnsubscribedAt?.toISOString() ?? null,
    smsOptedOutAt: row.smsOptedOutAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const duplicateMessages: Record<string, { field: string; message: string }> = {
  leads_email_key: { field: 'email', message: 'A lead with this email address already exists' },
  leads_phone_key: { field: 'phone', message: 'A lead with this phone number already exists' },
};

/** Maps a unique-constraint violation on leads to a 409, or returns the error unchanged. */
export function asDuplicateLeadError(error: unknown): unknown {
  const duplicate = duplicateMessages[violatedUniqueConstraint(error) ?? ''];
  if (!duplicate) return error;
  return new AppError(409, 'duplicate_lead', duplicate.message, [
    { path: duplicate.field, message: duplicate.message },
  ]);
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export async function listLeads(db: Executor, query: LeadListQuery): Promise<Page<Lead>> {
  const conditions: (SQL | undefined)[] = [];
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    conditions.push(
      or(
        ilike(sql`${leads.firstName} || ' ' || coalesce(${leads.lastName}, '')`, pattern),
        ilike(leads.email, pattern),
        ilike(leads.company, pattern),
        ilike(leads.phone, pattern),
      ),
    );
  }
  if (query.status) conditions.push(eq(leads.status, query.status));
  if (query.tag) conditions.push(arrayContains(leads.tags, [query.tag]));
  const where = and(...conditions);

  const [rows, totals] = await Promise.all([
    db
      .select()
      .from(leads)
      .where(where)
      .orderBy(desc(leads.createdAt), desc(leads.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ total: count() }).from(leads).where(where),
  ]);
  return {
    items: rows.map(toLead),
    total: single(totals).total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function createLead(
  db: Executor,
  input: LeadInput,
  defaults: { timeZone: string },
): Promise<Lead> {
  try {
    return await db.transaction(async (tx) => {
      const row = single(
        await tx
          .insert(leads)
          .values({ ...input, timeZone: input.timeZone ?? defaults.timeZone })
          .returning(),
      );
      await tx.insert(activities).values({ leadId: row.id, type: 'lead_created' });
      return toLead(row);
    });
  } catch (error) {
    throw asDuplicateLeadError(error);
  }
}

export async function getLead(db: Executor, id: string): Promise<LeadDetail> {
  const [row] = await db.select().from(leads).where(eq(leads.id, id));
  if (!row) throw notFound('Lead');
  const timeline = await db
    .select()
    .from(activities)
    .where(eq(activities.leadId, id))
    .orderBy(desc(activities.occurredAt), desc(activities.id))
    .limit(100);
  return {
    ...toLead(row),
    enrollments: await enrollmentsForLead(db, id),
    activities: timeline.map((a) => ({
      id: a.id,
      type: a.type,
      detail: a.detail,
      occurredAt: a.occurredAt.toISOString(),
    })),
  };
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export async function updateLead(db: Executor, id: string, patch: LeadUpdate): Promise<Lead> {
  try {
    return await db.transaction(async (tx) => {
      const [current] = await tx.select().from(leads).where(eq(leads.id, id)).for('update');
      if (!current) throw notFound('Lead');

      // Zod keeps keys whose value was blanked to undefined, so filter on the value, not the key.
      const changes = Object.fromEntries(
        (Object.entries(patch) as [keyof LeadUpdate, unknown][]).filter(
          ([key, value]) => value !== undefined && !sameValue(value, current[key]),
        ),
      ) as Partial<LeadUpdate>;
      if (Object.keys(changes).length === 0) return toLead(current);

      const email = changes.email === undefined ? current.email : changes.email;
      const phone = changes.phone === undefined ? current.phone : changes.phone;
      if (email === null && phone === null) {
        const message = 'A lead needs an email address or a phone number';
        throw new AppError(400, 'validation_failed', message, [{ path: 'email', message }]);
      }

      const row = single(await tx.update(leads).set(changes).where(eq(leads.id, id)).returning());

      const { status, ...fields } = changes;
      if (status !== undefined) {
        await tx.insert(activities).values({
          leadId: id,
          type: 'status_changed',
          detail: { from: current.status, to: status },
        });
        if (isFinishedLeadStatus(status)) await stopEnrollments(tx, { leadId: id }, status);
      }
      if (Object.keys(fields).length > 0) {
        await tx
          .insert(activities)
          .values({ leadId: id, type: 'lead_updated', detail: { fields: Object.keys(fields) } });
      }
      return toLead(row);
    });
  } catch (error) {
    throw asDuplicateLeadError(error);
  }
}
