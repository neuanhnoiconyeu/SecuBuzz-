# Phase J8 — Full-stack Integration Report

Date: 2026-11-27
Runtime: authoritative v19 `http://localhost:3001` plus isolated gated harnesses
Status: **CORE INTEGRATION VERIFIED; EXTERNAL/GATED WORKFLOWS BLOCKED OR MOCKED**

## Workflow status

| Workflow | Status | Evidence / boundary |
| --- | --- | --- |
| A — Account lifecycle | VERIFIED LOCALLY | Auth/CSRF/Origin/session tests, browser registration/login/logout/restore, password-reset capture tests and session revocation |
| B — Direct communication | VERIFIED LOCALLY | Browser E2EE 40/40; Submission MVP direct message/attachment/File Center/reload/reconnect; authoritative v19 smoke 12/12 |
| C — Group communication | VERIFIED LOCALLY | Isolated Submission MVP 43/43 including group epoch, messaging, attachment, rotation, removal and restart |
| D — AI productivity | VERIFIED LOCALLY WITH MOCKS | AIHub/remote provider mocks, consent/quota/cancel/error tests; real workspace AI Hub now wired; live Gemini blocked |
| E — Direct calls | BLOCKED — EXTERNAL SERVICE/HARDWARE | Call state/media/signaling tests and local previews; LiveKit credentials/two-device acceptance absent |
| F — Voice Rooms | BLOCKED — EXTERNAL SERVICE/POLICY | Catalog auth/UI tests; media service disabled; community/group room policy decision pending |
| G — Conversation customization | VERIFIED LOCALLY | migration 0015 v2 contract tests; themes/nicknames/avatar persistence and authorization in client/server suites |
| H — Cross-feature security | VERIFIED BY EXISTING REGRESSION SUITES | Blocks/attachments/calls/group removal/session revocation/retention boundaries covered by full DATA/server/client suites; retest in J9 |

## Integration changes made in Phase J

- Real authenticated workspace now mounts `AIHub` instead of a static unavailable-only AI page.
- Provider selection honors the existing readiness flags; a truthful unavailable provider is used
  when remote AI is off.
- When remote AI readiness is explicitly enabled, the workspace bootstraps the same-origin CSRF meta
  token for the remote provider. No cross-origin key or provider call is made by the browser.
- Existing Phase I/I.1 UI/UX is preserved; no redesign was introduced.

## Known limits

- Mocked AI provider tests are not live-provider acceptance.
- No LiveKit media session, real recovery email, production HTTPS or external service request was
  made.
- Group gates were enabled only in the disposable isolated harness, never in the authoritative
  runtime.
- The authoritative v19 database contains only synthetic acceptance data; v16/legacy volumes remain
  preserved.

## UI integration

Afterlife V3 branding, desktop rail, mobile bottom navigation, adaptive layouts, semantic
cursors/tooltips, typography, profile/settings, responsive composer and reduced-motion styles remain
in the existing implementation. Browser E2EE suite covers mobile
overflow, light/Midnight themes and fonts; full client suite covers loading/empty/error/disabled
states.
