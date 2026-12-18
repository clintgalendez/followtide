import { setTimeout as sleep } from 'node:timers/promises';
import { pino } from 'pino';
import { dispatchQueued, failStuckMessages } from './automation/dispatcher.ts';
import { planDueSteps } from './automation/planner.ts';
import { unsubscribeLinks } from './compliance/unsubscribe-token.ts';
import { loadConfigOrExit } from './config.ts';
import { createDatabase } from './db/client.ts';
import { createSenders } from './providers/index.ts';

const config = loadConfigOrExit();
const log = pino({ level: config.LOG_LEVEL, base: { service: 'worker' } });
const { db, pool } = createDatabase(config.DATABASE_URL);
const links = unsubscribeLinks(config.PUBLIC_BASE_URL, config.UNSUBSCRIBE_SECRET);
const dispatchOptions = {
  senders: createSenders(config, log),
  links,
  ratePerMinute: { email: config.EMAIL_RATE_PER_MINUTE, sms: config.SMS_RATE_PER_MINUTE },
  maxAttempts: config.MAX_SEND_ATTEMPTS,
  log,
};

const stopping = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    log.info({ signal }, 'stopping after the current tick');
    stopping.abort();
  });
}

const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

log.info(
  { pollIntervalMs: config.WORKER_POLL_INTERVAL_MS, sms: config.SMS_PROVIDER },
  'worker started',
);
while (!stopping.signal.aborted) {
  try {
    const recovered = await failStuckMessages(db, new Date());
    const planned = await planDueSteps(db, new Date(), links);
    const dispatched = await dispatchQueued(db, dispatchOptions, new Date());
    if (recovered + total(planned) + total(dispatched) > 0) {
      log.info({ recovered, planned, dispatched }, 'tick');
    }
  } catch (err) {
    log.error({ err }, 'tick failed');
  }
  await sleep(config.WORKER_POLL_INTERVAL_MS, undefined, { signal: stopping.signal }).catch(
    () => undefined,
  );
}

await pool.end();
log.info('worker stopped');
