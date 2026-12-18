import type { Sequence, SequenceInput, SequenceStatus, SequenceUpdate } from '@followtide/shared';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { type Executor, single } from '../db/client.ts';
import { sequenceSteps, sequences } from '../db/schema.ts';
import { enrollmentCounts, stopEnrollments } from '../enrollments/service.ts';
import { notFound } from '../http/errors.ts';

type SequenceRow = typeof sequences.$inferSelect;
type StepRow = typeof sequenceSteps.$inferSelect;

const noEnrollments = { active: 0, completed: 0, stopped: 0 };

function toSequence(
  row: SequenceRow,
  steps: StepRow[],
  counts: Sequence['enrollmentCounts'] = noEnrollments,
): Sequence {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    sendWindow: {
      days: row.sendDays,
      startMinute: row.sendStartMinute,
      endMinute: row.sendEndMinute,
    },
    steps: steps
      .filter((step) => step.sequenceId === row.id)
      .sort((a, b) => a.position - b.position)
      .map((step) => ({
        id: step.id,
        position: step.position,
        channel: step.channel,
        delayMinutes: step.delayMinutes,
        subject: step.subject,
        body: step.body,
      })),
    enrollmentCounts: counts,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createSequence(db: Executor, input: SequenceInput): Promise<Sequence> {
  return db.transaction(async (tx) => {
    const row = single(
      await tx
        .insert(sequences)
        .values({
          name: input.name,
          sendDays: input.sendWindow.days,
          sendStartMinute: input.sendWindow.startMinute,
          sendEndMinute: input.sendWindow.endMinute,
        })
        .returning(),
    );
    const steps = await tx
      .insert(sequenceSteps)
      .values(
        input.steps.map((step, position) => ({
          sequenceId: row.id,
          position,
          channel: step.channel,
          delayMinutes: step.delayMinutes,
          subject: step.channel === 'email' ? step.subject : null,
          body: step.body,
        })),
      )
      .returning();
    return toSequence(row, steps);
  });
}

export async function listSequences(
  db: Executor,
  filter: { status?: SequenceStatus | undefined },
): Promise<Sequence[]> {
  const rows = await db
    .select()
    .from(sequences)
    .where(filter.status ? eq(sequences.status, filter.status) : undefined)
    .orderBy(desc(sequences.createdAt));
  if (rows.length === 0) return [];
  const steps = await db
    .select()
    .from(sequenceSteps)
    .where(
      inArray(
        sequenceSteps.sequenceId,
        rows.map((row) => row.id),
      ),
    );
  return rows.map((row) => toSequence(row, steps));
}

export async function getSequence(db: Executor, id: string): Promise<Sequence> {
  const [row] = await db.select().from(sequences).where(eq(sequences.id, id));
  if (!row) throw notFound('Sequence');
  const steps = await db
    .select()
    .from(sequenceSteps)
    .where(eq(sequenceSteps.sequenceId, id))
    .orderBy(asc(sequenceSteps.position));
  const counts = await enrollmentCounts(db, [id]);
  return toSequence(row, steps, counts.get(id));
}

export async function updateSequence(
  db: Executor,
  id: string,
  patch: SequenceUpdate,
): Promise<Sequence> {
  if (patch.name !== undefined || patch.status !== undefined) {
    await db.transaction(async (tx) => {
      const updated = await tx.update(sequences).set(patch).where(eq(sequences.id, id)).returning();
      if (updated.length === 0) throw notFound('Sequence');
      if (patch.status === 'archived') {
        await stopEnrollments(tx, { sequenceId: id }, 'sequence_archived');
      }
    });
  }
  return getSequence(db, id);
}
