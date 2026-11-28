# Phase K2 Design Refinement - SR004 Review Closure

Status: **REVIEW FINDINGS ADDRESSED IN DESIGN TEXT; IMPLEMENTATION NOT APPROVED OR STARTED**

This document responds to K2-R01 through K2-R07 for the proposed Option B
(raw-v1 historical, hkdf-v2 new epochs, explicit group protocol v2 / envelope v4). The source snapshot
is `docs/phase-k2-source-snapshot-manifest.md`.

## K2-R01 - Monotonic transitions and downgrade rejection

- Epochs remain strictly monotonic: new epoch = current epoch + 1, `previousKeyId` must equal the
  current key ID, and no skips/fork/reuse are accepted.
- Every new epoch after the v2 transition must be `keySchedule=hkdf-v2`; raw-v1 is legacy-only and
  cannot be newly published.
- The signed epoch statement covers protocol version, key schedule, key ID, epoch, previous key ID,
  membership revision, device-set digest, creator/device, timestamp and all wraps.
- A raw-v1 label on a v2 epoch, a v4 message under v3, an old key schedule in a new epoch, or a
  schedule relabel is rejected. There is no automatic fallback from hkdf-v2 to raw-v1.
- Server accepts historical v1/v3 shapes only through their legacy parser; new publication paths
  require v2/v4.
- Unknown version/schedule values fail closed before key unwrap or decryption.

## K2-R02 - Mixed-version readiness and device lifecycle

- Server deployment supports v1/v3 historical decryption and v2/v4 new epoch/delivery before any
  client creates hkdf-v2 epochs.
- New epoch creation requires a group readiness check: all *active* group devices/users must report
  v2/v4 support. Offline devices are not silently ignored; an offline old client blocks the new
  schedule until upgraded or explicitly removed/superseded under group policy.
- Newly enrolled devices must declare v2/v4 support; an old device cannot be a recipient of an
  hkdf-v2 epoch and cannot decrypt it.
- Unsupported clients receive an explicit incompatible-protocol/missing-key state and cannot send;
  they are never given raw-v1 fallback for a v2 epoch.
- Mixed server versions are unsupported. Activation requires coordinated server-first deployment and
  a client capability/readiness gate.
- Group Messaging stays disabled until readiness, OP-10, SR004, Gate_Record and separate activation
  authorization are complete.

## K2-R03 - Malicious server, TOFU, key-directory trust, compromised web client

Assumptions are now explicit:

- The server is trusted for availability, correct sequencing and not withholding/equivocating, but is
  not trusted with private keys/plaintext. A malicious server can withhold, delay, replay old
  authorized state, deny service, or present a split view to different clients. Signatures prevent
  forged devices/epochs/messages but do not prove that the server delivered all history or a unique
  view.
- Direct-device identity is TOFU. A user who verifies a device out-of-band can detect changes; the
  server is not an independent identity verifier. A compromised active device or web client can read
  its group plaintext, sign as that device and exfiltrate keys. Client-side endpoint compromise is
  outside the cryptographic protocol's protection.
- The key directory is trusted only as a transport of certified device records; clients verify
  direct-device certification, active status, epoch signatures, recipient sets and wraps. A malicious
  directory can cause denial/unavailability or stale views, not forge a valid epoch/device signature.
- The reviewer must assess residual split-view/rollback and endpoint-compromise risks; these are not
  claimed eliminated.

## K2-R04 - Persistence, migration and rollback

- If hkdf-v2 is implemented, schedule/version metadata must be persisted with epochs and message
  proofs so historical and current records are unambiguous. A forward-only migration after 0019
  (proposed 0020) would be required; it must not edit the ledger or rewrite ciphertext.
- No migration 0020 is created in this batch. The current runtime remains raw-v1.
- Historical raw-v1 ciphertext/epochs remain readable through the legacy path; no silent
  reinterpretation, key rewrap or message re-encryption.
- Once hkdf-v2 data exists, rollback cannot make an old client decrypt v4 messages. Rollback may
  disable new epoch creation and group messaging, while preserving v4 rows/proofs for a future
  compatible client; it must not delete or rewrite them.
- Before activation, verify DB backup/restore with both schedules, migration idempotence, and
  rollback to a state where v4 data remains preserved but new sends are disabled.
- Group Messaging Gate_Record must explicitly cover the migration and mixed-version rollback.

## K2-R05 - Normative test-vector corpus

Implementation requires a versioned, checked-in vector corpus with at least:

1. HKDF-SHA256 salt/aead/nonce outputs for fixed raw epoch secrets and labels (multiple lengths).
2. HPKE wrap/open vectors for each recipient device and bound info, including tampered enc/ciphertext.
3. Epoch statement/signature vectors and exact canonical JSON bytes; valid/invalid signature cases.
4. Message AAD/signature/ciphertext/tag vectors under raw-v1 and hkdf-v2.
5. Nonce HMAC vectors, including same message ID across devices and reservation failure cases.
6. v1/v3 historical decrypt vectors; v4 unknown/unsupported rejection vectors.
7. Downgrade/relabel, mixed-version readiness, offline/old device and new-enrollment rejection vectors.
8. Wrap recipient substitution, device-set/membership revision mutation and epoch fork vectors.
9. Persistence/restart vectors proving no reinterpretation after reopening.
10. Browser/WebCrypto compatibility vectors for the supported browser matrix.

The current proposal provides illustrative HKDF/nonce vectors only; no implementation acceptance is
claimed until the full normative corpus passes.

## K2-R06 - Memory handling

- JavaScript cannot guarantee zeroization: strings are immutable/GC-managed, `CryptoKey` handles and
  runtime buffers may be copied, and GC timing is not controllable. No absolute zeroization claim is
  made.
- Best effort: use non-extractable WebCrypto keys; minimize raw secret lifetime; zeroize mutable
  typed arrays after HKDF derivation; avoid logging/serializing secrets; do not place secrets in
  persistent storage beyond the protected epoch cache; clear references where feasible.
- Browser memory, extensions, compromised renderers, swap/core dumps and debugging tools remain
  residual risks; reviewer must accept this limitation.

## K2-R07 - Snapshot and production gate separation

- `docs/phase-k2-source-snapshot-manifest.md` pins the actual source/test hashes used for review.
- This is not a Git commit; any file change invalidates the snapshot and requires regeneration.
- Group Management and Group Messaging are separate gates. `GR-GROUP-MANAGEMENT-2026-11-23` does not
  authorize group messaging. GROUP-MESSAGING requires OP-10, SR004 resolution, its own Gate_Record,
  environment configuration, browser/security acceptance and separate activation authorization.
- Group Messaging remains `false` on the authoritative runtime.

## Conclusion

The refinement answers the review questions without implementing cryptography or activating Group
Messaging. Option B remains a proposal for owner/OP-10 review, not an approved protocol or release.
