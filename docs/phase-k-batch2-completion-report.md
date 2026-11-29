# Phase K Batch 2 - Group E2EE Security Closure Report

Date: 2026-11-27
Branch: `feat/submission-mvp`
Runtime: authoritative v19 at `http://localhost:3001`
Status: **K2 SECURITY WORK COMPLETE; GROUP MESSAGING REMAINS OFF; OP-10 AND SR004 OWNER DECISION OPEN**

## 1. Implementation audit

The current source was audited directly against the historical findings and reports:

- Group device registration/certification, direct-device ownership and active status.
- X25519/Ed25519 group devices and RFC 9180 HPKE wraps.
- Group epoch publication, exact recipient set and device-set digest.
- Message signatures, AAD and sender-device authorization.
- Nonce derivation/durable reservation, pending/retry behavior.
- Realtime device proofs, per-delivery authority and revocation closure.
- Removed-member/revoked-device behavior, historical access and group attachments.
- Concurrent epoch/membership writes, restart persistence and plaintext absence.

Historical finding status:

- MVP-SR-001 realtime device awareness: **RESOLVED** in current code/tests.
- MVP-SR-002 in-transaction security-state revalidation: **RESOLVED**.
- MVP-SR-003 pending-message recovery/discard: **RESOLVED**.
- MVP-SR-004 raw AEAD/nonce key reuse: **OPEN - OWNER/OP-10 DECISION**.
- MVP-SR-005/006 documentation corrections: **FIXED** in current review material.
- MVP-SR-007 test-load flake: mitigated; current full suite passes.
- MVP-SR-008 production hardening: partially addressed separately, not a group-protocol fix.

Details: `docs/phase-k2-group-security-audit.md`.

## 2. MVP-SR-004 design decision

Prepared a full option comparison and recommendation:

- A: retain raw-v1 with written risk acceptance.
- B: versioned hkdf-v2 for new epochs, preserving historical raw-v1. **Recommended**, with an explicit
  protocol-version boundary (v2/v4) because the current exact parsers cannot safely carry an implicit
  optional schedule.
- C: a separate new protocol stack; cleaner but unnecessary duplication.

Proposal includes domain separation, HKDF labels, versioning, signed metadata coverage, downgrade/
unknown-version rejection, mixed-version behavior, migration/rollback, and deterministic test vectors.
No implementation, migration or protocol change was made.

Details: `docs/phase-k2-sr004-key-schedule-proposal.md`.

## 3. Security regression

Actual current-tree results:

| Check | Result |
| --- | --- |
| Client group crypto/pending | 13/13 PASS |
| Server group protocol/device-realtime/boundaries | 13/13 PASS |
| DATA group E2EE/HTTP/repository/gate | 258/258 PASS |
| Group atomicity/concurrency/random/restart | 13/13 PASS |
| Browser E2EE | 40/40 PASS |
| Submission MVP (isolated group harness) | 43/43 PASS |
| Authoritative Group Management | 15/15 PASS |
| Full client | 150 suites / 1,610 tests PASS |
| Full server | 662 tests, 625 pass, 37 TODO, 0 fail |
| Migration/interface subset | 216/216 PASS |
| DB5/DB6 | 1/1 PASS |
| Docker v19 | healthy; integrity/FK pass; migrations 1-19 |

No current-protocol security coverage gap requiring a new test was confirmed. hkdf-v2 implementation
vectors and mixed-version tests are future work after approval. No assertion was weakened.

## 4. OP-10 review package

`docs/phase-k2-op10-independent-review-package.md` contains the threat model, assumptions, architecture,
protocol, source references, device/key/membership/revocation lifecycle, nonce/retry guarantees,
limitations, vectors, actual results, outstanding findings and reviewer acceptance criteria.

**OP-10 is not approved.** This is AI-assisted preparation and must not be treated as independent
review or activation approval.

## 5. Group Messaging Gate Record

`docs/phase-k2-group-messaging-gate-record.md` is prepared with implementation revision, protocol
versions, required approvals/config, limits, DB compatibility, browser/security acceptance, monitoring,
activation and rollback.

Status: **NOT APPROVED / NO-GO**. The authoritative runtime keeps
`GROUP_MESSAGING_ENABLED=false`. Group Management remains on.

## 6. Remaining owner/security decisions

1. Choose MVP-SR-004 Option A or B (recommended B) and authorize any implementation only after OP-10.
2. Name/commission an independent OP-10 reviewer using the package.
3. Approve or reject the GROUP-MESSAGING Gate_Record after review findings are resolved/accepted.
4. Provide separate Group Messaging activation authorization and enforcement environment.
5. Resolve written residual-risk items: historical access by previously keyed devices, raw-v1 schedule
   if Option A, deployment/monitoring plan.

## 7. Boundaries

No Group Messaging activation, cryptographic protocol change, migration, ledger edit, volume deletion,
commit, push, merge, deployment or unrelated feature activation occurred. Batch 2 stops at the
consolidated owner/independent-review decision package.
