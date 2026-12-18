import {
  enrollmentStatuses,
  leadStatuses,
  type MessageListItem,
  type MessageListQuery,
  messageStatuses,
  type Page,
  type Stats,
} from '@followtide/shared';
import { and, count, desc, eq, getTableColumns, type SQL, sql } from 'drizzle-orm';
import { type Executor, single } from '../db/client.ts';
import { enrollments, leads, messages, sequenceSteps, sequences } from '../db/schema.ts';

const iso = (date: Date | null) => date?.toISOString() ?? null;

export async function listMessages(
  db: Executor,
  query: MessageListQuery,
): Promise<Page<MessageListItem>> {
  const conditions: SQL[] = [];
  if (query.status) conditions.push(eq(messages.status, query.status));
  if (query.channel) conditions.push(eq(messages.channel, query.channel));
  if (query.leadId) conditions.push(eq(messages.leadId, query.leadId));
  const where = and(...conditions);
  const [rows, totals] = await Promise.all([
    db
      .select({
        ...getTableColumns(messages),
        leadName: sql<string>`${leads.firstName} || coalesce(' ' || ${leads.lastName}, '')`,
        sequenceId: sequences.id,
        sequenceName: sequences.name,
        stepPosition: sequenceSteps.position,
      })
      .from(messages)
      .innerJoin(leads, eq(leads.id, messages.leadId))
      .leftJoin(enrollments, eq(enrollments.id, messages.enrollmentId))
      .leftJoin(sequences, eq(sequences.id, enrollments.sequenceId))
      .leftJoin(sequenceSteps, eq(sequenceSteps.id, messages.stepId))
      .where(where)
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ total: count() }).from(messages).where(where),
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      leadId: row.leadId,
      leadName: row.leadName,
      sequenceId: row.sequenceId,
      sequenceName: row.sequenceName,
      stepPosition: row.stepPosition,
      channel: row.channel,
      toAddress: row.toAddress,
      subject: row.subject,
      body: row.body,
      status: row.status,
      attempts: row.attempts,
      error: row.error,
      nextAttemptAt: iso(row.nextAttemptAt),
      sentAt: iso(row.sentAt),
      deliveredAt: iso(row.deliveredAt),
      createdAt: row.createdAt.toISOString(),
    })),
    total: single(totals).total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** Zero-filled counts so every status is present even when nothing has it yet. */
function tally<K extends string>(keys: readonly K[], rows: { key: K; total: number }[]) {
  const counts = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  for (const { key, total } of rows) counts[key] = total;
  return counts;
}

export async function getStats(db: Executor): Promise<Stats> {
  const [leadRows, enrollmentRows, messageRows] = await Promise.all([
    db.select({ key: leads.status, total: count() }).from(leads).groupBy(leads.status),
    db
      .select({ key: enrollments.status, total: count() })
      .from(enrollments)
      .groupBy(enrollments.status),
    db.select({ key: messages.status, total: count() }).from(messages).groupBy(messages.status),
  ]);
  return {
    leads: tally(leadStatuses, leadRows),
    enrollments: tally(enrollmentStatuses, enrollmentRows),
    messages: tally(messageStatuses, messageRows),
  };
}
