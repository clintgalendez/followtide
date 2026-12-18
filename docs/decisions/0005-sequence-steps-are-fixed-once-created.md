# 5. Sequence steps are fixed once created

- Status: Accepted
- Date: 2026-12-18

## Context

A sequence's steps drive scheduling for every lead enrolled in it. If an operator inserts, removes
or reorders steps while leads are part-way through, each enrolment's position ("next is step 2")
may now point at a different message, or past the end. Handling that correctly needs versioned
sequences: each enrolment pinned to the version it started with, plus a migration story for
in-flight leads.

## Decision

Steps cannot be changed after a sequence is created. The update endpoint accepts only the name and
the status, and rejects any other field. To change the content, operators create a new sequence and
archive the old one; archiving stops its active enrolments.

The send window is also fixed for now. It is safe to change in principle (it only affects when the
next message goes out), but keeping the whole definition immutable makes the rule easy to explain.

## Consequences

- Every message can be traced to the exact step text that produced it.
- Fixing a typo in a live sequence takes two actions (create a copy, archive the original).
  A "duplicate sequence" action in the dashboard keeps this cheap.
- If editing becomes a frequent need, the next step is versioning: an immutable `sequence_versions`
  table referenced by enrolments.
