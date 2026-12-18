import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildLead, emptyStore } from '../mocks/store.ts';
import { renderApp } from '../test/render.tsx';

const csv = [
  'First name,Email,Phone,Favourite colour',
  'Ana,ana@example.com,,blue',
  'Marco,marco@example.com,,green',
  ',nobody@example.com,,red',
  'Existing,existing@example.com,,',
].join('\n');

describe('Import leads', () => {
  it('previews a dry run, then imports only after confirmation', async () => {
    const store = emptyStore();
    store.leads.push(buildLead({ firstName: 'Existing', email: 'existing@example.com' }));
    const { user } = renderApp('/leads/import', store);

    await user.upload(
      await screen.findByLabelText('CSV file'),
      new File([csv], 'leads.csv', { type: 'text/csv' }),
    );
    await user.click(screen.getByRole('button', { name: 'Check file' }));

    const heading = await screen.findByRole('heading', { name: 'Check before importing' });
    expect(heading).toHaveFocus();
    expect(store.leads).toHaveLength(1);
    const preview = screen.getByRole('region', { name: 'Check before importing' });
    expect(within(preview).getByText('Favourite colour', { exact: false })).toBeInTheDocument();
    const rejected = within(preview).getByRole('table', { name: 'Rejected rows' });
    expect(within(rejected).getByRole('rowheader')).toHaveTextContent('4');

    await user.click(within(preview).getByRole('button', { name: 'Import 2 leads' }));
    expect(await screen.findByRole('heading', { name: 'Import complete' })).toHaveFocus();
    expect(store.leads.map((lead) => lead.firstName)).toEqual(['Existing', 'Ana', 'Marco']);

    // Imported leads appear in the list, even though the file had no tags column.
    await user.click(screen.getByRole('link', { name: 'View leads' }));
    expect(await screen.findByRole('link', { name: 'Marco' })).toBeInTheDocument();
  });

  it('asks for a file before checking', async () => {
    const { user } = renderApp('/leads/import');
    await user.click(await screen.findByRole('button', { name: 'Check file' }));
    expect(screen.getByLabelText('CSV file')).toHaveAccessibleDescription(
      'Up to 5,000 rows and 2 MB. Nothing is saved until you confirm. Error: Choose a CSV file to import.',
    );
  });

  it('reports a file the server cannot read', async () => {
    const { user } = renderApp('/leads/import');
    await user.upload(await screen.findByLabelText('CSV file'), new File(['Name\nAna'], 'bad.csv'));
    await user.click(screen.getByRole('button', { name: 'Check file' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The file needs a "First name" column',
    );
  });
});
