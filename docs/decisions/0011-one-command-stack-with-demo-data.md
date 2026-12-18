# 11. One-command stack with demo data

- Status: Accepted
- Date: 2026-12-18

## Context

A reviewer should get from `git clone` to a working dashboard with realistic data in one command,
with no accounts, keys or local Node.js. The same setup must not put fake data into a database
that someone is really using.

## Decision

- `docker compose up --build` starts PostgreSQL, Mailpit, a one-shot `migrate` job, the API, the
  worker and the web app. Only the dashboard (8080), Mailpit (8025, 1025) and PostgreSQL (5432)
  are published, and only on `127.0.0.1`.
- The API, worker and migrate job share one image. It runs the TypeScript sources with Node's type
  stripping (see [ADR 4](0004-repository-layout-and-native-typescript.md)), so there is no compile
  step and no source maps to keep in sync. It installs production dependencies only, keeps the
  code owned by root, and runs as the `node` user.
- The web image builds the app and serves it from `nginx-unprivileged` on port 8080. nginx proxies
  `/api`, `/unsubscribe`, `/webhooks` and the health checks to the API, so the browser sees one
  origin and the app needs no CORS. It sends a strict Content Security Policy.
- The migrate job applies migrations, then seeds demo data **only if the `leads` table is empty**.
  Restarting the stack changes nothing, and pointing it at a database with real leads never adds
  demo rows. `make reset` deletes the volume to start again.
- The seed goes through the same services as the API (`createLead`, `createSequence`,
  `enrollLeads`, the opt-out actions), so it cannot produce states the app itself could not.
- Demo data is synthetic: example domains reserved by RFC 2606, US `555-01xx` numbers and the
  Australian range reserved for fiction. Leads in countries without a usable reserved range have
  email only.
- The demo "Webinar follow-up" sequence may send at any hour, so emails appear in Mailpit within
  seconds of starting. The "Trial check-in" sequence uses business hours to show send windows.
- CI builds both images, starts the stack from a clean checkout, waits for an email in Mailpit and
  checks that seeding a second time is a no-op.

## Consequences

- One image is slightly larger than separate API and worker images, but there is one thing to build
  and version, and the worker can never run different code from the API.
- The secret for unsubscribe links in `compose.yaml` is a fixed local value. The file says so, and
  a real deployment must set its own.
- The base images are pinned to exact versions, and Dependabot proposes updates.
