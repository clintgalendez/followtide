import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { buildLead, emptyStore } from '../mocks/store.ts';
import { renderApp } from '../test/render.tsx';

function storeWith(count: number) {
  const store = emptyStore();
  for (let i = 0; i < count; i += 1) {
    store.leads.push(
      buildLead({
        firstName: `Lead${String(i).padStart(2, '0')}`,
        email: `lead${i}@example.com`,
        company: i % 2 ? 'Harbor Labs' : 'Tala Logistics',
        status: i % 3 ? 'new' : 'contacted',
        tags: i === 0 ? ['webinar'] : [],
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
      }),
    );
  }
  return store;
}

describe('Leads list', () => {
  it('lists leads newest first with a link to each', async () => {
    renderApp('/leads', storeWith(3));
    expect(await screen.findByText('Showing 1–3 of 3 leads')).toBeInTheDocument();
    const rows = within(screen.getByRole('table', { name: 'Leads' }))
      .getAllByRole('row')
      .slice(1);
    expect(rows.map((row) => within(row).getByRole('link').textContent)).toEqual([
      'Lead02',
      'Lead01',
      'Lead00',
    ]);
    expect(document.title).toBe('Leads · Followtide');
  });

  it('searches and filters through the URL, so results can be shared and revisited', async () => {
    const { user, router } = renderApp('/leads', storeWith(6));
    await screen.findByText('Showing 1–6 of 6 leads');

    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'harbor');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'New');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText('Showing 1–2 of 2 leads')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?q=harbor&status=new');
  });

  it('explains empty results and offers a way out', async () => {
    const { user } = renderApp('/leads?q=nobody', storeWith(2));
    expect(await screen.findByText('No leads match these filters.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Clear the filters' }));
    expect(await screen.findByText('Showing 1–2 of 2 leads')).toBeInTheDocument();
  });

  it('points to adding or importing when there are no leads at all', async () => {
    renderApp('/leads');
    expect(await screen.findByText('No leads yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'import a CSV file' })).toHaveAttribute(
      'href',
      '/leads/import',
    );
  });

  it('pages through results', async () => {
    const { user } = renderApp('/leads', storeWith(30));
    expect(await screen.findByText('Showing 1–25 of 30 leads')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Next page' }));
    expect(await screen.findByText('Showing 26–30 of 30 leads')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Previous page' })).toBeInTheDocument();
  });

  it('selects leads one by one or the whole page, using only the keyboard', async () => {
    const { user } = renderApp('/leads', storeWith(3));
    await screen.findByText('Showing 1–3 of 3 leads');
    const selectAll = screen.getByRole('checkbox', { name: 'Select all leads on this page' });

    screen.getByRole('checkbox', { name: 'Select Lead01' }).focus();
    await user.keyboard(' ');
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    expect(selectAll).toBePartiallyChecked();

    selectAll.focus();
    await user.keyboard(' ');
    expect(screen.getByText('3 selected')).toBeInTheDocument();
    expect(selectAll).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(selectAll).not.toBeChecked();
  });

  it('shows an error with a retry when the API fails', async () => {
    const failOnce = http.get(
      '/api/leads',
      () =>
        HttpResponse.json(
          { error: { code: 'internal_error', message: 'Internal server error' } },
          { status: 500 },
        ),
      { once: true },
    );
    const { user } = renderApp('/leads', storeWith(1), [failOnce]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Internal server error');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Showing 1–1 of 1 leads')).toBeInTheDocument();
  });
});
