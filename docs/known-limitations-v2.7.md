# V2.7 known limitations and deferred Security/DATA work

This document records open limitations for the Fullstack V2.7 source branch. It
does not grant security, merge, deployment or production release approval.

## Security

- **A1 High/P1 remains unresolved.** Edit and Unsend rollback observations can
  be bypassed by replaying valid original message ciphertext under a different
  storage alias in a compromised authenticated response. See the
  [A1/A2 findings](security-findings-a1-a2.md) and
  [decision review](a1-security-decision-review.md).
- Authenticated logical message identity, atomic revision/deletion tracking and
  fencing of old clients and cached readers have not been implemented for A1.
  The Security/DATA team owns the deferred remediation and acceptance review.
- Real A/V media end-to-end encryption is not established. LiveKit media uses
  transport encryption that terminates at the SFU. Do not describe V2.7 as
  fully security-approved or claim media E2EE.

## DATA and compatibility

- Coordinate any future A1 remediation with database schema and migration
  requirements. Preserve historical messages, ciphertext and compatibility with
  existing accounts. Validate legacy-data migration before production rollout.
  No A1 migration or primary-data change is included in this source commit.

## Product boundaries

- Voice Room Chat and its media are server-readable; they do not use the
  messaging E2EE pipeline.
- Direct-call history is held only in the current workspace session, capped at
  50 summaries, and does not survive reload or sign-out.
- Community Voice Rooms are available to signed-in users, not invitation-only
  private rooms. Waiting views are not a moderated admission queue.

These are existing limitations and deferred work, not newly implemented features.
