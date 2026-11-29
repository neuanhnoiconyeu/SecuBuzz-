# Phase K4 - V20 Backup and Restore Manifest

Status: **COLD BACKUP VERIFIED; RESTORED TO SEPARATE V20 VOLUMES; V19 SOURCE VOLUMES UNCHANGED**

Date: 2026-11-28
Backup root (outside the repository):
`<LOCAL_PATH>`

Durable secondary copy (same archive SHA-256 values verified):
`<LOCAL_PATH>`

No credentials, tokens, prompt/response text or private key material are included in this manifest.
The backup contains only the existing authoritative SQLite database, its encrypted attachment
ciphertext files and the empty private-storage volume.

## 1. Backup method

1. `docker compose -p secubuzz- -f compose.yaml stop` stopped the authoritative backend and frontend
   cleanly; `down -v` was never used.
2. The v19 volumes were mounted read-only into the backend image and archived with `tar -cpf` as root,
   preserving owner, group and mode.
3. Effective Compose configuration, raw `compose.yaml`, container/image/volume inspection JSON, disk
   capacity and Git status were written to the `evidence/` subdirectory.
4. The archives were restored into a disposable volume pair before any target volume was created.

## 2. Archives

| Artifact | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `<APPLICATION_VOLUME>` | 972,800 | `[snapshot digest withheld]` |
| `<APPLICATION_VOLUME>` | 10,240 | `[snapshot digest withheld]` |

SQLite archive contents:

| Path | Size | Mode | UID/GID | SHA-256 |
| --- | --- | --- | --- | --- |
| `database.sqlite` | 958,464 | 0644 | 1000/1000 | `[snapshot digest withheld]` |
| `encrypted-attachments/3b696c79-8131-45a3-901b-2410030c0291` | 52 | 0600 | 1000/1000 | `[snapshot digest withheld]` |
| `encrypted-attachments/7e0f9889-0dfe-42d9-ab34-efd1ec54e99d` | 53 | 0600 | 1000/1000 | `[snapshot digest withheld]` |

Private-storage archive contents: empty directory only, mode `0700`, UID/GID 1000/1000.

The clean shutdown checkpointed the WAL and removed `database.sqlite-wal` / `database.sqlite-shm`;
the archived database is the committed state. The original v19 volumes were not reopened for writes.

## 3. Volume identities

| Volume | Created | Compose labels | Mountpoint |
| --- | --- | --- | --- |
| `<APPLICATION_VOLUME>` | 2026-11-27T21:01:12Z | project `secubuzz-`, volume `sqlite-data` | `/var/lib/docker/volumes/<APPLICATION_VOLUME>/_data` |
| `<APPLICATION_VOLUME>` | 2026-11-27T21:01:12Z | project `secubuzz-`, volume `private-storage` | `/var/lib/docker/volumes/<APPLICATION_VOLUME>/_data` |
| `<APPLICATION_VOLUME>` | 2026-11-28 (created for cutover) | project `secubuzz-`, volume `sqlite-data` | `/var/lib/docker/volumes/<APPLICATION_VOLUME>/_data` |
| `<APPLICATION_VOLUME>` | 2026-11-28 (created for cutover) | project `secubuzz-`, volume `private-storage` | `/var/lib/docker/volumes/<APPLICATION_VOLUME>/_data` |

Preserved and not used as cutover targets:

- `<APPLICATION_VOLUME>`
- `<APPLICATION_VOLUME>`
- `<APPLICATION_VOLUME>` (legacy incompatible ledger; preserved untouched)
- `<APPLICATION_VOLUME>` (legacy; preserved untouched)

Disposable validation pair created for backup proof (not authoritative):

- `<APPLICATION_VOLUME>`
- `<APPLICATION_VOLUME>`

## 4. Container and image identities

Pre-cutover containers:

| Container | Image ID | State |
| --- | --- | --- |
| `<APPLICATION_VOLUME>` | `sha256:[snapshot digest withheld]` | exited 0 after stop |
| `<APPLICATION_VOLUME>` | `sha256:[snapshot digest withheld]` | exited 0 after stop |

Immutable rollback tags:

- `<APPLICATION_VOLUME>:20261128` → `sha256:[snapshot digest withheld]`
- `<APPLICATION_VOLUME>:20261128` → `sha256:[snapshot digest withheld]`

Post-cutover v20 images:

- backend `sha256:[snapshot digest withheld]`
- frontend `sha256:[snapshot digest withheld]`

## 5. Verification results

Disposable restore verification:

- `integrity_check`: `ok`
- `foreign_key_check`: `[]`
- ledger: 1-19, rows 19, historical checksums match
- users 11, conversations 5, conversation members 10, messages 5, attachments 2,
  encrypted attachment batches 2, group extensions 2, membership intervals 4, invitations 3,
  device keys 7, AI events/leases/consent nonces 0
- attachment files and SHA-256 match the source; private-storage empty
- root mode `0700`, UID/GID 1000

Restored v20 target before migration: identical ledger/counts/hashes, integrity `ok`, FK `[]`.

After migration 0020:

- ledger 1-20, rows 20, every checksum matches the current migration files
- `integrity_check = ok`, `foreign_key_check = []`
- `AiUsageEvents` columns: `seq`, `scope`, `user_id`, `at_ms`, `day_key`, `reservation_id`,
  `estimated_input_tokens`, `reserved_input_tokens`, `actual_input_tokens`, `token_state`
- `AiQuotaClock`, `AiQuotaInvariantFailures`, `AiTokenPreflights` present; AI indexes/triggers present
- all pre-cutover rows and encrypted attachment bytes preserved
- migration rerun: `version=20`, `applied=[]` (idempotent)

After authoritative cutover and acceptance:

- ledger 1-20, `integrity_check = ok`, `foreign_key_check = []`, root mode `0700`
- stable pre-cutover identities preserved: the v19 volume file manifests are byte-identical before
  and after cutover
- final v20 counts include synthetic `k4*` acceptance records and concurrent non-test owner
  activity: 16 users, 11 conversations, 14 messages, 18 device keys. The owner-created `chuongle2`
  account, its direct conversation/messages with `chuongle`, and its group conversation were
  preserved untouched. This means rollback is data-preserving and requires owner approval.

## 6. Evidence files

The backup root `evidence/` directory holds:

- `compose-effective.yaml`, `compose.yaml.source`
- `containers-before.json`, `images-before.json`, `volumes-before.json`
- `sqlite-v19-files.json`, `private-storage-v19-files.json`
- `restore-verification.json`, `v20-restored-pre-migration.json`
- `migration-0020-apply.json`, `migration-0020-idempotence.json`,
  `v20-post-migration-verification.json`
- `authoritative-v20-inspect.json`, `dbcheck-before-restart.json`,
  `dbcheck-after-restart.json`, `dbcheck-after-recreate.json`
- `authoritative-acceptance-evidence.json`, `authoritative-acceptance.log`
- `regression-data.log`, `regression-server-ai.log`, `regression-client.log`
- `source-fingerprint.json`, `manifest-summary.json`
- `sqlite-v19-files-after-cutover.json`, `private-storage-v19-files-after-cutover.json`
- `post-cutover-owner-activity-and-users.json`, `final-dbcheck.json`, `final-compose-ps.json`
