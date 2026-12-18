import { renderTemplate, templateValuesFor } from '@followtide/shared';
import type { leads, sequenceSteps } from '../db/schema.ts';

type Step = Pick<typeof sequenceSteps.$inferSelect, 'channel' | 'subject' | 'body'>;
type Lead = Pick<typeof leads.$inferSelect, 'firstName' | 'lastName' | 'company'>;

/** The final subject and body for one lead, exactly as they will be sent and stored. */
export function composeMessage(step: Step, lead: Lead): { subject: string | null; body: string } {
  const values = templateValuesFor(lead);
  return {
    subject: step.subject === null ? null : renderTemplate(step.subject, values),
    body: renderTemplate(step.body, values),
  };
}
