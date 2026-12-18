# 3. Technology stack

- Status: Accepted
- Date: 2026-12-18

## Context

The system has four parts with different needs:

- an HTTP API with input validation and webhooks from third parties;
- a long-running background worker that sends messages on a schedule;
- a browser dashboard;
- integrations with REST APIs (Twilio, Zoom) and SMTP.

It must be easy for one developer to work on, easy for the next developer to read, and cheap to
run.

## Decision

TypeScript end to end, in one repository:

| Concern          | Choice                                       | Why                                                                                                                                             |
| ---------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime          | Node.js 26 LTS                               | Runs TypeScript directly through type stripping; ships `fetch` and `Temporal`, so time-zone maths and HTTP clients need no extra libraries.     |
| API              | Fastify 5                                    | Fast, small, and built around plugins, hooks and pino structured logging.                                                                       |
| Validation       | Zod 4, shared by API and UI                  | One schema gives runtime validation on the server and types plus pre-validation in the browser.                                                 |
| Database         | PostgreSQL 18 with Drizzle ORM               | Relational data with constraints that matter (unique contacts, one message per step); `FOR UPDATE SKIP LOCKED` doubles as a reliable job queue. |
| Background work  | A separate Node worker process               | Sending and scheduling outlive any HTTP request and scale independently of the API.                                                             |
| Front end        | React 19, Vite, React Router, TanStack Query | Widely known, fast tooling, and server state handled by a cache instead of hand-written effects.                                                |
| Email            | SMTP through Nodemailer                      | Works with any email service (SES, Postmark, Google Workspace) and with Mailpit locally.                                                        |
| SMS and meetings | Twilio and Zoom REST APIs through `fetch`    | Each needs one or two endpoints; a thin client is easier to test against a local stub than a full SDK.                                          |
| Tests            | Vitest, Testing Library, Playwright, axe     | Fast unit tests, integration tests against real Postgres, and browser tests including accessibility checks.                                     |

Alternatives considered:

- **Next.js** for UI and API together. Good for content sites and serverless deployment, but this
  system's core is a long-running worker and webhook endpoints. A plain Node service and a static
  SPA keep those concerns separate and cheaper to host.
- **NestJS.** Gives structure through decorators and dependency injection; at this size the extra
  layers would outweigh the benefit.
- **Laravel or Django.** Both are productive, with queues and mail built in. TypeScript was chosen
  so the browser and server share validation and types in one language.
- **Redis with BullMQ** for the job queue. Covered in its own ADR; Postgres is enough at the
  expected volume and removes a moving part.

Version notes:

- TypeScript 6.0 rather than 7.x, because `typescript-eslint` supports TypeScript up to 6.0. Type
  checking with the linter matters more than the faster compiler.
- ESLint 10 with an npm `overrides` entry for `eslint-plugin-jsx-a11y`, whose declared peer range
  stops at ESLint 9 although its rules run correctly on 10 (checked before adopting). Remove the
  override once the plugin declares support.

## Consequences

- One language and one toolchain across the system; shared schemas cannot drift between the UI and
  the API.
- No build step for the API: the code that runs is the code in the repository. Type syntax is
  limited to what Node can strip (no enums or namespaces); the compiler enforces this with
  `erasableSyntaxOnly`.
- The stack depends on Node 26 features, so the minimum runtime is Node 26.
