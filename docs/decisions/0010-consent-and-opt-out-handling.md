# 10. Consent and opt-out handling

- Status: Accepted
- Date: 2026-12-18

## Context

Outreach tools are judged by how they treat people who want to stop hearing from them. Mailbox
providers now expect one-click unsubscribe for bulk mail (RFC 8058), and SMS carriers and Twilio
enforce STOP keywords. Rules differ by country (for example the Philippines' Data Privacy Act, the
US TCPA and CAN-SPAM), and this project cannot give legal advice. It can make the respectful
behaviour the default and hard to bypass.

## Decision

- **Every message carries a way out.** Emails end with an unsubscribe link and carry
  `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers. Every SMS
  ends with "Reply STOP to opt out." The footers are added when the message is composed, so the
  stored message is exactly what was sent, and sequence authors cannot remove them.
- **Unsubscribe links are signed, not stored.** The token is the lead id plus an HMAC-SHA256
  signature keyed with `UNSUBSCRIBE_SECRET`. Verification is constant-time. Tokens do not expire,
  because an unsubscribe link in an old email should keep working. Rotating the secret voids
  them, which the configuration comment points out.
- **Opening a link never unsubscribes.** `GET` shows a confirmation page; only `POST` acts. Mail
  security scanners open links in emails, and a `GET` that unsubscribed would remove people who
  never asked. RFC 8058 one-click requests are `POST`s, in either form encoding.
- **Twilio webhooks must be signed.** Requests without a valid `X-Twilio-Signature` get 403 and
  change nothing. The signature is computed over `PUBLIC_BASE_URL` plus the request path, because
  Twilio signs the public URL it called, which differs from the internal one behind a proxy.
  Without `TWILIO_AUTH_TOKEN` the endpoints answer 503, not "accept everything".
- **Opting out stops everything at once.** An email unsubscribe, an SMS STOP (or Twilio error 21610) and a reply each stop the lead's active enrolments and cancel their queued messages in
  the same transaction. The dispatcher also re-checks consent immediately before every send.
- **A reply hands the lead to a person.** Any inbound SMS that is not a keyword marks the lead
  `replied` and stops automation. Twilio already answers STOP and START itself, so the webhook
  returns an empty TwiML response rather than a second confirmation.

## Consequences

- An email unsubscribe stops SMS steps in the same sequence too. That is deliberately
  conservative: someone who unsubscribes rarely wants a text instead.
- Inbound email replies are not detected in v1; an operator marks the lead as replied. Reading
  replies would need an inbound mail provider or IMAP polling.
- Twilio's opt-out keyword list is configurable per Messaging Service. We mirror the defaults; a
  custom list would need the same change here.
