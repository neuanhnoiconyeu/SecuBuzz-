# Final MVP completion — checkpoint

Baseline: `feat/submission-mvp`, HEAD `0071b58`, pre-existing uncommitted OD-19/MVP + remediation
work preserved. No commit/push/merge/deploy; no public gate activation.

Status values: NOT STARTED / IN PROGRESS / IMPLEMENTED / VERIFIED / BLOCKED / DEFERRED.

## Phase tracker

| Phase | Status | Notes |
| --- | --- | --- |
| A — AI Remote completion | VERIFIED | Mounted `/api/ai` with DATA auth adapters; durable SQLite usage store + migration 0015; store 4/4, HTTP 2/2, migration/store 31/31 |
| B — LiveKit production integration | VERIFIED | Revocation already implemented (`RoomManager` recheck + `connectionClosed` → `media.finish`); covered by `direct-call-media` tests (block/session revocation deletes room) |
| C — Cross-feature verification | IN PROGRESS | Reverify SR-001/002/003 + integration suites |
| D — Production HTTPS + matrix | IN PROGRESS | Full suites, browser, Docker |
| E — Release preparation | NOT STARTED | Capability matrix, owner decisions |
| F — Git/Railway readiness | NOT STARTED | Inventory, runbook, recommendations |

## Phase A tasks

- [x] Inspect AI handler/store interfaces and DATA app hooks
- [x] Mount `/api/ai/consent` + `/api/ai/requests` in the combined runtime
- [x] Durable AI usage store + forward migration `0018-ai-usage.sql`
- [x] Production config wiring (fail closed when disabled); Messenger content refused
- [x] AI tests + integration verification (`DATA/tests/ai-http.test.js`, `ai-usage-store.test.js`)
- [ ] Full client/server suites after integration (Phase D)

## Phase B notes

- Revocation is authoritative: `server/src/realtime/server.ts` calls `calls.recheckUser` on room
  changes and `calls.connectionClosed` on disconnect; `DirectCallRouter.#finish` calls
  `media.finish` (LiveKit room deletion). Logout/session revocation/block/membership removal all end
  the call and delete the room. Existing tests: `direct-call-media.test.ts:110-125`,
  `direct-calls.test.ts:166-203`.
- Media is transport-encrypted to the SFU only; not media E2EE. Group Voice Rooms remain blocked.

## Completion status (final batch)

- Phase A VERIFIED: `/api/ai` mounted with DATA auth/CSRF; durable usage store + migration 0015;
  server AI 137/137; durable store 4/4; mounted HTTP 2/2; DATA core+AI slice 268/268.
- Phase B VERIFIED: direct-call revocation already implemented and tested; no reimplementation needed.
- Phase C/D: client 1392/1392; server 616 pass/0 fail/37 todo; browser 43/43 + 40/40; Docker public
  smoke PASS (AI/LiveKit fail-closed, HSTS, cookies, origin, restart, migration 15).
- Blocked: production-image HTTPS browser E2E (owner trust prerequisite). Deferred per plan.
