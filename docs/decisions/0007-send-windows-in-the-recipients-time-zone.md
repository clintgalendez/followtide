# 7. Send windows in the recipient's time zone

- Status: Accepted
- Date: 2026-12-18

## Context

The team sends from one time zone to leads in many. A message that lands at 3 a.m. is ignored at
best and reported as spam at worst, and several jurisdictions restrict marketing calls and texts
outside daytime hours.

## Decision

- Each lead has an IANA time zone (default `Asia/Manila`, set per deployment).
- Each sequence has a send window: allowed weekdays and a start and end time of day. The window is
  interpreted in the _lead's_ time zone.
- `nextSendTime(earliest, timeZone, window)` returns the first instant at or after `earliest`
  inside the window. It uses the `Temporal` API built into Node 26, which handles daylight saving
  time correctly: a start time that falls in a spring-forward gap moves to just after the gap, and
  a repeated time in a fall-back hour uses its first occurrence.
- Windows are half-open (`[start, end)`) and cannot span midnight. A window ending at 24:00 is
  allowed, so a sequence can run around the clock.
- A step's delay counts from when the previous step was planned, then snaps into the window. After
  an outage, leads therefore get their next step at the normal spacing rather than in a burst.

## Consequences

- Leads enrolled at the same moment receive their first message at different instants, which is
  the intent and is covered by tests.
- Overnight windows (such as 22:00 to 06:00) are not supported. Two windows per sequence would be
  the way to add them if needed.
- A wrong time zone on a lead means messages at the wrong local time. Imports and forms validate
  time zones against the IANA database, and the default is configurable.
