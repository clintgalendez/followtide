import { renderTemplate, smsOptOutFooter, templateValuesFor } from '@followtide/shared';
import type { MessageLinks } from '../compliance/unsubscribe-token.ts';
import type { leads, sequenceSteps } from '../db/schema.ts';

type Step = Pick<typeof sequenceSteps.$inferSelect, 'channel' | 'subject' | 'body'>;
type Lead = Pick<typeof leads.$inferSelect, 'id' | 'firstName' | 'lastName' | 'company'>;

/** Footer appended to every outreach email so recipients can always leave. */
export const emailFooter = (unsubscribeUrl: string) =>
  `\n\n--\nTo stop receiving these emails, unsubscribe here: ${unsubscribeUrl}`;

/**
 * The final subject and body for one lead, including the opt-out footer for the channel, exactly
 * as they will be sent and stored.
 */
export function composeMessage(
  step: Step,
  lead: Lead,
  links: MessageLinks,
): { subject: string | null; body: string } {
  const values = templateValuesFor(lead);
  const body = renderTemplate(step.body, values);
  if (step.channel === 'sms') return { subject: null, body: `${body} ${smsOptOutFooter}` };
  return {
    subject: renderTemplate(step.subject ?? '', values),
    body: body + emailFooter(links.unsubscribeUrl(lead.id)),
  };
}

/** RFC 2369 and RFC 8058 headers that let mail clients offer a one-click unsubscribe button. */
export function unsubscribeHeaders(unsubscribeUrl: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${unsubscribeUrl}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}
