# Phase K4 - V20 Rollback Runbook

Status: **READY - PRESERVED V19 VOLUMES AND IMMUTABLE PRE-CUTOVER IMAGES AVAILABLE**

Date: 2026-11-28
Runtime: authoritative local project `secubuzz-` at `http://localhost:3001`
Active volumes: `<APPLICATION_VOLUME>` / `<APPLICATION_VOLUME>`

## 1. Preserved rollback assets

- `<APPLICATION_VOLUME>` - original authoritative v19 database and encrypted attachments;
  untouched, file manifest identical before/after cutover.
- `<APPLICATION_VOLUME>` - original empty private-storage volume; untouched.
- `<APPLICATION_VOLUME>:20261128` - immutable pre-cutover backend image.
- `<APPLICATION_VOLUME>:20261128` - immutable pre-cutover frontend image.
- Cold backup:
  `<LOCAL_PATH>`
  and secondary copy `<LOCAL_PATH>`, with the
  SQLite and private-storage v19 archives and their hashes.
- v16 pair and legacy `<APPLICATION_VOLUME>` / `<APPLICATION_VOLUME>`: preserved, never
  cutover targets.

Do not delete any of these. Do not use `docker compose down -v`. Do not edit migration ledger rows.
Do not run a destructive schema downgrade.

## 2. Current rollback eligibility (important)

The pre-access rollback window is **closed**. After cutover, v20 accepted non-test owner writes:
account `chuongle2` was created at `2026-11-28T07:47:35Z`, exchanged three direct messages with
`chuongle`, and a group conversation was created at 08:01. Those records must not be discarded.

Therefore:

- do **not** automatically switch back to the stale v19 volume;
- preserve and copy the v20 volume pair;
- identify every post-cutover account, message, attachment, group and quota change;
- present a data-preserving recovery plan to the owner;
- obtain owner approval before any restore, merge, forward fix or downgrade;
- never discard messages, accounts, attachments or quota records.

The procedure in section 3 is retained for a future clean cutover where no non-test writes exist; it
is not authorized for the current v20 runtime without owner approval.

## 3. Historical rollback procedure (only for a future clean cutover)

Use a controlled, reversible procedure only when the owner confirms no non-test writes exist:

1. Stop application services without removing volumes:

   ```powershell
   docker compose -p secubuzz- -f compose.yaml stop
   ```

2. Preserve the current v20 pair (do not delete it):

   ```powershell
   docker run --rm --network none --user 0 `
     --mount type=volume,source=<APPLICATION_VOLUME>,target=/volume,readonly `
     --mount type=bind,source=<LOCAL_PATH> `
     <APPLICATION_VOLUME>:20261128 `
     tar -C /volume -cpf /evidence/v20-sqlite-before-rollback.tar .
   ```

   Repeat for `<APPLICATION_VOLUME>`.

3. Point Compose back to the preserved v19 pair. Either edit `compose.yaml` volume names back to:

   ```yaml
   volumes:
     sqlite-data:
       name: <APPLICATION_VOLUME>
     private-storage:
       name: <APPLICATION_VOLUME>
   ```

   or use a reviewed override file that maps the same volume keys to the v19 names.

4. Restore the pre-cutover images. Retagging `latest` to the immutable v19 images is the simplest
   local rollback; the v20 images can be rebuilt later from source:

   ```powershell
   docker tag <APPLICATION_VOLUME>:20261128 <APPLICATION_VOLUME>:latest
   docker tag <APPLICATION_VOLUME>:20261128 <APPLICATION_VOLUME>:latest
   ```

5. Recreate and wait for health:

   ```powershell
   docker compose -p secubuzz- -f compose.yaml up -d --force-recreate --wait --wait-timeout 300
   ```

6. Verify before resuming access:

   - ledger 1-19; historical checksums match;
   - `integrity_check = ok`; `foreign_key_check = []`;
   - backend/frontend healthy; `/login` HTTP 200;
   - direct E2EE message persistence and device identity unchanged;
   - Group Management on (50/20/10); Group Messaging off;
   - `AI_REMOTE_ENABLED=false`; LiveKit/attachment gates unchanged.

7. Keep the preserved v20 pair and its archive until the owner decides whether any post-cutover v20
   work should be recovered forward.

## 4. Preferred recovery after post-cutover v20 writes

Prefer a reviewed forward fix on the current v20 lineage over restoring stale v19 data. Options that
preserve data include:

- repair-forward with a new reviewed migration (never edit an existing ledger row);
- restore a verified v20 cold backup into a new volume pair, then reapply any owner-approved changes;
- export/merge only the affected v20 records into a new reviewed database copy.

All options require an owner-approved plan, backup verification, and acceptance before cutover.

## 5. Restore from the cold archive (if a volume is lost)

If a preserved volume is unavailable but the cold archives are intact:

1. create fresh volume names (do not overwrite an existing volume);
2. restore each archive with `tar -xpf` into the new volume;
3. verify integrity, foreign keys, ledger and attachment hashes against
   `docs/phase-k4-v20-backup-restore-manifest.md`;
4. point Compose to the verified volumes only after owner review.

## 6. Prohibited actions

- `docker compose down -v`
- deleting or overwriting the v19, v16 or legacy volumes
- editing `SchemaMigrations` rows or recomputing historical checksums
- destructive schema downgrade
- restoring a stale v19 backup over live v20 data without owner-approved reconciliation
- enabling live AI, Group Messaging, LiveKit, Resend or canonical DB6 during rollback
