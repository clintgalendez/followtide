import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildLead, emptyStore } from '../mocks/store.ts';
import { renderApp } from '../test/render.tsx';

describe('Add lead', () => {
  it('summarises errors, moves focus to the summary and links each error to its field', async () => {
    const { user } = renderApp('/leads/new');
    await user.click(await screen.findByRole('button', { name: 'Add lead' }));

    const summary = await screen.findByRole('heading', { name: 'There are 2 problems' });
    expect(summary.parentElement).toHaveFocus();

    const firstName = screen.getByRole('textbox', { name: 'First name' });
    expect(firstName).toHaveAttribute('aria-invalid', 'true');
    expect(firstName).toHaveAccessibleDescription(/Error:/);
    const email = screen.getByRole('textbox', { name: 'Email' });
    expect(email).toHaveAccessibleDescription(
      'Provide an email address, a phone number, or both. Error: Provide an email address or a phone number',
    );

    await user.click(screen.getByRole('link', { name: /^Email: Provide an email address/ }));
    expect(email).toHaveFocus();
  });

  it('shows a duplicate from the server against the right field', async () => {
    const store = emptyStore();
    store.leads.push(buildLead({ firstName: 'Ana', email: 'ana@example.com' }));
    const { user } = renderApp('/leads/new', store);
    await user.type(await screen.findByRole('textbox', { name: 'First name' }), 'Ana');
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'ANA@example.com');
    await user.click(screen.getByRole('button', { name: 'Add lead' }));

    expect(await screen.findByRole('heading', { name: 'There is a problem' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAccessibleDescription(
      expect.stringContaining('A lead with this email address already exists') as string,
    );
  });

  it('creates the lead and opens it', async () => {
    const { user, router, store } = renderApp('/leads/new');
    await user.type(await screen.findByRole('textbox', { name: 'First name' }), 'Marco');
    await user.type(screen.getByRole('textbox', { name: 'Phone' }), '0917 123 4567');
    await user.type(screen.getByRole('textbox', { name: 'Tags (optional)' }), 'Referral, Priority');
    await user.click(screen.getByRole('button', { name: 'Add lead' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Marco' })).toBeInTheDocument();
    expect(store.leads[0]).toMatchObject({
      phone: '+639171234567',
      tags: ['referral', 'priority'],
    });
    expect(router.state.location.pathname).toBe(`/leads/${store.leads[0]?.id ?? ''}`);
  });
});
