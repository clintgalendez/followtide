# 4. Repository layout and native TypeScript execution

- Status: Accepted
- Date: 2026-12-18

## Context

The API, the background worker and the dashboard share validation rules and types. They should
change together in one pull request, and the code that runs in production should be the code
that was reviewed.

## Decision

- One repository with npm workspaces: `apps/api` (HTTP API and worker), `apps/web` (dashboard) and
  `packages/shared` (Zod schemas, types and pure helpers). npm workspaces are built into the
  package manager, so there is no extra monorepo tool to learn.
- The API runs its TypeScript sources directly with Node 26 type stripping. There is no compile
  step and no `dist/` folder. `tsc --noEmit` type-checks in CI.
- `packages/shared` exports its TypeScript source. Node runs it through the workspace symlink and
  Vite bundles it for the browser.
- The compiler enforces what Node can strip: `erasableSyntaxOnly` (no enums, namespaces or
  parameter properties), `verbatimModuleSyntax` (explicit `import type`) and `.ts` extensions on
  relative imports.
- Strictness beyond `strict`: `noUncheckedIndexedAccess` and `noImplicitOverride`, plus
  `typescript-eslint`'s strict type-checked rules.

## Consequences

- Stack traces point at the real source lines without source maps.
- Container images run `node src/server.ts`; start-up skips a build step, at the cost of stripping
  types once at load time.
- A few TypeScript features are unavailable. Union types of string literals replace enums.
