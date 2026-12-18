# 12. Static demo with Mock Service Worker

- Status: Accepted
- Date: 2026-12-18

## Context

People reviewing the project should be able to try it from a link, without installing anything.
Hosting the API and a database would need a paid or account-based service, which this project
avoids. The web app only talks to the API over `fetch`, so the API can be simulated in the browser.

## Decision

- A **demo build** (`npm run build:demo -w @followtide/web`, Vite mode `demo`) starts
  [Mock Service Worker](https://mswjs.io) before rendering. Its handlers are the same ones that
  back the component tests, and they answer `/api` from an in-memory store. Keeping them faithful
  is part of keeping the tests honest, and the demo exposes their gaps: building it found that the
  mock's CSV import left `tags` undefined, and that its status changes did not stop enrolments.
- The demo store is filled with the **same synthetic data as the local stack's seed**, defined
  once in `packages/shared/src/demo-data.ts`. It is built by sending requests through the
  handlers, so it passes the same validation as anything a visitor enters.
- A timer stands in for the worker: queued messages are marked as sent, or skipped with the API's
  reasons, which come from the same shared consent rule. A banner says that nothing is really sent
  and that reloading starts over.
- The demo uses **hash routing** and **relative asset URLs**, so deep links work on a GitHub Pages
  sub-path without a 404 fallback.
- Demo code is only reached through `import.meta.env.MODE === 'demo'`, which Vite replaces at
  build time, so the production build drops it. The service worker script is emitted by a small
  Vite plugin in demo mode only. CI fails if the production build contains the worker or demo data.
- The Pages workflow builds the demo on every pull request and deploys it from `main`.

## Consequences

- The demo cannot show real delivery, provider webhooks or Zoom; those are covered by tests and
  the Docker Compose stack.
- Behaviour that lives only in the API (unsubscribe links, Twilio keywords) is applied to the
  demo store directly when seeding, so it is not exercised through handlers.
- The mock handlers are a second implementation of part of the API, kept close by the same shared
  schemas, templates and consent rule; the e2e tests run against the real API to catch drift that
  matters.
