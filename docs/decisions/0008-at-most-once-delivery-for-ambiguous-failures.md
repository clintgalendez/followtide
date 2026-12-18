# 8. At-most-once delivery for ambiguous failures

- Status: Accepted
- Date: 2026-12-18

## Context

Sending a message is a call to an external system that cannot be part of our database
transaction. Some failures are clear: the connection was refused, or the provider answered "rate
limited" or "invalid number". Others are ambiguous: the request went out but no answer came back,
or the worker process died between the provider accepting the message and our database recording
it. Neither SMTP nor Twilio's Messages API offers an idempotency key we could send to make retries
safe.

For an ambiguous failure, we must choose between two risks: retrying may send a duplicate, and not
retrying may miss a message. In outreach, a duplicate looks careless to a prospect and can earn a
spam report. A missed follow-up is invisible to the recipient and visible to the operator, who can
re-send it.

## Decision

Retry only when the provider certainly did not accept the message. Everything else fails once and
is shown to the operator.

| Situation                                                         | Outcome                   |
| ----------------------------------------------------------------- | ------------------------- |
| Connection refused, DNS failure, connect or greeting timeout      | Retry with backoff        |
| HTTP 429 or 5xx from Twilio; SMTP 4xx reply (and 503)             | Retry with backoff        |
| HTTP 4xx from Twilio; SMTP 5xx reply                              | Fail                      |
| Request sent, no response (timeout, connection lost during DATA)  | Fail as "outcome unknown" |
| Worker stopped while a message was `sending` (lease of 5 minutes) | Fail as "outcome unknown" |

Retries use exponential backoff from 30 seconds, capped at one hour, with jitter, up to
`MAX_SEND_ATTEMPTS`. The attempt counter increases when a message is claimed, so a message that
keeps crashing the worker cannot loop forever.

Twilio error 21610 means the recipient has blocked the sender at the carrier (they replied STOP).
It is treated as an SMS opt-out: the lead is marked opted out and their sequences stop.

## Consequences

- No automatic duplicates. The cost is that a small number of messages that may in fact have been
  delivered are marked failed and need an operator's attention.
- Twilio 5xx responses are retried. Twilio's documentation treats them as failures to create the
  message, but if one ever did create it, a duplicate is possible. This is accepted as rare.
- If a provider adds idempotency keys, ambiguous failures could become safe to retry.
