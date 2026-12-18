import { isPhoneCountry, isValidTimeZone } from '@followtide/shared';
import { z } from 'zod';

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

/** An optional setting; a variable that is present but empty (`KEY=`) counts as unset. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const configSchema = z
  .object({
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// URL' }),
    /** Public origin of the API, used in links and webhook URLs sent to providers. */
    PUBLIC_BASE_URL: z
      .url({ protocol: /^https?$/ })
      .default('http://localhost:3000')
      .transform((url) => url.replace(/\/+$/, '')),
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

    /** Signs unsubscribe links. Generate with `openssl rand -hex 32`; rotating it voids old links. */
    UNSUBSCRIBE_SECRET: z.string().min(32, 'must be at least 32 characters'),

    SMTP_URL: z.url({ protocol: /^smtps?$/ }).default('smtp://localhost:1025'),
    EMAIL_FROM: z.string().min(3).default('Followtide <outreach@example.com>'),

    SMS_PROVIDER: z.enum(['log', 'twilio']).default('log'),
    TWILIO_ACCOUNT_SID: optional(
      z.string().regex(/^AC[0-9a-fA-F]{32}$/, 'must look like AC followed by 32 hex characters'),
    ),
    TWILIO_AUTH_TOKEN: optional(z.string()),
    /** A sender number in E.164, or a Messaging Service SID starting with MG. */
    TWILIO_FROM: optional(z.string()),

    MEETING_PROVIDER: z.enum(['fake', 'zoom']).default('fake'),
    ZOOM_ACCOUNT_ID: optional(z.string()),
    ZOOM_CLIENT_ID: optional(z.string()),
    ZOOM_CLIENT_SECRET: optional(z.string()),

    EMAIL_RATE_PER_MINUTE: positiveInt(60),
    SMS_RATE_PER_MINUTE: positiveInt(30),
    MAX_SEND_ATTEMPTS: positiveInt(4),
    WORKER_POLL_INTERVAL_MS: positiveInt(5_000),
  })
  .superRefine((config, ctx) => {
    const require = (keys: readonly (keyof typeof config)[], when: string) => {
      for (const key of keys) {
        if (!config[key])
          ctx.addIssue({ code: 'custom', path: [key], message: `is required when ${when}` });
      }
    };
    if (config.SMS_PROVIDER === 'twilio') {
      require(['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM'], 'SMS_PROVIDER=twilio');
    }
    if (config.MEETING_PROVIDER === 'zoom') {
      require(['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET'], 'MEETING_PROVIDER=zoom');
    }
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

/** For entry points: prints configuration problems and exits instead of throwing a stack trace. */
export function loadConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(err.message);
    process.exit(1);
  }
}
