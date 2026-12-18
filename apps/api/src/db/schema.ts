import {
  type ActivityType,
  channels,
  enrollmentStatuses,
  leadStatuses,
  messageStatuses,
  sequenceStatuses,
} from '@followtide/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const leadStatus = pgEnum('lead_status', leadStatuses);
export const leadSource = pgEnum('lead_source', ['manual', 'import']);

export const leads = pgTable(
  'leads',
  {
    id: uuid().primaryKey().defaultRandom(),
    firstName: text().notNull(),
    lastName: text(),
    /** Stored lower-cased, so the unique index is case-insensitive in practice. */
    email: text(),
    /** E.164, e.g. +639171234567. */
    phone: text(),
    company: text(),
    /** IANA time zone used for send windows. */
    timeZone: text().notNull(),
    status: leadStatus().notNull().default('new'),
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    source: leadSource().notNull().default('manual'),
    emailUnsubscribedAt: timestamp({ withTimezone: true }),
    smsOptedOutAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('leads_email_key').on(t.email),
    uniqueIndex('leads_phone_key').on(t.phone),
    index('leads_created_at_idx').on(t.createdAt.desc(), t.id.desc()),
    index('leads_tags_idx').using('gin', t.tags),
    check('leads_contact_present', sql`${t.email} is not null or ${t.phone} is not null`),
  ],
);

/** Append-only timeline of everything that happened to a lead. */
export const activities = pgTable(
  'activities',
  {
    id: uuid().primaryKey().defaultRandom(),
    leadId: uuid()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    type: text().$type<ActivityType>().notNull(),
    detail: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('activities_lead_occurred_idx').on(t.leadId, t.occurredAt.desc())],
);

export const channel = pgEnum('channel', channels);
export const sequenceStatus = pgEnum('sequence_status', sequenceStatuses);

export const sequences = pgTable(
  'sequences',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    status: sequenceStatus().notNull().default('active'),
    /** ISO weekdays, 1 = Monday. */
    sendDays: smallint().array().notNull(),
    /** Minutes after local midnight in the lead's time zone. */
    sendStartMinute: smallint().notNull(),
    sendEndMinute: smallint().notNull(),
    ...timestamps,
  },
  (t) => [
    check(
      'sequences_send_window_valid',
      sql`${t.sendStartMinute} >= 0 and ${t.sendEndMinute} <= 1440 and ${t.sendStartMinute} < ${t.sendEndMinute}`,
    ),
  ],
);

export const sequenceSteps = pgTable(
  'sequence_steps',
  {
    id: uuid().primaryKey().defaultRandom(),
    sequenceId: uuid()
      .notNull()
      .references(() => sequences.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    channel: channel().notNull(),
    delayMinutes: integer().notNull(),
    subject: text(),
    body: text().notNull(),
  },
  (t) => [
    uniqueIndex('sequence_steps_position_key').on(t.sequenceId, t.position),
    check('sequence_steps_delay_non_negative', sql`${t.delayMinutes} >= 0`),
  ],
);

export const enrollmentStatus = pgEnum('enrollment_status', enrollmentStatuses);

/** A lead's progress through a sequence. */
export const enrollments = pgTable(
  'enrollments',
  {
    id: uuid().primaryKey().defaultRandom(),
    sequenceId: uuid()
      .notNull()
      .references(() => sequences.id, { onDelete: 'cascade' }),
    leadId: uuid()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    status: enrollmentStatus().notNull().default('active'),
    /** Position of the next step to plan. */
    nextStep: integer().notNull().default(0),
    /** When the next step is due; null once the enrolment is no longer active. */
    nextRunAt: timestamp({ withTimezone: true }),
    stopReason: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('enrollments_sequence_lead_key').on(t.sequenceId, t.leadId),
    index('enrollments_due_idx')
      .on(t.nextRunAt)
      .where(sql`${t.status} = 'active'`),
    index('enrollments_lead_idx').on(t.leadId),
  ],
);

export const messageStatus = pgEnum('message_status', messageStatuses);

/** One outbound message: the outbox the delivery worker drains. */
export const messages = pgTable(
  'messages',
  {
    id: uuid().primaryKey().defaultRandom(),
    leadId: uuid()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    enrollmentId: uuid().references(() => enrollments.id, { onDelete: 'cascade' }),
    stepId: uuid().references(() => sequenceSteps.id, { onDelete: 'set null' }),
    channel: channel().notNull(),
    /** Email address or E.164 number; null when the step was skipped for lack of one. */
    toAddress: text(),
    subject: text(),
    body: text().notNull(),
    status: messageStatus().notNull().default('queued'),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }),
    lockedAt: timestamp({ withTimezone: true }),
    providerMessageId: text(),
    error: text(),
    sentAt: timestamp({ withTimezone: true }),
    deliveredAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // At most one message per enrolment step, however often the planner runs.
    uniqueIndex('messages_enrollment_step_key').on(t.enrollmentId, t.stepId),
    uniqueIndex('messages_provider_message_id_key').on(t.providerMessageId),
    index('messages_dispatch_idx')
      .on(t.channel, t.nextAttemptAt)
      .where(sql`${t.status} = 'queued'`),
    index('messages_lead_idx').on(t.leadId),
    index('messages_created_at_idx').on(t.createdAt.desc()),
  ],
);
