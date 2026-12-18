import {
  demoLeads,
  demoOutcomes,
  demoSequences,
  leadInputSchema,
  sequenceInputSchema,
} from '@followtide/shared';
import { pino } from 'pino';
import { optOutOfSms, unsubscribeFromEmail } from '../compliance/actions.ts';
import { loadConfigOrExit } from '../config.ts';
import { enrollLeads } from '../enrollments/service.ts';
import { createLead, updateLead } from '../leads/service.ts';
import { createSequence } from '../sequences/service.ts';
import { createDatabase, type Database } from './client.ts';
import { leads } from './schema.ts';

/** Adds the demo data unless the database already has leads, so it is safe to run on every start. */
export async function seedIfEmpty(
  db: Database,
  defaultCountry: Parameters<typeof leadInputSchema>[0],
  now: Date,
): Promise<{ leads: number; sequences: number } | undefined> {
  const existing = await db.select({ id: leads.id }).from(leads).limit(1);
  if (existing.length > 0) return undefined;

  const ids = new Map<string, string>();
  for (const demo of demoLeads) {
    const lead = await createLead(db, leadInputSchema(defaultCountry).parse(demo), {
      timeZone: demo.timeZone,
    });
    ids.set(demo.firstName, lead.id);
  }
  const id = (firstName: string) => ids.get(firstName) ?? '';

  for (const { enrolTag, sequence } of demoSequences) {
    const created = await createSequence(db, sequenceInputSchema.parse(sequence));
    const tagged = demoLeads.filter((lead) => lead.tags.includes(enrolTag));
    await enrollLeads(
      db,
      created.id,
      tagged.map((lead) => id(lead.firstName)),
      now,
    );
  }

  for (const { firstName, outcome } of demoOutcomes) {
    if (outcome === 'email_unsubscribed') {
      await db.transaction((tx) => unsubscribeFromEmail(tx, id(firstName), 'email_link', now));
    } else if (outcome === 'sms_opted_out') {
      await db.transaction((tx) => optOutOfSms(tx, id(firstName), 'keyword', now));
    } else {
      await updateLead(db, id(firstName), { status: outcome });
    }
  }

  return { leads: ids.size, sequences: demoSequences.length };
}

if (import.meta.main) {
  const config = loadConfigOrExit();
  const log = pino({ level: config.LOG_LEVEL });
  const { db, pool } = createDatabase(config.DATABASE_URL);
  try {
    const added = await seedIfEmpty(db, config.DEFAULT_PHONE_COUNTRY, new Date());
    if (added) log.info(added, 'demo data added');
    else log.info('database already has leads; skipping demo data');
  } catch (err) {
    log.fatal({ err }, 'seeding failed');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
