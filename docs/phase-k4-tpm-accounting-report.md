# K4 durable TPM accounting audit and migration proposal

Updated: 2026-11-28
Decision: **migration 0020 implemented and mock-verified; authoritative cutover/live AI pending**

## Provider rule and current state

The current [Gemini API rate-limit documentation](https://aistudio.google.com/docs/rate-limits) defines TPM as **input tokens per minute**, alongside project-wide RPM and RPD. RPD resets at midnight Pacific; project limits apply across API keys. The owner's confirmed limit for `gemini-3.5-flash-lite` is 250,000 input TPM, with 15 RPM and 500 RPD. The [token guide](https://aistudio.google.com/docs/tokens) distinguishes an approximate character-to-token rule of thumb from the model's `countTokens` result for an input and usage metadata returned after generation. Output and thinking tokens need their own usage records but are not part of this documented TPM dimension. The integration owner must reconfirm the exact project's limits and any model-specific changes before live acceptance.

`DATA/server/ai/usageStore.js` uses `BEGIN IMMEDIATE` transactions over `AiUsageEvents`, `AiUsageLeases` and `AiConsentNonces` from migration 0018. Events have only scope, user, timestamp and Pacific-day key. Leases have a reservation ID but are deleted on release. Neither table can retain an input-token amount for a completed request. `server/src/ai/service.ts` reserves a request before calling Gemini, then releases the lease. `server/src/ai/gemini.ts` parses `usageMetadata.promptTokenCount`, output, thinking and total counts after a successful response. Those counts are logged but never reconciled to durable quota state. Cancellation, timeout and provider failure may have consumed provider input tokens without returning usage metadata.

Character count is not an exact token count. Encoding a token amount into an existing timestamp, user ID, lease ID or event count would corrupt the current RPM/RPD, concurrency, foreign-key or restart guarantees. A separate in-memory counter would not coordinate workers or survive restart. **Migration 0020 is needed; no migration file was created or applied.**

## Proposed migration 0020 (requires owner approval)

Add token fields to `AiUsageEvents` with checked nonnegative integer values and a nullable, unique reservation identifier for new rows. Historical rows remain valid and must be treated conservatively until their 60-second window has elapsed. Proposed fields:

| Field | Meaning |
| --- | --- |
| `reservation_id` | Stable unique key linking one request's event to its lease and reconciliation; nullable only for historical rows |
| `estimated_input_tokens` | Model-specific preflight count of the full input, including system instruction and user content; diagnostics only, never a quota debit by itself |
| `reserved_input_tokens` | Admission debit recorded before `generateContent`; never decreased within its 60-second window |
| `actual_input_tokens` | Validated `usageMetadata.promptTokenCount` when a response provides it; nullable on cancellation, timeout or provider error |
| `token_state` | `reserved`, `reported` or `unknown`; one-way state transition, with unknown keeping the reservation debit |

Use a unique partial index on `(scope, reservation_id)` for new rows. The migration must preserve existing indexes, events, leases and nonce rows and must not rewrite historical migrations. It must store integers and opaque IDs only: no prompt, response, key or provider error body.

## Proposed transaction and lifecycle

1. After authenticated, per-request consent and privacy validation, obtain a **model-specific input token count for the exact generated request**. The integration must use a validated local tokenizer or an authorized provider `countTokens` preflight for the same model, system instruction and contents. An estimate alone is insufficient: admission must use a defensible upper bound for the final input. A failed or missing count fails closed before generation. Any provider preflight is itself a transmission and must follow the same consent disclosure; no live preflight is authorized in this task.
2. In one `BEGIN IMMEDIATE` transaction, prune expired leases and old events, enforce the existing user/project RPM and RPD and concurrency rules, then sum `max(reserved_input_tokens, coalesce(actual_input_tokens, 0))` for all events in the scope's sliding 60-second window. Reject if `sum + new_reserved_input_tokens > 250000`. On success insert the request event, token reservation and concurrency lease atomically. The same `AI_QUOTA_SCOPE` must cover every process and key of the provider project.
3. After the provider call, reconcile by `(scope, reservation_id)` in an idempotent transaction. Validate a reported `promptTokenCount` as a bounded nonnegative integer and record it once. Never subtract from the reservation, even if reported usage is smaller. If the report exceeds the reserved amount, debit the larger amount, flag a quota invariant failure and fail closed for new admissions until reviewed; the preflight bound must be corrected before activation.
4. On cancellation, timeout, disconnect, malformed response or provider error, mark usage unknown and retain the full reservation. Release only the concurrency lease. A crash between provider transmission and reconciliation leaves the durable reservation in place; expired leases stop blocking concurrency, while token events remain for their full minute. RPM/RPD events and consumed consent nonces are never refunded.
5. A repeated reconciliation must leave the same amounts unchanged. A conflicting second report fails closed. An event's token debit ages out only with the sliding minute; no early refund or double insertion is allowed. Historical pre-migration events with no token amount require at least one full minute of remote-off quiescence before enabling or a conservative full-budget debit for their remaining window.

The preflight count's relationship to actual `promptTokenCount`, the provider's quota treatment of `countTokens`, and any provider-side estimation behavior must be verified by an eligible team member with synthetic data. A count obtained from `countTokens` is a measured input count, but the implementation still needs an admission bound that safely covers any difference at generation. These provider-specific facts are an explicit acceptance gate.

## Tests required after approval

Use only mock providers and synthetic usage metadata. Test 249,999/250,000/250,001 input-token admission boundaries; two simultaneous workers whose combined reservations would exceed TPM; sliding-minute expiry; shared-store restart; exact 15 RPM and 500 RPD boundaries; 3 user RPM and 25 RPD; single-use consent; counted cancellation, timeout, 429 and malformed responses; absent usage metadata; actual below/equal/above reservation; duplicate and conflicting reconciliation; expired lease with retained token debit; DB failure before provider call; and migration of historical rows. Assert no prompt or response column or log field is created.

**Historical note:** this paragraph describes the pre-implementation proposal. Migration 0020, the durable TPM implementation and mock tests are complete; see the implementation addendum at the end of this file and `docs/phase-k4-final-technical-acceptance.md`. Remote AI remains **NO-GO** until a production token counter, live-provider credentials/terms and an authorized smoke are supplied.

## Implementation addendum (2026-11-28)

Migration 0020 and the durable TPM implementation have now been completed in the worktree and
mock-verified; this section supersedes the earlier "proposed only" status.

- `docs/phase-k4-migration-0020-implementation.md` documents the additive schema and guards.
- `docs/phase-k4-tpm-implementation-report.md` documents the reservation/reconciliation lifecycle and
  the production token-counter seam.
- `docs/phase-k4-v20-migration-validation.md` records the isolated v20 Docker run (ledger 1-20,
  integrity ok, FK [], restart idempotent).
- `docs/phase-k4-v20-cutover-proposal.md` contains the cold-backup/rollback plan.
- `docs/phase-k4-final-technical-acceptance.md` records the current GO/NO-GO boundaries.

Actual current verification: client 150 suites / 1,612 tests; server 666 tests / 629 pass / 37 TODO;
DATA AI 17/17; migration subset 75/75; light 415/415; attachments 79/79; group batches pass.
The authoritative v19 database was not migrated. Remote AI remains off; a validated production
token counter, credentials, provider terms and an authorized live smoke are still required.
