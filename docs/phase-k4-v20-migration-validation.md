# Phase K4 - V20 Migration Validation

Status: **ISOLATED V20 VALIDATION PASS; AUTHORITATIVE V19 UNCHANGED**

## 1. Isolated stack

A disposable Compose project `<APPLICATION_VOLUME>` used the authoritative `compose.yaml` plus a
temporary override:

- Fresh `<APPLICATION_VOLUME>`
- Fresh `<APPLICATION_VOLUME>`
- Backend only, published at `127.0.0.1:3020`
- `AI_REMOTE_ENABLED=false`, Group Management inherited on, Group Messaging off
- Built from the current merged worktree with migration 0020 present
- No authoritative v19 volume or container was attached or modified

The built backend image manifest was
`sha256:[snapshot digest withheld]`.

## 2. Results

- Container reached `healthy`.
- Fresh database ledger: versions 1-20 (`20` rows).
- `integrity_check=ok`.
- `foreign_key_check=[]`.
- AI tables present: `AiConsentNonces`, `AiQuotaClock`, `AiQuotaInvariantFailures`,
  `AiTokenPreflights`, `AiUsageEvents`, `AiUsageLeases`.
- New `AiUsageEvents` columns present: `reservation_id`, `estimated_input_tokens`,
  `reserved_input_tokens`, `actual_input_tokens`, `token_state`.
- Restart with the same fresh volume: version remained 20, no migrations reapplied, integrity/FK
  unchanged.
- `docker compose ... down -v` removed only the disposable v20 containers, network and volumes.
- Authoritative `<APPLICATION_VOLUME>` / `<APPLICATION_VOLUME>` remained healthy; `/login` returned
  200; v19, v16 and legacy volumes remained present.

## 3. V19-to-v20 upgrade evidence

`DATA/tests/ai-migration-v20.test.js` validates:

- fresh v20 database and idempotent repeat;
- authentic v19 schema/ledger upgrade preserving accounts, conversations, messages, historical AI
  rows and checksums;
- historical AI rows with NULL token fields;
- failed v20 transaction rollback to v19;
- tampered history rejection;
- isolated v20 SQLite backup/restore with quota records intact.

This is the migration-upgrade evidence; the Docker run above validates a fresh v20 application
runtime, not a cutover of the authoritative v19 volume.

## 4. Operational notes

- The backend container healthcheck passed. The published `3020` port belonged to the combined
  frontend port and no frontend was started in this backend-only validation, so a host `/healthz`
  probe to that port is not applicable; the container healthcheck and direct SQLite checks are the
  evidence.
- No authoritative database migration or volume operation was performed.
- Live Gemini configuration/credentials remain absent and remote AI remains off.
