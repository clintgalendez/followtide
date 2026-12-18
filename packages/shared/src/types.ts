import type { LeadStatus } from './leads.ts';
import type { Channel, SendWindow, SequenceStatus } from './sequences.ts';

/** JSON shapes returned by the API. Timestamps are ISO 8601 strings in UTC. */

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Lead {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  timeZone: string;
  status: LeadStatus;
  tags: string[];
  source: 'manual' | 'import';
  emailUnsubscribedAt: string | null;
  smsOptedOutAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const activityTypes = [
  'lead_created',
  'lead_imported',
  'lead_updated',
  'status_changed',
] as const;
export type ActivityType = (typeof activityTypes)[number];

export interface Activity {
  id: string;
  type: ActivityType;
  detail: Record<string, unknown>;
  occurredAt: string;
}

export interface LeadDetail extends Lead {
  activities: Activity[];
}

export interface ImportResult {
  dryRun: boolean;
  /** Data rows in the file, excluding the header. */
  totalRows: number;
  created: number;
  updated: number;
  unchanged: number;
  rejected: { line: number; errors: string[] }[];
  /** Header names that did not match a known field and were skipped. */
  ignoredColumns: string[];
}

export interface SequenceStep {
  id: string;
  /** Zero-based order within the sequence. */
  position: number;
  channel: Channel;
  /** Minutes after the previous step, or after enrolment for the first step. */
  delayMinutes: number;
  subject: string | null;
  body: string;
}

export interface Sequence {
  id: string;
  name: string;
  status: SequenceStatus;
  sendWindow: SendWindow;
  steps: SequenceStep[];
  createdAt: string;
  updatedAt: string;
}
