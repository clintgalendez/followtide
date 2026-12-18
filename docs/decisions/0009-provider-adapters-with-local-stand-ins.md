# 9. Provider adapters with local stand-ins

- Status: Accepted
- Date: 2026-12-18

## Context

The system talks to SMTP, Twilio and (later) Zoom. The project must run and be fully testable
after `git clone`, with no accounts, API keys or network access, and without code paths that only
run in production.

## Decision

- Each provider sits behind a one-method interface (`EmailSender`, `SmsSender`) that returns a
  provider message id or throws a `DeliveryError` saying whether a retry is safe. The dispatcher
  depends only on these interfaces.
- Email always goes through real SMTP. Locally and in CI, the SMTP server is Mailpit, so tests
  exercise the real Nodemailer path, and a reviewer can read every email in Mailpit's web UI.
- SMS uses Twilio when `SMS_PROVIDER=twilio`, and otherwise a log-only sender that records a masked
  number and the length. The log sender is chosen explicitly; it is never a silent fallback when
  Twilio settings are missing, because the configuration check rejects that combination.
- Meetings use Zoom when `MEETING_PROVIDER=zoom`, and otherwise a fake provider that returns
  `meetings.example.com` join links. Booking calls the provider before touching the database, so a
  provider failure (reported as 502) leaves the lead unchanged.
- Twilio and Zoom clients are thin `fetch` wrappers rather than the official SDKs. We need one or
  two endpoints from each; a small client makes the HTTP contract visible in the code, and is
  tested against a local HTTP stub that asserts the exact request (path, auth header, form fields).

## Consequences

- Clone-and-run works with no credentials, and CI needs only Postgres and Mailpit.
- The Twilio client is verified against Twilio's documented contract, not against Twilio itself. A
  production rollout should include one manual send with real credentials, which the README
  describes.
- If more provider features are needed later (media messages, WhatsApp), adopting the official
  SDK behind the same interface is a local change.
