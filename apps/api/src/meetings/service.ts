import type { BookedMeeting, InviteOutcome, MeetingInput } from '@followtide/shared';
import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { emailFooter } from '../automation/compose.ts';
import type { MessageLinks } from '../compliance/unsubscribe-token.ts';
import { type Database, single } from '../db/client.ts';
import { activities, leads, messages } from '../db/schema.ts';
import { stopEnrollments } from '../enrollments/service.ts';
import { AppError, notFound } from '../http/errors.ts';
import type { CreatedMeeting, MeetingProvider } from '../providers/meetings.ts';

interface BookingContext {
  db: Database;
  meetings: MeetingProvider;
  links: MessageLinks;
  now: () => Date;
  log: FastifyBaseLogger;
}

type Lead = typeof leads.$inferSelect;

function inviteFor(lead: Lead, meeting: CreatedMeeting, input: Required<MeetingInput>) {
  const when = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: lead.timeZone,
    timeZoneName: 'short',
  }).format(new Date(input.startTime));
  return {
    subject: `Invitation: ${input.topic}`,
    body: [
      `Hi ${lead.firstName},`,
      '',
      'Here are the details for our call:',
      '',
      `Topic: ${input.topic}`,
      `When: ${when}`,
      `Duration: ${input.durationMinutes} minutes`,
      `Join: ${meeting.joinUrl}`,
      '',
      'Talk soon.',
    ].join('\n'),
  };
}

/**
 * Books a video call with a lead: creates the meeting with the provider first, then records it,
 * marks the lead as meeting_booked, stops their sequences and queues an invite email.
 */
export async function bookMeeting(
  { db, meetings, links, now, log }: BookingContext,
  leadId: string,
  input: Required<MeetingInput>,
): Promise<BookedMeeting> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId));
  if (!lead) throw notFound('Lead');
  const startTime = new Date(input.startTime);
  if (startTime <= now()) {
    const message = 'Choose a time in the future';
    throw new AppError(400, 'validation_failed', message, [{ path: 'startTime', message }]);
  }

  // The provider call happens outside the transaction: it can take seconds, and if it fails
  // nothing about the lead has changed.
  let meeting: CreatedMeeting;
  try {
    meeting = await meetings.createMeeting({
      topic: input.topic,
      startTime,
      durationMinutes: input.durationMinutes,
      timeZone: lead.timeZone,
    });
  } catch (error) {
    log.warn({ err: error }, 'meeting provider failed');
    throw new AppError(502, 'meeting_provider_failed', (error as Error).message);
  }

  return db.transaction(async (tx) => {
    const current = single(await tx.select().from(leads).where(eq(leads.id, leadId)).for('update'));
    const invite: InviteOutcome = !input.sendInvite
      ? 'not_requested'
      : !current.email
        ? 'no_email'
        : current.emailUnsubscribedAt
          ? 'unsubscribed'
          : 'queued';
    const booked: BookedMeeting = {
      ...meeting,
      topic: input.topic,
      startTime: startTime.toISOString(),
      durationMinutes: input.durationMinutes,
      invite,
    };

    await tx.insert(activities).values({ leadId, type: 'meeting_booked', detail: { ...booked } });
    if (current.status !== 'meeting_booked') {
      await tx.update(leads).set({ status: 'meeting_booked' }).where(eq(leads.id, leadId));
      await tx.insert(activities).values({
        leadId,
        type: 'status_changed',
        detail: { from: current.status, to: 'meeting_booked' },
      });
    }
    await stopEnrollments(tx, { leadId }, 'meeting_booked');

    if (invite === 'queued' && current.email) {
      const { subject, body } = inviteFor(current, meeting, input);
      await tx.insert(messages).values({
        leadId,
        channel: 'email',
        toAddress: current.email,
        subject,
        body: body + emailFooter(links.unsubscribeUrl(leadId)),
        status: 'queued',
        nextAttemptAt: now(),
      });
    }
    return booked;
  });
}
