# Design Document: Competition Release Readiness

## Overview

Verification-first release readiness for `feat/competition-deployment`. Reuse existing evidence in `docs/competition-remediation.md` and `tmp/competition-remediation/`. Run each expensive check once on the current tree, log it under `tmp/release-readiness/`, and fix only what fails. REL-01 verified the tree and the production image. REL-02 prepares a self-hosted Cloudflare Tunnel deployment without activating it.

## Architecture

```
judge browser -> Cloudflare edge (TLS, Access, WAF) -> cloudflared (outbound tunnel)
              -> app container: Caddy :8080 -> DATA backend :5000 (/api, /socket.io, /healthz)
                                            -> Next.js :3001 (pages)
app container volume: /data (SQLite WAL database and encrypted attachments)
```

The competition runtime is separate from the authoritative development stack. It uses the root `Dockerfile` image and its own volume `secubuzz-competition-data`. The tunnel runs only through the compose `tunnel` profile.

## Components and Interfaces

| Component | Location | Interface |
| --- | --- | --- |
| Preservation checkpoint | `%TEMP%\secubuzz-rel01\00-takeover`, `01-rel02-start` | HEAD, status, `index.patch`, `worktree.patch`, untracked copies. Restore in a separate checkout with `git apply --index` then `git apply` |
| Regression logs | `tmp/release-readiness/` (gitignored) | `ledger.txt` plus one log per suite |
| Competition compose | `compose.cloudflare.yaml` | `app` service, `cloudflared` in profile `tunnel`, file secret `tunnel_token`, loopback port from `SECUBUZZ_LOCAL_PORT` |
| Env generator | `docker/cloudflare-prepare.ps1` | Input: exact HTTPS origin. Output: `docker/secrets/cloudflare/app.env` derived from `docker/submission.env.example` |
| Backup | `docker/competition-backup.ps1` and `.cjs` | Online SQLite backup, integrity and foreign-key check, attachment copy, destination outside the repo |
| Runbook and checklist | `docs/cloudflare-tunnel-deployment.md`, `docs/final-deployment-checklist.md` | Owner procedure |
| Inventory | `docs/release-inventory.md` | Branch state, migrations, flags, evidence, limitations |

Constraint: `DATA/tests/gate-records.test.js` allows Group Management and attachment gate settings only in `compose.yaml`, `docker/submission.env.example` and the local overlays. The Cloudflare compose file therefore sets none and loads them from the generated env file.

## Data Models

- Migration ledger `SchemaMigrations` reaches 27 on a fresh database. Migrations 17 to 27 are in the working tree. Several share a numeric prefix and are ordered by `migration-manifests.json`.
- Runtime data lives only on the named volume. No historical database is uploaded or restored. The tracked legacy `DATA/server/database/database.sqlite*` is not used by the runtime.
- Secrets live under `docker/secrets/`, which is gitignored and excluded from Docker contexts.

## Correctness Properties

### Property 1: Authoritative stack preserved

**Validates: Requirements R1**

The authoritative volumes and containers are never mounted, recreated or deleted by this work.
### Property 2: No accidental publication

**Validates: Requirements R8**

A plain `docker compose -f compose.cloudflare.yaml up` cannot make the app public.
### Property 3: Explicit origin

**Validates: Requirements R8, R2**

Origin configuration is explicit: no start without `AUTH_ALLOWED_ORIGINS`, and the generator accepts only exact lowercase HTTPS origins.
### Property 4: Verified backups

**Validates: Requirements R8, R9**

A backup copy is accepted only if `integrity_check` is `ok` and the foreign-key check finds no violations.

## Error Handling

- Capability dropping on the app container breaks the entrypoint privilege drop (`gosu: operation not permitted`), so default capabilities with `no-new-privileges` are used.
- Missing `app.env` or `tunnel-token` stops compose before anything starts.
- If the tunnel cannot read the token file, fall back to the `TUNNEL_TOKEN` environment variable.
- Docker Desktop stopping (seen once during REL-01) stops all containers. Competition services restart automatically. The development stack has restart policy `no` and needs `docker start`.

## Testing Strategy

1. REL-01 regression, serial: client type-check, lint and Jest, server type-check and test, DATA test. One DATA property test (P-01) exceeds its 240 s timeout when test files run in parallel and passes alone.
2. REL-01 production smoke: build once, fresh volume, `/healthz`, frontend, ledger 27, integrity, foreign keys, restart persistence, foreign-origin refusal.
3. REL-02 local checks on disposable resources: compose config with and without the profile, app health, loopback binding, backup, restore, origin validation, `gate-records.test.js`.
4. Not testable without the owner's Cloudflare account: tunnel connection, public cookie behavior, Access and WAF, public smoke.

## Findings

- No real secret in the index, worktree or untracked files. Matches are synthetic fixtures and placeholders.
- Tracked legacy SQLite with one user row is on the remote already and excluded from Docker contexts. Untracking is an owner decision.
- Hosted config keeps group messaging, calls, Voice Rooms, remote AI, Resend and the attachments API off.
