# Followtide

[![CI](https://github.com/clintgalendez/followtide/actions/workflows/ci.yml/badge.svg)](https://github.com/clintgalendez/followtide/actions/workflows/ci.yml)
[![Demo](https://github.com/clintgalendez/followtide/actions/workflows/pages.yml/badge.svg)](https://clintgalendez.github.io/followtide/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Followtide is an outreach and automation platform for a small team. You keep a list of leads, build
email and SMS sequences, enrol leads, and a worker sends each step inside the lead's own business
hours. Replies, booked meetings and opt-outs stop the sequence. When a lead is interested, you
book a Zoom call from their page and the invite goes out through the same pipeline.

**[Try the live demo](https://clintgalendez.github.io/followtide/)**. It runs entirely in your
browser with made-up data, so nothing is sent.

![The overview page with lead, enrolment and message counts](docs/images/overview.png)

## The problem

Following up with leads by hand doesn't scale, and the usual shortcuts cause harm. A spreadsheet
plus a bulk-send tool messages people at 3 a.m. in their time zone, sends twice when something
retries, keeps going after someone replies, and ignores "STOP". Followtide automates the follow-up
while making the careful behaviour the default:

- **Right time:** each step waits for the send window in the **lead's** time zone, daylight saving
  included.
- **Never twice:** a message whose outcome is unknown is never resent automatically. Retries happen
  only when the provider certainly did not accept it.
- **Stops when it should:** a reply, a booked meeting, disqualification, an email unsubscribe or an
  SMS STOP ends the sequence, and consent is checked again at the moment of sending.
- **Easy to opt out:** one-click unsubscribe links (RFC 8058) signed per lead, plus STOP and START
  for SMS.

## Screenshots

| Leads, with two selected for enrolment                                      | Sequence builder with previews and the SMS counter                                      |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| ![The leads list with search, filters and selection](docs/images/leads.png) | ![Two sequence steps with previews for a sample lead](docs/images/sequence-builder.png) |

| A lead's consent, sequences and activity                                                | The message log                                                         |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![A lead whose sequence stopped when a meeting was booked](docs/images/lead-detail.png) | ![Sent messages with their sequence and step](docs/images/messages.png) |

An email from the demo data, as delivered to [Mailpit](https://mailpit.axllent.org) by the local
stack. The `Unsubscribe` link next to the sender comes from the `List-Unsubscribe` headers:

![A personalised email with an unsubscribe link in Mailpit](docs/images/mailpit.png)

All names, companies, addresses and numbers are synthetic: emails use the reserved `example.*`
domains, and phone numbers come from ranges reserved for fiction.

## Tech stack

| Layer        | Choice                                                                                  |
| ------------ | --------------------------------------------------------------------------------------- |
| Language     | TypeScript 6.0 in strict mode, end to end; Node.js 26 runs it directly (type stripping) |
| API          | Fastify 5, Zod 4 for validation, pino 10 for structured JSON logs                       |
| Data         | PostgreSQL 18 with Drizzle ORM 0.45 and versioned SQL migrations                        |
| Worker       | The same codebase; PostgreSQL is the job queue (`FOR UPDATE SKIP LOCKED`)               |
| Integrations | SMTP via Nodemailer 10, Twilio REST API, Zoom Server-to-Server OAuth                    |
| Web          | React 19, React Router 8, TanStack Query 5, Vite 8, plain CSS                           |
| Shared       | `packages/shared`: schemas, types, templates, CSV parsing and the consent rule          |
| Tests        | Vitest 5, Testing Library, Mock Service Worker 3, Playwright 1.66, axe-core             |
| Tooling      | npm workspaces, ESLint 10 (`strictTypeChecked`, `jsx-a11y`), Prettier, Dependabot       |
| Runtime      | Docker Compose, unprivileged nginx, GitHub Actions, GitHub Pages for the demo           |

[ADR 3](docs/decisions/0003-technology-stack.md) explains each choice and the alternatives.

## Architecture

Three processes share one PostgreSQL database. The **API** serves the dashboard's JSON API, the
public unsubscribe pages and the Twilio webhooks. The **worker** runs a loop: the _planner_ turns
due sequence steps into queued messages, and the _dispatcher_ claims queued messages and hands
them to a provider. The **web** app is a static single-page app; nginx serves it and proxies the
API, so the browser sees one origin.

```mermaid
flowchart LR
  UI["React dashboard"] -- "JSON over /api" --> API
  subgraph server ["Followtide"]
    API["API (Fastify)"]
    W["Worker: planner and dispatcher"]
    DB[("PostgreSQL: leads, sequences, enrolments, message queue")]
  end
  API <--> DB
  W <--> DB
  W -- "SMTP" --> MAIL["Email server (Mailpit locally)"]
  W -- "REST" --> TW["Twilio (log sender locally)"]
  API -- "OAuth, REST" --> ZOOM["Zoom (fake provider locally)"]
  TW -- "signed webhooks: status, STOP, replies" --> API
  LEAD(("Lead")) -- "signed unsubscribe link" --> API
  MAIL -.-> LEAD
  TW -.-> LEAD
```

Each message moves through these states. Every transition commits in one transaction, so a crash
at any point leaves a state the worker knows how to resume from.

```mermaid
stateDiagram-v2
  [*] --> queued: planner, inside the send window
  [*] --> skipped: planner, lead unreachable on the channel
  queued --> sending: dispatcher claims it
  queued --> cancelled: enrolment stopped
  sending --> cancelled: consent or status changed since planning
  sending --> sent: provider accepted
  sending --> queued: provider certainly did not accept (backoff with jitter)
  sending --> failed: permanent error, attempts used up, or outcome unknown
  sent --> delivered: Twilio status webhook
  sent --> failed: Twilio reports undelivered
```

Key decisions, each with its reasoning in [`docs/decisions/`](docs/decisions/):

- [PostgreSQL as the work queue](docs/decisions/0006-postgres-as-the-work-queue.md): one less
  service to run, and queueing a message commits in the same transaction as the enrolment change.
- [Send windows in the recipient's time zone](docs/decisions/0007-send-windows-in-the-recipients-time-zone.md),
  calculated with `Temporal`.
- [At-most-once delivery for ambiguous failures](docs/decisions/0008-at-most-once-delivery-for-ambiguous-failures.md):
  a duplicate outreach message does more harm than a missing one.
- [Provider adapters with local stand-ins](docs/decisions/0009-provider-adapters-with-local-stand-ins.md),
  so everything runs without accounts or keys.
- [Consent and opt-out handling](docs/decisions/0010-consent-and-opt-out-handling.md).
- [No built-in authentication in 1.0](docs/decisions/0013-no-built-in-authentication-in-1-0.md):
  run it on a private network or behind an authenticating proxy.

## Quick start

### Everything in Docker (one command)

Needs Docker with Compose. No Node.js, accounts or API keys.

```sh
git clone https://github.com/clintgalendez/followtide.git
cd followtide
docker compose up --build --wait    # or: make up
```

- Dashboard: <http://localhost:8080>
- Mailpit, which catches every email: <http://localhost:8025>

The first start applies migrations and adds the demo data: 20 leads in 13 time zones, two
sequences and a few outcomes. The "Webinar follow-up" sequence may send at any hour, so emails
show up in Mailpit within seconds. SMS goes to the worker log (`make logs`) instead of a phone.
Restarting keeps your data, and `make reset` deletes it.

### Local development

Needs Node.js 26 (see `.nvmrc`) and Docker for PostgreSQL and Mailpit.

```sh
npm ci
cp .env.example .env
make services                       # PostgreSQL and Mailpit (docker compose up -d --wait db mailpit)
npm run migrate
npm run seed                        # optional: the same demo data, added only to an empty database
npm run dev                         # API on http://localhost:3000
npm run dev:worker                  # in a second terminal
npm run dev:web                     # in a third: dashboard on http://localhost:5173
```

All configuration is in environment variables, listed with safe local values in
[`.env.example`](.env.example). To send for real, set `SMS_PROVIDER=twilio` and
`MEETING_PROVIDER=zoom` with their credentials, and point `SMTP_URL` at your mail server.

## Tests

| Command            | What it runs                                                                                           | Count |
| ------------------ | ------------------------------------------------------------------------------------------------------ | ----: |
| `npm test`         | API unit and integration tests against a real PostgreSQL and Mailpit                                   |   156 |
|                    | Web component tests with Testing Library and an in-memory API (Mock Service Worker)                    |    36 |
|                    | Shared package tests: validation, CSV parsing, templates, SMS segments, time zones                     |    62 |
| `npm run test:e2e` | Playwright in Chromium against the real API, worker and production build; axe and keyboard-only checks |    13 |

```sh
make services                       # the tests need PostgreSQL and Mailpit
npm test
npx playwright install chromium     # once
npm run test:e2e
make check                          # lint, format, typecheck, unit tests and build, as in CI
```

The integration and e2e tests create their own databases (`followtide_test`, `followtide_e2e`),
so they never touch development data. CI runs four required checks on every pull request:
**quality** (lint, format, typecheck, tests and build), **e2e**, **stack** (builds the images,
starts the stack from a clean checkout and waits for an email in Mailpit) and **demo build**.

## Project structure

```text
followtide/
├── apps/
│   ├── api/                      # Fastify API and the worker (one image, two commands)
│   │   ├── drizzle/              # SQL migrations
│   │   ├── src/
│   │   │   ├── automation/       # planner, dispatcher, send windows, backoff, message composition
│   │   │   ├── compliance/       # unsubscribe tokens and pages, opt-out actions
│   │   │   ├── db/               # schema, client, migrations runner, demo seed
│   │   │   ├── enrollments/      # enrolling leads and stopping enrolments
│   │   │   ├── http/             # error envelope, health checks
│   │   │   ├── leads/            # lead routes, service and CSV import
│   │   │   ├── meetings/         # booking Zoom meetings
│   │   │   ├── providers/        # SMTP, Twilio, log-only SMS, Zoom and fake meetings
│   │   │   ├── reporting/        # message log and stats
│   │   │   ├── sequences/        # sequences and steps
│   │   │   ├── webhooks/         # Twilio signature check, status and inbound messages
│   │   │   ├── app.ts            # builds the Fastify app from its dependencies
│   │   │   ├── server.ts         # API entry point
│   │   │   └── worker.ts         # worker entry point
│   │   └── test/                 # test database setup and helpers
│   └── web/                      # React dashboard
│       ├── src/
│       │   ├── api/              # typed client and TanStack Query hooks
│       │   ├── components/       # layout, form fields, error summary, pagination
│       │   ├── pages/            # one file per route, with its tests
│       │   ├── mocks/            # in-memory API used by the tests and the demo
│       │   └── demo/             # demo start-up: seed data and a stand-in worker
│       └── nginx.conf            # serves the build and proxies the API
├── packages/shared/              # schemas, types and logic used by both apps
├── e2e/                          # Playwright tests
├── docs/
│   ├── decisions/                # architecture decision records
│   └── images/                   # README screenshots
├── compose.yaml                  # the whole stack with demo data
└── Makefile                      # up, down, reset, logs, services, check
```

## Skills demonstrated

| Skill                                         | Where to look                                                                                                                                                                                                                                                                             |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REST API design with validation and errors    | [`leads/routes.ts`](apps/api/src/leads/routes.ts), [`http/errors.ts`](apps/api/src/http/errors.ts), [`shared/leads.ts`](packages/shared/src/leads.ts) · [#18](https://github.com/clintgalendez/followtide/pull/18), [#19](https://github.com/clintgalendez/followtide/pull/19)            |
| Relational modelling and migrations           | [`db/schema.ts`](apps/api/src/db/schema.ts), [`drizzle/`](apps/api/drizzle/) · [#19](https://github.com/clintgalendez/followtide/pull/19), [#23](https://github.com/clintgalendez/followtide/pull/23)                                                                                     |
| Bulk import with row-level feedback           | [`shared/csv-import.ts`](packages/shared/src/csv-import.ts), [`leads/import.ts`](apps/api/src/leads/import.ts), [`lead-import.tsx`](apps/web/src/pages/lead-import.tsx) · [#22](https://github.com/clintgalendez/followtide/pull/22)                                                      |
| Concurrency-safe job queue in PostgreSQL      | [`automation/dispatcher.ts`](apps/api/src/automation/dispatcher.ts), [`automation/planner.ts`](apps/api/src/automation/planner.ts) · [ADR 6](docs/decisions/0006-postgres-as-the-work-queue.md) · [#24](https://github.com/clintgalendez/followtide/pull/24)                              |
| Time zones and daylight saving                | [`automation/send-window.ts`](apps/api/src/automation/send-window.ts) and its tests · [ADR 7](docs/decisions/0007-send-windows-in-the-recipients-time-zone.md)                                                                                                                            |
| Reliable delivery: retries, backoff, limits   | [`automation/dispatcher.ts`](apps/api/src/automation/dispatcher.ts), [`automation/backoff.ts`](apps/api/src/automation/backoff.ts) · [ADR 8](docs/decisions/0008-at-most-once-delivery-for-ambiguous-failures.md) · [#25](https://github.com/clintgalendez/followtide/pull/25)            |
| Third-party integrations (SMTP, Twilio, Zoom) | [`providers/`](apps/api/src/providers/) with tests against local HTTP stubs and Mailpit · [ADR 9](docs/decisions/0009-provider-adapters-with-local-stand-ins.md) · [#25](https://github.com/clintgalendez/followtide/pull/25), [#27](https://github.com/clintgalendez/followtide/pull/27) |
| Webhook verification and signed links         | [`webhooks/twilio-signature.ts`](apps/api/src/webhooks/twilio-signature.ts), [`compliance/unsubscribe-token.ts`](apps/api/src/compliance/unsubscribe-token.ts) · [#26](https://github.com/clintgalendez/followtide/pull/26)                                                               |
| Consent and messaging compliance              | [`compliance/`](apps/api/src/compliance/), [`webhooks/twilio.ts`](apps/api/src/webhooks/twilio.ts), [`shared/consent.ts`](packages/shared/src/consent.ts) · [ADR 10](docs/decisions/0010-consent-and-opt-out-handling.md)                                                                 |
| Accessible, responsive React UI               | [`components/form.tsx`](apps/web/src/components/form.tsx), [`sequence-new.tsx`](apps/web/src/pages/sequence-new.tsx), [`styles.css`](apps/web/src/styles.css) · [#28](https://github.com/clintgalendez/followtide/pull/28), [#29](https://github.com/clintgalendez/followtide/pull/29)    |
| Server state in the browser                   | [`web/src/api/`](apps/web/src/api/), [`query-client.ts`](apps/web/src/query-client.ts)                                                                                                                                                                                                    |
| Testing at every level                        | [`apps/api/test/harness.ts`](apps/api/test/harness.ts), [`web/src/test/`](apps/web/src/test/), [`e2e/`](e2e/) · [#32](https://github.com/clintgalendez/followtide/pull/32)                                                                                                                |
| Automated accessibility testing               | [`e2e/accessibility.spec.ts`](e2e/accessibility.spec.ts), [`e2e/keyboard.spec.ts`](e2e/keyboard.spec.ts)                                                                                                                                                                                  |
| Containers and one-command setup              | [`compose.yaml`](compose.yaml), [`apps/api/Dockerfile`](apps/api/Dockerfile), [`apps/web/Dockerfile`](apps/web/Dockerfile), [`Makefile`](Makefile) · [ADR 11](docs/decisions/0011-one-command-stack-with-demo-data.md) · [#30](https://github.com/clintgalendez/followtide/pull/30)       |
| CI/CD and GitHub Pages                        | [`.github/workflows/`](.github/workflows/) · [#30](https://github.com/clintgalendez/followtide/pull/30), [#32](https://github.com/clintgalendez/followtide/pull/32), [#33](https://github.com/clintgalendez/followtide/pull/33)                                                           |
| A static demo without a backend               | [`web/src/demo/`](apps/web/src/demo/), [`web/src/mocks/`](apps/web/src/mocks/) · [ADR 12](docs/decisions/0012-static-demo-with-mock-service-worker.md) · [#33](https://github.com/clintgalendez/followtide/pull/33)                                                                       |
| Structured logging and configuration          | [`app.ts`](apps/api/src/app.ts), [`config.ts`](apps/api/src/config.ts), [`.env.example`](.env.example)                                                                                                                                                                                    |
| Documented decisions and workflow             | [`docs/decisions/`](docs/decisions/), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CHANGELOG.md`](CHANGELOG.md), one issue and pull request per change                                                                                                                                         |

## Trade-offs

- **No login.** The service is single-tenant and must run on a private network or behind an
  authenticating proxy. Only the unsubscribe and webhook routes are public, and they verify
  signatures ([ADR 13](docs/decisions/0013-no-built-in-authentication-in-1-0.md)).
- **At-most-once on ambiguous failures.** If the worker stops mid-send, that message is marked
  failed, not resent. Some messages may need a manual follow-up; none go out twice.
- **PostgreSQL instead of a queue service.** Simpler to run and transactional, at the cost of
  polling (every 5 seconds by default) and a ceiling far above the expected thousands of messages
  a day ([ADR 6](docs/decisions/0006-postgres-as-the-work-queue.md)).
- **Sequence steps are fixed once created.** Editing a running sequence would change messages for
  leads already partway through it; you archive and create a new one instead
  ([ADR 5](docs/decisions/0005-sequence-steps-are-fixed-once-created.md)).
- **Plain-text email, no open or click tracking.** Replies are the signal that matters, and
  tracking hurts deliverability.
- **Email replies are marked by hand.** Detecting them needs an inbound mail provider; SMS replies
  are detected through Twilio.
- **The demo simulates the API.** The in-memory handlers are a second implementation of part of
  the API. Shared schemas and rules keep them close, and the e2e tests run against the real thing.

## Next steps

1. Team accounts with session authentication, then an audit log of who changed what.
2. Reply detection for email through an inbound mail webhook.
3. Editing a sequence by publishing a new version, while enrolled leads finish the old one.
4. Provider webhooks for email bounces and complaints, which suppress the address automatically.
5. Reporting over time (replies and meetings by sequence and step).
6. A production deployment guide: TLS, secrets management, backups and the public routes to expose.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow (an issue, a branch, a pull request with
passing checks) and [CHANGELOG.md](CHANGELOG.md) for what changed in each release.

## License

[MIT](LICENSE)
