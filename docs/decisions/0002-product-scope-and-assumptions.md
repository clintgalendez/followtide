# 2. Product scope and assumptions

- Status: Accepted
- Date: 2026-12-18

## Context

Followtide is an outreach and automation platform. A small team keeps a list of leads, contacts
them by email and SMS, follows up on a schedule until they reply, and books calls with interested
leads. The first release covers four capabilities: lead management, bulk email and SMS through providers
such as Twilio, simple automation (follow-ups and scheduling), and integration with Zoom and email
services.

A complete platform for all of that is far larger than one release. The project has to choose a
scope that can be finished properly.

## Decision

Version 1.0 delivers one complete path, with depth where outreach systems usually fail:

1. **Leads**: create, search, filter, edit status, and import from CSV with row-level validation.
   Email addresses are normalised, phone numbers are stored in E.164, and each lead has an IANA
   time zone.
2. **Sequences**: ordered email and SMS steps with delays, templates with validated variables, and
   a send window (days and hours).
3. **Scheduling**: each step is sent inside the window in the _lead's_ time zone.
4. **Delivery**: a background worker sends through SMTP and Twilio, with rate limits, retries for
   temporary failures, and no automatic resends when the outcome is unknown.
5. **Consent**: SMS STOP and START keywords, signed one-click email unsubscribe links, and replies
   that stop the sequence.
6. **Meetings**: create a Zoom meeting from a lead and send the invite through the same pipeline.
7. **Dashboard**: an accessible React interface over all of the above.

Explicitly out of scope for 1.0:

- User accounts, roles and multi-tenancy. The service is single-tenant and meant to run on a
  private network; see [ADR 13](0013-no-built-in-authentication-in-1-0.md) for the reasoning.
- Detecting email replies automatically. This needs an inbound mail provider; operators mark
  replies by changing the lead status, which stops the sequence.
- Open and click tracking. Tracking pixels are unreliable since mail privacy protections and hurt
  deliverability; replies are the signal that matters.
- HTML email design. Outreach email is sent as plain text, which is what a person would send.
- WhatsApp, A/B testing, and syncing with external CRMs.

Assumptions:

- The team operates from the Philippines and contacts leads in several countries. The default time
  zone is `Asia/Manila` and phone numbers without a country code are read as Philippine numbers.
  Both defaults are configuration, not code.
- Messages are individual outreach, not newsletters. Volume per team is in the thousands per day,
  not millions.
- This is not legal advice. The consent features support common requirements (honouring opt-outs
  immediately, identifying unsubscribe options, quiet hours) but each deployment must check the
  rules that apply to it.

## Consequences

- The release is small enough to test end to end, including real SMTP delivery in CI.
- Several features users would expect next (accounts, reply detection, analytics) are listed as
  next steps in the README rather than half-built.
