import { buildApp } from './app.ts';
import { loadConfigOrExit } from './config.ts';
import { createDatabase } from './db/client.ts';
import { createMeetingProvider } from './providers/index.ts';

const config = loadConfigOrExit();

const { db, pool } = createDatabase(config.DATABASE_URL);
const app = buildApp({
  config,
  db,
  now: () => new Date(),
  meetings: createMeetingProvider(config),
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down');
    void app
      .close()
      .then(() => pool.end())
      .then(() => process.exit(0));
  });
}

await app.listen({ host: config.HOST, port: config.PORT });
