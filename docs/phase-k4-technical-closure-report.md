# K4 technical closure status

Updated: 2026-11-28
Status: **bundle and durable TPM implementation complete; live provider and authoritative cutover pending**

## Completed

- Audited the SQLite AI usage store, service reservation/release path, provider usage metadata and migration 0018. Confirmed that current durable data cannot represent token amounts or reconcile one request after its lease is released. Prepared the migration and lifecycle proposal in `docs/phase-k4-tpm-accounting-report.md` without changing schema or touching the authoritative database.
- Built the deployment Next client with synthetic secret canaries and inspected all 128 generated files. No canary, key/secret variable, Google key header or Gemini endpoint appeared; no source maps were generated. Exact same-origin AI proxy routes were present. See `docs/phase-k4-deployment-bundle-security-report.md`.
- Regressions: server AI **138/138**, DATA AI/auth **39/39**, client AI/proxy **121/121**; server and client TypeScript checks passed. The client count increased from the previous K4 report's 120 to 121 because the Next rewrite-table assertion was added. DATA's 39 combines the prior 7 AI and 32 auth-security tests. No new TPM tests were run because the migration is unapproved and TPM admission is not implemented.
- Production client build passed after a new test's lint import was corrected. The final test-only TypeScript guard passed a subsequent client type check; runtime client code and build configuration did not change after the successful build.

## Remaining gates

1. Owner approval is required for migration 0020 and its durable TPM implementation. Then run the proposed mock-only boundary, concurrency, restart, failure and reconciliation tests. Remote AI must remain off until this work is accepted.
2. An eligible team member must confirm the project/model/tier and 15 RPM / 250,000 input TPM / 500 RPD in the provider console, validate token-count preflight semantics, review terms and billing state, configure server-only secrets and exact HTTPS origins, repeat artifact inspection on the deployment build, and perform an authorized synthetic live smoke. No live acceptance is claimed here.
3. Separate owner authorization is required before changing `AI_REMOTE_ENABLED=false` or `NEXT_PUBLIC_AI_REMOTE_READY=false`.

Group Management remains active; Group Messaging, LiveKit and unrelated external gates remain disabled. No real credentials, provider calls, billing changes, database migration, volume operation, commit, push, merge or deployment occurred.

## Implementation addendum (2026-11-28)

Migration 0020 and the durable TPM implementation have now been completed in the worktree and
mock-verified; this section supersedes the earlier "proposed only" status.

- `docs/phase-k4-migration-0020-implementation.md` documents the additive schema and guards.
- `docs/phase-k4-tpm-implementation-report.md` documents the reservation/reconciliation lifecycle and
  the production token-counter seam.
- `docs/phase-k4-v20-migration-validation.md` records the isolated v20 Docker run (ledger 1-20,
  integrity ok, FK [], restart idempotent).
- `docs/phase-k4-v20-cutover-proposal.md` contains the cold-backup/rollback plan.
- `docs/phase-k4-final-technical-acceptance.md` records the current GO/NO-GO boundaries.

Actual current verification: client 150 suites / 1,612 tests; server 666 tests / 629 pass / 37 TODO;
DATA AI 17/17; migration subset 75/75; light 415/415; attachments 79/79; group batches pass.
The authoritative v19 database was not migrated. Remote AI remains off; a validated production
token counter, credentials, provider terms and an authorized live smoke are still required.
