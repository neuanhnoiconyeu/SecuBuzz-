# Phase K4 - Migration 0020 Implementation

Status: **IMPLEMENTED IN THE WORKTREE, MIGRATION TESTS PASS, NOT APPLIED TO AUTHORITATIVE V19**

Migration 0020 is additive and forward-only after 0019. No migration 0001-0019 SQL, ledger row or
checksum was changed; no migration 0021 was created.

## 1. Migration objects

File: `DATA/server/database/migrations/0020-ai-input-tpm.sql`

Added columns to `AiUsageEvents`:

| Column | Contract |
| --- | --- |
| `reservation_id` | Nullable opaque request/reservation key, unique per scope for new rows |
| `estimated_input_tokens` | Optional diagnostic estimate in the policy bound |
| `reserved_input_tokens` | Admission debit before the provider call; 1-250000 |
| `actual_input_tokens` | Reported prompt-token count; nullable when unknown |
| `token_state` | `reserved`, `reported` or `unknown`; one-way update guard |

Added indexes:

- unique partial `(scope,reservation_id)` for new events
- `(scope,at_ms,reserved_input_tokens)` for sliding-minute TPM accounting

Added triggers:

- New `AiUsageEvents` rows require a reservation and token fields.
- Token amounts, identity, scope, timestamp and one-way state are immutable after insertion
  (except the permitted reserved -> reported/unknown reconciliation transition).

Added tables:

- `AiQuotaClock(scope,last_seen_ms)` — durable monotonic clock/discontinuity guard.
- `AiQuotaInvariantFailures(scope,reason_code,at_ms)` — durable fail-closed state for
  `actual_exceeds_reservation`, `clock_reversal` and `quota_state_invalid`.
- `AiTokenPreflights(seq,scope,user_id,at_ms,day_key)` — durable count-only preflight attempt
  accounting; no prompt, response, credential or secret text.

Historical 0018 rows keep NULL token fields and remain readable. They are conservatively
debited in a remaining minute window; no historical row is rewritten.

## 2. Policy constants

The confirmed Free Tier policy is represented in configuration and migration checks:

- Project RPM 15
- Project input TPM 250000
- Project RPD 500
- User RPM 3
- User RPD 25
- Maximum concurrent 2
- Input chars 8000
- Output tokens 2048
- Timeout 12000 ms

`AI_PROJECT_RPM`, `AI_PROJECT_TPM` and `AI_PROJECT_RPD` are required when remote AI is enabled; no
provider quota defaults are supplied.

## 3. Durable accounting behavior

`DATA/server/ai/usageStore.js` implements a `BEGIN IMMEDIATE` reservation that atomically:

1. prunes expired leases/events/nonces/preflights;
2. checks clock monotonicity and prior invariant failure;
3. checks user/project RPM/RPD and concurrency;
4. sums `max(reserved_input_tokens, coalesce(actual_input_tokens,0))` for the scope's last 60 seconds;
5. rejects with `scope_tokens` when the new reservation would exceed project TPM;
6. inserts the event, token reservation and lease together.

Reconciliation by `(scope,reservation_id)` records a reported count once; it never refunds; duplicate
identical reports return `already`; conflicting reports mark the scope invariant. Unknown usage
(cancel/timeout/error/crash) retains the reservation. `AiQuotaInvariantFailures` and `AiQuotaClock`
survive restart and are pruned only where safe.

## 4. Verification

- `DATA/tests/ai-migration-v20.test.js`: 5/5 pass — fresh v20, authentic v19 upgrade with preserved
  rows, rollback after failed v20, tampered history refusal, backup/restore.
- `DATA/tests/ai-usage-store.test.js`: TPM 249999/250000/250001, concurrent reservation, restart,
  reconciliation, unknown/over/missing/clock cases, preflight abuse and non-text storage.
- Migration/related subset: 75/75 pass after updating v20 expectations and documentation guards.
- Isolated Docker v20: fresh database reached `version=20`, integrity `ok`, FK `[]`, tables/columns
  present, restart returned 20 with no reapplication.

## 5. Limitations

- The migration's numeric policy bound is 250000 input TPM; changing the confirmed project policy
  requires a reviewed forward migration, not an ad-hoc edit.
- `AiQuotaClock` and `AiQuotaInvariantFailures` are scope-keyed and intentionally have no user FK;
  the AI migration tests cover their schema. The historical group schema test scopes its generic FK
  assertion to roadmap/group tables with an exact reviewed test digest.
- No prompt/response/credential column exists in any AI table.
- Authoritative v19 was not migrated. See the v20 cutover proposal.
