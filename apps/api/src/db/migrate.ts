import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { pino } from 'pino';
import { loadConfigOrExit } from '../config.ts';
import { createDatabase } from './client.ts';

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

export async function runMigrations(connectionString: string): Promise<void> {
  const { db, pool } = createDatabase(connectionString);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  const config = loadConfigOrExit();
  const log = pino({ level: config.LOG_LEVEL });
  try {
    await runMigrations(config.DATABASE_URL);
    log.info('migrations applied');
  } catch (err) {
    log.fatal({ err }, 'migration failed');
    process.exitCode = 1;
  }
}
