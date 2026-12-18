import { enrollmentStatuses, leadStatuses, messageStatuses } from '@followtide/shared';
import { Link } from 'react-router';
import { useStats } from '../api/sequences.ts';
import { Loading, QueryError } from '../components/feedback.tsx';
import { usePageTitle } from '../components/layout.tsx';
import { messageStatusLabels, statusLabels } from '../format.ts';

const enrollmentLabels = { active: 'Active', completed: 'Completed', stopped: 'Stopped' };
const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

export function OverviewPage() {
  usePageTitle('Overview');
  const stats = useStats();
  if (stats.isPending) return <Loading label="Loading overview" />;
  if (stats.isError) return <QueryError error={stats.error} onRetry={() => void stats.refetch()} />;
  const { leads, enrollments, messages } = stats.data;

  return (
    <>
      <h1>Overview</h1>
      {sum(leads) === 0 && (
        <div className="panel">
          <h2>Get started</h2>
          <ol>
            <li>
              <Link to="/leads/import">Import leads from a CSV file</Link> or{' '}
              <Link to="/leads/new">add one by hand</Link>.
            </li>
            <li>
              <Link to="/sequences/new">Create a sequence</Link> of emails and texts.
            </li>
            <li>Select leads on the leads page and enrol them.</li>
          </ol>
        </div>
      )}
      <div className="overview-grid">
        <section aria-labelledby="leads-title" className="panel">
          <h2 id="leads-title">
            <Link to="/leads">Leads</Link>
          </h2>
          <dl className="stats">
            <div>
              <dt>Total</dt>
              <dd>{sum(leads)}</dd>
            </div>
            {leadStatuses.map((status) => (
              <div key={status}>
                <dt>{statusLabels[status]}</dt>
                <dd>
                  <Link to={`/leads?status=${status}`}>
                    {leads[status]}{' '}
                    <span className="visually-hidden">{statusLabels[status]} leads</span>
                  </Link>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="enrolments-title" className="panel">
          <h2 id="enrolments-title">
            <Link to="/sequences">Enrolments</Link>
          </h2>
          <dl className="stats">
            {enrollmentStatuses.map((status) => (
              <div key={status}>
                <dt>{enrollmentLabels[status]}</dt>
                <dd>{enrollments[status]}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="messages-title" className="panel">
          <h2 id="messages-title">
            <Link to="/messages">Messages</Link>
          </h2>
          <dl className="stats">
            {messageStatuses.map((status) => (
              <div key={status}>
                <dt>{messageStatusLabels[status]}</dt>
                <dd>
                  <Link to={`/messages?status=${status}`}>
                    {messages[status]}{' '}
                    <span className="visually-hidden">{messageStatusLabels[status]} messages</span>
                  </Link>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </>
  );
}
