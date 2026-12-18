import {
  type Enrollment,
  type EnrollmentResult,
  type EnrollmentStatus,
  type FinishedLeadStatus,
  isFinishedLeadStatus,
} from '@followtide/shared';
import { and, asc, count, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { unreachableReason } from '../automation/consent.ts';
import { nextSendTime } from '../automation/send-window.ts';
import type { Database, Executor } from '../db/client.ts';
import {
  activities,
  enrollments,
  leads,
  messages,
  sequenceSteps,
  sequences,
} from '../db/schema.ts';
import { AppError, notFound } from '../http/errors.ts';

export type StopReason =
  FinishedLeadStatus | 'manual' | 'sequence_archived' | 'email_unsubscribed' | 'sms_opted_out';

export const addMinutes = (date: Date, minutes: number) =>
  new Date(date.getTime() + minutes * 60_000);

export const sendWindowOf = (sequence: typeof sequences.$inferSelect) => ({
  days: sequence.sendDays,
  startMinute: sequence.sendStartMinute,
  endMinute: sequence.sendEndMinute,
});

/**
 * Stops active enrolments in scope, cancels their queued messages and records why. Messages
 * already handed to a provider cannot be recalled and are left as they are.
 */
export async function stopEnrollments(
  tx: Executor,
  scope: { enrollmentId: string } | { leadId: string } | { sequenceId: string },
  reason: StopReason,
): Promise<number> {
  const inScope: SQL =
    'enrollmentId' in scope
      ? eq(enrollments.id, scope.enrollmentId)
      : 'leadId' in scope
        ? eq(enrollments.leadId, scope.leadId)
        : eq(enrollments.sequenceId, scope.sequenceId);
  const stopped = await tx
    .update(enrollments)
    .set({ status: 'stopped', stopReason: reason, nextRunAt: null })
    .where(and(eq(enrollments.status, 'active'), inScope))
    .returning({
      id: enrollments.id,
      leadId: enrollments.leadId,
      sequenceId: enrollments.sequenceId,
    });
  if (stopped.length === 0) return 0;

  await tx
    .update(messages)
    .set({ status: 'cancelled', error: `Enrolment stopped: ${reason}`, nextAttemptAt: null })
    .where(
      and(
        inArray(
          messages.enrollmentId,
          stopped.map((e) => e.id),
        ),
        eq(messages.status, 'queued'),
      ),
    );
  await tx.insert(activities).values(
    stopped.map((e) => ({
      leadId: e.leadId,
      type: 'enrollment_stopped' as const,
      detail: { enrollmentId: e.id, sequenceId: e.sequenceId, reason },
    })),
  );
  return stopped.length;
}

export async function enrollLeads(
  db: Database,
  sequenceId: string,
  leadIds: string[],
  now: Date,
): Promise<EnrollmentResult> {
  return db.transaction(async (tx) => {
    const [sequence] = await tx
      .select()
      .from(sequences)
      .where(eq(sequences.id, sequenceId))
      .for('share');
    if (!sequence) throw notFound('Sequence');
    if (sequence.status !== 'active') {
      throw new AppError(409, 'sequence_archived', 'Archived sequences cannot take new enrolments');
    }
    const steps = await tx
      .select()
      .from(sequenceSteps)
      .where(eq(sequenceSteps.sequenceId, sequenceId))
      .orderBy(asc(sequenceSteps.position));
    const first = steps[0];
    if (!first) throw new Error(`Sequence ${sequenceId} has no steps`);
    const channelsUsed = [...new Set(steps.map((step) => step.channel))];

    const found = new Map(
      (await tx.select().from(leads).where(inArray(leads.id, leadIds))).map((l) => [l.id, l]),
    );
    const alreadyEnrolled = new Set(
      (
        await tx
          .select({ leadId: enrollments.leadId })
          .from(enrollments)
          .where(and(eq(enrollments.sequenceId, sequenceId), inArray(enrollments.leadId, leadIds)))
      ).map((row) => row.leadId),
    );

    const skipped: EnrollmentResult['skipped'] = [];
    const candidates: (typeof enrollments.$inferInsert)[] = [];
    for (const leadId of leadIds) {
      const lead = found.get(leadId);
      if (!lead) skipped.push({ leadId, reason: 'not_found' });
      else if (alreadyEnrolled.has(leadId)) skipped.push({ leadId, reason: 'already_enrolled' });
      else if (isFinishedLeadStatus(lead.status)) {
        skipped.push({ leadId, reason: 'lead_finished' });
      } else if (channelsUsed.every((channel) => unreachableReason(lead, channel))) {
        skipped.push({ leadId, reason: 'no_reachable_channel' });
      } else {
        candidates.push({
          sequenceId,
          leadId,
          nextRunAt: nextSendTime(
            addMinutes(now, first.delayMinutes),
            lead.timeZone,
            sendWindowOf(sequence),
          ),
        });
      }
    }
    if (candidates.length === 0) return { enrolled: 0, skipped };

    // A concurrent request may have enrolled some of these leads since the check above.
    const inserted = await tx
      .insert(enrollments)
      .values(candidates)
      .onConflictDoNothing()
      .returning({ id: enrollments.id, leadId: enrollments.leadId });
    const insertedLeads = new Set(inserted.map((e) => e.leadId));
    for (const candidate of candidates) {
      if (!insertedLeads.has(candidate.leadId)) {
        skipped.push({ leadId: candidate.leadId, reason: 'already_enrolled' });
      }
    }
    if (inserted.length > 0) {
      await tx.insert(activities).values(
        inserted.map((e) => ({
          leadId: e.leadId,
          type: 'enrolled' as const,
          detail: { enrollmentId: e.id, sequenceId, sequenceName: sequence.name },
        })),
      );
    }
    return { enrolled: inserted.length, skipped };
  });
}

async function enrollmentsWhere(db: Executor, where: SQL): Promise<Enrollment[]> {
  const rows = await db
    .select({ enrollment: enrollments, sequenceName: sequences.name })
    .from(enrollments)
    .innerJoin(sequences, eq(sequences.id, enrollments.sequenceId))
    .where(where)
    .orderBy(desc(enrollments.createdAt));
  return rows.map(({ enrollment: e, sequenceName }) => ({
    id: e.id,
    sequenceId: e.sequenceId,
    sequenceName,
    status: e.status,
    nextStep: e.nextStep,
    nextRunAt: e.nextRunAt?.toISOString() ?? null,
    stopReason: e.stopReason,
    createdAt: e.createdAt.toISOString(),
  }));
}

export const enrollmentsForLead = (db: Executor, leadId: string) =>
  enrollmentsWhere(db, eq(enrollments.leadId, leadId));

export async function stopEnrollment(db: Database, id: string): Promise<Enrollment> {
  await db.transaction((tx) => stopEnrollments(tx, { enrollmentId: id }, 'manual'));
  const [enrollment] = await enrollmentsWhere(db, eq(enrollments.id, id));
  if (!enrollment) throw notFound('Enrollment');
  return enrollment;
}

export async function enrollmentCounts(
  db: Executor,
  sequenceIds: string[],
): Promise<Map<string, Record<EnrollmentStatus, number>>> {
  const counts = new Map<string, Record<EnrollmentStatus, number>>(
    sequenceIds.map((id) => [id, { active: 0, completed: 0, stopped: 0 }]),
  );
  if (sequenceIds.length === 0) return counts;
  const rows = await db
    .select({ sequenceId: enrollments.sequenceId, status: enrollments.status, total: count() })
    .from(enrollments)
    .where(inArray(enrollments.sequenceId, sequenceIds))
    .groupBy(enrollments.sequenceId, enrollments.status);
  for (const row of rows) {
    const entry = counts.get(row.sequenceId);
    if (entry) entry[row.status] = row.total;
  }
  return counts;
}
