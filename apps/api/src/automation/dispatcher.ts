import { type Channel, channels, isFinishedLeadStatus } from '@followtide/shared';
import { and, asc, count, eq, gt, inArray, lt, lte, or, sql } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { Database } from '../db/client.ts';
import { activities, enrollments, leads, messages } from '../db/schema.ts';
import { stopEnrollments } from '../enrollments/service.ts';
import { DeliveryError } from '../providers/delivery.ts';
import type { Senders } from '../providers/index.ts';
import { retryDelayMs } from './backoff.ts';
import { unreachableReason } from './consent.ts';

type MessageRow = typeof messages.$inferSelect;
type Outcome = 'sent' | 'retrying' | 'failed' | 'cancelled';
export type DispatchResult = Record<Outcome, number>;

export interface DispatchOptions {
  senders: Senders;
  ratePerMinute: Record<Channel, number>;
  maxAttempts: number;
  log: Logger;
  random?: () => number;
}

/** Messages a channel may still send in the current minute, counting those in flight. */
async function remainingBudget(db: Database, channel: Channel, now: Date, rate: number) {
  const [row] = await db
    .select({ used: count() })
    .from(messages)
    .where(
      and(
        eq(messages.channel, channel),
        or(gt(messages.sentAt, new Date(now.getTime() - 60_000)), eq(messages.status, 'sending')),
      ),
    );
  return Math.max(0, rate - (row?.used ?? 0));
}

/** Atomically moves up to `limit` due messages to `sending`, skipping rows other workers hold. */
function claim(db: Database, channel: Channel, limit: number, now: Date) {
  const due = db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.status, 'queued'),
        eq(messages.channel, channel),
        lte(messages.nextAttemptAt, now),
      ),
    )
    .orderBy(asc(messages.nextAttemptAt))
    .limit(limit)
    .for('update', { skipLocked: true });
  return db
    .update(messages)
    .set({ status: 'sending', lockedAt: now, attempts: sql`${messages.attempts} + 1` })
    .where(inArray(messages.id, due))
    .returning();
}

async function deliver(
  db: Database,
  options: DispatchOptions,
  message: MessageRow,
  now: Date,
): Promise<Outcome> {
  const [row] = await db
    .select({ lead: leads, enrollmentStatus: enrollments.status })
    .from(messages)
    .innerJoin(leads, eq(leads.id, messages.leadId))
    .leftJoin(enrollments, eq(enrollments.id, messages.enrollmentId))
    .where(eq(messages.id, message.id));
  if (!row) throw new Error(`Message ${message.id} disappeared while sending`);
  const { lead } = row;

  // Consent and status can change between planning and sending, so check again at the last moment.
  const sequenceStopped =
    message.enrollmentId !== null &&
    (row.enrollmentStatus === 'stopped' || isFinishedLeadStatus(lead.status));
  const reason =
    unreachableReason(lead, message.channel) ?? (sequenceStopped ? 'Sequence stopped' : undefined);
  if (reason || !message.toAddress) {
    await db
      .update(messages)
      .set({ status: 'cancelled', error: reason ?? 'No address', lockedAt: null })
      .where(eq(messages.id, message.id));
    return 'cancelled';
  }

  try {
    const { providerMessageId } =
      message.channel === 'email'
        ? await options.senders.email.send({
            to: message.toAddress,
            subject: message.subject ?? '',
            text: message.body,
          })
        : await options.senders.sms.send({ to: message.toAddress, body: message.body });

    await db.transaction(async (tx) => {
      await tx
        .update(messages)
        .set({ status: 'sent', providerMessageId, sentAt: now, lockedAt: null, error: null })
        .where(eq(messages.id, message.id));
      await tx.insert(activities).values({
        leadId: lead.id,
        type: 'message_sent',
        detail: { messageId: message.id, channel: message.channel },
      });
      if (lead.status === 'new') {
        await tx.update(leads).set({ status: 'contacted' }).where(eq(leads.id, lead.id));
        await tx.insert(activities).values({
          leadId: lead.id,
          type: 'status_changed',
          detail: { from: 'new', to: 'contacted' },
        });
      }
    });
    return 'sent';
  } catch (error) {
    const failure =
      error instanceof DeliveryError
        ? error
        : new DeliveryError(`Outcome unknown: ${String(error)}`, {
            retryable: false,
            code: 'unexpected',
            cause: error,
          });
    options.log.warn(
      {
        messageId: message.id,
        channel: message.channel,
        code: failure.code,
        retryable: failure.retryable,
      },
      'send failed',
    );

    if (failure.retryable && message.attempts < options.maxAttempts) {
      const delay = retryDelayMs(message.attempts, options.random);
      await db
        .update(messages)
        .set({
          status: 'queued',
          nextAttemptAt: new Date(now.getTime() + delay),
          lockedAt: null,
          error: failure.message,
        })
        .where(eq(messages.id, message.id));
      return 'retrying';
    }

    await db.transaction(async (tx) => {
      await tx
        .update(messages)
        .set({ status: 'failed', lockedAt: null, error: failure.message })
        .where(eq(messages.id, message.id));
      await tx.insert(activities).values({
        leadId: lead.id,
        type: 'message_failed',
        detail: { messageId: message.id, channel: message.channel, error: failure.message },
      });
      // Twilio 21610: the recipient replied STOP to the carrier, so they have opted out.
      if (failure.code === 'twilio_21610') {
        await tx.update(leads).set({ smsOptedOutAt: now }).where(eq(leads.id, lead.id));
        await tx.insert(activities).values({
          leadId: lead.id,
          type: 'sms_opted_out',
          detail: { source: 'twilio_21610' },
        });
        await stopEnrollments(tx, { leadId: lead.id }, 'sms_opted_out');
      }
    });
    return 'failed';
  }
}

/** Sends due messages on every channel, within each channel's per-minute rate limit. */
export async function dispatchQueued(
  db: Database,
  options: DispatchOptions,
  now: Date,
): Promise<DispatchResult> {
  const result: DispatchResult = { sent: 0, retrying: 0, failed: 0, cancelled: 0 };
  for (const channel of channels) {
    const budget = await remainingBudget(db, channel, now, options.ratePerMinute[channel]);
    if (budget === 0) continue;
    for (const message of await claim(db, channel, budget, now)) {
      result[await deliver(db, options, message, now)] += 1;
    }
  }
  return result;
}

/**
 * Fails messages left in `sending` by a worker that stopped mid-send. Whether the provider
 * accepted them is unknown, so they are not retried: a missing follow-up is better than a duplicate.
 */
export async function failStuckMessages(db: Database, now: Date, leaseMs = 5 * 60_000) {
  return db.transaction(async (tx) => {
    const stuck = await tx
      .update(messages)
      .set({
        status: 'failed',
        lockedAt: null,
        error: 'Outcome unknown: the worker stopped while sending, so the message was not retried',
      })
      .where(
        and(
          eq(messages.status, 'sending'),
          lt(messages.lockedAt, new Date(now.getTime() - leaseMs)),
        ),
      )
      .returning({ id: messages.id, leadId: messages.leadId, channel: messages.channel });
    if (stuck.length > 0) {
      await tx.insert(activities).values(
        stuck.map((m) => ({
          leadId: m.leadId,
          type: 'message_failed' as const,
          detail: { messageId: m.id, channel: m.channel, error: 'Outcome unknown' },
        })),
      );
    }
    return stuck.length;
  });
}
