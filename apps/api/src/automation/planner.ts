import { isFinishedLeadStatus } from '@followtide/shared';
import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  activities,
  enrollments,
  leads,
  messages,
  sequenceSteps,
  sequences,
} from '../db/schema.ts';
import { addMinutes, sendWindowOf, stopEnrollments } from '../enrollments/service.ts';
import type { MessageLinks } from '../compliance/unsubscribe-token.ts';
import { composeMessage } from './compose.ts';
import { addressFor, unreachableReason } from './consent.ts';
import { nextSendTime } from './send-window.ts';

export type PlanResult = Record<'queued' | 'skipped' | 'completed' | 'stopped', number>;

/**
 * Turns due enrolment steps into queued messages and schedules each enrolment's next step.
 *
 * Due enrolments are claimed with `FOR UPDATE SKIP LOCKED`, so several planners can run at once
 * without claiming the same enrolment. The unique (enrolment, step) index makes planning
 * idempotent even if an enrolment's position is ever replayed.
 */
export async function planDueSteps(
  db: Database,
  now: Date,
  links: MessageLinks,
  batchSize = 100,
): Promise<PlanResult> {
  return db.transaction(async (tx) => {
    const result: PlanResult = { queued: 0, skipped: 0, completed: 0, stopped: 0 };
    const due = await tx
      .select({ enrollment: enrollments, lead: leads, sequence: sequences })
      .from(enrollments)
      .innerJoin(leads, eq(leads.id, enrollments.leadId))
      .innerJoin(sequences, eq(sequences.id, enrollments.sequenceId))
      .where(and(eq(enrollments.status, 'active'), lte(enrollments.nextRunAt, now)))
      .orderBy(asc(enrollments.nextRunAt))
      .limit(batchSize)
      .for('update', { of: enrollments, skipLocked: true });
    if (due.length === 0) return result;

    const steps = await tx
      .select()
      .from(sequenceSteps)
      .where(inArray(sequenceSteps.sequenceId, [...new Set(due.map((d) => d.sequence.id))]))
      .orderBy(asc(sequenceSteps.position));

    for (const { enrollment, lead, sequence } of due) {
      // Normally stopped when the status changes; this guards against any path that missed it.
      if (isFinishedLeadStatus(lead.status)) {
        result.stopped += await stopEnrollments(tx, { enrollmentId: enrollment.id }, lead.status);
        continue;
      }

      const sequenceStepList = steps.filter((s) => s.sequenceId === sequence.id);
      const step = sequenceStepList[enrollment.nextStep];
      if (step) {
        const reason = unreachableReason(lead, step.channel);
        const inserted = await tx
          .insert(messages)
          .values({
            leadId: lead.id,
            enrollmentId: enrollment.id,
            stepId: step.id,
            channel: step.channel,
            toAddress: reason ? null : addressFor(lead, step.channel),
            ...composeMessage(step, lead, links),
            status: reason ? 'skipped' : 'queued',
            error: reason ?? null,
            nextAttemptAt: reason ? null : now,
          })
          .onConflictDoNothing()
          .returning({ id: messages.id });
        if (inserted.length > 0 && reason) {
          result.skipped += 1;
          await tx.insert(activities).values({
            leadId: lead.id,
            type: 'step_skipped',
            detail: {
              enrollmentId: enrollment.id,
              position: step.position,
              channel: step.channel,
              reason,
            },
          });
        } else if (inserted.length > 0) {
          result.queued += 1;
        }
      }

      const following = sequenceStepList[enrollment.nextStep + 1];
      if (following) {
        // Delays count from when this step was planned, so a backlog never sends steps back to back.
        const earliest = addMinutes(now, following.delayMinutes);
        await tx
          .update(enrollments)
          .set({
            nextStep: enrollment.nextStep + 1,
            nextRunAt: nextSendTime(earliest, lead.timeZone, sendWindowOf(sequence)),
          })
          .where(eq(enrollments.id, enrollment.id));
      } else {
        await tx
          .update(enrollments)
          .set({ status: 'completed', nextStep: enrollment.nextStep + 1, nextRunAt: null })
          .where(eq(enrollments.id, enrollment.id));
        await tx.insert(activities).values({
          leadId: lead.id,
          type: 'enrollment_completed',
          detail: { enrollmentId: enrollment.id, sequenceId: sequence.id },
        });
        result.completed += 1;
      }
    }
    return result;
  });
}
