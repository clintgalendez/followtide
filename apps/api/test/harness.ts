import { sql } from 'drizzle-orm';
import { afterAll } from 'vitest';
import { buildApp } from '../src/app.ts';
import { unsubscribeLinks } from '../src/compliance/unsubscribe-token.ts';
import { createFakeMeetingProvider, type MeetingProvider } from '../src/providers/meetings.ts';
import type { Config } from '../src/config.ts';
import { createDatabase } from '../src/db/client.ts';
import { testDatabaseUrl } from './database-url.ts';

export const testConfig: Config = {
  LOG_LEVEL: 'silent',
  HOST: '127.0.0.1',
  PORT: 0,
  DATABASE_URL: testDatabaseUrl,
  PUBLIC_BASE_URL: 'https://followtide.test',
  DEFAULT_TIMEZONE: 'Asia/Manila',
  DEFAULT_PHONE_COUNTRY: 'PH',
  UNSUBSCRIBE_SECRET: 'test-unsubscribe-secret-0123456789abcdef',
  SMTP_URL: process.env.TEST_SMTP_URL ?? 'smtp://localhost:1025',
  EMAIL_FROM: 'Followtide Test <outreach@example.com>',
  SMS_PROVIDER: 'log',
  MEETING_PROVIDER: 'fake',
  EMAIL_RATE_PER_MINUTE: 60,
  SMS_RATE_PER_MINUTE: 30,
  MAX_SEND_ATTEMPTS: 3,
  WORKER_POLL_INTERVAL_MS: 1_000,
};

export const testLinks = unsubscribeLinks(
  testConfig.PUBLIC_BASE_URL,
  testConfig.UNSUBSCRIBE_SECRET,
);

/** One pool per test file, closed when the file finishes. */
export function useTestDatabase() {
  const { db, pool } = createDatabase(testDatabaseUrl);
  afterAll(() => pool.end());

  /** Empties every application table so each test starts from a known state. */
  async function reset() {
    const { rows } = await pool.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public'",
    );
    if (rows.length === 0) return;
    const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
    await db.execute(sql.raw(`truncate ${tables} restart identity cascade`));
  }

  return { db, pool, reset };
}

export function createTestApp(
  db: ReturnType<typeof useTestDatabase>['db'],
  config = testConfig,
  now: () => Date = () => new Date(),
  meetings: MeetingProvider = createFakeMeetingProvider(),
) {
  return buildApp({ config, db, now, meetings }, { logger: false });
}
