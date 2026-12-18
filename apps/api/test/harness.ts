import { sql } from 'drizzle-orm';
import { afterAll } from 'vitest';
import { buildApp } from '../src/app.ts';
import type { Config } from '../src/config.ts';
import { createDatabase } from '../src/db/client.ts';
import { testDatabaseUrl } from './database-url.ts';

export const testConfig: Config = {
  LOG_LEVEL: 'silent',
  HOST: '127.0.0.1',
  PORT: 0,
  DATABASE_URL: testDatabaseUrl,
  DEFAULT_TIMEZONE: 'Asia/Manila',
  DEFAULT_PHONE_COUNTRY: 'PH',
};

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
) {
  return buildApp({ config, db, now }, { logger: false });
}
