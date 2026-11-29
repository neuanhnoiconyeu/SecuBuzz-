# Phase J — Readiness Handoff Inventory

Read-only inventory. **No capability was activated, configured, credentialed or tested against a real
external service during Phase I.1.** Phase I and I.1 are **CLOSED** on owner authorization (2026-11-27);
Phase J implementation must not begin until the owner gives the separate Phase J activation instruction.

Owner-approved closure: preserve the current Afterlife UI/UX and artwork, vertical/adaptive navigation,
native cursors, AfterlifeTooltip, compact enrollment disclosure, attachment reason title and mobile More
Sign Out; no further UI redesign. The owner also approved the six-file test-only migration baseline
correction; actual repository results are 56/56 targeted and 67/67 full, with fresh v16, v13->v16,
mismatch rejection and integrity/FK verification. No migration SQL, ledger, historical manifest or
enforcement was changed.

Runtime authority: Docker Compose, `http://localhost:3001`, merged v19 on fresh v19 volumes,
2026-11-27 (post-cutover addendum below).
OP-10, `GROUP-MESSAGING` Gate_Record, MVP-SR-004 and independent-review requirements remain in force; see
`docs/final-owner-decisions.md`, `docs/final-release-checklist.md` and `docs/od19-review-package.md`.

## Capability inventory

| Capability | Implementation | Runtime | Gate / configuration | External dependency | Existing evidence | Security review / activation prerequisites | Blockers / owner decisions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Group management | DATA groups API + client GroupsPage/create/invite/members/rename/leave | **Unavailable** on Compose | `GROUPS_API_ENABLED` (runtime off; release checklist proposes true with GR-GROUP-MANAGEMENT Gate_Record) | None | Submission browser suite (isolated enabled env) 43/43 includes create/invite/accept/rename/leave; Phase I final group states; final closure | Gate_Record + owner authorization; verify owner runtime after enabling; no new security code | **Owner decision**: activate management only after Gate_Record; not activated here |
| Group E2EE / messaging | Group service, group key epochs (0014), OD-19 protocol, group chat UI | **Unavailable** | `GROUP_MESSAGING_ENABLED` off | None | Isolated submission group encryption/epoch rotation/removed-member checks; OD-19 unit tests; group migrations | OP-10 independent review, MVP-SR-004 key-schedule decision, Gate_Record, client/server release coordination | **Blocked**: OP-10 + MVP-SR-004 + Gate_Record |
| Encrypted file sharing (main path) | Encrypted attachment service + chat/file UI | Main encrypted path available where messaging/attachment limits allow; canonical API off | `NEXT_PUBLIC_ATTACHMENT_API_READY=false`, `ATTACHMENTS_API_ENABLED=false` | None (private volume) | Submission encrypted attachment upload/download, cancellation, unauthorized denial, File Center; E2EE suite | Storage policy/quota review; keep encrypted-before-send; no plaintext fallback; backup/retention acceptance | **Owner decision**: canonical API activation only after DB-6B policy review |
| Canonical DB-6B Attachment API | DATA canonical routes/service, lifecycle migration 0013 | **Off** | `ATTACHMENTS_API_ENABLED` + `ATTACHMENT_STORAGE_DIR`/policy settings; release checklist off | Private storage volume | DATA attachment tests, submission isolated verification | Canonical API security review, quotas, retention, storage permissions; do not confuse with main encrypted path | **Deferred** per D2; owner approval required |
| Gemini AI | AI handler + client AI Hub/consent/quota | **Unavailable** (“ghost is off duty”) | `AI_REMOTE_ENABLED=false`, `NEXT_PUBLIC_AI_REMOTE_READY=false`; needs `GEMINI_API_KEY`, project RPM/RPD, `AI_CONSENT_SECRET`, allowed origins | Google Gemini / AI Studio | AI unit/consent/quota tests; truthful unavailable UX; no remote calls made | Secrets management; provider terms/retention acceptance; real quota limits; small authorized smoke; owner approval (D3/D4) | **Owner decisions** D3/D4; no credentials added |
| LiveKit voice | Client call UI + server token handler + LiveKit config | **Disabled** | `LIVEKIT_ENABLED=false`, `NEXT_PUBLIC_LIVEKIT_ENABLED=false`; call signaling disabled | LiveKit Cloud or self-hosted LiveKit + TURN/WSS | Call machine/UI tests; call preview only; final voice unavailable state; no live calls | D5 hosting/credentials; CSP/WSS/TURN review; D8 two-device hardware acceptance | **Owner decisions** D5/D8; no service configured |
| LiveKit video | Existing video call UI/components | **Disabled** | Same as voice | Same | Existing video room/call tests; no live media | Same as voice; camera permissions and hardware acceptance | **Owner decisions** D5/D8 |
| Screen sharing | Existing screen-share controls/components | **Disabled** | Same as LiveKit | Same | Existing call/voice component tests; unavailable states | Permission UX, browser support, hardware acceptance; media E2EE is not offered | **Owner decisions** D5/D6/D8 |
| Voice Rooms | VoiceRoomsWorkspace/rooms UI, LiveKit connection | **Unavailable** | `NEXT_PUBLIC_LIVEKIT_ENABLED=false`; voice service unavailable | LiveKit | Final Voice Rooms unavailable screenshot; voice unit tests; no fake participants | D5 hosting; room authorization; hardware acceptance; group Voice Rooms is separately deferred | **Owner decisions** D5/D8; group Voice Rooms D2 |
| Password recovery email | Reset token API/UI + migration 0016 + Resend adapter | UI/API reachable; **real email delivery disabled** (provider default `disabled`) | `PASSWORD_RESET_EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `PASSWORD_RESET_EMAIL_FROM` required; no credentials in Compose | Resend HTTP API (only when configured) | Password reset client/server tests; generic recovery responses; no real email was sent | Provider/domain verification, secret management, deliverability and abuse review; generic-account response preserved | **Owner decision**: configure a real mail provider; not configured here |

## Cross-cutting prerequisites

- **OP-10** independent review remains unapproved; commission it before public group messaging or risk
  acceptance (D9).
- **MVP-SR-004** group AEAD/nonce key separation remains an owner decision (D1).
- **Media E2EE** is not implemented; calls use transport encryption only. Do not describe them as E2EE
  (D6).
- **Activation order** recommended: restricted submission → AI Remote → direct 1:1 calls → group messaging
  after OP-10/Gate_Record → group Voice Rooms with separate policy approval (D10).
- **Git integration** remains explicitly outside this batch (D11); nothing committed/pushed.
- **Public deployment** remains unauthorized until D7/D9/D10 prerequisites (D12).

## Explicit non-actions

No feature gate was enabled; no Gemini/LiveKit/Resend credential was added; no billable or external request
was made; no real recovery email was sent; no production image, deployment or Phase J implementation was
started. The owner accepted the external visual package; feature activation still requires the decisions
and approvals listed above. This inventory is ready for Phase J; Phase J implementation is complete at the addendum below, with activation decisions still owner-controlled.

## Post-cutover addendum (2026-11-27)

- Authoritative runtime: merged-source v19 on `http://localhost:3001`; backend/frontend healthy.
- Fresh volumes: `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`.
- v16 and legacy v8 volumes remain preserved and unmounted; no owner data migration or deletion.
- Migrations 0001-0019 applied; integrity `ok`; FK 0; restart idempotent; feature gates remain off.
- Browser E2EE acceptance: 40/40. Isolated Submission MVP acceptance: 43/43.
- Post-merge group-device regression fixed: restored `/api/keys/group-devices` to the authenticated
  client route allowlist; this was not a group-key/migration/device-verification failure.
- The direct E2EE incident is resolved by the consistent v19 runtime; a pure v1 contract now yields
  a truthful incompatible-service error.
- Client: 150 suites / 1,610 tests; server: 625 pass / 37 TODO; focused DATA migration suite:
  216/216; DB5/DB6: 1/1.
- No commit, push, deployment, gate activation or Phase J implementation was performed.

See `docs/pre-phase-j-v19-runtime-cutover.md`, `docs/post-merge-submission-regression-report.md` and
`docs/pre-phase-j-final-acceptance.md`.

## Phase J completion addendum (2026-11-27)

Phase J implementation and independently actionable verification are complete. The authoritative v19
runtime remains in the restricted default configuration; no gate was activated.

- J1 group management: implemented/verified isolated; owner runtime activation pending.
- J2 group E2EE: implemented/verified isolated; OP-10, MVP-SR-004 and Gate_Record pending.
- J3 files: main encrypted path verified; canonical DB6/retention deferred.
- J4 AI: AI Hub wired into the real workspace; remote provider mocked and off; credentials/budget
  approval pending.
- J5/J6 calls/screen share/Voice Rooms: local implementation/evidence; LiveKit/hardware/policy
  pending.
- J7 recovery: capture provider verified; Resend/real-email smoke pending.
- J8/J9: core integration, full current-tree suites and release matrix complete; restricted
  submission GO, full public release NO-GO.

Final reports:

- `docs/phase-j-final-completion-report.md`
- `docs/phase-j-feature-activation-matrix.md`
- `docs/phase-j-owner-decisions.md`
- `docs/phase-j-security-review.md`
- `docs/phase-j-regression-report.md`
- `docs/phase-j-release-readiness.md`

No commit, push, merge, deployment or authoritative feature activation was performed.
