import { isPhoneCountry, isValidTimeZone } from '@followtide/shared';
import { z } from 'zod';

const configSchema = z.object({
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// URL' }),
  /** Time zone for leads created without one. */
  DEFAULT_TIMEZONE: z
    .string()
    .default('Asia/Manila')
    .refine(isValidTimeZone, 'must be an IANA time zone such as Asia/Manila'),
  /** Country used to read phone numbers written without a country code. */
  DEFAULT_PHONE_COUNTRY: z
    .string()
    .trim()
    .toUpperCase()
    .default('PH')
    .transform((value, ctx) => {
      if (isPhoneCountry(value)) return value;
      ctx.addIssue({ code: 'custom', message: 'must be a two-letter country code such as PH' });
      return z.NEVER;
    }),
});

export type Config = z.infer<typeof configSchema>;

export class ConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

/** Reads configuration from environment variables, failing with every problem at once. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    );
  }
  return result.data;
}
