import { screen, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { error } from '../mocks/responses.ts';
import { emptyStore } from '../mocks/store.ts';
import { addLead, addSequence } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';

describe('Enrolling from the leads list', () => {
  it('enrols selected leads, explains who was skipped, and clears the selection', async () => {
    const store = emptyStore();
    addSequence(store);
    addLead(store, { firstName: 'Ana' });
    addLead(store, { firstName: 'Ben', status: 'replied' });
    addLead(store, { firstName: 'Cy', email: null, phone: null, smsOptedOutAt: null });
    const { user } = renderApp('/leads', store);

    await user.click(
      await screen.findByRole('checkbox', { name: 'Select all leads on this page' }),
    );
    expect(await screen.findByRole('combobox', { name: 'Sequence' })).toHaveDisplayValue(
      'Webinar follow-up',
    );
    await user.click(screen.getByRole('button', { name: 'Enrol 3 leads' }));

    expect(
      await screen.findByText(
        'Enrolled 1 lead in “Webinar follow-up”. Skipped 2: 1 replied, booked a meeting or was disqualified; 1 cannot be reached on any channel the sequence uses.',
      ),
    ).toHaveAttribute('role', 'status');
    expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
    expect(store.messages).toHaveLength(1);
    expect(store.messages[0]).toMatchObject({
      leadName: 'Ana',
      subject: 'Hi Ana',
      status: 'queued',
    });
  });

  it('explains when the sequences cannot be loaded, instead of offering a form that cannot work', async () => {
    const store = emptyStore();
    addLead(store, { firstName: 'Ana' });
    addSequence(store);
    const { user } = renderApp('/leads', store, [
      http.get('/api/sequences', () => error(500, 'internal', 'Something went wrong on our side'), {
        once: true,
      }),
    ]);
    await user.click(await screen.findByRole('checkbox', { name: 'Select Ana' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    expect(screen.queryByRole('button', { name: /^Enrol/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Enrol 1 lead' })).toBeInTheDocument();
  });

  it('points to creating a sequence when there is none', async () => {
    const store = emptyStore();
    addLead(store, { firstName: 'Ana' });
    const { user } = renderApp('/leads', store);
    await user.click(await screen.findByRole('checkbox', { name: 'Select Ana' }));
    expect(await screen.findByRole('link', { name: 'Create a sequence' })).toBeInTheDocument();
  });
});

describe('Sequences', () => {
  it('lists active and archived sequences separately with enrolment counts', async () => {
    const store = emptyStore();
    const live = addSequence(store, { name: 'Live one' });
    addSequence(store, { name: 'Old one', status: 'archived' });
    store.enrollments.push({
      id: 'e1',
      leadId: 'l1',
      sequenceId: live.id,
      sequenceName: live.name,
      status: 'active',
      nextStep: 1,
      nextRunAt: null,
      stopReason: null,
      createdAt: new Date().toISOString(),
    });
    const { user } = renderApp('/sequences', store);

    const table = await screen.findByRole('table', { name: 'Active sequences' });
    const row = within(table).getAllByRole('row')[1];
    if (!row) throw new Error('expected a sequence row');
    expect(within(row).getByRole('rowheader')).toHaveTextContent(
      'Live oneWeekdays, 09:00–17:00 in each lead’s time zone',
    );
    expect(row).toHaveTextContent('2Email, SMS1');

    await user.click(screen.getByRole('link', { name: 'Archived' }));
    expect(await screen.findByRole('link', { name: 'Old one' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Archived' })).toHaveAttribute('aria-current', 'page');
  });

  it('archives after an inline confirmation that says what will stop', async () => {
    const store = emptyStore();
    const sequence = addSequence(store);
    const ana = addLead(store, { firstName: 'Ana' });
    const { user, router } = renderApp('/leads', store);
    await user.click(await screen.findByRole('checkbox', { name: 'Select Ana' }));
    await user.click(screen.getByRole('button', { name: 'Enrol 1 lead' }));
    await screen.findByText(/^Enrolled 1 lead/);

    await router.navigate(`/sequences/${sequence.id}`);
    await user.click(await screen.findByRole('button', { name: 'Archive…' }));
    const confirm = screen.getByRole('group', {
      name: 'This stops 1 active enrolment and cancels their queued messages.',
    });
    expect(within(confirm).getByRole('button', { name: 'Archive sequence' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Archived')).toBeInTheDocument();
    expect(store.messages[0]?.status).toBe('cancelled');
    expect(store.enrollments[0]).toMatchObject({ leadId: ana.id, status: 'stopped' });
  });
});
