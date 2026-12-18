import type { Channel } from './sequences.ts';

/** The contact details and consent that decide whether a lead can be messaged on a channel. */
export interface LeadContact {
  email: string | null;
  phone: string | null;
  emailUnsubscribedAt: Date | string | null;
  smsOptedOutAt: Date | string | null;
}

/** Why a lead cannot receive messages on a channel right now, or undefined if they can. */
export function unreachableReason(lead: LeadContact, channel: Channel): string | undefined {
  if (channel === 'email') {
    if (!lead.email) return 'No email address';
    if (lead.emailUnsubscribedAt) return 'Unsubscribed from email';
  } else {
    if (!lead.phone) return 'No phone number';
    if (lead.smsOptedOutAt) return 'Opted out of SMS';
  }
  return undefined;
}
