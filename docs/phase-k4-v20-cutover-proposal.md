# Phase K4 - V20 Cutover Proposal

Status: **EXECUTED ON 2026-11-28 - AUTHORITATIVE LOCAL RUNTIME IS V20; V19 VOLUMES PRESERVED**

> Historical proposal retained below. The separate-volume alternative in section 2 was executed:
> the cold v19 backup was restored into new v20 volumes, migration 0020 was applied there, and the
> Compose mapping was switched after validation. See
> `docs/phase-k4-authoritative-v20-cutover-report.md` for actual results.

Migration 0020 is additive and passed isolated upgrade/rollback tests. It does not alter migration
0001-0019 SQL or ledger rows and does not rewrite historical rows. The authoritative runtime is still
v19 and must not be migrated by this batch.

## 1. Preconditions

1. Owner approval of the v20 cutover and of the current AI configuration/TPM policy.
2. A cold backup while all authoritative write processes are stopped:
   - `<APPLICATION_VOLUME>`
   - `<APPLICATION_VOLUME>`
   - current image/container identifiers and Compose configuration.
3. Verify the backup with SQLite `integrity_check`, `foreign_key_check`, ledger 1-19, and a restore
   into a disposable volume before touching the authoritative volume.
4. Confirm no live Gemini credential/provider call is part of the cutover; remote AI remains off.
5. Confirm Group Management is intended to remain on (50/20/10) and Group Messaging off.

The v16 and legacy v8 volumes must remain preserved and never be used as v20 cutover targets.

## 2. Recommended cutover sequence

Because migration 0020 is additive, the safest local procedure is a **controlled in-place migration of
the disposable/authoritative copy after a cold backup**, not a volume deletion:

1. Stop application services with `docker compose -p secubuzz- -f compose.yaml stop` (no `down -v`).
2. Take a cold backup of both v19 volumes and record hashes.
3. Build the merged v20-capable images from the current worktree.
4. Use the preserved v19 volumes with the new image so the runner applies `0020-ai-input-tpm.sql` and
   checks the contiguous 1-20 checksum history.
5. Start with `up -d --wait --wait-timeout 300` and verify:
   - ledger 1-20;
   - integrity `ok`, FK `[]`;
   - AI/group tables and token columns;
   - health/login and direct/group management;
   - no reapplication on restart.
6. If any check fails, stop and restore the cold v19 volumes/images; never edit the ledger or delete
   data.

Alternative, if the owner wants zero in-place risk: restore the cold v19 backup into a separate v20
volume pair, run the migration/acceptance there, then switch Compose volume names after owner review.
This does not authorize a new architecture or a production cutover.

## 3. Rollback

- Stop v20 services.
- Restore the cold v19 SQLite and private-storage copies to their original volumes (or point Compose
  back to the preserved v19 volumes).
- Restore the pre-cutover v19 images/configuration.
- Verify ledger 1-19, integrity/FK, login and direct messaging.
- Do not use `docker compose down -v`; do not delete v16/legacy volumes; do not rewrite a migration
  ledger.

## 4. Explicit non-actions in this batch

- No authoritative v19 migration.
- No volume creation, deletion, rename or reuse for the authoritative runtime.
- No migration ledger edit.
- No live provider credentials or requests.
- No Group Messaging/SR004/cryptographic change.

## 5. Executed outcome (2026-11-28)

- Cold backup root:
  `<LOCAL_PATH>`
- New volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`.
- Migration 0020 applied only to the restored v20 database; ledger 1-20; integrity `ok`; FK `[]`;
  historical checksums unchanged; rerun applied nothing.
- Authoritative Compose project `secubuzz-` switched to the v20 pair; backend/frontend healthy;
  `/login` 200.
- Pre-cutover images retained as `<APPLICATION_VOLUME>:20261128` and
  `<APPLICATION_VOLUME>:20261128`.
- Original v19, v16 and legacy volumes preserved; v19 file manifest unchanged.
- Authoritative synthetic acceptance: 48/48 PASS.
- Rollback/data-preserving recovery: `docs/phase-k4-v20-rollback-runbook.md`.
- Live AI, Group Messaging, LiveKit, Resend and canonical DB6 remain off.
