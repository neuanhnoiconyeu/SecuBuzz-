# Phase K2.6 - Group Security Regression Report

Date: 2026-11-27
Runtime: authoritative v19, Group Management on, Group Messaging off
Status: **CURRENT RAW-V1 PROTOCOL REGRESSION VERIFIED; HKDF-V2 NOT IMPLEMENTED; OP-10 NOT APPROVED**

## 1. Current security-focused results

| Check | Actual result |
| --- | --- |
| Client group crypto/pending | **13/13 PASS** |
| Server group protocol/device-realtime/boundaries | **13/13 PASS** |
| DATA group E2EE/HTTP/repository/gate | **258/258 PASS** |
| Group atomicity/concurrency/random/restart | **13/13 PASS** |
| Isolated Browser E2EE direct | **40/40 PASS** |
| Isolated Submission MVP with group gate enabled in disposable harness | **43/43 PASS** |
| Authoritative Group Management | **15/15 PASS**; group messaging off |
| Full client | **150 suites / 1,610 tests PASS** |
| Full server | **662 tests, 625 pass, 37 TODO, 0 fail** |
| Migration/interface subset | **216/216 PASS** |
| DB5/DB6 interface | **1/1 PASS** |
| Docker v19 | healthy; migrations 1-19; integrity `ok`; FK `[]` |

## 2. Security coverage exercised

- Valid and invalid device certificates; unauthorized/foreign group-device registration; direct-device
  ownership and active-state checks.
- Invalid epoch signatures, recipient substitution, malformed/duplicate wraps, stale epoch/revision,
  out-of-order publication and concurrent publication.
- Invalid message signatures, wrong sender/device, tampered ciphertext/AAD/metadata, duplicate
  idempotency and ambiguous transport/pending retry.
- Nonce reservation conflict and no-epoch/corrupt pending handling; exact-envelope retry.
- Revoked direct/group device delivery refusal, socket closure, removed-member history/key/attachment
  denial, and membership rotation.
- Realtime device-proof handshake, missing/invalid proof fail-closed, per-delivery authorization and
  reconnection refresh.
- Group attachment upload/download authorization and outsider/removed-member denial.
- Server-side plaintext absence in the tested group attachment/message path.
- In-transaction membership/epoch/device revalidation after asynchronous verification (MVP-SR-002).
- Restart persistence and randomized group operations.

No current-protocol security assertion was weakened, skipped or removed.

## 3. Test-count changes

K2 added no production tests or skipped tests because the current raw-v1 protocol already had
security coverage and hkdf-v2 is only a design proposal. The client remains 150 suites / 1,610 tests;
the AI Hub assertion added earlier is inside an existing test. Server remains 662 tests / 37 TODO
(deferred A1 format-2 placeholders). No TODO marker was converted to a pass.

The previously observed Submission MVP reconnect flake is still recorded: it failed once under
concurrent browser load after 29 checks; clean isolated rerun passed 43/43. No assertion was
weakened.

## 4. Findings

- MVP-SR-004 is the only open cryptographic-design finding for public group messaging; hkdf-v2 is not
  implemented. Current raw-v1 remains in use with Group Messaging off.
- OP-10 remains pending; this report cannot substitute for it.
- Historical access by a device that already held an epoch remains an explicit policy limitation; no
  retroactive revocation is claimed.
- MVP-SR-001/002/003 are resolved in the current tree and covered by the tests above.
- MVP-SR-005/006 documentation corrections are present in the current review material.
- MVP-SR-008 hardening items remain separate from group cryptography.

## 5. Conclusion

Current raw-v1 group E2EE is regression-verified and internally consistent. It is **not activation
approved**: Group Messaging stays off pending OP-10, MVP-SR-004 and the GROUP-MESSAGING Gate_Record.
