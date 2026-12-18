import type {
  Activity,
  ActivityType,
  Enrollment,
  Lead,
  MessageListItem,
  Sequence,
} from '@followtide/shared';

export type StoredActivity = Activity & { leadId: string };
export type StoredSequence = Omit<Sequence, 'enrollmentCounts'>;
export type StoredEnrollment = Enrollment & { leadId: string };

/** In-memory stand-in for the API's database, used by tests and the static demo. */
export interface MockStore {
  leads: Lead[];
  activities: StoredActivity[];
  sequences: StoredSequence[];
  enrollments: StoredEnrollment[];
  messages: MessageListItem[];
}

export const emptyStore = (): MockStore => ({
  leads: [],
  activities: [],
  sequences: [],
  enrollments: [],
  messages: [],
});

let nextId = 1;
/** UUID-shaped ids that are stable from run to run. */
export const mockId = () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`;

export function addActivity(
  store: MockStore,
  leadId: string,
  type: ActivityType,
  detail: Activity['detail'] = {},
  occurredAt = new Date().toISOString(),
) {
  store.activities.unshift({ id: mockId(), leadId, type, detail, occurredAt });
}

export function buildLead(fields: Partial<Lead> & Pick<Lead, 'firstName'>): Lead {
  const now = new Date().toISOString();
  return {
    id: mockId(),
    lastName: null,
    email: null,
    phone: null,
    company: null,
    timeZone: 'Asia/Manila',
    tags: [],
    status: 'new',
    source: 'manual',
    emailUnsubscribedAt: null,
    smsOptedOutAt: null,
    createdAt: now,
    updatedAt: now,
    ...fields,
  };
}

/** Stops matching active enrolments and cancels their queued messages, as the API does. */
export function stopEnrollments(
  store: MockStore,
  matches: (enrollment: StoredEnrollment) => boolean,
  reason: string,
) {
  for (const enrollment of store.enrollments) {
    if (enrollment.status !== 'active' || !matches(enrollment)) continue;
    Object.assign(enrollment, { status: 'stopped', stopReason: reason, nextRunAt: null });
    addActivity(store, enrollment.leadId, 'enrollment_stopped', {
      sequenceName: enrollment.sequenceName,
      reason,
    });
    for (const message of store.messages) {
      if (
        message.status === 'queued' &&
        message.leadId === enrollment.leadId &&
        message.sequenceId === enrollment.sequenceId
      ) {
        message.status = 'cancelled';
        message.error = `Enrolment stopped: ${reason}`;
      }
    }
  }
}
