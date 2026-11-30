# Phase K8 - Completion Report

Status: **RESTRICTED LOCAL GROUP MESSAGING MVP ACTIVE; MULTI-USER SYNTHETIC ACCEPTANCE PASS; PUBLIC RELEASE NOT AUTHORIZED**

Date: 2026-11-28
Authoritative runtime: v20, ledger 1-20, healthy at `http://localhost:3001`

## 1. Final state

- Group Messaging is **active for the restricted local MVP** via `compose.group-messaging.yaml`.
- Group Management remains active with 50/20/10.
- Direct voice/video calls and screen sharing remain active.
- Community Voice Rooms, Gemini and real Resend delivery remain off.
- Group UI is functional on the real local application: create, invite/accept, realtime messages,
  attachments, rename, remove/leave, outsider denial, restart persistence.
- Three-participant group messaging passes in an isolated clean fixture; authoritative actual-app
  smoke passes with two synthetic members.
- Password recovery capture acceptance, session revocation, active-call termination and E2EE
  preservation remain accepted.
- Pre-activation v20 snapshot preserved outside the repository.

## 2. Scope decision

- SR004 Option A (raw-v1 key schedule) is temporarily retained for the restricted local MVP.
- SR004 residual risk is documented and accepted for local demonstration only.
- OP-10 was **not performed** and is not passed.
- HKDF-v2/protocol v2/envelope v4 and public Group Messaging release remain deferred/unauthorized.

## 3. Verification summary

- Authoritative group smoke **12/12**.
- Isolated three-participant group **17/17**.
- Isolated full group/direct/file workflow **40 functional checks**; harness-only restart navigation
  failure; restart separately accepted authoritatively.
- DATA group suites **504 tests**: 503 pass + timeout rerun 3/3; no assertion failure.
- Server group **13/13**; client group **17/17**.
- Lint/TypeScript/production build pass; artifact secret scan zero.
- v20 ledger 1-20, integrity `ok`, FK `[]`, direct calls active, Group Messaging active.

## 4. Limitations

- Physical two-device calls, native screen-picker Stop-sharing and community Voice Rooms activation
  remain PENDING.
- Real Resend delivery/one authorized email smoke remains PENDING.
- Group UI does not expose a separate unread counter/message preview; none is claimed.
- Media E2EE is not implemented.
- Synthetic K8 data remains in v20; owner data was not intentionally modified.

## 5. Next step

K9 readiness handoff: `docs/phase-k9-readiness-handoff.md`.
No commit, push, merge, deployment, public exposure, external service activation or database rollback
occurred.
