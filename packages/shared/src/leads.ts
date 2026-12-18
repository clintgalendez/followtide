import {
  type CountryCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
} from 'libphonenumber-js';
import { z } from 'zod';
import { isValidTimeZone } from './time-zone.ts';

export const leadStatuses = [
  'new',
  'contacted',
  'replied',
  'meeting_booked',
  'disqualified',
] as const;
export type LeadStatus = (typeof leadStatuses)[number];

/** Statuses that mean the lead should no longer receive automated outreach. */
export const finishedLeadStatuses = [
  'replied',
  'meeting_booked',
  'disqualified',
] as const satisfies readonly LeadStatus[];
export type FinishedLeadStatus = (typeof finishedLeadStatuses)[number];

export const isFinishedLeadStatus = (status: LeadStatus): status is FinishedLeadStatus =>
  (finishedLeadStatuses as readonly LeadStatus[]).includes(status);

export const isPhoneCountry = (value: string): value is CountryCode => isSupportedCountry(value);

/** Treats blank strings (common in forms and spreadsheets) as "not provided". */
const blankToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max).optional());

export const tagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9 _-]*$/, 'Use letters, numbers, spaces, hyphens or underscores');

/** Parses a phone number in any common format and returns it in E.164, e.g. `+639171234567`. */
/** A stored E.164 number in international format for display, such as +1 202 555 0143. */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}

export function normalizePhone(value: string, defaultCountry: CountryCode): string | undefined {
  const parsed = parsePhoneNumberFromString(value, defaultCountry);
  return parsed?.isValid() ? parsed.number : undefined;
}

function leadFields(defaultCountry: CountryCode) {
  return {
    // The same message whether the field is missing or blank.
    firstName: z
      .string({ error: 'Enter a first name' })
      .trim()
      .min(1, 'Enter a first name')
      .max(100),
    lastName: optionalText(100),
    email: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email('Enter a valid email address').max(254))
        .optional(),
    ),
    phone: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .max(32)
        .transform((value, ctx) => {
          const phone = normalizePhone(value, defaultCountry);
          if (phone) return phone;
          ctx.addIssue({
            code: 'custom',
            message: `Enter a valid phone number; include the country code for numbers outside ${defaultCountry}`,
          });
          return z.NEVER;
        })
        .optional(),
    ),
    company: optionalText(200),
    timeZone: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .refine(isValidTimeZone, 'Use an IANA time zone such as Asia/Manila')
        .optional(),
    ),
    tags: z
      .array(tagSchema)
      .max(20)
      .transform((tags) => [...new Set(tags)])
      .optional(),
  };
}

/** Input for creating a lead. Phone numbers without a country code are read as `defaultCountry`. */
export function leadInputSchema(defaultCountry: CountryCode) {
  const base = z.object(leadFields(defaultCountry));
  const contact = base.pick({ email: true, phone: true });
  return base.refine((lead) => lead.email !== undefined || lead.phone !== undefined, {
    error: 'Provide an email address or a phone number',
    path: ['email'],
    // Report a missing contact alongside other problems (such as a missing first name), so the
    // form shows everything at once. It is skipped only when email or phone is itself invalid.
    when: (payload) => contact.safeParse(payload.value).success,
  });
}
export type LeadInput = z.infer<ReturnType<typeof leadInputSchema>>;

/** Partial update. `null` clears an optional field; the service re-checks that a contact remains. */
export function leadUpdateSchema(defaultCountry: CountryCode) {
  const fields = leadFields(defaultCountry);
  return z
    .object({
      firstName: fields.firstName.optional(),
      lastName: fields.lastName.nullable(),
      email: fields.email.nullable(),
      phone: fields.phone.nullable(),
      company: fields.company.nullable(),
      timeZone: fields.timeZone,
      tags: fields.tags,
      status: z.enum(leadStatuses).optional(),
    })
    .strict();
}
export type LeadUpdate = z.infer<ReturnType<typeof leadUpdateSchema>>;

export const leadListQuerySchema = z.object({
  q: optionalText(100),
  status: z.enum(leadStatuses).optional(),
  tag: z.preprocess(blankToUndefined, tagSchema.optional()),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type LeadListQuery = z.infer<typeof leadListQuerySchema>;
