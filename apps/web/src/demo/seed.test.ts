import { getResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { leadHandlers } from '../mocks/handlers.ts';
import { sequenceHandlers } from '../mocks/sequence-handlers.ts';
import { buildLead, emptyStore, type MockStore } from '../mocks/store.ts';
import { deliverQueued, seedDemo } from './seed.ts';

const handlersFor = (store: MockStore) => [...leadHandlers(store), ...sequenceHandlers(store)];

describe('seedDemo', () => {
  it('tells the same story as the local stack', async () => {
    const store = emptyStore();
    await seedDemo(store, handlersFor(store));

    expect(store.leads).toHaveLength(20);
    expect(store.sequences.map((sequence) => sequence.name)).toEqual([
      'Webinar follow-up',
      'Trial check-in',
    ]);
    const enrolments = (status: string) =>
      store.enrollments.filter((enrollment) => enrollment.status === status).length;
    // 10 webinar and 7 trial enrolments; booking, a reply and an unsubscribe stop three of them.
    expect([enrolments('active'), enrolments('stopped')]).toEqual([14, 3]);
    expect(store.messages).toHaveLength(17);
    expect(store.messages.every((message) => message.status === 'sent')).toBe(true);

    const lead = (firstName: string) => store.leads.find((l) => l.firstName === firstName);
    expect(lead('Paolo')?.status).toBe('meeting_booked');
    expect(lead('Lukas')?.emailUnsubscribedAt).not.toBeNull();
    expect(lead('Liam')?.smsOptedOutAt).not.toBeNull();
    expect(lead('Ana')?.status).toBe('contacted');
  });
});

describe('deliverQueued', () => {
  it('skips a step the lead cannot receive, as the worker would', async () => {
    const store = emptyStore();
    const handlers = handlersFor(store);
    await seedDemo(store, handlers);
    // Reachable by SMS only, enrolled in a sequence that starts with an email.
    const tess = buildLead({ firstName: 'Tess', phone: '+12025550190' });
    store.leads.push(tess);
    const webinar = store.sequences.find((sequence) => sequence.name === 'Webinar follow-up');
    await getResponse(
      handlers,
      new Request(new URL(`/api/sequences/${webinar?.id ?? ''}/enrollments`, location.origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ leadIds: [tess.id] }),
      }),
    );

    deliverQueued(store);

    expect(store.messages.find((message) => message.leadId === tess.id)).toMatchObject({
      status: 'skipped',
      error: 'No email address',
    });
    expect(tess.status).toBe('new');
  });
});
