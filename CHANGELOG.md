# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-12-18

First release.

### Added

- Contribution workflow: issue and pull request templates, contributing guide, Dependabot and
  architecture decision records.
- API foundation: environment configuration validated at start-up, structured JSON logging with
  request ids, a consistent JSON error envelope, `/healthz` and `/readyz` endpoints, and
  PostgreSQL migrations with Drizzle.
- Lead management API: create, list with search, status and tag filters and paging, view with an
  activity timeline, and update. Emails are normalised, phone numbers stored in E.164, time zones
  validated, and duplicates rejected with 409.
- CSV lead import with header aliases, per-row validation and line numbers, duplicate detection
  within the file, a dry-run mode, and upserts that fill in missing contact details but never
  replace existing ones.
- Sequences of email and SMS steps with delays, templates with `{{variable|fallback}}`
  placeholders validated on save, per-sequence send windows, and SMS segment estimation for GSM-7
  and UCS-2.
- Enrolment of up to 1,000 leads at a time with skip reasons, a planner that turns due steps into
  queued messages inside each lead's local send window (daylight-saving aware), and automatic
  stops when a lead replies, books a meeting, is disqualified, or the sequence is archived.
- Delivery worker: email through any SMTP server, SMS through Twilio (or a log-only sender for
  local development), per-channel rate limits, retries with exponential backoff only when the
  provider certainly did not accept the message, recovery of messages stuck mid-send, and
  graceful shutdown.
- Opt-outs: signed one-click unsubscribe links and `List-Unsubscribe` headers on every email, a
  STOP footer on every SMS, and signed Twilio webhooks for delivery status, STOP/START keywords
  and replies. Any opt-out or reply stops the lead's sequences at once.
- Meetings: book a Zoom call from a lead (Server-to-Server OAuth with token caching), which marks
  the lead `meeting_booked`, stops their sequences and queues an invite email with the join link
  shown in the lead's time zone. A fake provider is used when Zoom is not configured.
- Web app (React, Vite, React Router, TanStack Query): leads list with search, status and tag
  filters, pagination and multi-select; lead detail with consent, status and activity timeline;
  an add-lead form with an error summary linked to each field; and CSV import with a dry-run
  preview of rejected rows before anything is saved.
- Sequence builder with keyboard reordering, per-step server errors, a live SMS segment counter
  and previews for a sample lead; sequence list and detail with archiving; enrolment of selected
  leads with a summary of who was skipped and why; a message log; and an overview page. Backed by
  new `GET /api/messages` and `GET /api/stats` endpoints.
- One-command stack: `docker compose up --build` (or `make up`) runs PostgreSQL, Mailpit, the API,
  the worker and the web app behind nginx, as non-root users, with synthetic demo data that is
  added only to an empty database.
- End-to-end tests in Chromium covering CSV import, sequence creation, enrolment, delivery to
  Mailpit and unsubscribing, plus axe accessibility checks on every page at phone and desktop
  widths and keyboard-only checks. They run in CI as a required `e2e` check.
- A static demo on GitHub Pages that runs the web app against a simulated API in the browser, with
  the same synthetic data as the local stack.
- README with screenshots, an architecture overview, quick start and a map from skills to code, and
  a decision record explaining why 1.0 has no built-in authentication.

### Fixed

- Enrolling from the leads list says when sequences are loading, and shows an error with a retry
  button if they cannot be loaded, instead of a form that silently does nothing.
- The lead list says "Showing 1 lead" instead of "Showing 1–1 of 1 leads".
- The in-memory API used by tests and the demo now gives imported leads an empty tag list and
  stops enrolments when a lead's status is set to replied, meeting booked or disqualified, as the
  real API does.
- `@followtide/shared` now declares its `zod` dependency instead of relying on hoisting.
- Creating a lead reports a missing email or phone together with other problems, not after them.

[Unreleased]: https://github.com/clintgalendez/followtide/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/clintgalendez/followtide/releases/tag/v1.0.0
