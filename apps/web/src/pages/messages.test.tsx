import type { MessageListItem } from '@followtide/shared';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { emptyStore } from '../mocks/store.ts';
import { addLead } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';

function message(fields: Partial<MessageListItem>): MessageListItem {
  return {
    id: crypto.randomUUID(),
    leadId: '00000000-0000-4000-8000-000000000001',
    leadName: 'Ana Reyes',
    sequenceId: null,
    sequenceName: null,
    stepPosition: null,
    channel: 'email',
    toAddress: 'ana@example.com',
    subject: 'Hello',
    body: 'Hi',
    status: 'sent',
    attempts: 1,
    error: null,
    nextAttemptAt: null,
    sentAt: '2026-12-16T02:00:00.000Z',
    deliveredAt: null,
    createdAt: '2026-12-16T02:00:00.000Z',
    ...fields,
  };
}

describe('Message log', () => {
  it('shows what was sent, where it came from and why anything failed', async () => {
    const store = emptyStore();
    store.messages.push(
      message({
        sequenceId: 's1',
        sequenceName: 'Webinar follow-up',
        stepPosition: 1,
        subject: 'Checking in',
      }),
      message({
        channel: 'sms',
        subject: null,
        body: 'Quick question about your trial',
        toAddress: '+639171234567',
        status: 'failed',
        error: 'Carrier reported undelivered (error 30003)',
      }),
    );
    renderApp('/messages', store);

    const rows = within(await screen.findByRole('table', { name: 'Messages' })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Email: Checking inWebinar follow-up, step 2');
    expect(rows[2]).toHaveTextContent('SMS: Quick question about your trialMeeting invite');
    expect(rows[2]).toHaveTextContent('+63 917 123 4567');
    expect(rows[2]).toHaveTextContent('FailedCarrier reported undelivered (error 30003)');
  });

  it('filters by status and channel through the URL', async () => {
    const store = emptyStore();
    store.messages.push(
      message({ status: 'sent' }),
      message({ status: 'failed' }),
      message({ status: 'failed', channel: 'sms' }),
    );
    const { user, router } = renderApp('/messages', store);
    expect(await screen.findByText('3 messages')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'Failed');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Channel' }), 'SMS');
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    expect(await screen.findByText('1 message')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=failed&channel=sms');
  });
});

describe('Overview', () => {
  it('guides a new user through the first steps', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Get started' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Import leads from a CSV file' })).toHaveAttribute(
      'href',
      '/leads/import',
    );
  });

  it('counts leads, enrolments and messages, with links that make sense on their own', async () => {
    const store = emptyStore();
    addLead(store, { firstName: 'Ana' });
    addLead(store, { firstName: 'Ben', status: 'replied' });
    store.messages.push(message({ status: 'failed' }));
    renderApp('/', store);

    const leads = await screen.findByRole('region', { name: 'Leads' });
    expect(within(leads).getByText('Total').nextSibling).toHaveTextContent('2');
    expect(within(leads).getByRole('link', { name: '1 Replied leads' })).toHaveAttribute(
      'href',
      '/leads?status=replied',
    );
    expect(screen.getByRole('link', { name: '1 Failed messages' })).toHaveAttribute(
      'href',
      '/messages?status=failed',
    );
    expect(screen.queryByRole('heading', { name: 'Get started' })).not.toBeInTheDocument();
  });
});
