# Phase K2.2 - MVP-SR-004 Key-Schedule Proposal

Status: **DESIGN PROPOSAL ONLY - NO CRYPTOGRAPHIC IMPLEMENTATION OR ACTIVATION**

Owner decision and independent review are required before any implementation. The authoritative
runtime continues to use the current raw-v1 schedule with `GROUP_MESSAGING_ENABLED=false`.

## 1. Current implementation

- Group epoch key: one random 32-byte key per epoch (`client/src/groups/groupCrypto.ts:276-300`).
- The same raw key is imported as:
  - AES-256-GCM content key (`groupCrypto.ts:269-270`), and
  - HMAC-SHA256 nonce key (`groupCrypto.ts:272-273`, `320-327`).
- The raw key is wrapped to each group device with HPKE base X25519/HKDF-SHA256/AES-256-GCM; the
  server never sees it.
- Wire and signed metadata are group protocol version 1 and message envelope version 3. There is no
  key-schedule version marker (`GROUP_PROTOCOL.version=1`, `GROUP_ENVELOPE_VERSION=3`,
  `groupProtocol.ts:18,40`).
- This is MVP-SR-004, LOW defense-in-depth: no known practical attack, but key reuse across two
  primitives violates key-separation hygiene and makes future changes unsafe.

## 2. Options

### A - Retain raw-v1 and accept the risk

- No protocol, migration or compatibility change.
- Document the shared AEAD/nonce key limitation and obtain written owner risk acceptance.
- Lowest immediate effort; highest long-term compatibility debt. A future change still needs a
  versioned design.

### B - Versioned HKDF schedule for new epochs, preserving historical raw-v1

- New epochs use an authenticated `keySchedule` discriminant (`hkdf-v2`); existing raw-v1 epochs and
  messages remain readable through the legacy v1/v3 path.
- Derive independent AEAD and nonce keys with HKDF-SHA256; never reinterpret raw-v1 ciphertext.
- Requires explicit protocol/version plumbing, client+server coordination, deterministic vectors and
  migration/compatibility tests.
- Old clients reject new epochs/messages fail-closed; new clients support both during transition.
- Safest maintainable option if implemented with an explicit protocol version boundary.

### C - New separate group protocol version

- Define a new suite/protocol with a new epoch and message version; retain v1/v3 only for historical
  decryption.
- Cleanest semantic separation, but duplicates more protocol surface and requires the same client,
  server, migration, review and rollout coordination as B.

## 3. Recommendation

**Recommend Option B with an explicit protocol-version boundary (the versioning discipline of C).**

Reason: the current exact-key parsers and signed statements cannot safely carry an implicit optional
schedule. A new authenticated version is required, but a completely separate protocol stack is
unnecessary. New epochs get HKDF separation; historical raw-v1 remains untouched and readable.

## 4. Proposed protocol changes (for owner/OP-10 approval, not implemented)

1. Introduce group protocol version 2 / envelope version 4 for new hkdf-v2 epochs.
2. Add `keySchedule` to the signed epoch statement and epoch state:
   - `raw-v1` only for historical epochs;
   - `hkdf-v2` for all new epochs.
3. Add `keySchedule` and envelope version to the signed message statement and AES-GCM AAD.
4. Derive keys after unwrapping the 32-byte epoch secret:
   - `salt = SHA-256(UTF8("<APPLICATION_VOLUME>"))`
   - `aeadKey = HKDF-SHA256(ikm=epochSecret, salt, info=UTF8("<APPLICATION_VOLUME>"), 32)`
   - `nonceKey = HKDF-SHA256(ikm=epochSecret, salt, info=UTF8("<APPLICATION_VOLUME>"), 32)`
   - zeroize the raw epoch secret after deriving non-extractable key handles.
5. New epoch creation always publishes `hkdf-v2`; it never silently falls back to raw-v1.
6. Historical raw-v1 uses the current path and is not re-encrypted or reinterpreted.
7. Unknown protocol versions/schedules fail closed. A v4 message cannot be accepted as v3, and a
   raw-v1 epoch cannot be relabeled as hkdf-v2.
8. Epoch summary, persisted proof metadata and client caches carry the schedule. A forward-only
   migration after 0019 (proposed 0020) is required if schedule metadata must be persisted; no
   migration-ledger edits.
9. Server deployment supports both parsing/verification paths before clients create hkdf epochs. A
   client capability/protocol readiness check must prevent mixed-version members from being silently
   unable to read new epochs; old clients fail closed.
10. No raw-v1-to-hkdf key migration; no ciphertext rewrite.

### Compatibility and rollout

- New clients read raw-v1 and hkdf-v2; old clients read only raw-v1/v3.
- New epoch creation is gated by protocol readiness. Until all required clients support v2/v4, keep
  group messaging disabled or restrict creation to an explicitly compatible cohort.
- Server first, then clients; disable group messaging on any compatibility failure.
- Group messaging remains off in the authoritative runtime until activation.
- Rollback: stop new epoch creation, keep existing raw-v1 and hkdf ciphertext intact, revert client
  capability, and do not delete keys/data. A rollback must not cause a client to reinterpret v4 as v3.

## 5. Deterministic test vectors (proposal)

Base epoch secret (hex):

```text
[snapshot digest withheld]
```

Derived schedule (HKDF-SHA256, 32-byte outputs):

```text
salt  = [snapshot digest withheld]
aead  = [snapshot digest withheld]
nonce = [snapshot digest withheld]
```

Illustrative hkdf-v2 nonce statement and HMAC result:

```text
statement = ["<APPLICATION_VOLUME>",2,"group-vector","AAAAAAAAAAAAAAAAAAAAAA","alice","AliceGroupDeviceAAAAAAAAAAAAAAAAAAA","11111111-1111-4111-8111-111111111111"]
iv        = 3a383d17bf407596d0291786
```

Current raw-v1 comparison vector for the same illustrative statement:

```text
raw-v1 iv = fcd03b5d2dfd6a1141b76d70
```

The vectors above are design inputs for a future implementation, not evidence that hkdf-v2 exists in
the current runtime. The implementation must add normative vectors for epoch creation, wrap/open,
message encryption/decryption and mixed-version rejection.

## 6. Required tests before implementation acceptance

- HKDF vector equality for both subkeys and deterministic nonce.
- New epoch creation signs and persists `keySchedule=hkdf-v2`.
- Historical raw-v1 epoch/message decrypts unchanged.
- v4 envelope cannot be parsed as v3; unknown version/schedule rejected.
- Downgrade attempt, relabeled epoch and mixed-version client fail closed.
- Membership/device revocation and epoch rotation under both schedules.
- Server and client compatibility matrix.
- Independent OP-10 review of the protocol and cryptographic library usage.

## 7. Decision requested

- Owner approve or reject Option B with explicit v2/v4 versioning.
- Independent reviewer assess the schedule, domain separation, downgrade resistance, rollout and
  historical compatibility.
- No implementation, migration, client change or activation may begin before both approvals.

## 8. K2 review-finding refinement (additive)

The detailed K2-R01 through K2-R07 responses are in `docs/phase-k2-design-refinement.md`. In summary:

- Monotonic epochs and signed schedule/version labels; hkdf-v2 never downgrades or falls back.
- Mixed-version readiness requires all active devices to support v2/v4; offline/old devices block new
  hkdf epochs until upgraded/removed; unsupported clients fail closed.
- The server is trusted for availability/sequencing but not keys/plaintext; TOFU and malicious-server
  split-view/rollback and compromised-client limitations are explicit.
- hkdf-v2 metadata requires persistence; no migration 0020 was created. Historical raw-v1 remains
  untouched. Once v4 data exists, rollback disables new sends but preserves v4 data for a compatible
  client.
- Implementation requires the complete normative vector corpus listed in the refinement, not just the
  illustrative vectors here.
- JavaScript zeroization is best-effort, not absolute.
- The review snapshot is `docs/phase-k2-source-snapshot-manifest.md`; Group Messaging has a separate
  production gate from Group Management.

## 8. Restricted local MVP decision (2026-11-28)

The owner temporarily selected **Option A (retain raw-v1)** for the restricted local hackathon MVP.
The residual shared-key/nonce-key hygiene risk is documented and accepted for local demonstration
only. HKDF-v2/protocol v2/envelope v4 remain unimplemented and deferred. This does not mark SR004 as
technically resolved and does not authorize public release or substitute for OP-10.
