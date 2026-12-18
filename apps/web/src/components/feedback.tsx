import type { LeadStatus } from '@followtide/shared';
import { ApiError } from '../api/client.ts';
import { statusLabels } from '../format.ts';

export function StatusBadge({ status }: { status: LeadStatus }) {
  return <span className={`badge badge-${status}`}>{statusLabels[status]}</span>;
}

export function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="loading">
      {label}…
    </p>
  );
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}

export function QueryError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="alert alert-error">
      <p>{errorMessage(error)}</p>
      <button type="button" className="button button-secondary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
