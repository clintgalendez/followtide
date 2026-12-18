import type { Activity, Channel, LeadStatus } from '@followtide/shared';

export const statusLabels: Record<LeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  replied: 'Replied',
  meeting_booked: 'Meeting booked',
  disqualified: 'Disqualified',
};

export const channelLabels: Record<Channel, string> = { email: 'Email', sms: 'SMS' };

const stopReasons: Record<string, string> = {
  manual: 'stopped by a user',
  sequence_archived: 'the sequence was archived',
  email_unsubscribed: 'the lead unsubscribed from email',
  sms_opted_out: 'the lead opted out of SMS',
  replied: 'the lead replied',
  meeting_booked: 'a meeting was booked',
  disqualified: 'the lead was disqualified',
};

export const stopReasonLabel = (reason: string | null) =>
  reason ? (stopReasons[reason] ?? reason.replaceAll('_', ' ')) : 'stopped';

export function fullName(lead: { firstName: string; lastName: string | null }) {
  return lead.lastName ? `${lead.firstName} ${lead.lastName}` : lead.firstName;
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDate = (iso: string) => date.format(new Date(iso));

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const channel = (value: unknown) =>
  value === 'email' || value === 'sms' ? channelLabels[value] : 'Message';
const status = (value: unknown) =>
  typeof value === 'string' && value in statusLabels
    ? statusLabels[value as LeadStatus]
    : text(value);

/** One readable line for a timeline entry. */
export function describeActivity({ type, detail }: Activity): string {
  switch (type) {
    case 'lead_created':
      return 'Lead added';
    case 'lead_imported':
      return 'Lead imported from CSV';
    case 'lead_updated': {
      const fields = Array.isArray(detail.fields) ? detail.fields.join(', ') : '';
      return detail.source === 'import'
        ? `Updated by an import: ${fields}`
        : `Details updated: ${fields}`;
    }
    case 'status_changed':
      return `Status changed from ${status(detail.from)} to ${status(detail.to)}`;
    case 'enrolled':
      return `Enrolled in “${text(detail.sequenceName)}”`;
    case 'step_skipped':
      return `${channel(detail.channel)} step skipped: ${text(detail.reason)}`;
    case 'enrollment_completed':
      return 'Finished a sequence';
    case 'enrollment_stopped':
      return `Sequence stopped because ${stopReasonLabel(text(detail.reason))}`;
    case 'message_sent':
      return `${channel(detail.channel)} sent`;
    case 'message_failed':
      return `${channel(detail.channel)} failed: ${text(detail.error)}`;
    case 'sms_opted_out':
      return 'Opted out of SMS';
    case 'sms_opted_in':
      return 'Opted back in to SMS';
    case 'email_unsubscribed':
      return 'Unsubscribed from email';
    case 'replied':
      return `Replied by ${channel(detail.channel)}: “${text(detail.body)}”`;
    case 'meeting_booked':
      return `Meeting booked: ${text(detail.topic)} on ${formatDateTime(text(detail.startTime))}`;
  }
}
