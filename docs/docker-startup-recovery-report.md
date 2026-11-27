# Docker Backend Startup Recovery Report

Date: 2026-11-27
Workspace: `<LOCAL_PATH>`
Branch/HEAD: `feat/submission-mvp` / `0071b58` (unchanged; nothing committed, pushed, merged or deployed)

## 1. Exact root cause

The failure is in **DATA startup**, not the realtime bridge.

The Compose project's pre-existing persistent database volume `<APPLICATION_VOLUME>` contains an
incompatible migration ledger:

- Versions 1–7 match the current files.
- Version 8 is `0008-groups.sql`.
- The current image's version 8 is `0008-authenticated-message-pins.sql`; Groups is now
  `0012-groups.sql` after the DB-5D/DB-6B reconciliation.

`DATA/server/database/migrate.js` validates the entire existing history before applying anything. It
throws:

```text
MIGRATION_HISTORY_MISMATCH
Database migration stopped: MIGRATION_HISTORY_MISMATCH. See DATA/docs/migrations.md.
```

`DATA/server/start.js` deliberately describes only feature-configuration and per-migration failures.
`MIGRATION_HISTORY_MISMATCH` is not one of those, so `server/src/data/main.ts` emitted only the sanitized
event with `"name":"Error"` and exited 1. That is why the observed log had no detail line.

Migrations `0014`, `0015` and `0016` are not the cause: the runner rejects the ledger before reaching any
pending migration. A fresh database applies all 16 migrations successfully.

## 2. Diagnostic evidence

### Observed failure

- `docker compose` logs: feature switches off, then
  `{"level":"error","event":"realtime.data.start_failed","name":"Error"}`.
- `docker inspect`: `ExitCode=1`, `OOMKilled=false`.
- Realtime bridge never logged `realtime.started` or `realtime.data.listening`.

### Legacy volume inspection (read-only copy; original untouched)

`<APPLICATION_VOLUME>`, SHA-256 `[snapshot digest withheld]`:

| Property | Result |
| --- | --- |
| Migration ledger | 8 rows |
| Version 8 | `0008-groups.sql` (does not match current `0008-authenticated-message-pins.sql`) |
| Pending seen by current code | 0009–0016 (never applied) |
| Tables | 27 |
| Integrity check | `ok` |
| Foreign-key violations | 0 |
| Users / Conversations / Messages | 2 / 1 / 6 |
| Attachments | 0 |

### Disposable copy reproduces the error

A copy in the container's writable `/tmp` (mounted source volume was read-only) was opened through
`openDatabase`:

```json
{"result":"failed","name":"Error","code":"MIGRATION_HISTORY_MISMATCH",
 "message":"Database migration stopped: MIGRATION_HISTORY_MISMATCH. See DATA/docs/migrations.md."}
```

### Same image, fresh database starts

A disposable container using the same backend image and environment, with `DB_PATH=/tmp/fresh.sqlite`,
started successfully:

- 16 migrations applied
- `realtime.data.listening`, port 5000
- `/workspace/docker/healthcheck.cjs backend` exit 0

This isolates the cause to the legacy volume, not the image, Node 24.20.0, dependencies, DATA/realtime
bridge, permissions or environment defaults.

### Permissions / dependencies / build context

- New volume root: `drwx------ node node`, database and WAL/SHM owned by `node`, attachments directory
  `drwx------ node node`.
- `node:24.20.0-bookworm-slim` is the pinned image; host Node is also `v24.20.0`.
- `.dockerignore` includes `DATA/**` (migrations are present) and excludes host databases/volumes.
- `npm ci` is cached and previously successful; no missing runtime dependency was found.

## 3. Files changed

| File | Change |
| --- | --- |
| `compose.yaml` | Explicit new v16 volume names; comment documenting the legacy volume and why it is not mounted |
| `docs/docker-startup-recovery-report.md` | This report |

No migration file, migration history, DATA/server code, feature gate, authentication/CSRF/E2EE/security
logging, or application source was changed.

## 4. Explanation of the fix

The previous volume carries a pre-reconciliation ledger (`0008-groups.sql`) that the current code cannot
accept. `DATA/docs/migrations.md` explicitly forbids hand-editing or recomputing ledger rows and says
unknown/older applied histories must be reconciled or restored under a matching revision. The synthetic
data in that volume is not disposable by us, so the smallest safe recovery is:

1. Preserve the old volumes untouched.
2. Start the current stack on a fresh, consistent pair of v16 volumes.

`compose.yaml` now names them explicitly:

```yaml
volumes:
  sqlite-data:
    name: <APPLICATION_VOLUME>
  private-storage:
    name: <APPLICATION_VOLUME>
```

The legacy `<APPLICATION_VOLUME>` and `<APPLICATION_VOLUME>` volumes remain present and unchanged.
This keeps Phase A–H intact, does not modify migrations or gates, does not run anything as root, and does
not weaken security logging.

No backend rebuild is required solely for the owner's replacement landscape assets: `client/public` is
already a read-only bind mount served by the frontend dev server. The `--build` in the verification command
was used to exercise the documented startup path; image layers were cached.

## 5. Database preservation evidence

- Cold backup before recovery: `client/tmp/docker-startup-backup-20261126-235038/`
  (SQLite copy, empty private-storage copy, `metadata.json`).
- Legacy database SHA-256 before and after recovery, restart and stop/start:
  `[snapshot digest withheld]` (identical).
- Legacy ledger after recovery: still 8 rows, version 8 `0008-groups.sql`, Users 2, Messages 6,
  integrity `ok`, foreign-key violations 0.
- New `<APPLICATION_VOLUME>`: 16 migrations, 43 tables, integrity `ok`, foreign-key violations 0,
  Users 1 (the isolated verification account), SchemaMigrations 16.
- The private-storage volume was empty before recovery and remains unused by the current no-attachment-gate
  configuration.

The legacy volume is **preserved but not mounted**. Reconciling its data into the current schema requires
an owner-approved restore/reconciliation decision; see Remaining blockers.

## 6. Regression results

| Check | Result |
| --- | --- |
| `docker compose config --quiet` | PASS |
| `docker compose up -d --build` | PASS |
| Backend health (`/workspace/docker/healthcheck.cjs backend`) | PASS (exit 0) |
| Frontend health (`/workspace/docker/healthcheck.cjs frontend`) | PASS (exit 0) |
| `http://localhost:3001/login` | 200 |
| `http://localhost:3001/` | 200 after login |
| Real authentication (isolated synthetic account) | PASS; `/api/users/me` 200 |
| Login persistence after `docker compose restart` | PASS |
| `docker compose stop` + `start --wait` | PASS; both healthy |
| Feature gates | Unchanged: `GROUPS_API_ENABLED`, `GROUP_MESSAGING_ENABLED`, `ATTACHMENTS_API_ENABLED` all off; `/api/groups/feature-status` returns false for all three |
| Night landscape served | 200, `image/png`, hash matches host |
| Daylight landscape served | 200, `image/png`, hash matches host |
| Server `npm run type-check` | PASS |
| Server `node --test test/db5_db6.test.cjs` | PASS |

Asset evidence:

```text
night-landscape.png   [snapshot digest withheld]
daylight-landscape.png [snapshot digest withheld]
```

Both served bytes match the host `client/public/afterlife` files exactly.

### Targeted DATA migration suite

Command:

```powershell
cd <LOCAL_PATH>
node --test --test-concurrency=1 tests/migrations.test.js tests/groups-migrations.test.js `
  tests/baseline-checksums.test.js tests/auth-migrations.test.js tests/e2ee-migrations.test.js
```

Result: **53 passed, 3 failed**. All three failures are pre-existing test-fixture/baseline drift for the
untracked 0014–0016 migrations and prior test edits, not caused by this recovery:

- `baseline test and support files hash to the manifest ...` — the historical d7cd40a manifest does not
  include the Phase edits/0014–0016 lists.
- `messaging checkpoint exceptions stay exact ...` — same historical manifest drift.
- `fresh initialization applies ordered migrations ...` — expects versions 1–13 but the current set is 1–16.

The affected startup-path assertions passed, including fresh-ledger creation, checksum tracking, repeat
no-ops, the one-way shorter-prefix `MIGRATION_HISTORY_MISMATCH` guard, and the 0012 upgrade/preservation
tests. No DATA code or migration was changed to make these pass.

## 7. Final container health

```text
NAME                   STATUS
<APPLICATION_VOLUME>    Up (healthy)   127.0.0.1:3001->3001/tcp
<APPLICATION_VOLUME>   Up (healthy)
```

Backend log after the final start:

```text
Feature switch GROUPS_API_ENABLED: off
Feature switch GROUP_MESSAGING_ENABLED: off
Feature switch ATTACHMENTS_API_ENABLED: off
realtime.started mode=ready
realtime.data.listening port=5000
```

## 8. Correct Docker startup and restart commands (owner)

```powershell
cd <LOCAL_PATH>

# First start or code/Compose change
docker compose up -d --build

# Normal restart
docker compose restart

# Equivalent documented stop/start cycle
docker compose stop --timeout 30
docker compose start --wait --wait-timeout 180

# Status and logs
docker compose ps
docker compose logs --tail=80 backend frontend

# Health probes
docker compose exec -T backend node /workspace/docker/healthcheck.cjs backend
docker compose exec -T frontend node /workspace/docker/healthcheck.cjs frontend
```

Then open `http://localhost:3001`.

After the one-time v16 volume creation, `docker compose up -d` is sufficient. Do **not** use
`docker compose down -v`; it would delete both new volumes. `docker compose down` without `-v` preserves
them. Replacement artwork in `client/public` is served through the existing bind mount; no backend rebuild
is needed for art-only changes.

## 9. Remaining blockers / owner decisions

1. **Legacy data reconciliation is not automatic.** The old `<APPLICATION_VOLUME>` volume is preserved
   (and backed up) but is incompatible with the current 16-migration code. A reviewed reconciliation or a
   restore under the matching pre-reconciliation revision is required before those 2 users/1 conversation/6
   messages can be used again. Do not hand-edit the ledger; `DATA/docs/migrations.md` forbids it.
2. The targeted DATA suite's 3 pre-existing baseline/fixture failures should be updated separately by the
   owner of the Phase migration work; they are unrelated to Docker startup and were not introduced here.
3. LiveKit/feature gates remain disabled; the recovery did not enable them.
4. This is a local development recovery. No production deployment, image publication, commit or push was
   performed.
