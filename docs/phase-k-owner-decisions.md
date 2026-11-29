# Phase K Batch 1 - Owner Decisions

The owner approved the restricted-MVP decisions below. The authoritative v19 runtime is now
configured accordingly. No Group Messaging, canonical DB6, AI, LiveKit or unrelated gate was
activated.

## 1. Group Management - APPROVED AND APPLIED

Applied authoritative configuration:

```text
GROUPS_API_ENABLED=true
GROUP_MESSAGING_ENABLED=false
GROUP_MAX_MEMBERS=50
GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20
GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10
```

- Owner approval: received.
- Runtime: Group Management on; Group Messaging off.
- Existing stage record `GR-GROUP-MANAGEMENT-2026-11-23` remains the stage-gate record; this
  separate owner approval authorized the restricted local runtime activation.
- Isolated exact-config acceptance: 15/15 PASS.
- Authoritative v19 browser acceptance: 15/15 PASS.
- Activation and rollback: `docs/phase-k1-group-management-activation.md`.

## 2. Encrypted attachment storage - APPROVED FOR RESTRICTED MVP

Owner approved the existing SQLite-backed encrypted attachment implementation for the restricted
hackathon MVP:

- keep the current encrypted attachment path and ciphertext storage;
- preserve authorization and the existing pending-upload lifecycle;
- keep canonical DB6 disabled/deferred;
- do not migrate existing attachments or introduce another storage architecture;
- keep destructive automatic retention disabled.

This is not unconditional production approval. Before full public release, assess database growth,
storage quotas, backup/restore consistency, operational capacity and any reviewed future storage
migration. Current main-path attachments live under the v19 SQLite volume's
`encrypted-attachments` directory; `private-storage-v19` is empty.

## 3. Remaining Phase J activation decisions

- **Group Messaging:** OP-10 independent review, MVP-SR-004 key schedule and GROUP-MESSAGING
  Gate_Record remain required; **NO-GO** for authoritative activation.
- **AI remote:** project quota is owner-confirmed at 15 RPM, 250,000 input TPM and 500 RPD.
  Migration 0020 for durable TPM accounting awaits approval. Credentials, consent secret, exact
  production origins, billing/terms review and an authorized live smoke remain required. Remote AI stays off.
- **LiveKit direct calls/screen share/Voice Rooms:** hosting, WSS/TURN, credentials, two-device
  hardware acceptance and Voice Room access policy remain required; media is not E2EE.
- **Resend/recovery email:** verified sender/domain, server key, exact app origin and authorized real
  email smoke remain required.
- **Production HTTPS:** trusted staging origin/certificate decision remains required.
- **Git:** commit/push/PR requires separate owner authorization; no Git changes were made.

## 4. Release assessment

- Restricted submission MVP: **GO** with Group Management on and all other optional features off.
- Group Management: **ACTIVATED / VERIFIED** for the restricted local runtime.
- Group Messaging: **NO-GO** until approvals.
- Encrypted File Sharing main path: **GO** for restricted MVP.
- Canonical DB6/retention: **NO-GO / deferred**.
- AI and media: **CONDITIONAL GO** after external setup and acceptance.
- Full public release: **NO-GO** until remaining decisions and the future storage assessment close.

## 5. K2 Group E2EE owner/independent-review decisions (Batch 2)

- **MVP-SR-004:** choose Option A (retain raw-v1 with written risk acceptance) or Option B
  (recommended: versioned hkdf-v2 for new epochs with explicit v2/v4 versioning, preserving historical
  raw-v1). No implementation before owner approval and OP-10.
- **OP-10:** name/commission a qualified independent reviewer using
  `docs/phase-k2-op10-independent-review-package.md`. This is not approved by the implementation team.
- **GROUP-MESSAGING Gate_Record:** review `docs/phase-k2-group-messaging-gate-record.md`; it remains
  NOT APPROVED / NO-GO.
- **Activation:** Group Messaging remains off; any activation requires OP-10 findings resolution or
  written acceptance, SR004 decision, Gate_Record approval, separate activation authorization and
  full group acceptance.
- **Residual risks:** historical access by devices that already held an epoch; TOFU trust; mixed-version
  client behavior if hkdf-v2 is implemented; monitoring/rollback readiness.
- Group Management remains on with the approved 50/20/10 limits; canonical DB6/AI/LiveKit unchanged.

## 6. Batch 3 external-service and SR004 refinement decisions

- **SR004:** design refinement K2-R01..R07 added; Option B with explicit v2/v4 remains recommended.
  Owner and OP-10 must approve before implementation. Group Messaging stays off.
- **Gemini:** `gemini-3.5-flash-lite` remains the selected model; the owner has since confirmed
  15 project RPM, 250,000 TPM and 500 RPD. Project access, billing/terms, TPM control and an
  authorized live smoke still require eligible-team action. Remote AI is off.
- **LiveKit/calls/screen share:** local tests pass; hosting/WSS/TURN, two-device hardware acceptance
  and media-E2EE limitation remain owner/external decisions.
- **Voice Rooms:** authenticated community catalog authorization is implemented; choose community
  vs private/group-scoped policy. Group Messaging must not be enabled to make Voice Rooms work.
- **Resend:** browser capture-provider acceptance 9/9; sender/domain, key, exact origin and authorized
  real-email smoke remain required. No real email was sent.
- **Fix made:** missing Next auth proxy routes for forgot/reset password were restored; Group
  Management activation is unchanged.
- No external service, billable request, real email, commit, push or deployment was performed.

## 7. K4 Gemini finalization decision record (2026-11-28)

- Confirmed model/tier: `gemini-3.5-flash-lite`, Free Tier. Confirmed project quota: 15 RPM,
  250,000 TPM, 500 RPD. SecuBuzz policy: 3 user RPM, 25 user RPD, two concurrent requests,
  8,000 input characters, 2,048 output tokens and 12,000 ms timeout.
- Mock-provider acceptance is complete for request quota persistence, consent, AI Hub actions,
  cancellation, timeout, errors, unavailable mode, E2EE separation and redacted logging. See
  `docs/phase-k4-finalization-report.md` for exact evidence and limitations.
- **Activation remains NO-GO.** TPM is not durably accounted; the eligible integration team must
  verify a safe model-specific bound or implement shared token budgeting. The same team must review
  provider terms, project access and billing status, use server-only secrets and exact HTTPS origins,
  inspect the client artifact, and perform an authorized synthetic live smoke. Only then may the
  owner separately authorize feature flag changes.
- `AI_REMOTE_ENABLED=false` and `NEXT_PUBLIC_AI_REMOTE_READY=false` remain in force. Group
  Management stays active; Group Messaging, LiveKit and unrelated gates stay disabled. No existing
  database volume was modified.

## 8. K4 technical closure follow-up (2026-11-28)

> Historical note: migration 0020 was subsequently implemented and mock-verified; section 9 is the
> current decision record.

- **Decision needed:** approve or reject the migration 0020 proposal in
  `docs/phase-k4-tpm-accounting-report.md`. The existing migration 0018 cannot safely store a
  project-wide token amount or reconcile provider usage after release. No schema or authoritative
  database change was made. Remote AI remains **NO-GO** until an approved implementation and mock
  tests cover TPM boundaries, concurrency, restart and unknown usage.
- **Bundle blocker closed for this source snapshot:** an isolated production Next build with synthetic
  key, consent, public-key, prompt, response and auth canaries yielded zero matches across 128 files;
  no source maps were generated. Exact AI routes were present. The eligible integration team must
  repeat this scan on the eventual deployment artifact. See
  `docs/phase-k4-deployment-bundle-security-report.md`.
- Provider project access, Free Tier/billing and terms, token-count preflight semantics and an
  authorized synthetic live smoke remain eligible-team-member acceptance requirements. Separate
  owner authorization is needed before either remote AI gate changes.

## 9. K4 TPM implementation continuation decision record (2026-11-28)

- Migration 0020 and the durable TPM mock implementation are complete and verified in isolation.
- **Authoritative v19 remains active.** The v20 cutover requires owner approval, a cold backup and a
  restore/rollback plan; see `docs/phase-k4-v20-cutover-proposal.md`.
- **Remote Gemini remains NO-GO.** The token-counter abstraction is verified with mocks, but no
  validated production model-specific counter is wired into the combined production startup, and no
  credentials/provider terms/billing/live-smoke authorization is present.
- The confirmed 15 RPM / 250000 TPM / 500 RPD project and 3/25/concurrency-2 policy are staged with
  remote flags false.
- Group Management remains active; Group Messaging, SR004 changes and unrelated gates remain off.
- No commit, push, merge, deployment, authoritative migration, credential, billable request or volume
  deletion occurred.

## 10. K4 authoritative v20 cutover decision record (2026-11-28)

- The owner prompt authorized a separate-volume cold-backup cutover to v20 for the local
  authoritative runtime, without live AI or unrelated feature activation.
- Executed: cold v19 backup, new v20 volume pair, restore, migration 0020 on the restored copy,
  authoritative Compose mapping switch, and targeted acceptance.
- Actual authoritative state: v20; ledger 1-20; integrity `ok`; FK `[]`; backend/frontend healthy;
  `/login` 200; restart/recreate idempotent.
- Active volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`.
- Preserved volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`.
- Immutable rollback images: `<APPLICATION_VOLUME>:20261128`,
  `<APPLICATION_VOLUME>:20261128`.
- Authoritative synthetic acceptance: 48/48 PASS. No owner account, message or cryptographic
  identity was modified.
- Group Management remains active with 50/20/10; Group Messaging remains off.
- **Remote Gemini remains NO-GO.** A validated production model-specific token counter, server-only
  credentials, provider terms/billing review, exact HTTPS origin and an authorized synthetic live
  smoke are still required; only then may the owner separately authorize either remote AI flag.
- Production token counter: pending. Initial 250,000 input-TPM policy bound requires a reviewed
  forward migration if changed.
- Rollback/data-preserving recovery: `docs/phase-k4-v20-rollback-runbook.md`.
- No commit, push, merge, deployment, live-provider request, billable change or existing-volume
  deletion occurred.
- Post-cutover non-test owner activity was observed (`chuongle2` account, direct messages with
  `chuongle`, and a group conversation) and preserved untouched. Because v20 has accepted non-test
  user writes, no automatic return to the stale v19 data is permitted; the owner must approve a
  data-preserving recovery strategy if rollback is needed.

## 11. K5 local LiveKit integration decision record (2026-11-28)

- Owner authorized isolated local LiveKit integration and acceptance only; authoritative call
  activation was not authorized.
- Executed with a pinned local LiveKit `1.13.11` server, generated ignored development credentials,
  loopback-only ports and disposable isolated app data. No cloud resource, billing, WSS/TURN or
  production credential was used.
- Real-SFU voice/video browser acceptance 29/29; lifecycle/security 25/25; UI/UX 18/18; targeted
  regression and production build pass; client artifact scan found no key/secret/JWT.
- One production fix: direct-call SDK rooms disable adaptive/dynacast for reliable camera re-enable;
  Voice Rooms keep prior behavior. No auth, migration, cryptographic or gate contract changed.
- Authoritative v20 stays healthy and unchanged; `NEXT_PUBLIC_LIVEKIT_ENABLED=false`, no direct-call
  flag, no LiveKit server environment. Group Management stays on; Group Messaging, Gemini, Resend,
  screen-sharing and Voice Rooms remain off.
- **Authoritative LiveKit activation remains NO-GO pending:** owner approval, physical two-device
  hardware acceptance, exact WSS/TURN/CSP/origin setup, monitoring/capacity review, secret-store
  handling and rollback ownership.
- Media remains transport-encrypted only; media E2EE is not implemented and must not be claimed.
- Do not roll the database back to v19; v20 contains post-cutover owner data.
- Activation package: `docs/phase-k5-authoritative-activation-proposal.md`.
- No commit, push, merge, deployment, authoritative activation or database rollback occurred.

## 12. K5 authoritative direct calls + K6 media decision record (2026-11-28)

- Owner authorized authoritative local LiveKit direct-call activation and K6 isolated screen-sharing
  and community voice-room acceptance; public exposure, cloud, billing, recording and production
  deployment were not authorized.
- Applied: reviewed `compose.calls.yaml`, pinned LiveKit `1.13.11`, loopback-only ports, read-only
  capability-dropped container, existing ignored local credentials, rebuilt backend/frontend.
- Authoritative direct calls are **ACTIVE**. Real-SFU acceptance: **32/32 PASS**, with synthetic
  voice/video, mute, camera off/on, decline, cancel, ring timeout, reconnect, multi-tab, logout and
  JWT claim checks. Screenshots captured.
- Screen sharing for direct calls is locally available after isolated **16/16** and authoritative
  **16/16** synthetic acceptance. Native browser Stop-sharing and the physical screen picker remain
  PENDING.
- Community voice rooms remain **DISABLED** through the independent `VOICE_ROOMS_ENABLED=false` and
  `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false` gates. Isolated acceptance: two-party **26/26**,
  multi-party/cross-room **20/20**. Authoritative activation requires a separate owner decision and
  the proposal `docs/phase-k6-authoritative-activation-proposal.md`.
- Physical two-device hardware acceptance and public WSS/TURN/HTTPS remain PENDING. Media is
  transport-encrypted only; media E2EE is not implemented or claimed.
- Group Management remains on (50/20/10); Group Messaging, Gemini, Resend, private/group voice rooms
  and canonical DB6 remain off.
- Pre-activation v20 snapshot is preserved at
  `<LOCAL_PATH>`. Do not restore v19.
- No commit, push, merge, deployment, cloud provisioning, billing change, recording, owner-data
  modification or database rollback occurred.

## 13. K6 Voice Rooms finalization + K7 recovery decision record (2026-11-28)

- Owner authorized community Voice Room policy/config finalization, a dedicated overlay, isolated
  acceptance, and authoritative activation only after all prerequisites; plus capture-provider
  password recovery and Resend mock readiness.
- `compose.voice-rooms.yaml` is prepared and validated but **not applied** to the authoritative
  runtime. Community Voice Rooms remain disabled because physical two-device audio/ICE acceptance and
  owner activation approval are PENDING.
- Real timing verified: departure cleanup 30 s, initially empty room expiry 302 s. Three-participant
  and cross-room isolated acceptance pass.
- Password recovery capture-provider acceptance, reset session revocation, active-call termination,
  E2EE device/history preservation and recovery UI pass. No real email or Resend request was made.
- Resend adapter/config is mock-ready; real key, verified sender/domain, exact HTTPS origin and one
  authorized real-email smoke remain PENDING. Outstanding reset tokens remain valid until expiry/use
  after provider disablement; this policy was not silently changed.
- Authoritative v20 remains healthy and preserved; direct calls/screen sharing remain active; Group
  Management on; Group Messaging/Gemini/Resend off.
- K8 readiness handoff: `docs/phase-k8-readiness-handoff.md`.
- No commit, push, deployment, cloud provisioning, real email, public exposure, recording, owner-data
  modification or database rollback occurred.

## 14. K8 Group Messaging MVP decision record (2026-11-28)

- Owner revised the restricted local MVP scope to prioritize functional Group Messaging.
- SR004: temporary **Option A (raw-v1)** selected; residual risk accepted for local demonstration
  only. HKDF-v2/protocol v2/envelope v4 deferred. SR004 is **not** marked technically resolved.
- OP-10 independent review: **not performed / not passed**.
- Public Group Messaging release: **not authorized**.
- Activated local overlay `compose.group-messaging.yaml` with
  `GROUP_MESSAGING_ENABLED=true` and local record `GR-GROUP-MESSAGING-LOCAL-MVP-20261128`.
- Preserved Group Management 50/20/10, direct calls/screen sharing, files and E2EE contracts.
- Authoritative group smoke 12/12; isolated three-participant 17/17; full group regression pass.
- No migration 0021; ledger remains 1-20.
- Community Voice Rooms, Gemini and real Resend delivery remain off; physical device and public
  release items remain PENDING.
- K9 readiness: `docs/phase-k9-readiness-handoff.md`.
- No commit, push, deployment, public exposure, external activation or database rollback.

## 15. K8 final feature completion decision record (2026-11-28)

- Owner priority: complete all planned user-facing features before GitHub/cloud work, without new
  cryptography or scope expansion.
- Community Voice Rooms: technically ready and isolated-accepted (26/26, 20/20, timing 8/8); combined
  overlay validates. Authoritative activation remains **NOT DONE** pending physical two-device
  audio/ICE and explicit activation authorization.
- Gemini AI: all mock/local features complete; production `GeminiInputTokenCounter` integrated and
  mock-verified. Remote execution remains **OFF** pending eligible credentials/terms/model/quota/
  HTTPS/live smoke.
- Resend: capture/mock recovery complete; real email remains **OFF** pending sender/domain/key/
  HTTPS/live smoke.
- Group Messaging remains active only for restricted local MVP; SR004 deferred; OP-10 not performed;
  public release not authorized.
- Active startup: `docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml up -d --wait --wait-timeout 300`.
- No commit, push, deployment, public exposure, real AI/email request, recording or data rollback.

## 16. Final localhost Voice Rooms activation (2026-11-28)

- Owner authorized restricted-local Community Voice Rooms activation; physical two-device acceptance
  deferred until before public release.
- Activated with the four-overlay command:
  `docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml up -d --wait --wait-timeout 300`.
- Authoritative acceptance 19/19: navigation, create/discover, 3 participants, bidirectional audio,
  mute, presence, reconnect, rename, session revocation, deletion, dark/mobile.
- Post-activation private calls/screen sharing 8/8; Group Messaging remains active.
- Physical two-device audio/ICE, native screen picker/Stop-sharing remain PENDING.
- Gemini live and real Resend remain disabled pending separately authorized credentials/provider
  setup; mock/capture paths remain the available local modes.
- SR004/OP-10 remain deferred/not performed; public Group Messaging not authorized.
- No commit, push, deployment, public exposure, media recording or data rollback.
