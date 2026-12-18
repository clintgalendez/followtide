import { leadInputSchema, sequenceInputSchema } from '@followtide/shared';
import { pino } from 'pino';
import { optOutOfSms, unsubscribeFromEmail } from '../compliance/actions.ts';
import { loadConfigOrExit } from '../config.ts';
import { enrollLeads } from '../enrollments/service.ts';
import { createLead, updateLead } from '../leads/service.ts';
import { createSequence } from '../sequences/service.ts';
import { createDatabase, type Database } from './client.ts';
import { leads } from './schema.ts';

/*
 * Demo data. Every person and company is invented. Emails use domains reserved for examples
 * (RFC 2606), US numbers use 555-01xx, and Australian numbers come from the range the ACMA
 * reserves for fiction. Philippine and UK leads have email only: there is no reserved range
 * that phone validation accepts.
 */
type DemoLead = [
  firstName: string,
  lastName: string,
  email: string | null,
  phone: string | null,
  company: string | null,
  timeZone: string,
  tags: string[],
];

const demoLeads: DemoLead[] = [
  ['Ana', 'Reyes', 'ana.reyes@example.com', null, 'Harbor Labs', 'Asia/Manila', ['webinar']],
  [
    'Paolo',
    'Mendoza',
    'paolo.mendoza@example.com',
    null,
    'Bayanihan Foods',
    'Asia/Manila',
    ['webinar', 'priority'],
  ],
  [
    'Liza',
    'Fernandez',
    'liza.fernandez@example.org',
    null,
    'Pinewood Clinics',
    'Asia/Manila',
    ['trial'],
  ],
  [
    'Miguel',
    'Torres',
    'miguel.torres@example.net',
    null,
    'Tala Logistics',
    'Asia/Manila',
    ['webinar'],
  ],
  ['Grace', 'Villanueva', 'grace.v@example.com', null, null, 'Asia/Manila', ['trial']],
  [
    'Jasmine',
    'Ong',
    'jasmine.ong@example.com',
    null,
    'Lumen Retail',
    'Asia/Singapore',
    ['webinar'],
  ],
  ['Hiro', 'Tanaka', 'hiro.tanaka@example.org', null, 'Kestrel Freight', 'Asia/Tokyo', ['trial']],
  [
    'Chloe',
    'Nguyen',
    'chloe.nguyen@example.com',
    '+61 491 570 006',
    'Northwind Studio',
    'Australia/Sydney',
    ['webinar'],
  ],
  ['Liam', 'Walker', null, '+61 491 570 110', 'Coastline Dental', 'Australia/Sydney', ['referral']],
  [
    'Ava',
    'Murphy',
    'ava.murphy@example.net',
    '+61 491 570 313',
    'Eucalypt Energy',
    'Australia/Melbourne',
    ['trial'],
  ],
  [
    'Oliver',
    'Hughes',
    'oliver.hughes@example.org',
    null,
    'Fernhill Legal',
    'Europe/London',
    ['webinar'],
  ],
  [
    'Amelia',
    'Clarke',
    'amelia.clarke@example.org',
    null,
    'Riverside Print',
    'Europe/London',
    ['trial'],
  ],
  [
    'Lukas',
    'Becker',
    'lukas.becker@example.com',
    null,
    'Alpenglow Software',
    'Europe/Berlin',
    ['webinar'],
  ],
  ['Sofia', 'Rossi', 'sofia.rossi@example.net', null, 'Vela Design', 'Europe/Rome', []],
  [
    'Marcus',
    'Johnson',
    'marcus.johnson@example.com',
    '+1 202 555 0101',
    'Capitol Roofing',
    'America/New_York',
    ['webinar', 'priority'],
  ],
  [
    'Priya',
    'Patel',
    'priya.patel@example.org',
    '+1 202 555 0117',
    'Brightside Tutoring',
    'America/New_York',
    ['trial'],
  ],
  [
    'Daniel',
    'Kim',
    'daniel.kim@example.com',
    '+1 202 555 0123',
    'Summit Fitness',
    'America/Chicago',
    ['webinar'],
  ],
  [
    'Emily',
    'Garcia',
    null,
    '+1 202 555 0145',
    'Mesa Property Group',
    'America/Denver',
    ['referral'],
  ],
  [
    'Noah',
    'Brooks',
    'noah.brooks@example.net',
    '+1 202 555 0168',
    'Golden Gate Bikes',
    'America/Los_Angeles',
    ['trial'],
  ],
  [
    'Isabela',
    'Costa',
    'isabela.costa@example.com',
    null,
    'Ipê Analytics',
    'America/Sao_Paulo',
    ['webinar'],
  ],
];

const sequences = {
  webinar: {
    name: 'Webinar follow-up',
    // Every day, all day, so the demo sends something as soon as it starts.
    sendWindow: { days: [1, 2, 3, 4, 5, 6, 7], startMinute: 0, endMinute: 1440 },
    steps: [
      {
        channel: 'email',
        delayMinutes: 0,
        subject: 'Thanks for joining, {{firstName}}',
        body: 'Hi {{firstName}},\n\nThanks for joining the webinar yesterday. The slides and recording are attached to the event page.\n\nIf it would help to walk through how this could work for {{company|your team}}, just reply to this email.\n\nBest,\nThe Followtide demo team',
      },
      {
        channel: 'sms',
        delayMinutes: 60 * 24,
        body: 'Hi {{firstName}}, did the webinar answer your questions? Happy to set up a quick call.',
      },
      {
        channel: 'email',
        delayMinutes: 60 * 24 * 3,
        subject: 'A checklist for {{company|your team}}',
        body: 'Hi {{firstName}},\n\nHere is the one-page checklist we mentioned in the webinar. Teams usually find two or three quick wins in it.\n\nBest,\nThe Followtide demo team',
      },
    ],
  },
  trial: {
    name: 'Trial check-in',
    // Business hours in each lead's time zone.
    sendWindow: { days: [1, 2, 3, 4, 5], startMinute: 9 * 60, endMinute: 17 * 60 },
    steps: [
      {
        channel: 'email',
        delayMinutes: 0,
        subject: 'Getting started with your trial',
        body: 'Hi {{firstName}},\n\nWelcome to the trial. The fastest way to see results is to import a small list and send one short sequence.\n\nBest,\nThe Followtide demo team',
      },
      {
        channel: 'email',
        delayMinutes: 60 * 24 * 2,
        subject: 'How is the trial going, {{firstName}}?',
        body: 'Hi {{firstName}},\n\nAny questions so far? Reply here and a person will answer.\n\nBest,\nThe Followtide demo team',
      },
    ],
  },
} as const;

/** Adds the demo data unless the database already has leads, so it is safe to run on every start. */
export async function seedIfEmpty(
  db: Database,
  defaultCountry: Parameters<typeof leadInputSchema>[0],
  now: Date,
): Promise<{ leads: number; sequences: number } | undefined> {
  const existing = await db.select({ id: leads.id }).from(leads).limit(1);
  if (existing.length > 0) return undefined;

  const ids = new Map<string, string>();
  for (const [firstName, lastName, email, phone, company, timeZone, tags] of demoLeads) {
    const input = leadInputSchema(defaultCountry).parse({
      firstName,
      lastName,
      email: email ?? undefined,
      phone: phone ?? undefined,
      company: company ?? undefined,
      timeZone,
      tags,
    });
    const lead = await createLead(db, input, { timeZone });
    ids.set(firstName, lead.id);
  }
  const id = (firstName: string) => ids.get(firstName) ?? '';

  const webinar = await createSequence(db, sequenceInputSchema.parse(sequences.webinar));
  const trial = await createSequence(db, sequenceInputSchema.parse(sequences.trial));
  const tagged = (tag: string) =>
    demoLeads.filter((lead) => lead[6].includes(tag)).map((lead) => id(lead[0]));
  await enrollLeads(db, webinar.id, tagged('webinar'), now);
  await enrollLeads(db, trial.id, tagged('trial'), now);

  // A few outcomes, so the timeline, overview and stopped enrolments have something to show.
  await updateLead(db, id('Paolo'), { status: 'meeting_booked' });
  await updateLead(db, id('Hiro'), { status: 'replied' });
  await updateLead(db, id('Sofia'), { status: 'disqualified' });
  await db.transaction((tx) => unsubscribeFromEmail(tx, id('Lukas'), 'email_link', now));
  await db.transaction((tx) => optOutOfSms(tx, id('Liam'), 'keyword', now));

  return { leads: ids.size, sequences: 2 };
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
