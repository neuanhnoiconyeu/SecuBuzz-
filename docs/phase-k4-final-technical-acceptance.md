# Phase K4 - Final Technical Acceptance

Status: **AUTHORITATIVE V20 CUTOVER ACCEPTED (48/48); MOCK TPM ACCEPTANCE COMPLETE; LIVE AI NO-GO**

## 1. Accepted technical scope

| Item | Result |
| --- | --- |
| Migration 0020 | Implemented, additive, forward-only after 0019 |
| Durable RPM/RPD/TPM accounting | Implemented in SQLite usage store |
| Atomic reservation | `BEGIN IMMEDIATE` event + token + lease |
| Idempotent reconciliation | Implemented, no refunds, conflict fails closed |
| Cancellation/timeout/crash | Unknown usage retains reservation; leases expire |
| Preflight abstraction | `AiInputTokenCounter` + strict parser + mock fixtures |
| Preflight abuse | Durable attempt counters with bounded multiplier |
| Historical rows | NULL token fields preserved; conservative window behavior |
| Clock discontinuity | Durable `AiQuotaClock` invariant failure |
| V19-to-v20 migration | DATA upgrade/rollback/backup tests pass |
| Isolated Docker v20 | Fresh 1-20 ledger, integrity/FK/restart pass |
| Authoritative v19 | Health/login pass; not migrated |

## 2. Current policy

- Project RPM 15; Project input TPM 250000; Project RPD 500
- User RPM 3; User RPD 25; max concurrency 2
- Max input 8000 characters; max output 2048 tokens; provider timeout 12000 ms

These are staged as non-secret Compose values while `AI_REMOTE_ENABLED=false` and
`NEXT_PUBLIC_AI_REMOTE_READY=false`.

## 3. Actual verification

| Suite | Result |
| --- | --- |
| Client TypeScript/lint/build | PASS |
| Full client Jest | **150 suites, 1,612 tests PASS** |
| Server TypeScript | PASS |
| Full server | **666 tests, 629 pass, 37 TODO, 0 fail** |
| Server AI/token tests | **141/141 PASS** |
| DATA AI/migration slice | **17/17 PASS**; migration subset **75/75** |
| DATA light (46 files) | **415/415 PASS** |
| DATA attachments (10 files) | **79/79 PASS** |
| DATA group batch 1 | **153/153 PASS** |
| DATA all files | **74 files verified across batches (46 light, 10 attachments, 18 group)** |
| DATA group repository/related | **107/107 PASS** |
| Baseline checksum guard | **11/11 PASS** |
| Gate/schema | **44/44 PASS** |
| DB5/DB6 | **1/1 PASS** |
| Isolated v20 Docker | version 20; integrity `ok`; FK `[]`; restart idempotent |
| Authoritative v19 | backend/frontend healthy; `/login` 200; migration ledger 1-19 |

The client count increased from the pre-K4 1,610 to 1,612 because Codex added two Next/AI route
assertions. Server increased from 662 to 666 because three token-preflight tests were added and one
Codex K4 config test was retained. No assertion was weakened or skipped.

## 4. Blockers / decisions

- **Authoritative v20 cutover:** **COMPLETE AND ACCEPTED** on 2026-11-28; see
  `docs/phase-k4-authoritative-v20-cutover-report.md` and
  `docs/phase-k4-v20-authoritative-acceptance.md`.
- **Live Gemini provider:** NO-GO. No credential, model-tier confirmation, exact HTTPS origin,
  billing/terms acceptance, authorized synthetic live smoke, or validated production token counter.
- **Production token counter:** the abstraction/mock path is verified; a model-specific production
  counter must be injected through the `aiTokenCounter` seam before remote AI can be enabled.
- **Group Messaging/SR004:** unchanged; Group Management remains on, Group Messaging off.
- No volume deletion, credential, billable request, commit, push, merge or deployment occurred.

## 5. Acceptance decision

- Isolated v20 migration and mock TPM technical acceptance: **PASS**.
- Authoritative local v20 cutover and mock technical acceptance: **PASS (48/48 synthetic checks)**.
- Authoritative runtime: **v20**, ledger 1-20, original v19 volumes preserved.
- Remote AI activation: **NO-GO**.
- Production token counter: **PENDING**.
- K5: **READY** for the next authorized task.

## 6. Authoritative v20 cutover (2026-11-28)

- Cold v19 backup taken outside the repository while services were stopped; restores verified with
  integrity/FK/ledger/attachment hashes.
- New `<APPLICATION_VOLUME>` / `<APPLICATION_VOLUME>` pair created and
  restored from the verified cold backup.
- Migration 0020 applied only to the restored v20 copy: ledger 1-20, historical checksums unchanged,
  integrity `ok`, FK `[]`, AI token schema present, restart idempotent.
- `compose.yaml` now maps the authoritative project `secubuzz-` to the v20 pair.
- Original v19, v16 and legacy volumes preserved; v19 file manifest byte-identical before/after.
- Authoritative synthetic acceptance: 48/48 PASS (runtime, auth/E2EE, groups, files, AI boundary).
- Targeted regression on unchanged source: DATA 256/256, server AI 141/141, client 206/206, server
  and client TypeScript exit 0; full K4 regression evidence reused.
- Live Gemini remains NO-GO; remote AI stays disabled.
- Post-cutover non-test owner activity was observed (`chuongle2` account, direct messages with
  `chuongle`, and a group conversation). It is preserved untouched. The automatic v19 rollback
  window is therefore closed; any recovery must preserve v20 data and requires owner approval.
