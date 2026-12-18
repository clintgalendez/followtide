import type { Sequence } from '@followtide/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../api/client.ts';
import { useArchiveSequence, useSequence } from '../api/sequences.ts';
import { errorMessage, Loading, QueryError } from '../components/feedback.tsx';
import { usePageTitle } from '../components/layout.tsx';
import { channelLabels, formatDelay, formatSendWindow } from '../format.ts';

export function SequenceDetailPage() {
  const { id = '' } = useParams();
  const sequence = useSequence(id);
  usePageTitle(sequence.data?.name ?? 'Sequence');

  if (sequence.isPending) return <Loading label="Loading sequence" />;
  if (sequence.isError) {
    if (sequence.error instanceof ApiError && sequence.error.status === 404) {
      return (
        <>
          <h1>Sequence not found</h1>
          <p>
            <Link to="/sequences">Back to sequences</Link>
          </p>
        </>
      );
    }
    return <QueryError error={sequence.error} onRetry={() => void sequence.refetch()} />;
  }
  return <SequenceView sequence={sequence.data} />;
}

function SequenceView({ sequence }: { sequence: Sequence }) {
  const counts = sequence.enrollmentCounts;
  return (
    <>
      <p className="breadcrumb">
        <Link to="/sequences">Sequences</Link>
      </p>
      <div className="page-header">
        <h1>{sequence.name}</h1>
        {sequence.status === 'archived' && (
          <span className="badge badge-disqualified">Archived</span>
        )}
      </div>
      <p>{formatSendWindow(sequence.sendWindow)}.</p>

      <section aria-labelledby="enrolments-title" className="panel">
        <h2 id="enrolments-title">Enrolments</h2>
        <dl className="stats">
          <div>
            <dt>Active</dt>
            <dd>{counts.active}</dd>
          </div>
          <div>
            <dt>Completed</dt>
            <dd>{counts.completed}</dd>
          </div>
          <div>
            <dt>Stopped</dt>
            <dd>{counts.stopped}</dd>
          </div>
        </dl>
        {sequence.status === 'active' && (
          <p className="hint">
            To enrol leads, select them on the <Link to="/leads">leads page</Link>.
          </p>
        )}
      </section>

      <section aria-labelledby="steps-title" className="panel">
        <h2 id="steps-title">Steps</h2>
        <ol className="steps">
          {sequence.steps.map((step) => (
            <li key={step.id} className="step-summary">
              <h3>
                Step {step.position + 1}: {channelLabels[step.channel]}
              </h3>
              <p className="secondary">
                {step.delayMinutes === 0
                  ? step.position === 0
                    ? 'Sent as soon as the lead is enrolled'
                    : 'Sent straight after the previous step'
                  : `Sent ${formatDelay(step.delayMinutes)} after ${
                      step.position === 0 ? 'enrolment' : 'the previous step'
                    }`}
              </p>
              {step.subject && (
                <p>
                  <strong>Subject:</strong> {step.subject}
                </p>
              )}
              <p className="preview-body">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {sequence.status === 'active' && <ArchivePanel sequence={sequence} />}
    </>
  );
}

function ArchivePanel({ sequence }: { sequence: Sequence }) {
  const archive = useArchiveSequence(sequence.id);
  const [confirming, setConfirming] = useState(false);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const active = sequence.enrollmentCounts.active;

  // Move focus into the confirmation when it appears, so keyboard users can act on it.
  useEffect(() => {
    if (confirming) confirmButton.current?.focus();
  }, [confirming]);

  return (
    <section aria-labelledby="archive-title" className="panel">
      <h2 id="archive-title">Archive</h2>
      <p>
        Archived sequences cannot take new enrolments. Steps cannot be edited, so archive and
        recreate a sequence to change it.
      </p>
      {confirming ? (
        <div className="confirm" role="group" aria-labelledby="archive-confirm-text">
          <p id="archive-confirm-text">
            {active > 0
              ? `This stops ${active} active ${active === 1 ? 'enrolment' : 'enrolments'} and cancels their queued messages.`
              : 'No leads are active in this sequence.'}
          </p>
          <div className="actions">
            <button
              ref={confirmButton}
              type="button"
              className="button button-danger"
              onClick={() => {
                if (!archive.isPending) archive.mutate();
              }}
            >
              {archive.isPending ? 'Archiving…' : 'Archive sequence'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="button button-secondary"
          onClick={() => {
            setConfirming(true);
          }}
        >
          Archive…
        </button>
      )}
      {archive.isError && (
        <p role="alert" className="error-message">
          {errorMessage(archive.error)}
        </p>
      )}
    </section>
  );
}
