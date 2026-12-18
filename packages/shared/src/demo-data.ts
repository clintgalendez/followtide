import type { z } from 'zod';
import type { sequenceInputSchema } from './sequences.ts';

/*
 * Demo data for the local stack and the static demo. Every person and company is invented. Emails
 * use domains reserved for examples (RFC 2606), US numbers use 555-01xx, and Australian numbers
 * come from the range the ACMA reserves for fiction. Philippine and UK leads have email only:
 * there is no reserved range that phone validation accepts.
 */

export interface DemoLead {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  timeZone: string;
  tags: string[];
}

export const demoLeads: DemoLead[] = [
  {
    firstName: 'Ana',
    lastName: 'Reyes',
    email: 'ana.reyes@example.com',
    company: 'Harbor Labs',
    timeZone: 'Asia/Manila',
    tags: ['webinar'],
  },
  {
    firstName: 'Paolo',
    lastName: 'Mendoza',
    email: 'paolo.mendoza@example.com',
    company: 'Bayanihan Foods',
    timeZone: 'Asia/Manila',
    tags: ['webinar', 'priority'],
  },
  {
    firstName: 'Liza',
    lastName: 'Fernandez',
    email: 'liza.fernandez@example.org',
    company: 'Pinewood Clinics',
    timeZone: 'Asia/Manila',
    tags: ['trial'],
  },
  {
    firstName: 'Miguel',
    lastName: 'Torres',
    email: 'miguel.torres@example.net',
    company: 'Tala Logistics',
    timeZone: 'Asia/Manila',
    tags: ['webinar'],
  },
  {
    firstName: 'Grace',
    lastName: 'Villanueva',
    email: 'grace.v@example.com',
    timeZone: 'Asia/Manila',
    tags: ['trial'],
  },
  {
    firstName: 'Jasmine',
    lastName: 'Ong',
    email: 'jasmine.ong@example.com',
    company: 'Lumen Retail',
    timeZone: 'Asia/Singapore',
    tags: ['webinar'],
  },
  {
    firstName: 'Hiro',
    lastName: 'Tanaka',
    email: 'hiro.tanaka@example.org',
    company: 'Kestrel Freight',
    timeZone: 'Asia/Tokyo',
    tags: ['trial'],
  },
  {
    firstName: 'Chloe',
    lastName: 'Nguyen',
    email: 'chloe.nguyen@example.com',
    phone: '+61 491 570 006',
    company: 'Northwind Studio',
    timeZone: 'Australia/Sydney',
    tags: ['webinar'],
  },
  {
    firstName: 'Liam',
    lastName: 'Walker',
    phone: '+61 491 570 110',
    company: 'Coastline Dental',
    timeZone: 'Australia/Sydney',
    tags: ['referral'],
  },
  {
    firstName: 'Ava',
    lastName: 'Murphy',
    email: 'ava.murphy@example.net',
    phone: '+61 491 570 313',
    company: 'Eucalypt Energy',
    timeZone: 'Australia/Melbourne',
    tags: ['trial'],
  },
  {
    firstName: 'Oliver',
    lastName: 'Hughes',
    email: 'oliver.hughes@example.org',
    company: 'Fernhill Legal',
    timeZone: 'Europe/London',
    tags: ['webinar'],
  },
  {
    firstName: 'Amelia',
    lastName: 'Clarke',
    email: 'amelia.clarke@example.org',
    company: 'Riverside Print',
    timeZone: 'Europe/London',
    tags: ['trial'],
  },
  {
    firstName: 'Lukas',
    lastName: 'Becker',
    email: 'lukas.becker@example.com',
    company: 'Alpenglow Software',
    timeZone: 'Europe/Berlin',
    tags: ['webinar'],
  },
  {
    firstName: 'Sofia',
    lastName: 'Rossi',
    email: 'sofia.rossi@example.net',
    company: 'Vela Design',
    timeZone: 'Europe/Rome',
    tags: [],
  },
  {
    firstName: 'Marcus',
    lastName: 'Johnson',
    email: 'marcus.johnson@example.com',
    phone: '+1 202 555 0101',
    company: 'Capitol Roofing',
    timeZone: 'America/New_York',
    tags: ['webinar', 'priority'],
  },
  {
    firstName: 'Priya',
    lastName: 'Patel',
    email: 'priya.patel@example.org',
    phone: '+1 202 555 0117',
    company: 'Brightside Tutoring',
    timeZone: 'America/New_York',
    tags: ['trial'],
  },
  {
    firstName: 'Daniel',
    lastName: 'Kim',
    email: 'daniel.kim@example.com',
    phone: '+1 202 555 0123',
    company: 'Summit Fitness',
    timeZone: 'America/Chicago',
    tags: ['webinar'],
  },
  {
    firstName: 'Emily',
    lastName: 'Garcia',
    phone: '+1 202 555 0145',
    company: 'Mesa Property Group',
    timeZone: 'America/Denver',
    tags: ['referral'],
  },
  {
    firstName: 'Noah',
    lastName: 'Brooks',
    email: 'noah.brooks@example.net',
    phone: '+1 202 555 0168',
    company: 'Golden Gate Bikes',
    timeZone: 'America/Los_Angeles',
    tags: ['trial'],
  },
  {
    firstName: 'Isabela',
    lastName: 'Costa',
    email: 'isabela.costa@example.com',
    company: 'Ipê Analytics',
    timeZone: 'America/Sao_Paulo',
    tags: ['webinar'],
  },
];

/** Each sequence is created, then every demo lead with its tag is enrolled. */
export const demoSequences: { enrolTag: string; sequence: z.input<typeof sequenceInputSchema> }[] =
  [
    {
      enrolTag: 'webinar',
      sequence: {
        name: 'Webinar follow-up',
        // Every day, all day, so the demo sends something as soon as it starts.
        sendWindow: { days: [1, 2, 3, 4, 5, 6, 7], startMinute: 0, endMinute: 1440 },
        steps: [
          {
            channel: 'email',
            delayMinutes: 0,
            subject: 'Thanks for joining, {{firstName}}',
            body: 'Hi {{firstName}},\n\nThanks for joining the webinar yesterday. The slides and recording are on the event page.\n\nIf it would help to walk through how this could work for {{company|your team}}, just reply to this email.\n\nBest,\nThe Followtide demo team',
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
    },
    {
      enrolTag: 'trial',
      sequence: {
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
    },
  ];

/** What happened after enrolment, so the overview and timelines have something to show. */
export const demoOutcomes = [
  { firstName: 'Paolo', outcome: 'meeting_booked' },
  { firstName: 'Hiro', outcome: 'replied' },
  { firstName: 'Sofia', outcome: 'disqualified' },
  { firstName: 'Lukas', outcome: 'email_unsubscribed' },
  { firstName: 'Liam', outcome: 'sms_opted_out' },
] as const;
