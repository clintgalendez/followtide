# Contributing

Thanks for taking the time to contribute. This guide describes how work moves from an issue to
`main`.

## Prerequisites

- Node.js 26 (see `.nvmrc`)
- Docker with Docker Compose, for PostgreSQL and Mailpit

See the README for setup and how to run the project.

## Workflow

1. **Start from an issue.** Every change is tracked by an issue with context, scope and acceptance
   criteria. Open one first if it does not exist.
2. **Branch from `main`** using `<type>/<issue-number>-<short-description>`, for example
   `feat/12-csv-import` or `fix/31-dst-gap`.
3. **Commit in small steps** using [Conventional Commits](https://www.conventionalcommits.org/):
   `feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`, `ci:` and `build:`, with an optional
   scope such as `feat(api):`.
4. **Open a pull request** using the template. Explain what changed, why, and how it was tested,
   and include `Closes #<issue>`.
5. **Wait for CI.** `main` is protected: pull requests merge only when the required checks pass and
   the branch is up to date.
6. **Squash-merge** with a Conventional Commit title. The branch is deleted automatically.

## Local checks

Run these before pushing. CI runs the same commands.

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

`make check` runs all of them, and `npm run format` fixes formatting.

## Tests

- Put unit tests next to the code they cover (`*.test.ts`).
- Integration tests run against a real PostgreSQL database, not mocks.
- Prefer tests that would catch a real regression over tests that chase coverage.
- End-to-end tests live in [`e2e/`](e2e/) and drive Chromium against the real API, worker and
  production web build, on ports 3100 and 4173 with their own `followtide_e2e` database. They
  include axe accessibility checks at phone and desktop widths and keyboard-only checks. To run
  them locally:

  ```sh
  make services                      # PostgreSQL and Mailpit
  npx playwright install chromium    # once
  npm run test:e2e
  ```

  Each test creates its own uniquely named data, so the tests run in parallel and can be repeated
  against the same database.

## Decisions and documentation

- Record significant technical decisions as an ADR in [`docs/decisions/`](docs/decisions/). Copy
  the structure of an existing record and take the next number.
- Add a line to the `Unreleased` section of [`CHANGELOG.md`](CHANGELOG.md) for user-visible
  changes.

## Data and secrets

- Never commit secrets, API tokens or real personal data. Configuration comes from environment
  variables; `.env.example` lists them with safe placeholder values.
- Sample data must be synthetic: use the reserved `example.com`, `example.org` and `example.net`
  domains and fictional telephone ranges.
