import { z } from 'zod';
import type { LeadStatus } from './leads.ts';
import { type Channel, channels } from './sequences.ts';
import { type EnrollmentStatus, type MessageStatus, messageStatuses } from './types.ts';

export const messageListQuerySchema = z.object({
  status: z.enum(messageStatuses).optional(),
  channel: z.enum(channels).optional(),
  leadId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type MessageListQuery = z.infer<typeof messageListQuerySchema>;

/** One row of the message log. */
export interface MessageListItem {
  id: string;
  leadId: string;
  leadName: string;
  /** Null for messages sent outside a sequence, such as meeting invites. */
  sequenceId: string | null;
  sequenceName: string | null;
  /** Zero-based step position, or null outside a sequence. */
  stepPosition: number | null;
  channel: Channel;
  toAddress: string | null;
  subject: string | null;
  body: string;
  status: MessageStatus;
  attempts: number;
  error: string | null;
  nextAttemptAt: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

/** Counts by status, for the overview page. */
export interface Stats {
  leads: Record<LeadStatus, number>;
  enrollments: Record<EnrollmentStatus, number>;
  messages: Record<MessageStatus, number>;
}
