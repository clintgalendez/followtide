# 13. No built-in authentication in 1.0

- Status: Accepted
- Date: 2026-12-18

## Context

Followtide is single-tenant: one small team runs its own instance. Accounts, password handling,
sessions, roles and audit trails are a sizeable feature with security risks of their own, and
doing them halfway is worse than not doing them. The 1.0 scope ([ADR 2](0002-product-scope-and-assumptions.md))
puts the effort into delivery, consent and accessibility instead.

## Decision

- The API and dashboard have **no login in 1.0**. They are meant to run on a private network, or
  behind a reverse proxy that authenticates users (for example single sign-on at the edge).
- The local stack publishes its ports on `127.0.0.1` only, and the API binds to `127.0.0.1` by
  default outside Docker, so nothing is reachable from other machines unless someone chooses that.
- The only routes that must be reachable by outsiders protect themselves without accounts:
  - `/unsubscribe/:token` accepts only tokens signed with `UNSUBSCRIBE_SECRET` (HMAC), and each
    token can only unsubscribe the lead it was issued for. Tokens are masked in the logs.
  - `/webhooks/twilio/*` rejects any request without a valid Twilio signature, and returns 503
    when no Twilio auth token is configured.
- A real deployment would route only those paths, plus `/healthz` and `/readyz`, from the public
  internet to the API.

## Consequences

- Anyone who can reach the dashboard can see and change every lead. The README states this
  plainly, and adding team accounts is the first item in the next steps.
- When authentication is added, the shape will be session cookies (`HttpOnly`, `SameSite`) checked
  by a Fastify hook on `/api/*`, which keeps the browser code unchanged because it already sends
  same-origin requests.
