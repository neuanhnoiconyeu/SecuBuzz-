# Phase J — Consolidated Owner Decisions

This package separates implementation completion from activation readiness. No decision below was
made on the owner's behalf, and no authoritative gate or external service was activated.

## A. Group management

- **Decision:** authorize authoritative `GROUPS_API_ENABLED` activation and confirm the intended
  deployment/limits.
- Current stage gate `GR-GROUP-MANAGEMENT-2026-11-23` is approved, but runtime activation is not
  authorized.
- Recommended: activate group management only, keep group messaging off; use 50 members, 20
  pending/group, 10 pending/invitee; add monitoring/rollback.

## B. Group messaging / E2EE

- **OP-10 independent review:** required; not performed. Review package:
  `docs/phase-j2-independent-review-package.md`.
- **MVP-SR-004 key schedule:** owner must approve the shared-key schedule or a versioned HKDF
  schedule; no protocol change was made.
- **GROUP-MESSAGING Gate_Record:** draft is `docs/phase-j2-group-messaging-gate-record-draft.md`;
  status NOT APPROVED.
- Recommended: remain off until OP-10 findings, SR004, gate, and post-activation acceptance.

## C. Encrypted storage / retention

- Main encrypted attachment path is active and verified; canonical DB-6B is deferred.
- **Decision:** confirm canonical DB6 activation/deferral and the approved retention/quota policy.
- No retention/deletion policy was activated for existing user content.
- Recommended: keep canonical DB6 off for restricted MVP; define retention/backup policy before any
  cleanup activation.

## D. Gemini AI

- **Decision:** approve provider terms, budget, model, exact project RPM/RPD, consent secret, exact
  origins and live-smoke authorization.
- Current model identifier is `gemini-3.5-flash-lite`; verify it remains available.
- No billable request, credential or prompt was sent. Real workspace AI Hub is wired but truthful
  unavailable when flags are off.
- Recommended: configure a restricted test instance, use a small non-sensitive smoke, then decide.

## E. LiveKit calls and screen sharing

- **Decision:** choose hosting (LiveKit Cloud or self-hosted WSS/TURN), provide credentials and
  authorize two-device hardware acceptance.
- Media E2EE is not implemented; calls use LiveKit transport encryption only. Do not claim media E2EE.
- Recommended: direct calls first; screen sharing with the same activation; keep media gates off
  until hardware acceptance.

## F. Voice Rooms

- Voice Rooms catalog/auth/UI are implemented in the current tree; the previously reported missing
  room authorization is present in the DATA bridge.
- **Decision:** choose community-wide authenticated rooms or stricter conversation/group membership
  policy; Group Voice Rooms remain deferred.
- Recommended: community rooms only after LiveKit hosting and explicit room-policy approval.

## G. Password recovery email

- Capture-provider path is verified; Resend delivery is not configured.
- **Decision:** approve verified sender/domain, server key, `PASSWORD_RESET_EMAIL_FROM`, app origin,
  HTTPS and one real-email smoke to an owner-controlled mailbox.
- Password reset never restores E2EE keys/history and does not regenerate browser keys.

## H. Production HTTPS / release

- **Decision:** provide a trusted staging HTTPS origin or authorize a scoped local CA for production
  image browser acceptance.
- **Decision:** authorize commit/push/PR separately; Phase J made no Git changes.
- **Decision:** public deployment only after the above decisions and D7/D9/D10 prerequisites.

## I. Git and deployment

- Phase J implementation and verification are complete for independently actionable work.
- No commit, push, merge, deployment, external provisioning or authoritative gate activation was
  performed.
- Recommended Git flow: review the uncommitted inventory, separate implementation/tests/docs from
  evidence, commit only with separate owner authorization, and open a PR against the submission
  branch.

## Overall recommendation

- Restricted submission MVP with current gates off: **GO**.
- Group management: **CONDITIONAL GO**.
- Group messaging: **NO-GO** until OP-10/SR004/gate.
- AI/calls/Voice Rooms/real recovery email: **CONDITIONAL GO**.
- Full public/production release: **NO-GO** until owner/external prerequisites close.
