# Phase K4 - Codex to OpenCode Handoff

Date: 2026-11-28
Workspace: `<LOCAL_PATH>`
Branch: `feat/submission-mvp`
State: **INTERRUPTED K4 TPM WORK RESUMED; NO COMMIT/PUSH/DEPLOY; AUTHORITATIVE V19 UNCHANGED**

## 1. Inherited Codex work

Codex had already modified the working tree before interruption:

- Added `DATA/server/database/migrations/0020-ai-input-tpm.sql`.
- Added `server/src/ai/tokens.ts` (`AiInputTokenCounter`, `AiTokenPreflight`, strict parser).
- Extended `DATA/server/ai/usageStore.js` for token reservations/reconciliation/preflight/clock/
  invariant failures.
- Extended `server/src/ai/{config,configReport,http,service,usage}.ts` and `DATA/server/app.js`.
- Added/adjusted AI migration, usage, HTTP, config and fixture tests.
- Added preliminary K4 docs (`phase-k4-tpm-accounting-report.md`, technical/finalization/deployment
  reports).
- Modified migration expectations for v20 in several DATA tests, but left version-19 expectations and
  documentation/group guards incomplete.

These changes were preserved; no reset/clean/checkout-based destruction or duplicate migration was
used.

## 2. Codex work verified by OpenCode

- Migration 0020's additive schema, triggers, indexes and token tables.
- Durable TPM/RPM/RPD/concurrency reservation and idempotent reconciliation implementation.
- Token preflight abstraction and mock-provider path.
- Server AI and DATA AI targeted suites.

## 3. OpenCode completion

- Fixed stale v19 expectations in `attachments-0013-reconciliation`, `e2ee-migrations` and
  `migrations` tests; v20 is now the current expected lineage.
- Scoped legacy group FK/snapshot invariants to group tables; added AI quota tables to snapshot
  completeness and updated the repository P-21 list.
- Updated gate/schema tests for the owner-approved authoritative Group Management compose values and
  scope-only AI clock/invariant tables.
- Updated schema/migration documentation for 0020.
- Added baseline exception for the exact reviewed schema-test change and added token parser tests.
- Added the memory-store clock/estimate validation consistency fix.
- Ran isolated v19-to-v20 and fresh v20 Docker validation.
- Completed the required K4 reports and cutover proposal.

## 4. Classification

| Work item | Status |
| --- | --- |
| Migration 0020 | Implemented; migration tests pass |
| Durable TPM/RPM/RPD accounting | Implemented; DATA tests pass |
| Atomic reservations/reconciliation | Implemented; boundary/concurrency/restart tests pass |
| Preflight abstraction/mock providers | Implemented; parser/service mock tests pass |
| Production model-specific token counter | **Not started / activation blocker** |
| Authoritative v19-to-v20 cutover | **Not started / owner decision** |
| Live Gemini provider acceptance | **Blocked - credentials/terms/live authorization** |
| Docs/handoff | Complete |
| Commit/push/deploy | Not performed |

## 5. Actual evidence

- Client full: 150 suites / 1,612 tests pass; TypeScript/lint/build pass.
- Server full: 666 tests, 629 pass, 37 TODO, 0 fail; TypeScript pass.
- DATA migration subset: 75/75; AI: 17/17; light: 415/415; attachments: 79/79; all 74 DATA test files verified across batches (the one new file is `ai-migration-v20.test.js`); group batches:
  153/153 and repository-related 107/107; baseline 11/11; gate/schema 44/44.
- One full-server parallel run hit a `development-calling-harness` loopback fetch connection failure; an isolated full rerun passed 666/629/37. Classified as a load-sensitive integration flake; no assertion was changed.
- Isolated v20 Docker: fresh ledger 1-20, integrity `ok`, FK `[]`, restart idempotent; disposable
  resources removed; authoritative v19 healthy, `/login` 200, v19/v16/legacy volumes preserved.
- No authoritative v19 migration.

## 6. Resume rules if interrupted again

1. Inspect `docs/phase-k4-codex-opencode-handoff.md` and `docs/phase-k-checkpoint.md`.
2. Do not create another 0020 or modify 0001-0019.
3. Preserve current worktree changes; no destructive Git.
4. Re-run targeted AI/migration tests before full suites.
5. Keep `AI_REMOTE_ENABLED=false`, Group Messaging off, and authoritative v19 volumes untouched until
   owner approval.
