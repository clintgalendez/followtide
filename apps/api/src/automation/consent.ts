import type { Channel, LeadContact } from '@followtide/shared';

export function addressFor(lead: LeadContact, channel: Channel): string | null {
  return channel === 'email' ? lead.email : lead.phone;
}
