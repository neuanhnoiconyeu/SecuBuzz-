# Pre-Phase J V19 Runtime Cutover

Date: 2026-11-27
Workspace: `<LOCAL_PATH>`
Branch: `feat/submission-mvp`
Integrated source: `49eb3c4`
Owner authorization: fresh v19 volumes, Compose update, rebuild/recreate, authoritative local cutover, synthetic accounts, and isolated group-regression work.

## 1. Pre-cutover audit

| Item | Pre-cutover state |
| --- | --- |
| Frontend source | Merged HEAD `client/src`/`shared`, bind-mounted into the running frontend |
| Backend source | Pre-merge v16 image; no source bind mount |
| Backend image | `<APPLICATION_VOLUME>`, image ID `sha256:[snapshot digest withheld]` |
| Frontend image | `<APPLICATION_VOLUME>`, image ID `sha256:[snapshot digest withheld]` |
| Backend container | `<APPLICATION_VOLUME>`, ID `[snapshot digest withheld]` |
| Frontend container | `<APPLICATION_VOLUME>`, ID `[snapshot digest withheld]` |
| Active DB | Local v16 lineage, 16 migrations, integrity `ok`, 11 users |
| Backend source | No `contractVersion`; no v19 migration/source files |
| Backend mounts | Only `<APPLICATION_VOLUME>` and `<APPLICATION_VOLUME>` |
| Frontend mounts | `client/src`, `client/public`, `shared` read-only |
| Feature gates | Groups, group messaging, canonical attachments all off |
| Dependencies | `@hpke/core` 1.10.1, `better-sqlite3` 13.0.3; no dependency upgrade introduced |
| Git state | `49eb3c4` plus uncommitted remediation changes; no commit/push |

The frontend/backend mismatch was confirmed: the merged client requested contract v2 while the v16
backend returned a v1 conversation DTO.

## 2. Backup and rollback preparation

Backup directory:

`<LOCAL_PATH>`

Contents (7 files, 2,477,512 bytes):

- `pre-v19-v16.sqlite`: SQLite online backup, 913,408 bytes, SHA-256
  `[snapshot digest withheld]`
- `pre-v19-v16-evidence.json`: ledger, integrity, FK, journal and counts
- `sqlite-v16-volume/database.sqlite`: stopped-volume copy, SHA-256
  `[snapshot digest withheld]`
- `sqlite-v16-volume/encrypted-attachments/...`: preserved encrypted attachment object
- `legacy-v8-sqlite/database.sqlite`: legacy v8 copy, SHA-256
  `[snapshot digest withheld]`
- `rollback-v16-compose.yaml`: config-validated rollback overlay
- `manifest.json`: per-file sizes and SHA-256; manifest SHA-256
  `[snapshot digest withheld]`

Preserved original images under rollback tags:

- `<APPLICATION_VOLUME>:20261127` = `sha256:[snapshot digest withheld]`
- `<APPLICATION_VOLUME>:20261127` = `sha256:[snapshot digest withheld]`

Rollback overlay behavior was config-validated (`docker compose ... config`) and is intentionally
not started. Restarting the old frontend image alone is insufficient because the current Compose
bind-mounts the merged source. The rollback overlay:

- uses the preserved old images;
- removes frontend source bind mounts;
- remaps the backend to the preserved v16 volumes;
- does not modify v19 or v16 volumes.

Rollback command (only if the owner requests rollback):

```powershell
docker compose -p secubuzz- -f compose.yaml -f "<LOCAL_PATH>" up -d --no-build --wait --wait-timeout 300
```

Do not use `docker compose down -v`.

## 3. Preserved data evidence

Before cutover:

- v16 ledger: versions 1-16 with local `0014-group-key-epochs.sql`, `0015-ai-usage.sql`,
  `0016-password-reset.sql`.
- v16 integrity `ok`; foreign-key violations `[]`; journal `wal`.
- v16 counts: Users 11, AccountCredentials 11, Conversations 3, Messages 3, Attachments 1,
  DeviceKeys 2.
- Legacy v8 volume `<APPLICATION_VOLUME>`: hash
  `[snapshot digest withheld]`, 8 migrations /
  `0008-groups.sql`, preserved.
- Legacy v8 private-storage volume `<APPLICATION_VOLUME>`: preserved.

After cutover and final rebuild:

- `<APPLICATION_VOLUME>` and `<APPLICATION_VOLUME>` still exist with
  their original creation timestamps and data.
- `<APPLICATION_VOLUME>` and `<APPLICATION_VOLUME>` still exist, untouched.
- v16 database hash remains `[snapshot digest withheld]`.
- Legacy database hash remains `[snapshot digest withheld]`.

No migration ledger, owner database, legacy volume or owner browser storage was modified.

## 4. Compose and volume change

`compose.yaml` now resolves the authoritative volumes to:

- `<APPLICATION_VOLUME>`
- `<APPLICATION_VOLUME>`

The v16 pair and both legacy volumes remain preserved and unmounted. The frontend source/public/shared
bind mounts remain for the integrated development runtime; the frontend and backend images were rebuilt
from the merged source.

Resolved config checks passed. New volumes were created at 2026-11-27 21:01:12Z.

## 5. Authoritative cutover result

Final images:

- Backend `<APPLICATION_VOLUME>`: `sha256:[snapshot digest withheld]`
- Frontend `<APPLICATION_VOLUME>`: `sha256:[snapshot digest withheld]`

Final containers:

- Backend `<APPLICATION_VOLUME>`: ID `[snapshot digest withheld]`, healthy,
  `127.0.0.1:3001->3001/tcp`
- Frontend `<APPLICATION_VOLUME>`: ID `[snapshot digest withheld]`,
  healthy

Runtime verification:

- `http://localhost:3001/login` returns HTTP 200.
- Backend/frontend healthchecks pass.
- Migrations 0001-0019 applied exactly once.
- v19 ledger names match the published upstream 0014-0016 + local 0017-0019 lineage.
- `integrity_check=ok`; `foreign_key_check=[]`.
- Restart/recreate did not reapply migrations or alter the ledger.
- Backend logs: `GROUPS_API_ENABLED: off`, `GROUP_MESSAGING_ENABLED: off`,
  `ATTACHMENTS_API_ENABLED: off`.
- Container dependency resolution: `@hpke/core` 1.10.1 and `better-sqlite3` 13.0.3.
- v19 current counts after synthetic acceptance: Users 5, Conversations 2, Messages 3, Attachments 1,
  DeviceKeys 4. These are synthetic test records only.

## 6. Standard runtime commands

Warm start/restart without rebuilding:

```powershell
docker compose -p secubuzz- -f compose.yaml up -d --wait --wait-timeout 300
```

Rebuild/recreate the integrated application:

```powershell
docker compose -p secubuzz- -f compose.yaml up -d --build --force-recreate --wait --wait-timeout 300
```

Safe stop (volumes preserved):

```powershell
docker compose -p secubuzz- -f compose.yaml stop
```

Never use `docker compose down -v` for this project.

Status and evidence:

```powershell
docker compose -p secubuzz- -f compose.yaml ps
docker inspect <APPLICATION_VOLUME> --format '{{json .Mounts}}'
```

### compose.calls.yaml

`compose.calls.yaml` is **not required** for the authoritative Afterlife runtime. It is an optional
local-only LiveKit/direct-calls overlay and currently fails `config` unless the local secret inputs
exist (`docker/secrets/livekit/backend.env` and `config.yaml`, initialized via
`node docker/init-livekit.cjs`). Calls/LiveKit remain disabled by owner decision and feature gates.
Do not add the overlay to the authoritative runtime without LiveKit credentials, review, and owner
authorization.

## 7. Cutover status

The authoritative local application is now a consistent merged-source v19 runtime on fresh v19
volumes. Existing v16 and legacy v8 volumes are preserved. No commit, push, deployment or Phase J
implementation was performed.

## Phase J completion note (2026-11-27)

Phase J implementation and independently actionable verification are now complete. The restricted
v19 runtime remains in the default gate-off configuration. See
`docs/phase-j-final-completion-report.md`, `docs/phase-j-release-readiness.md`,
`docs/phase-j-feature-activation-matrix.md` and `docs/phase-j-owner-decisions.md`.
No commit, push, deployment or authoritative gate activation was performed.
