# Phase J Baseline Audit

Date: 2026-11-27
Branch: `feat/submission-mvp`
Integrated merge: `49eb3c4`
Authoritative runtime: `http://localhost:3001`, merged-source v19 Docker Compose
Working tree: post-merge remediation and J0/J4 integration changes are uncommitted; no commit, push, merge or rebase was performed.

## 1. Runtime and persistence baseline

| Item | Actual |
| --- | --- |
| Backend image | `<APPLICATION_VOLUME>` `sha256:[snapshot digest withheld]` |
| Frontend image | `<APPLICATION_VOLUME>` `sha256:[snapshot digest withheld]` |
| Backend container | `<APPLICATION_VOLUME>`, healthy |
| Frontend container | `<APPLICATION_VOLUME>`, healthy |
| Database volume | `<APPLICATION_VOLUME>` |
| Private-storage volume | `<APPLICATION_VOLUME>` |
| Database | migrations `0001-0019`, integrity `ok`, FK `[]`, WAL |
| Preserved | v16 pair and legacy v8 pair; no migration/deletion |
| Feature switches | Groups off, group messaging off, canonical attachments off; AI/LiveKit disabled |
| Login | `/login` HTTP 200 |
| Dependencies | `@hpke/core` 1.10.1, `better-sqlite3` 13.0.3, no Phase J dependency upgrade |

Authoritative synthetic acceptance data: Users 5, Conversations 2, Messages 3, Attachments 1, DeviceKeys 4. These are synthetic, not migrated owner data.

## 2. Frontend inventory

Application routes:

- `/login`, `/signup`, `/forgot-password`, `/reset-password`
- `/` authenticated workspace with hash sections:
  - `#chats` — direct secure conversations, realtime, attachments, pins, reactions, edits, unsend, calls, AI selection entry
  - `#friends` — friends, requests, blocks, public profiles
  - `#groups` — group management and isolated group E2EE UI
  - `#files` — encrypted File Center, search and conversation navigation
  - `#ai-hub` — AI Hub (now wired to the real workspace; provider availability reflects build/runtime flags)
  - `#security` — truthful account/device/security status
- Separate `VoiceRoomsWorkspace` for catalog rooms and media; `ApiRealtimeConnection` controls direct-call enablement.
- Profile dialog and account footer; Afterlife V3 UI, navigation, themes, responsive layouts and motion/reduced-motion styles are preserved.

Client feature modules include auth/API, E2EE session, secure realtime, messaging, attachments, files, friends, groups, AI providers, direct calls, LiveKit connection, notifications, profile, theme and voice rooms.

## 3. Backend/API inventory

Mounted API groups (actual route files):

- auth: `/api/auth/*` — CSRF bootstrap, register, login, logout, me, forgot/reset password
- users/friends/blocks: `/api/users`, `/api/friends`, `/api/blocks`
- conversations/messages: keys directory, epochs, messages, history, pins, reactions, preferences
- groups: feature status, groups, invitations, members, messages, keys/epochs, settings
- attachments: main encrypted attachment path plus canonical DB-6B routers (`attachments.js`, `canonicalAttachments.js`)
- AI: `/api/ai/consent`, `/api/ai/requests` (mounted before body parsing; disabled unless configured)
- calls/voice tokens: `/api/calls/token`, `/api/voice/token`; `/api/voice/rooms` catalog
- logs/health/realtime Socket.IO

DATA repositories: auth, social, attachment, pin, reaction, group, repositories composition, migrations and connection modules. Shared contracts: attachment policy/signatures, message revisions, conversation themes, direct calls, LiveKit, group realtime proof, encrypted attachments/voice.

## 4. Database/migrations

Migrations `0001-0019` are applied. Relevant Phase J areas:

- `0014-voice-rooms.sql` — catalog rooms, protected defaults
- `0015-conversation-customization.sql` — conversation themes/nicknames/profile avatar extensions
- `0016-customization-retention.sql` — additively rebuilds customization tables/retention-oriented schema; it is not a message-content deletion policy
- `0017-group-key-epochs.sql` — group devices, key wraps, epoch domain, authorization triggers
- `0018-ai-usage.sql` — durable AI counters, leases and consent nonces
- `0019-password-reset.sql` — digest-only reset tokens

No new migration was required by the Phase J audit. Do not add migration 0020 without separate approval and a substantive schema need.

## 5. Feature classification

| Feature | Classification | Current authoritative state | Evidence / blocker |
| --- | --- | --- | --- |
| Account auth/session/CSRF/Origin | IMPLEMENTED AND VERIFIED | Active | auth, client/server, browser suites |
| Direct E2EE messaging | IMPLEMENTED AND VERIFIED | Active | Browser E2EE 40/40; authoritative v19 smoke |
| Direct encrypted attachments / File Center | IMPLEMENTED AND VERIFIED | Main path active | Submission MVP 43/43; attachment authorization/quota/retention tests |
| Conversation customization | IMPLEMENTED AND VERIFIED | Active in v19 | migration 0015, client/server tests, v2 contract acceptance |
| Group management | IMPLEMENTED BUT DISABLED | Off | isolated submission 43/43; Gate_Record runtime activation decision |
| Group E2EE/messaging | IMPLEMENTED BUT DISABLED | Off | isolated submission 43/43, group tests; OP-10 + MVP-SR-004 + Gate_Record |
| Canonical DB-6B attachment API | IMPLEMENTED BUT DISABLED / DEFERRED | Off | canonical tests; owner storage-policy decision |
| Gemini AI | IMPLEMENTED BUT DISABLED | Off; real workspace AI Hub wired | mocked provider tests; credentials/budget/consent review |
| Direct voice/video calls | IMPLEMENTED BUT DISABLED | Off | call/UI/local tests; LiveKit hosting + hardware acceptance |
| Screen sharing | IMPLEMENTED BUT DISABLED | Off | call media UI/tests; same LiveKit blockers |
| Voice Rooms | IMPLEMENTED BUT DISABLED | Off | catalog authorization implemented; LiveKit + room policy/hardware |
| Password recovery API/UI | IMPLEMENTED AND VERIFIED LOCALLY | API/UI active; email delivery disabled | capture-provider tests; Resend credentials/domain required |
| Retention (customization/DB6 cleanup) | PARTIALLY IMPLEMENTED / DEFERRED BY OWNER | No user-content deletion policy activated | disable-by-default retention job; no owner deletion approval |
| Media E2EE | NOT IMPLEMENTED | Off | separate security project; do not claim |
| Group Voice Rooms | DEFERRED BY OWNER | Off | D2 |
| AI streaming/file analysis/conversation summary | DEFERRED BY OWNER | Off | D2/D3 data-disclosure requirements |

## 6. Security review requirements

- OP-10 independent review remains required before public group messaging.
- MVP-SR-004 key-schedule decision remains owner-controlled; do not introduce an incompatible HKDF schedule.
- Group management gate `GR-GROUP-MANAGEMENT-2026-11-23` is approved as a stage gate but **runtime activation is not authorized**.
- Canonical attachments, AI, LiveKit and real recovery email need separate owner/external-service decisions.
- Media E2EE is not provided by LiveKit transport encryption.
- No feature was activated merely because isolated tests passed.

## 7. Known incomplete or blocked work

- Group management/messaging activation: blocked by owner gate/OP-10/SR004.
- Canonical DB-6B activation: deferred; main encrypted attachment path is authoritative.
- Gemini live calls: blocked by credentials/project quotas/consent/budget review.
- LiveKit live calls/Voice Rooms: blocked by hosting/credentials, CSP/TURN, hardware acceptance and room policy.
- Resend delivery: blocked by verified sender/domain and real-email smoke authorization.
- Production HTTPS browser acceptance: blocked by trusted certificate/staging origin (D7).
- Media E2EE, AI streaming/file analysis, group Voice Rooms and other D2 deferrals remain unclaimed.

## 8. J0 completion

Baseline audit complete. The runtime is consistent v19, existing data is preserved, and no Phase J migration or gate activation is required for J1-J7 implementation review. Proceed to J1-J7 reports and J8/J9 verification; update `docs/phase-j-checkpoint.md` after each subphase.
