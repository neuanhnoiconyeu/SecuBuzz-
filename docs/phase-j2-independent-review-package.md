# Phase J2 — Group E2EE Independent Review Package

Status: **PREPARED FOR OP-10 REVIEW; NOT SELF-APPROVED**

This package describes the current merged group E2EE implementation and its evidence. An independent
reviewer must assess it; the implementation team does not approve its own security review.

## Scope

In scope:

- `DATA/server/database/migrations/0017-group-key-epochs.sql`
- `server/src/e2ee/groupProtocol.ts`, `groupRegistration.ts`, `groupEpochs.ts`,
  `groupEnvelope.ts`, `groupEvaluation.ts`, `groupVerifier.ts`, `signatures.ts`, `codec.ts`
- `DATA/server/e2ee/groupService.js`, `groupRepository.js`, `groupDirectory.js`, `protocol.js`
- `DATA/server/groups/*`, `DATA/server/routes/groups.js`, `DATA/server/routes/keys.js`
- `client/src/groups/groupCrypto.ts`, `groupSession.ts`, `groupApi.ts`, `groupRealtime.ts`
- `client/src/components/groups/GroupChat.tsx`, `GroupsPage.tsx`
- `shared/groupRealtimeProof.ts`

Out of scope: direct E2EE (separate J2-direct evidence), AI, LiveKit, canonical DB-6B attachments.

## Protocol summary

1. A direct, enrolled P-256 device certifies a per-account group device:
   - X25519 agreement key and Ed25519 signing key are generated as non-extractable private keys.
   - Public keys are exported raw and bound to the direct device identity.
   - The direct device signs a canonical group-device statement.
   - The server verifies the direct-device signature and active direct ownership.
2. Group epoch publication:
   - The creator group device signs a canonical epoch statement containing conversation, key ID,
     epoch, previous key ID, membership revision, device-set digest and ordered wraps.
   - A fresh 32-byte key is wrapped with HPKE for every active member group device.
   - The server verifies the creator device, recipient set and signature before accepting the epoch.
3. Group message:
   - AES-256-GCM content with an AAD binding conversation, key ID, membership revision,
     device-set digest, message ID, sender, sender group device, sender name, timestamp and type.
   - An Ed25519 sender proof signs the full envelope.
   - The server evaluator verifies the epoch, sender device and sender signature; DATA rechecks
     inside the transaction.
4. Realtime:
   - The client presents a group-device possession proof over the authenticated CSRF session token.
   - Rooms are authorized by membership and current group state.
5. Attachments:
   - File bytes are encrypted before upload and associated with the group message through the same
     authenticated attachment ledger; the server never receives plaintext or filenames.
6. Membership/device change:
   - New sends require an epoch at the current membership revision/device set.
   - Removed members/devices are not in future recipient wraps; historical access follows the
     existing approved policy.

## Test evidence

| Area | Evidence |
| --- | --- |
| Migration 0017 | DATA migration/group/repository suites; focused migration subset 216/216 |
| Group crypto vectors/rules | `client/src/groups/__tests__/groupCrypto.test.ts`, group protocol/unit tests |
| Registration/certification | Group HTTP/service/repository tests |
| Epoch publication and wraps | Group service/HTTP/property tests |
| Message signatures | Group message/evaluation tests |
| Membership/revocation | Groups HTTP/repository/random tests |
| Realtime proof | Group realtime tests and isolated browser group room checks |
| Browser acceptance | Submission MVP 43/43 (group gates enabled only in disposable harness) |
| Restart/concurrency | Group random/migration/repository suites; isolated restart persistence |
| Direct compatibility | Browser E2EE 40/40 |

## Known limitations / review questions

- OP-10 has not reviewed this package.
- MVP-SR-004: current group epoch key schedule is shared-key-derived; the client/server currently use
  one raw 32-byte epoch key for AES-GCM and HMAC nonce derivation. Any HKDF separation is a versioned
  protocol change and was not implemented.
- The security logger deliberately records refusal reasons and counts, not plaintext, keys or
  session tokens.
- Group authorization is DATA-owned; the client-supplied room/group ID is not a grant.
- Realtime revocation is revalidated through session/membership state; the exact staleness bound is
  documented in the group audit material and should be reviewed.
- The isolated browser run uses synthetic accounts and a disposable database, not production.
- No independent cryptographer review or fuzzing campaign is claimed.

## Required reviewer outputs

- Confirm or reject the group-device certification chain.
- Confirm or reject epoch signing, recipient-set binding and HPKE wrap construction.
- Confirm membership/device revocation and historical-access policy.
- Assess nonce/key-schedule design under MVP-SR-004.
- Review revalidation and revocation staleness.
- Report issues to the owner; do not approve the implementation on the owner's behalf.
