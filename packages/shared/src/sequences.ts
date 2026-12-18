import { z } from 'zod';
import { templateProblems } from './templates.ts';

export const channels = ['email', 'sms'] as const;
export type Channel = (typeof channels)[number];

export const sequenceStatuses = ['active', 'archived'] as const;
export type SequenceStatus = (typeof sequenceStatuses)[number];

/** Appended to every SMS so recipients always know how to opt out. */
export const smsOptOutFooter = 'Reply STOP to opt out.';

export const maxStepDelayMinutes = 60 * 24 * 60;
export const maxSteps = 10;

/** ISO weekdays (1 = Monday) and minutes after local midnight, in the lead's time zone. */
export interface SendWindow {
  days: number[];
  startMinute: number;
  endMinute: number;
}

export const defaultSendWindow: SendWindow = {
  days: [1, 2, 3, 4, 5],
  startMinute: 9 * 60,
  endMinute: 17 * 60,
};

export const sendWindowSchema = z
  .object({
    days: z
      .array(z.int().min(1).max(7))
      .min(1, 'Choose at least one day')
      .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
    startMinute: z.int().min(0).max(1439),
    endMinute: z.int().min(1).max(1440),
  })
  .refine((window) => window.startMinute < window.endMinute, {
    error: 'The window must end after it starts',
    path: ['endMinute'],
  });

const template = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'Required')
    .max(max, `Keep this under ${max.toLocaleString('en-US')} characters`)
    .superRefine((value, ctx) => {
      for (const message of templateProblems(value)) ctx.addIssue({ code: 'custom', message });
    });

const delayMinutes = z
  .int({ error: 'Enter the delay as a whole number' })
  .min(0, 'The delay cannot be negative')
  .max(maxStepDelayMinutes, 'Delays are limited to 60 days');

export const sequenceStepInputSchema = z.discriminatedUnion('channel', [
  z.strictObject({
    channel: z.literal('email'),
    delayMinutes,
    subject: template(200),
    body: template(5_000),
  }),
  z.strictObject({
    channel: z.literal('sms'),
    delayMinutes,
    // Leaves room for names and the opt-out footer within a few segments.
    body: template(480),
  }),
]);
export type SequenceStepInput = z.infer<typeof sequenceStepInputSchema>;

export const sequenceInputSchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required').max(120),
  sendWindow: sendWindowSchema.default(defaultSendWindow),
  steps: z
    .array(sequenceStepInputSchema)
    .min(1, 'Add at least one step')
    .max(maxSteps, `A sequence can have at most ${maxSteps} steps`),
});
export type SequenceInput = z.infer<typeof sequenceInputSchema>;

export const sequenceUpdateSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  status: z.enum(sequenceStatuses).optional(),
});
export type SequenceUpdate = z.infer<typeof sequenceUpdateSchema>;

export const sequenceListQuerySchema = z.object({
  status: z.enum(sequenceStatuses).optional(),
});

export const enrollmentInputSchema = z.strictObject({
  leadIds: z
    .array(z.uuid())
    .min(1, 'Choose at least one lead')
    .max(1000, 'Enrol at most 1,000 leads at a time')
    .transform((ids) => [...new Set(ids)]),
});
