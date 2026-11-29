# Phase K4 - Authoritative V20 Cutover Report

Status: **COMPLETE - AUTHORITATIVE LOCAL RUNTIME IS V20; ORIGINAL V19 VOLUMES PRESERVED; REMOTE AI OFF**

Date: 2026-11-28
Workspace: `<LOCAL_PATH>`
Branch: `feat/submission-mvp`
HEAD: `49eb3c4bbe67bd8e0f8e21a93aea5e058839f2be`
Runtime: authoritative local Compose project `secubuzz-` at `http://localhost:3001`

No commit, push, merge, deployment, credential activation or destructive volume operation was performed.
Live Gemini remains **NO-GO**.

## 1. Authorization and scope

The owner prompt authorized a cold backup, separate v20 volume creation, restoration of authoritative
v19 data, application of migration 0020 to the restored copy, local authoritative cutover to v20, and
targeted acceptance. It did not authorize in-place migration of the original v19 volumes, volume
deletion, live AI, cloud deployment or unrelated feature activation.

Implemented scope:

- new `<APPLICATION_VOLUME>` and `<APPLICATION_VOLUME>` volume pair;
- restored cold v19 data into that pair;
- forward-only migration `0020-ai-input-tpm.sql` applied only to the restored pair;
- `compose.yaml` now maps the authoritative runtime to the v20 pair;
- original v19, v16 and legacy volumes remain present and untouched.

## 2. Pre-cutover verification

Read-only inspection of the authoritative v19 runtime before any write:

| Check | Result |
| --- | --- |
| Migration ledger | 1-19 contiguous |
| SQLite `integrity_check` | `ok` |
| `foreign_key_check` | `[]` |
| Migration 0020 shape | Additive `ALTER`/`CREATE` only; no `DROP`, `DELETE`, ledger edit or historical rewrite |
| Migrations 0001-0019 | File checksums matched every applied ledger row |
| Group E2EE schema | `GroupDeviceKeys`, `GroupKeyWraps`, `GroupMessageProofs`, intervals, proofs, keys and triggers present from 0012/0017 |
| Group Management | `GROUPS_API_ENABLED=true`, limits 50/20/10 |
| Group Messaging | `GROUP_MESSAGING_ENABLED=false` |
| Remote AI | `AI_REMOTE_ENABLED=false`, no `GEMINI_API_KEY` |
| Unrelated gates | LiveKit, remote AI client flag, realtime contract and canonical attachment APIs false |
| Disk capacity | D: 115.28 GB free; C: 18.58 GB free; Docker volumes only ~77 MB |

Authoritative v19 row counts before cutover: 11 users, 5 conversations, 5 messages, 2 attachments,
7 device keys, 2 group extensions, 4 membership intervals, 3 group invitations, 0 group messages,
0 AI usage events/leases/consent nonces.

### Schema-test baseline exception review

Affected files:

- `DATA/tests/schema.test.js`
- `DATA/tests/groups-migrations.test.js`
- `DATA/tests/baseline-checksums.test.js` (exact reviewed digest pin)
- `DATA/tests/groups-repository.test.js` and `DATA/tests/support/groups.js` (add the three new AI
  tables to existing snapshot lists only)

Exact permitted schema difference: the generic "every non-exempt table has a foreign key" assertion
excludes tables whose names begin with `Ai`. The migration-0020 `AiQuotaClock` and
`AiQuotaInvariantFailures` tables are intentionally scope-keyed and have no `Users` foreign key;
`AiTokenPreflights`, `AiUsageEvents` and `AiUsageLeases` still have their own foreign keys. The
legacy group upgrade FK invariant is similarly scoped to non-AI tables so an unrelated AI table
cannot redefine a group invariant.

Why necessary: the roadmap/group foreign-key assertions were written before the additive AI
accounting namespace. Migration 0020 is the only K4 schema addition, and the dedicated
`ai-migration-v20`/AI usage tests assert the new AI tables, columns, indexes and triggers.

Narrow limitation: the exception is limited to the `Ai` prefix (the migration-0020 accounting
namespace). It does not exempt group, messaging, authentication, attachment or E2EE tables. A future
`Ai*` table would be covered by AI-specific tests rather than the legacy generic FK loop.

Security evidence: migration files 0012/0017 and all 0001-0019 checksums are unchanged; no group,
cryptographic, authorization or E2EE source file was modified for cutover. Group tests still enforce
the group FK rules for every non-AI table, and `baseline-checksums.test.js` pins the exact reviewed
test digest. The exception does not weaken Group E2EE, authentication or authorization guarantees.

## 3. Cold backup and validation

Backup root (outside the repository):
`<LOCAL_PATH>`

Durable secondary copy (same verified archive hashes):
`<LOCAL_PATH>`

All authoritative write processes were stopped with `docker compose stop` (not `down -v`) before the
copy. Both volumes were archived with `tar -cpf` as root from read-only mounts.

- SQLite volume archive: `<APPLICATION_VOLUME>`, 972,800 bytes,
  SHA-256 `[snapshot digest withheld]`
- Private-storage archive: `<APPLICATION_VOLUME>`, 10,240 bytes,
  SHA-256 `[snapshot digest withheld]`
- Database file SHA-256 before backup: `[snapshot digest withheld]`

The clean shutdown checkpointed and removed the v19 WAL/SHM sidecars. The backup was restored into a
disposable validation volume pair and verified:

- `integrity_check = ok`; `foreign_key_check = []`
- ledger 1-19 with matching historical checksums
- 11 users, 5 conversations, 5 messages, 2 attachments, 2 encrypted attachment batches,
  2 group extensions, 4 membership intervals, 3 invitations, 7 device keys
- both encrypted attachment files recovered with identical SHA-256 and mode `0600`
- root directory mode `0700`, owner/group UID/GID 1000
- private-storage v19 was empty before and after

Details: `docs/phase-k4-v20-backup-restore-manifest.md`.

## 4. Separate v20 volumes and migration 0020

The target names did not exist before creation, so no existing volume was reused or replaced:

- `<APPLICATION_VOLUME>`
- `<APPLICATION_VOLUME>`

Both were created with the Compose project labels and restored from the verified cold archive. The
restored copy still showed ledger 1-19, integrity `ok`, FK `[]`, identical counts and attachment
hashes before migration.

The v20-capable images were built from the current worktree. Migration 0020 was then applied by a
one-off container against the restored v20 SQLite volume only:

- first run: `version=20`, applied `0020-ai-input-tpm.sql`, ledger rows 20
- second run: `version=20`, applied `[]` (restart idempotence)
- ledger 1-20, all historical checksums 1-19 match, AI tables/columns/indexes/triggers present
- integrity `ok`, FK `[]`
- all pre-cutover account, conversation, message, attachment, group, device and AI rows preserved
- encrypted attachment bytes unchanged; root mode `0700`; owner/group 1000

## 5. Authoritative cutover

`compose.yaml` now names the authoritative volumes:

```yaml
sqlite-data:
  name: <APPLICATION_VOLUME>
private-storage:
  name: <APPLICATION_VOLUME>
```

The project identity, ports, startup command, security options, environment and feature gates are
unchanged. The runtime was recreated with:

```powershell
docker compose -p secubuzz- -f compose.yaml up -d --force-recreate --wait --wait-timeout 300
```

Observed state:

| Check | Result |
| --- | --- |
| Backend/frontend containers | healthy |
| Backend internal health | `200 {"status":"ok"}` |
| Frontend `/login` | HTTP 200 |
| Authoritative SQLite volume | `<APPLICATION_VOLUME>` |
| Authoritative private-storage volume | `<APPLICATION_VOLUME>` |
| Migration ledger | 1-20 |
| `integrity_check` / FK | `ok` / `[]` |
| Restart and force-recreate | identical stable snapshot; no reapplication |
| Group Management | on (50/20/10) |
| Group Messaging | off |
| Remote AI | off; AI/consent endpoints return `503 AI_DISABLED` |
| LiveKit / canonical attachments | off |

Original `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`, the v16 pair and
the legacy `<APPLICATION_VOLUME>` / `<APPLICATION_VOLUME>` volumes remain present. Before/after
file manifests of the v19 pair are byte-identical. Compose emits informational "left untouched"
warnings for the older volumes that still carry the same `sqlite-data` / `private-storage` labels;
it does not remove or modify them.

## 6. Images

| Role | Pre-cutover v19 image | Immutable rollback tag | v20 image |
| --- | --- | --- | --- |
| Backend | `sha256:[snapshot digest withheld]` | `<APPLICATION_VOLUME>:20261128` | `sha256:[snapshot digest withheld]` |
| Frontend | `sha256:[snapshot digest withheld]` | `<APPLICATION_VOLUME>:20261128` | `sha256:[snapshot digest withheld]` |

## 7. Acceptance outcome

Authoritative synthetic browser acceptance: **48/48 checks PASS**. See
`docs/phase-k4-v20-authoritative-acceptance.md` for the matrix and evidence.

Important boundaries preserved:

- no owner account, owner message or owner cryptographic identity was modified by the acceptance
  scripts; all new writes belong to synthetic `k4*` accounts created for this cutover;
- no plaintext appeared in HTTP bodies or WebSocket frames for synthetic messages/files;
- no external/provider request occurred; AI stayed disabled;
- Group Messaging remained unavailable throughout.

## 8. Rollback and remaining constraints

Post-cutover non-test writes were observed during the acceptance window: the owner account
`chuongle2` was created at `2026-11-28T07:47:35Z`, exchanged three direct messages with `chuongle`
between 07:57 and 07:58, and a group conversation was created at 08:01. These records are preserved
and were not read, modified or deleted by the K4 acceptance scripts. Because v20 has accepted
non-test user writes, automatic rollback to the stale v19 baseline is **not** permitted; any
recovery must preserve the post-cutover v20 data and requires owner approval. See
`docs/phase-k4-v20-rollback-runbook.md`.

Remaining constraints:

- Live Gemini: **NO-GO** (no credentials, terms/billing confirmation, exact HTTPS origin,
  production model-specific token counter or authorized live smoke).
- Production token counter: pending; the mock seam and durable TPM accounting are verified.
- Group Messaging/SR004: off; no protocol change.
- LiveKit, Resend, canonical DB6 and unrelated external features: off.
- The 250,000 input-TPM migration bound is fixed; changing policy needs a reviewed forward
  migration.
- Synthetic K4 acceptance accounts, groups, messages, devices and attachment rows remain in the v20
  database by design; they are not owner data and were not deleted as test cleanup.
- Non-test owner activity observed after cutover (`chuongle2` account, direct messages with
  `chuongle`, and a group conversation) is preserved untouched. This closes the automatic v19
  rollback window; use the owner-approved data-preserving path in the rollback runbook.
