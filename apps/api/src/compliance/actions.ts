import { isFinishedLeadStatus } from '@followtide/shared';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { activities, leads } from '../db/schema.ts';
import { stopEnrollments } from '../enrollments/service.ts';

type Lead = typeof leads.$inferSelect;

/** Records an SMS opt-out and stops the lead's sequences. Safe to call more than once. */
export async function optOutOfSms(tx: Transaction, leadId: string, source: string, now: Date) {
  const changed = await tx
    .update(leads)
    .set({ smsOptedOutAt: now })
    .where(and(eq(leads.id, leadId), isNull(leads.smsOptedOutAt)))
    .returning({ id: leads.id });
  if (changed.length > 0) {
    await tx.insert(activities).values({ leadId, type: 'sms_opted_out', detail: { source } });
  }
  await stopEnrollments(tx, { leadId }, 'sms_opted_out');
}

export async function optInToSms(tx: Transaction, leadId: string, source: string) {
  const changed = await tx
    .update(leads)
    .set({ smsOptedOutAt: null })
    .where(and(eq(leads.id, leadId), isNotNull(leads.smsOptedOutAt)))
    .returning({ id: leads.id });
  if (changed.length > 0) {
    await tx.insert(activities).values({ leadId, type: 'sms_opted_in', detail: { source } });
  }
}

/** Records an email unsubscribe and stops the lead's sequences. Safe to call more than once. */
export async function unsubscribeFromEmail(
  tx: Transaction,
  leadId: string,
  source: string,
  now: Date,
) {
  const changed = await tx
    .update(leads)
    .set({ emailUnsubscribedAt: now })
    .where(and(eq(leads.id, leadId), isNull(leads.emailUnsubscribedAt)))
    .returning({ id: leads.id });
  if (changed.length > 0) {
    await tx.insert(activities).values({ leadId, type: 'email_unsubscribed', detail: { source } });
  }
  await stopEnrollments(tx, { leadId }, 'email_unsubscribed');
}

/** A reply means a person is engaged: stop automation and let a human take over. */
export async function recordReply(tx: Transaction, lead: Lead, channel: 'sms', body: string) {
  await tx.insert(activities).values({
    leadId: lead.id,
    type: 'replied',
    detail: { channel, body: body.slice(0, 1_000) },
  });
  if (!isFinishedLeadStatus(lead.status)) {
    await tx.update(leads).set({ status: 'replied' }).where(eq(leads.id, lead.id));
    await tx.insert(activities).values({
      leadId: lead.id,
      type: 'status_changed',
      detail: { from: lead.status, to: 'replied' },
    });
  }
  await stopEnrollments(tx, { leadId: lead.id }, 'replied');
}
