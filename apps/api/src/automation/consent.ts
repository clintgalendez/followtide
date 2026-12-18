import type { Channel } from '@followtide/shared';
import type { leads } from '../db/schema.ts';

type LeadContact = Pick<
  typeof leads.$inferSelect,
  'email' | 'phone' | 'emailUnsubscribedAt' | 'smsOptedOutAt'
>;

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

export function addressFor(lead: LeadContact, channel: Channel): string | null {
  return channel === 'email' ? lead.email : lead.phone;
}
