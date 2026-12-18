import { defaultSendWindow, type Lead } from '@followtide/shared';
import { buildLead, type MockStore, mockId, type StoredSequence } from '../mocks/store.ts';

export function addSequence(
  store: MockStore,
  fields: Partial<StoredSequence> = {},
): StoredSequence {
  const now = new Date().toISOString();
  const sequence: StoredSequence = {
    id: mockId(),
    name: 'Webinar follow-up',
    status: 'active',
    sendWindow: defaultSendWindow,
    steps: [
      {
        id: mockId(),
        position: 0,
        channel: 'email',
        delayMinutes: 0,
        subject: 'Hi {{firstName}}',
        body: 'Thanks for joining',
      },
      {
        id: mockId(),
        position: 1,
        channel: 'sms',
        delayMinutes: 2880,
        subject: null,
        body: 'Any questions?',
      },
    ],
    createdAt: now,
    updatedAt: now,
    ...fields,
  };
  store.sequences.push(sequence);
  return sequence;
}

export function addLead(store: MockStore, fields: Partial<Lead> & Pick<Lead, 'firstName'>): Lead {
  const lead = buildLead({ email: `${fields.firstName.toLowerCase()}@example.com`, ...fields });
  store.leads.push(lead);
  return lead;
}
