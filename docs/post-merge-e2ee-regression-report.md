# Post-Merge E2EE Verification Regression Report

Date: 2026-11-27
Workspace: `<LOCAL_PATH>`
Branch: `feat/submission-mvp`
Integrated commit: `49eb3c4`
Authoritative runtime: `http://localhost:3001` (current v16 stack)

## 1. Executive summary

The incident is a **frontend/backend runtime contract mismatch**, not a failure of the merged
cryptographic protocol.

The running frontend now serves the merged v19 client source through its source bind mounts.
The running backend is still the pre-merge v16 image and has no v19 source or contract-version
support. The merged client requests conversation contract v2. The v16 backend rejects that query,
the client falls back to an unversioned request, and the v16 backend returns a v1 conversation DTO.
The merged client then parses that v1 DTO as v2 and throws `E2eeError('invalid_proof')`.

The UI previously showed both messages because device initialization had succeeded and set
`Secure device ready`, while the independent conversation-list load had failed and only set the
error text. The status and error paths are now separated. No signature verification was bypassed or
weakened.

## 2. Actual runtime versions

| Component | Actual state |
| --- | --- |
| Git source | `49eb3c4bbe67bd8e0f8e21a93aea5e058839f2be` |
| Frontend source | Merged HEAD `client/src` and `shared`, bind-mounted into the running frontend |
| Frontend image | `<APPLICATION_VOLUME>`, image ID `sha256:[snapshot digest withheld]` |
| Backend image | `<APPLICATION_VOLUME>`, image ID `sha256:[snapshot digest withheld]`, built 2026-11-26, started 2026-11-27 08:20 |
| Backend source mount | None for `DATA/`, `server/` or `shared/`; the container runs the image source |
| Host DATA runner | Merged v19 migration set |
| Backend DATA runner | Pre-merge v16 lineage only; no `0019-password-reset.sql` |
| Active database | v16 local lineage: `0013-attachment-lifecycle.sql`, `0014-group-key-epochs.sql`, `0015-ai-usage.sql`, `0016-password-reset.sql`; integrity `ok` |
| Browser bundle | Compiled from the merged frontend bind mount; mixed-runtime network evidence shows the v2 request path |
| Shared E2EE protocol | Unchanged by the merge; client protocol, server statements and DATA directory hashes match the merged tree |

Docker mounts:

- Frontend: `<LOCAL_PATH>` to `/workspace/client/src` (read-only), `shared` to
  `/workspace/shared` (read-only), `client/public` to `/workspace/client/public` (read-only).
- Backend: only the v16 SQLite and private-storage volumes. No source bind mount.

The frontend is therefore serving merged source while the backend is still the pre-merge v16
implementation. Container health did not detect this protocol/contract mismatch.

## 3. Exact root cause and failing operation

The displayed text is:

- `Key verification failed. The signed device or epoch data was rejected.`

This is the user-facing message for `E2eeError('invalid_proof')` from
`client/src/security/e2ee/model.ts`.

Failing operation:

1. `E2eeApi.conversations()` requests `/api/conversations?contractVersion=2&limit=50`.
2. The v16 backend rejects the unknown contract query with HTTP 400 / validation.
3. The client retries `/api/conversations?limit=50`.
4. The v16 backend returns HTTP 200 with a v1 conversation DTO containing only
   `id`, `type`, `participants`, `createdAt`, `updatedAt`, `interactionAllowed`.
5. The merged client parses that response as v2, requiring `themeId`, `nicknames` and participant
   `avatarUrl`. `exact(...)`/`conversation(..., 2)` rejects the missing fields and throws
   `E2eeError('invalid_proof')` before any device certificate or epoch signature is verified.

This is a DTO/contract parse failure. The device certificate and epoch signature code was not the
operation that rejected the request. `getConversation()` has the same v2 fallback assumption and
would fail for the same reason when a conversation is opened.

Why both UI messages appeared:

- `session.initialize()` succeeded, so the device status became `Secure device ready`.
- `loadList()` failed independently with `invalid_proof`; it set the error but did not change the
  device status.
- The status and error were rendered together.

## 4. Merge-conflict / source audit

The merged cryptographic definitions are consistent with the pre-merge checkpoint:

- `git diff fb02af9 HEAD -- client/src/security/e2ee/protocol.ts` is empty.
- `git diff fb02af9 HEAD -- server/src/e2ee/statements.ts server/src/e2ee/registration.ts
  server/src/e2ee/keys.ts server/src/e2ee/records.ts` is empty.
- `git diff fb02af9 HEAD -- DATA/server/e2ee` is empty.
- Container and host SHA-256 values match for the client protocol, server statements and DATA
  directory files used by this path.

The contract-v2 fallback in `client/src/security/e2ee/api.ts` is present in the upstream revision
and is identical in the merged tree; it was not lost in a conflict. It assumes the "older backend"
still returns the extended customization DTO. The running local v16 backend predates that contract
and returns a pure v1 DTO, so that fallback cannot bridge this runtime gap.

No lost E2EE signature check, device-ownership check, epoch verification check or trust-on-first-use
policy was found. The prior `DATA/server/messaging/attachments.js` direct-read reconciliation remains
unchanged and is unrelated to this incident.

## 5. Controlled reproduction

### Mixed runtime (reproduces the incident)

An isolated Playwright reproduction used:

- the pre-merge backend image `<APPLICATION_VOLUME>`;
- merged frontend source bind mounts;
- fresh isolated SQLite data inside the disposable backend container;
- synthetic accounts only, no owner browser profile or owner data.

Results:

| Check | Result |
| --- | --- |
| Synthetic account registration | PASS |
| Synthetic direct conversation creation on old backend | PASS |
| Existing enrolled device after reload | `invalid_proof` reproduced |
| Newly enrolled device | `invalid_proof` reproduced |
| `Secure device ready` shown together with the error | Reproduced before the UI fix |
| `/api/conversations?contractVersion=2&limit=50` | HTTP 400 |
| Fallback `/api/conversations?limit=50` | HTTP 200, v1 item keys: `createdAt`, `id`, `interactionAllowed`, `participants`, `type`, `updatedAt` |
| Participant keys | `avatar`, `displayName`, `id`, `username` (no `avatarUrl`) |
| Theme/nicknames present | No |
| Secure message readiness | Not reached |

After the UI fix, the same mixed-runtime reproduction showed
`Device enrolled; secure state not verified` plus the proof error, with no simultaneous
`Secure device ready` claim.

The existing owner browser profile was not opened, cleared or modified. The incident was reproduced
with synthetic accounts/devices, so the owner's IndexedDB keys and device records were untouched.

### Consistent merged source/v19

The existing isolated browser acceptance script ran merged frontend source against merged backend
source with a fresh temporary database and isolated browser contexts:

- 40/40 browser E2EE checks passed, including enrollment, device key persistence, direct
  conversation creation, encrypted bidirectional messages, reload/reconnect, device-change warning
  and explicit trust, revocation, account switching and absence of plaintext/network leaks.
- The earlier isolated Docker v19 validation remains valid: migrations 1-19, integrity `ok`, FK 0,
  restart idempotent, feature switches off.

## 6. Remediation applied

No cryptographic verification was disabled or weakened.

1. `SecureConversationPanel` now updates the status on conversation-list failures via
   `preparationStatus(...)`.
2. When a device is enrolled but secure state has failed, the displayed status becomes
   `Device enrolled; secure state not verified` rather than claiming `Secure device ready`.
3. The E2EE direct-chat error remains visible and fail-closed.
4. The desktop `More` navigation button is hidden because it had no desktop menu; the real account
   footer remains the sign-out control.
5. Browser acceptance scripts were updated for the current accessible sign-out control and include
   sanitized diagnostics.
6. Group chat now shows specific `E2eeError` messages instead of a generic service fallback.

Added regression coverage:

- `client/src/components/messenger/__tests__/SecureConversationPanel.device.test.tsx` verifies that a
  conversation-list `invalid_proof` failure removes `Secure device ready`, shows `Key verification
  failed`, and keeps the security error visible.

Files changed locally:

- `client/src/components/messenger/SecureConversationPanel.tsx`
- `client/src/components/messenger/__tests__/SecureConversationPanel.device.test.tsx`
- `client/src/components/messenger/MainNavigation.tsx`
- `client/src/components/groups/GroupChat.tsx`
- `client/scripts/verify-client-e2ee.cjs`
- `client/scripts/verify-submission-mvp.cjs`
- `docs/post-merge-e2ee-regression-report.md`

No commit or push was made.

## 7. Verification results (actual)

| Check | Result |
| --- | --- |
| Client TypeScript | PASS |
| Client lint | PASS |
| Client production build | PASS |
| Full client Jest | 150/150 suites, 1,608/1,608 tests PASS |
| Server TypeScript | PASS |
| Full server tests | 662 tests: 625 pass, 37 TODO, 0 fail |
| DATA tests | All 73 files verified in batches; migration, attachment and group batches pass |
| Browser E2EE acceptance, consistent merged source | 40/40 PASS |
| Mixed-runtime reproduction | Incident reproduced; UI status fix verified |
| Isolated v19 Docker | Healthy; migrations 1-19; integrity/FK/restart checks pass |
| Current v16 runtime | Healthy; DB integrity `ok`; remained untouched |
| Submission MVP browser acceptance | Partial: 25 checks passed; blocked at encrypted group-message step |

Submission MVP failure detail: group creation, invitations, membership, direct E2EE, attachments and
File Center passed. Browser group-chat initialization then failed at group-device registration with a
sanitized `ApiError: The service could not be reached` before any group key or group message request
was sent. This is separate from the direct E2EE incident and remains an acceptance blocker; no owner
data was involved. It was not marked as a pass.

## 8. Security impact

- No signature verification, device ownership, epoch verification or trust policy was bypassed.
- The failing path fails closed.
- No private keys, raw session tokens, plaintext message content or encryption secrets were logged
  or included in this report.
- The UI now distinguishes successful device enrollment from successful conversation-key
  verification.
- The authoritative runtime remains incompatible with the merged client until a version-synchronized
  runtime is authorized.

## 9. Runtime synchronization proposal and owner decision

**A v19 runtime cutover is required for the authoritative deployment.** A frontend-only fix cannot
make the merged client compatible with the v16 backend without discarding the merged conversation
customization contract.

A simple image rebuild against the existing v16 volume is **not safe**: the v16 ledger contains local
`0014-group-key-epochs.sql`, `0015-ai-usage.sql` and `0016-password-reset.sql`, while merged v19
expects upstream `0014-voice-rooms.sql`, `0015-conversation-customization.sql`,
`0016-customization-retention.sql` followed by local `0017-0019`. Starting merged v19 code against
that volume would be rejected by the runner as a migration-history mismatch. It would not be a
transparent upgrade.

Owner-authorized synchronization options:

1. **New-volume v19 runtime:** stop writers, cold-backup both v16 volumes, start merged v19 on fresh
   v19 volumes, and restore/import owner data only through a separately reviewed data migration.
2. **Owner-approved ledger/schema reconciliation:** stop writers, cold-backup, apply a reviewed
   one-off transform that preserves owner rows while reconciling the local v16 ledger with the
   published upstream 0014-0016 lineage and local 0017-0019 expectations, then validate with the
   runner and integrity checks.
3. **Defer cutover:** keep v16 running but merged client direct E2EE remains unusable because the
   contracts differ.

None of these was performed. No owner database, migration ledger, Docker volume or IndexedDB store
was modified.

## 10. Remaining blockers at the pre-cutover investigation time

These items describe the state before the authorized cutover and are superseded by section 11.

1. Owner authorization and a reviewed v19 data/volume synchronization plan are required before the
   authoritative stack can serve the merged client.
2. The post-merge Submission MVP browser acceptance remains incomplete at the group-chat acceptance
   step described above.
3. Current owner browser device/IndexedDB state was intentionally not inspected or modified; the
   failure was reproduced with equivalent synthetic devices.
4. No commit, push, deploy, gate activation or Phase J work was performed.

## 11. Post-cutover addendum (2026-11-27)

The owner authorized and completed the runtime synchronization after this investigation:

- Authoritative runtime now uses merged v19 source and containers.
- Fresh v19 volumes: `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`.
- v16 and legacy v8 volumes remain preserved; no data migration or deletion was performed.
- The original `invalid_proof` incident no longer reproduces under consistent v19.
- The client now reports `incompatible_service` if a pure v1 conversation contract is encountered,
  rather than misrepresenting it as a signature failure.
- The UI status distinguishes `Device enrolled; secure state not verified` from successful
  cryptographic verification.
- The separate Submission MVP group-device regression was fixed (lost
  `/api/keys/group-devices` transport allowlist entry); Browser E2EE remains 40/40 and Submission MVP
  is 43/43.

See:

- `docs/pre-phase-j-v19-runtime-cutover.md`
- `docs/post-merge-submission-regression-report.md`
- `docs/pre-phase-j-final-acceptance.md`

No commit or push was made. The authoritative feature gates remain off.
