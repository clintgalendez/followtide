# 6. PostgreSQL as the work queue

- Status: Accepted
- Date: 2026-12-18

## Context

Two kinds of background work exist: planning due sequence steps into messages, and delivering
queued messages through providers. Both need to survive restarts, run on more than one worker
without doing the same item twice, and stay consistent with the data they act on (a lead who
replies must not be messaged by a job queued a second earlier).

The usual options are a dedicated broker (Redis with BullMQ, RabbitMQ, SQS) or the database the
data already lives in.

## Decision

Use PostgreSQL tables as the queue:

- `enrollments.next_run_at` is the planning queue; `messages` with `status = 'queued'` and
  `next_attempt_at` is the delivery queue. Partial indexes cover only the rows waiting for work.
- Workers claim rows with `SELECT ... FOR UPDATE SKIP LOCKED LIMIT n` inside a transaction.
  Concurrent workers skip each other's rows instead of blocking or double-claiming.
- Idempotency comes from constraints, not from code paths: a unique index on
  `(enrollment_id, step_id)` means a replayed planning step cannot create a second message.
- State changes that must stop work (a reply, an unsubscribe, an archive) happen in the same
  transaction that cancels the affected queued messages.

## Consequences

- One fewer service to run, secure, back up and monitor. Local setup and CI need only Postgres.
- Queue state and business state commit together, so there is no window in which a job exists for
  data that was rolled back, or the reverse.
- Throughput is bounded by Postgres. With batches of 100 and a poll every few seconds this is far
  beyond the expected volume (thousands of messages a day). If that changes, the claim queries
  are the only code that would move to a broker.
- Polling adds up to one poll interval of latency, which does not matter for outreach that is
  scheduled hours or days ahead.
