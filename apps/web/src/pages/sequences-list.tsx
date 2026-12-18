import { Link, useSearchParams } from 'react-router';
import { useSequences } from '../api/sequences.ts';
import { Loading, QueryError } from '../components/feedback.tsx';
import { usePageTitle } from '../components/layout.tsx';
import { channelLabels, formatSendWindow } from '../format.ts';

export function SequencesPage() {
  usePageTitle('Sequences');
  const [params] = useSearchParams();
  const archived = params.get('status') === 'archived';
  const sequences = useSequences(archived ? 'archived' : 'active');

  return (
    <>
      <div className="page-header">
        <h1>Sequences</h1>
        <Link className="button" to="/sequences/new">
          New sequence
        </Link>
      </div>
      <nav aria-label="Sequence status" className="tabs">
        <Link to="/sequences" aria-current={archived ? undefined : 'page'}>
          Active
        </Link>
        <Link to="/sequences?status=archived" aria-current={archived ? 'page' : undefined}>
          Archived
        </Link>
      </nav>

      {sequences.isPending ? (
        <Loading label="Loading sequences" />
      ) : sequences.isError ? (
        <QueryError error={sequences.error} onRetry={() => void sequences.refetch()} />
      ) : sequences.data.length === 0 ? (
        <p>
          {archived ? (
            'No archived sequences.'
          ) : (
            <>
              No sequences yet. <Link to="/sequences/new">Create the first one</Link>.
            </>
          )}
        </p>
      ) : (
        <table className="table">
          <caption className="visually-hidden">
            {archived ? 'Archived' : 'Active'} sequences
          </caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Steps</th>
              <th scope="col">Active</th>
              <th scope="col" className="hide-narrow">
                Completed
              </th>
              <th scope="col" className="hide-narrow">
                Stopped
              </th>
            </tr>
          </thead>
          <tbody>
            {sequences.data.map((sequence) => (
              <tr key={sequence.id}>
                <th scope="row">
                  <Link to={`/sequences/${sequence.id}`}>{sequence.name}</Link>
                  <span className="secondary">{formatSendWindow(sequence.sendWindow)}</span>
                </th>
                <td>
                  {sequence.steps.length}
                  <span className="secondary">
                    {[...new Set(sequence.steps.map((step) => channelLabels[step.channel]))].join(
                      ', ',
                    )}
                  </span>
                </td>
                <td>{sequence.enrollmentCounts.active}</td>
                <td className="hide-narrow">{sequence.enrollmentCounts.completed}</td>
                <td className="hide-narrow">{sequence.enrollmentCounts.stopped}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
