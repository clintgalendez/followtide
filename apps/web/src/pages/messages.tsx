import {
  type Channel,
  channels,
  type MessageListItem,
  type MessageStatus,
  formatPhone,
  messageStatuses,
} from '@followtide/shared';
import type { SubmitEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMessages } from '../api/sequences.ts';
import { Loading, QueryError } from '../components/feedback.tsx';
import { usePageTitle } from '../components/layout.tsx';
import { Pagination } from '../components/pagination.tsx';
import { channelLabels, formatDateTime, messageStatusLabels } from '../format.ts';

const isStatus = (value: string | null): value is MessageStatus =>
  messageStatuses.includes(value as MessageStatus);
const isChannel = (value: string | null): value is Channel => channels.includes(value as Channel);

export function MessagesPage() {
  usePageTitle('Messages');
  const [params, setParams] = useSearchParams();
  const statusParam = params.get('status');
  const channelParam = params.get('channel');
  const status = isStatus(statusParam) ? statusParam : undefined;
  const channel = isChannel(channelParam) ? channelParam : undefined;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const messages = useMessages({ status, channel, page });

  function filter(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const key of ['status', 'channel']) {
      const value = form.get(key);
      if (typeof value === 'string' && value !== '') next.set(key, value);
    }
    setParams(next);
  }

  return (
    <>
      <h1>Messages</h1>
      <p>Every email and SMS the system has queued, sent or held back, newest first.</p>
      <form
        key={params.toString()}
        className="filters"
        aria-label="Filter messages"
        onSubmit={filter}
      >
        <div className="field">
          <label htmlFor="message-status">Status</label>
          <select id="message-status" name="status" defaultValue={status ?? ''}>
            <option value="">Any status</option>
            {messageStatuses.map((value) => (
              <option key={value} value={value}>
                {messageStatusLabels[value]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="message-channel">Channel</label>
          <select id="message-channel" name="channel" defaultValue={channel ?? ''}>
            <option value="">Email and SMS</option>
            {channels.map((value) => (
              <option key={value} value={value}>
                {channelLabels[value]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="button">
          Filter
        </button>
      </form>

      {messages.isPending ? (
        <Loading label="Loading messages" />
      ) : messages.isError ? (
        <QueryError error={messages.error} onRetry={() => void messages.refetch()} />
      ) : (
        <>
          <p aria-live="polite" className="results-summary">
            {messages.data.total === 0
              ? 'No messages match.'
              : `${messages.data.total} ${messages.data.total === 1 ? 'message' : 'messages'}`}
          </p>
          {messages.data.items.length > 0 && (
            <table className="table">
              <caption className="visually-hidden">Messages</caption>
              <thead>
                <tr>
                  <th scope="col">Message</th>
                  <th scope="col">Lead</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="hide-narrow">
                    When
                  </th>
                </tr>
              </thead>
              <tbody>
                {messages.data.items.map((message) => (
                  <MessageRow key={message.id} message={message} />
                ))}
              </tbody>
            </table>
          )}
          <Pagination {...messages.data} />
        </>
      )}
    </>
  );
}

function MessageRow({ message }: { message: MessageListItem }) {
  const source =
    message.sequenceName === null
      ? 'Meeting invite'
      : `${message.sequenceName}, step ${(message.stepPosition ?? 0) + 1}`;
  const when = message.sentAt ?? message.nextAttemptAt ?? message.createdAt;
  return (
    <tr>
      <th scope="row">
        {channelLabels[message.channel]}: {message.subject ?? excerpt(message.body)}
        <span className="secondary">{source}</span>
      </th>
      <td>
        <Link to={`/leads/${message.leadId}`}>{message.leadName}</Link>
        {message.toAddress && (
          <span className="secondary">
            {message.channel === 'sms' ? formatPhone(message.toAddress) : message.toAddress}
          </span>
        )}
      </td>
      <td>
        <span className={`badge badge-message-${message.status}`}>
          {messageStatusLabels[message.status]}
        </span>
        {message.error && <span className="secondary">{message.error}</span>}
      </td>
      <td className="hide-narrow">
        <time dateTime={when}>{formatDateTime(when)}</time>
      </td>
    </tr>
  );
}

const excerpt = (text: string) => (text.length > 60 ? `${text.slice(0, 57)}…` : text);
