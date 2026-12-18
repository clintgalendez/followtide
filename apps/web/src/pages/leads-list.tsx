import { formatPhone, type Lead, type LeadStatus, leadStatuses } from '@followtide/shared';
import { type SubmitEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLeads } from '../api/leads.ts';
import { Loading, QueryError, StatusBadge } from '../components/feedback.tsx';
import { usePageTitle } from '../components/layout.tsx';
import { Pagination } from '../components/pagination.tsx';
import { formatDate, fullName, statusLabels } from '../format.ts';

const isStatus = (value: string | null): value is LeadStatus =>
  leadStatuses.includes(value as LeadStatus);

export function LeadsPage() {
  usePageTitle('Leads');
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q') ?? '';
  const tag = params.get('tag') ?? '';
  const statusParam = params.get('status');
  const status = isStatus(statusParam) ? statusParam : undefined;
  const leads = useLeads({ q, status, tag, page });
  const filtered = [q, status, tag].some(Boolean);

  function search(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const key of ['q', 'status', 'tag']) {
      const value = (form.get(key) as string | null)?.trim();
      if (value) next.set(key, value);
    }
    setParams(next);
  }

  return (
    <>
      <div className="page-header">
        <h1>Leads</h1>
        <div className="actions">
          <Link className="button" to="/leads/new">
            Add lead
          </Link>
          <Link className="button button-secondary" to="/leads/import">
            Import CSV
          </Link>
        </div>
      </div>

      {/* Keyed on the URL so the inputs reset when the user navigates back or forward. */}
      <form
        key={params.toString()}
        role="search"
        aria-label="Leads"
        className="filters"
        onSubmit={search}
      >
        <div className="field">
          <label htmlFor="q">Search</label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Name, email, company or phone"
          />
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status ?? ''}>
            <option value="">Any status</option>
            {leadStatuses.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="tag">Tag</label>
          <input id="tag" name="tag" defaultValue={tag} />
        </div>
        <button type="submit" className="button">
          Search
        </button>
      </form>

      {leads.isPending ? (
        <Loading label="Loading leads" />
      ) : leads.isError ? (
        <QueryError error={leads.error} onRetry={() => void leads.refetch()} />
      ) : (
        <LeadResults {...leads.data} filtered={filtered} />
      )}
    </>
  );
}

interface LeadResultsProps {
  items: Lead[];
  total: number;
  page: number;
  pageSize: number;
  filtered: boolean;
}

function LeadResults({ items, total, page, pageSize, filtered }: LeadResultsProps) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const first = (page - 1) * pageSize + 1;
  const last = first + items.length - 1;
  const selectedOnPage = items.filter((lead) => selected.has(lead.id)).length;
  const allOnPage = items.length > 0 && selectedOnPage === items.length;

  function toggle(ids: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  return (
    <>
      <div className="results-bar">
        <p aria-live="polite" className="results-summary">
          {total === 0
            ? filtered
              ? 'No leads match these filters.'
              : 'No leads yet.'
            : `Showing ${first}–${last} of ${total} leads`}
        </p>
        <p aria-live="polite" className="selection-status">
          {selected.size > 0 ? `${selected.size} selected` : ''}
        </p>
        {selected.size > 0 && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setSelected(new Set());
            }}
          >
            Clear selection
          </button>
        )}
      </div>
      {total === 0 ? (
        <p>
          {filtered ? (
            <Link to="/leads">Clear the filters</Link>
          ) : (
            <>
              <Link to="/leads/new">Add a lead</Link> or{' '}
              <Link to="/leads/import">import a CSV file</Link>.
            </>
          )}
        </p>
      ) : (
        <>
          <table className="table">
            <caption className="visually-hidden">Leads</caption>
            <thead>
              <tr>
                <th scope="col" className="select-cell">
                  <input
                    type="checkbox"
                    aria-label="Select all leads on this page"
                    checked={allOnPage}
                    ref={(input) => {
                      if (input) input.indeterminate = selectedOnPage > 0 && !allOnPage;
                    }}
                    onChange={(event) => {
                      toggle(
                        items.map((lead) => lead.id),
                        event.target.checked,
                      );
                    }}
                  />
                </th>
                <th scope="col">Name</th>
                <th scope="col" className="hide-narrow">
                  Company
                </th>
                <th scope="col">Status</th>
                <th scope="col" className="hide-narrow">
                  Tags
                </th>
                <th scope="col" className="hide-narrow">
                  Added
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((lead) => (
                <tr key={lead.id}>
                  <td className="select-cell">
                    <input
                      type="checkbox"
                      aria-label={`Select ${fullName(lead)}`}
                      checked={selected.has(lead.id)}
                      onChange={(event) => {
                        toggle([lead.id], event.target.checked);
                      }}
                    />
                  </td>
                  <th scope="row">
                    <Link to={`/leads/${lead.id}`}>{fullName(lead)}</Link>
                    <span className="secondary">
                      {lead.email ?? (lead.phone ? formatPhone(lead.phone) : '')}
                    </span>
                  </th>
                  <td className="hide-narrow">{lead.company}</td>
                  <td>
                    <StatusBadge status={lead.status} />
                  </td>
                  <td className="hide-narrow">
                    {lead.tags.length > 0 && (
                      <ul className="tags" aria-label="Tags">
                        {lead.tags.map((tag) => (
                          <li key={tag}>{tag}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="hide-narrow">
                    <time dateTime={lead.createdAt}>{formatDate(lead.createdAt)}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={page} pageSize={pageSize} total={total} />
        </>
      )}
    </>
  );
}
