import { formatPhone, type LeadDetail, type LeadStatus, leadStatuses } from '@followtide/shared';
import { type SubmitEvent, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../api/client.ts';
import { useLead, useUpdateLead } from '../api/leads.ts';
import { errorMessage, Loading, QueryError, StatusBadge } from '../components/feedback.tsx';
import { usePageTitle } from '../components/layout.tsx';
import {
  describeActivity,
  formatDateTime,
  fullName,
  statusLabels,
  stopReasonLabel,
} from '../format.ts';

export function LeadDetailPage() {
  const { id = '' } = useParams();
  const lead = useLead(id);
  usePageTitle(lead.data ? fullName(lead.data) : 'Lead');

  if (lead.isPending) return <Loading label="Loading lead" />;
  if (lead.isError) {
    if (lead.error instanceof ApiError && lead.error.status === 404) {
      return (
        <>
          <h1>Lead not found</h1>
          <p>
            It may have been removed, or the link is wrong. <Link to="/leads">Back to leads</Link>
          </p>
        </>
      );
    }
    return <QueryError error={lead.error} onRetry={() => void lead.refetch()} />;
  }
  return <LeadView lead={lead.data} />;
}

function LeadView({ lead }: { lead: LeadDetail }) {
  return (
    <>
      <p className="breadcrumb">
        <Link to="/leads">Leads</Link>
      </p>
      <div className="page-header">
        <h1>{fullName(lead)}</h1>
        <StatusBadge status={lead.status} />
      </div>

      <div className="detail-grid">
        <section aria-labelledby="contact-title" className="panel">
          <h2 id="contact-title">Contact</h2>
          <dl className="details">
            <dt>Email</dt>
            <dd>{lead.email ?? '—'}</dd>
            <dt>Phone</dt>
            <dd>{lead.phone ? formatPhone(lead.phone) : '—'}</dd>
            <dt>Company</dt>
            <dd>{lead.company ?? '—'}</dd>
            <dt>Time zone</dt>
            <dd>{lead.timeZone}</dd>
            <dt>Tags</dt>
            <dd>{lead.tags.length > 0 ? lead.tags.join(', ') : '—'}</dd>
            <dt>Added</dt>
            <dd>
              {formatDateTime(lead.createdAt)} (
              {lead.source === 'import' ? 'imported' : 'added by hand'})
            </dd>
          </dl>
        </section>

        <section aria-labelledby="consent-title" className="panel">
          <h2 id="consent-title">Consent</h2>
          <dl className="details">
            <dt>Email</dt>
            <dd>
              {lead.emailUnsubscribedAt
                ? `Unsubscribed on ${formatDateTime(lead.emailUnsubscribedAt)}`
                : 'Subscribed'}
            </dd>
            <dt>SMS</dt>
            <dd>
              {lead.smsOptedOutAt
                ? `Opted out on ${formatDateTime(lead.smsOptedOutAt)}`
                : 'Can receive SMS'}
            </dd>
          </dl>
        </section>
      </div>

      <section aria-labelledby="status-title" className="panel">
        <h2 id="status-title">Status</h2>
        <p className="hint">
          Replied, Meeting booked and Disqualified stop any sequences the lead is in.
        </p>
        <StatusForm lead={lead} />
      </section>

      <section aria-labelledby="sequences-title" className="panel">
        <h2 id="sequences-title">Sequences</h2>
        {lead.enrollments.length === 0 ? (
          <p>Not enrolled in any sequence.</p>
        ) : (
          <ul className="plain-list">
            {lead.enrollments.map((enrollment) => (
              <li key={enrollment.id}>
                <strong>{enrollment.sequenceName}</strong>:{' '}
                {enrollment.status === 'active'
                  ? `active, step ${enrollment.nextStep + 1}${
                      enrollment.nextRunAt ? ` due ${formatDateTime(enrollment.nextRunAt)}` : ''
                    }`
                  : enrollment.status === 'completed'
                    ? 'completed'
                    : `stopped because ${stopReasonLabel(enrollment.stopReason)}`}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="activity-title" className="panel">
        <h2 id="activity-title">Activity</h2>
        <ol className="timeline">
          {lead.activities.map((activity) => (
            <li key={activity.id}>
              <span>{describeActivity(activity)}</span>
              <time dateTime={activity.occurredAt}>{formatDateTime(activity.occurredAt)}</time>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function StatusForm({ lead }: { lead: LeadDetail }) {
  const update = useUpdateLead(lead.id);
  const [status, setStatus] = useState<LeadStatus>(lead.status);
  const [saved, setSaved] = useState(false);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    setSaved(false);
    // The button stays enabled (disabling it would drop keyboard focus), so guard here instead.
    if (update.isPending || status === lead.status) return;
    update.mutate(
      { status },
      {
        onSuccess: () => {
          setSaved(true);
        },
      },
    );
  }

  return (
    <form className="inline-form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="lead-status">Status</label>
        <select
          id="lead-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as LeadStatus);
          }}
        >
          {leadStatuses.map((value) => (
            <option key={value} value={value}>
              {statusLabels[value]}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="button">
        Update status
      </button>
      <p role="status" className="form-status">
        {saved ? 'Status updated.' : ''}
      </p>
      {update.isError && (
        <p role="alert" className="error-message">
          {errorMessage(update.error)}
        </p>
      )}
    </form>
  );
}
