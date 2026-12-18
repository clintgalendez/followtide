import { z } from 'zod';

export const meetingInputSchema = z.strictObject({
  topic: z.string().trim().min(1, 'Enter a topic').max(200),
  /** ISO 8601 with an offset, for example 2026-12-21T10:00:00+08:00. */
  startTime: z.iso.datetime({ offset: true, error: 'Enter a date and time' }),
  durationMinutes: z.number().int().min(15).max(480).default(30),
  sendInvite: z.boolean().default(true),
});
export type MeetingInput = z.input<typeof meetingInputSchema>;

/** What happened to the invite email when a meeting was booked. */
export const inviteOutcomes = ['queued', 'not_requested', 'no_email', 'unsubscribed'] as const;
export type InviteOutcome = (typeof inviteOutcomes)[number];

export interface BookedMeeting {
  provider: 'zoom' | 'fake';
  meetingId: string;
  joinUrl: string;
  topic: string;
  startTime: string;
  durationMinutes: number;
  invite: InviteOutcome;
}
