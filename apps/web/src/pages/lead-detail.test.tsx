import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { addActivity, buildLead, emptyStore } from '../mocks/store.ts';
import { renderApp } from '../test/render.tsx';

function storeWithLead() {
  const store = emptyStore();
  const lead = buildLead({
    firstName: 'Ana',
    lastName: 'Reyes',
    email: 'ana.reyes@example.com',
    company: 'Harbor Labs',
    emailUnsubscribedAt: '2026-12-10T03:00:00.000Z',
  });
  store.leads.push(lead);
  addActivity(store, lead.id, 'lead_created', {}, '2026-12-01T01:00:00.000Z');
  addActivity(store, lead.id, 'message_sent', { channel: 'email' }, '2026-12-02T01:00:00.000Z');
  addActivity(
    store,
    lead.id,
    'email_unsubscribed',
    { source: 'email_link' },
    '2026-12-10T03:00:00.000Z',
  );
  return { store, lead };
}

describe('Lead detail', () => {
  it('shows contact details, consent and the activity timeline', async () => {
    const { store, lead } = storeWithLead();
    renderApp(`/leads/${lead.id}`, store);

    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Reyes' })).toBeInTheDocument();
    expect(document.title).toBe('Ana Reyes · Followtide');
    const consent = screen.getByRole('region', { name: 'Consent' });
    expect(within(consent).getByText(/^Unsubscribed on/)).toBeInTheDocument();
    expect(within(consent).getByText('Can receive SMS')).toBeInTheDocument();

    const timeline = within(screen.getByRole('region', { name: 'Activity' })).getAllByRole(
      'listitem',
    );
    expect(timeline.map((item) => item.firstChild?.textContent)).toEqual([
      'Unsubscribed from email',
      'Email sent',
      'Lead added',
    ]);
  });

  it('changes the status and announces the result', async () => {
    const { store, lead } = storeWithLead();
    const { user } = renderApp(`/leads/${lead.id}`, store);
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Status' }), 'Replied');
    await user.click(screen.getByRole('button', { name: 'Update status' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Status updated.');
    expect(await screen.findByText('Status changed from New to Replied')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update status' })).toBeEnabled();
  });

  it('says so when the lead does not exist', async () => {
    renderApp('/leads/00000000-0000-4000-8000-999999999999');
    expect(await screen.findByRole('heading', { name: 'Lead not found' })).toBeInTheDocument();
  });
});
