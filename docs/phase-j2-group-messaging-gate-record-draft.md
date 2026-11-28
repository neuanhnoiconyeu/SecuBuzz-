# GROUP-MESSAGING Gate Record — Draft

Status: **NOT APPROVED — BLOCKED**

Record ID (proposed, not an approval): `GR-GROUP-MESSAGING-PENDING`

## Scope

Authoritative activation of group E2EE/messaging, including group key epochs, group-device
registration, group realtime, group encrypted messages and group encrypted attachments.

## Current evidence

- Isolated Submission MVP browser: 43/43 PASS with group gates enabled only in the disposable
  harness.
- Group DATA suites and final migration subset: pass (group batches 153/141/82/128; migration subset
  216/216).
- Browser E2EE direct: 40/40 PASS.
- Group review package: `docs/phase-j2-independent-review-package.md`.
- Authoritative runtime: group management and messaging remain disabled.

## Required approvals / preconditions

1. **OP-10 independent review**: required; not complete.
2. **MVP-SR-004 key-schedule decision**: owner approval required; current key schedule unchanged.
3. **Group management Gate_Record**: `GR-GROUP-MANAGEMENT-2026-11-23` approved as a stage gate;
   runtime activation remains a separate owner decision.
4. Owner authorization for group messaging activation and the intended runtime/deployment.
5. Required deployment configuration, monitoring, rollback plan and post-activation acceptance.
6. Any production HTTPS/staging origin requirement for browser acceptance.

## Activation procedure (not executed)

1. Obtain the approvals above.
2. Apply the approved group-management configuration and Group Messaging Gate_Record to the intended
   environment.
3. Enable `GROUPS_API_ENABLED=true` and `GROUP_MESSAGING_ENABLED=true` only in the authorized
   environment.
4. Run isolated/authoritative group acceptance; verify group management, device registration, epoch
   publication, messaging, attachments, realtime, removal/revocation and restart.
5. Roll back the switches on any security or functional failure; preserve data and audit evidence.

## Rollback

Disable `GROUP_MESSAGING_ENABLED` first, then `GROUPS_API_ENABLED` if required; restore the previous
deployment configuration/image. Do not delete volumes or edit migration ledgers. Preserve group
evidence for review.

## Decision

**NO-GO** until OP-10, MVP-SR-004, the owner activation decision and required acceptance are
complete.
