# Pre-Phase J Git Synchronization Report

Date: 2026-11-27
Workspace: `<LOCAL_PATH>`
Branch: `feat/submission-mvp`
Status: **INTEGRATED, VERIFIED, MERGE COMMITTED LOCALLY. NOT PUSHED. PHASE J NOT STARTED.**

This report supersedes the earlier blocked/fetched-only version of the same file. No push, deploy,
feature activation, gate approval, owner-data migration or Phase J task was performed.

## 1. Revision and recovery

| Item | Value |
| --- | --- |
| Original local HEAD | `0071b58d970d43f5043e920c8a5050f548b2387c` |
| Upstream revision | `179403cd8af78342d035cb40048edce59de149de` (`origin/main`) |
| Pre-sync checkpoint | `fb02af9` (`checkpoint: Phase A-I.1 before upstream sync`) |
| Merge result | This merge commit (`merge: sync origin/main 179403c into feat/submission-mvp`) |
| Backup | `<LOCAL_PATH>` |
| Backup inventory | 2,634 files, 287,361,912 bytes, 0 hash mismatches |
| Backup manifest SHA-256 | `[snapshot digest withheld]` |
| Recovery procedure | `RECOVERY.md` in the backup directory |

The backup was revalidated before the checkpoint. It excludes real `.env` files, SQLite databases,
private keys, archives, generated build output and `client/artifacts`.

## 2. Migration reconciliation

The published upstream lineage is preserved exactly:

- `0014-voice-rooms.sql`
- `0015-conversation-customization.sql`
- `0016-customization-retention.sql`

The local additive migrations were renumbered after it:

- `0017-group-key-epochs.sql`
- `0018-ai-usage.sql`
- `0019-password-reset.sql`

No upstream SQL body, ledger row or checksum was rewritten. The local 0017-0019 SQL bodies were
preserved; only their frozen-history comments were updated to `0001-0017` / `0001-0018`. Migration
documentation now records version 19 and the reconciled lineage. Runner checksum/ledger behavior is
unchanged.

The pre-existing v16 volumes and runtime were not migrated. The isolated v19 stack was built from a
fresh pair of disposable volumes, then removed after verification.

## 3. Conflict resolution summary

- `DATA/server/app.js`: combined local groups features with upstream voice rooms, adapters and middleware.
- `DATA/server/messaging/attachments.js`: kept the local group-aware read path, but direct attachment
  reads now use the upstream historical-read authorization (`interaction` not required). Blocks still
  hide conversations; writes still require interaction. This satisfies the upstream block/unblock/
  re-friend attachment regression.
- `client/authProxy.cjs`: kept the local groups proxy and `/api/attachments/mine`, added upstream voice
  token/room routes. Group routes remain fail-closed when the backend URL is absent and are still gated
  server-side.
- `client/src/auth/httpAuthService.ts` and proxy tests: combined local groups routing with upstream secure
  route, preferences and voice-room support.
- `SecureConversationPanel`: merged upstream calls, notifications, buzz, empty states, customization,
  forwarding, dropped-file/quick-emoji behavior and `ActivityToast` into the local Afterlife shell.
- `RealMessengerWorkspace`: merged upstream notifications/calls/buzz/group focus, restored the upstream
  `real-account-footer` account label and sign-out control, and retained the local Afterlife chrome/rail.
- `MainNavigation`, `ProfileDialog`, `VoiceRoomsWorkspace`, `MessageComposer`, `MessageList`,
  `ConversationHeader`, `EmojiPicker` and related CSS: preserved local Afterlife UI and restored upstream
  avatar upload/remove, customization, calls, notifications and voice-room behavior.
- `globals.css`: retained the local cursor/Afterlife base and upstream defaults.

## 4. Authorized expectation/doc reconciliation

These changes reflect the authorized local Phase A-I.1 behavior and the published upstream contracts:

- All migration tests now expect versions 1-19 and the upstream 0014-0016 + local 0017-0019 order.
- `schema.md` records version 19 and all migration filenames.
- `groups-repository` snapshot order follows the actual migration order.
- `schema.test.js` excludes SQLite's internal `sqlite_sequence` table from the foreign-key assertion
  (created by local 0018's `AUTOINCREMENT`).
- `attachments-retention` expects the local 120-second fallback request timeout when the canonical
  attachment API is disabled; the enabled-without-config path stays at 15 seconds.
- `gate-records` records the authorized `motion@14.14.0` dependency exception in
  `DATA/docs/db5-db6-handoff.md`, permits the authorized group-management switch in
  `docker/submission.env.example` only with `GR-GROUP-MANAGEMENT-2026-11-23`, permits the local groups
  proxy and `/api/attachments/mine`, and keeps files/attachment suspicions gated.
- Upstream tests that assumed only 0014-0016 or a groups-off client proxy were updated only to the extent
  required by the authorized local lineage/features.

No historical baseline manifest, checksum constant, DC-01 line, ledger behavior or security boundary was
rewritten.

## 5. Verification results

### Client

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | PASS |
| `npm run lint` | PASS (no ESLint warnings/errors) |
| `npm run build` | PASS (Next.js production build) |
| Full Jest suite | **150/150 suites, 1,607/1,607 tests PASS** |

### Server

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | PASS |
| Full `npm test` | **662 tests, 625 pass, 37 todo, 0 fail** |

The only full-suite server failure was the upstream historical-attachment block/unblock test; it was
fixed in `DATA/server/messaging/attachments.js` as described above and the full suite was rerun green.

### DATA

All 73 `DATA/tests/*.test.js` files were verified in batches:

- Migration/light/gate/schema suites: pass after expectation/doc reconciliation.
- Attachment suites (10 files): pass, including retention, service, storage contract, quota, policy,
  reconciliation and HTTP. The retention file exits cleanly after the timeout expectation fix.
- Group suites (18 files): pass. Final groups batches were 153, 141, 82 and 128 tests; heavy
  migrations/repository rerun: 128/128 PASS.

No test file is skipped or excluded from the verified set.

## 6. Isolated v19 Docker validation

A disposable Compose project `<APPLICATION_VOLUME>` used `compose.yaml` plus a temporary override; the
authoritative `compose.yaml` was not modified. Only isolated resources were used:

- Project: `<APPLICATION_VOLUME>`
- Volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`
- Published port: `127.0.0.1:3019` only (the current v16 stack kept `127.0.0.1:3001`)
- Backend image manifest: `sha256:[snapshot digest withheld]`
- Frontend image manifest: `sha256:[snapshot digest withheld]`

Results:

- Both containers reached `healthy`; backend and frontend healthcheck scripts exited 0.
- Read-only database check PASS: migrations `1..19`, `integrity_check=ok`, foreign-key violations `0`,
  `journal_mode=wal`, SQLite directory mode `0700`.
- Restart with the same volumes left the ledger at 19 with no reapplication and the same integrity result.
- Backend logs reported `GROUPS_API_ENABLED: off`, `GROUP_MESSAGING_ENABLED: off`,
  `ATTACHMENTS_API_ENABLED: off`.
- `docker compose ... down -v` removed the v19 containers, network and both v19 volumes.
- The current v16 frontend/backend remained healthy, and the v16 volumes were untouched.

## 7. Current runtime and Git state

- Current v16 stack: frontend and backend healthy; `/login` remains available at `http://localhost:3001`.
- v16 volumes preserved: `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`.
- Legacy database volume preserved untouched.
- No v19 volumes, containers or network remain.
- Merge conflicts: none.
- Merge commit created locally; no push and no remote branch change.
- Untracked evidence intentionally left uncommitted: `client/artifacts/`, review `.zip` archives and
  `railway.toml`; generated `client/tsconfig.tsbuildinfo` remains unstaged.

## 8. Remaining boundaries

Phase J, deployment, feature activation and gate approval are **not** started. The v16 runtime was not
migrated to v19. Any future promotion to v19 needs the owner to decide how to reconcile existing v16
owner data against the new lineage; this report does not authorize or perform that data migration.

## 12. Post-merge V19 cutover addendum (2026-11-27)

The owner subsequently authorized the v19 runtime cutover. The earlier "no v19 volumes remain" and
"v16 not migrated" statements describe the pre-cutover report time and are superseded by this addendum.

Current state:

- Authoritative local runtime: merged-source v19 on `localhost:3001`.
- Fresh volumes: `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`.
- Preserved: `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`.
- No existing database migration, ledger edit, volume deletion or owner-browser-key deletion occurred.
- Pre-cutover backup: `<LOCAL_PATH>`.
- Final containers healthy; migrations 1-19; integrity/FK pass; feature gates off.
- Browser E2EE 40/40 and Submission MVP 43/43 pass.
- Working-tree remediation and cutover changes remain uncommitted; no push.
- Phase J implementation is complete at final acceptance; see `docs/phase-j-final-completion-report.md`.

See `docs/pre-phase-j-v19-runtime-cutover.md` and `docs/pre-phase-j-final-acceptance.md`.

## Phase J status note (2026-11-27)

Phase J implementation is complete at the final acceptance report. Earlier sections of this sync
report describe the pre-cutover state. Activation, commit/push and deployment remain owner-controlled
and were not performed.
