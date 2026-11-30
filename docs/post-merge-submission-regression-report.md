# Post-Merge Submission MVP Regression Report

Date: 2026-11-27
Branch: `feat/submission-mvp`
Integrated source: `49eb3c4`
Runtime under test: authoritative v19 after cutover, plus the isolated gated submission harness

## 1. Incident

The isolated Submission MVP browser acceptance passed the first 25 checks, including account
registration, session restore, direct E2EE, direct encrypted attachments, File Center and group
creation/invitation/membership. It then failed before sending the first encrypted group message.

Observed failure:

- Group chat displayed `The service could not be reached. Check your connection and try again.`
- Browser console stack ended at `GroupApi.registerDevice`.
- No `/api/keys/group-devices` network request reached the backend.
- The backend remained healthy; group management, invitations and Socket.IO group rooms were already
  working.

## 2. Root cause

`client/src/auth/httpAuthService.ts` has a client-side allowlist for paths that may use the
authenticated session transport. The merge resolution retained the upstream `secure` allowlist but
lost the local `/api/keys/group-devices` entry that existed in the pre-merge checkpoint.

Pre-merge checkpoint `fb02af9` had:

```text
keys/(?:devices(?:/.../revoke)?|group-devices)
```

The merged tree had only:

```text
keys/devices(?:/.../revoke)?
```

`GroupApi.registerDevice('/api/keys/group-devices')` therefore failed the allowlist before `fetch`
was called and became `ApiError('unavailable')`. This was not a group-key, migration 0017,
certification, membership or encryption failure. It was a lost route-allowlist regression from the
merge conflict resolution.

## 3. Remediation

Restored the local route alongside the upstream secure routes:

```text
keys/(?:devices(?:/[A-Za-z0-9_-]{22}/revoke)?|group-devices)
```

Added a targeted regression test in `client/src/api/__tests__/sessionApi.test.ts` that verifies both
GET and POST use `/api/keys/group-devices` through the authenticated transport with identity checks
and CSRF on writes.

No group-message, device-certification, membership, key-epoch or encryption policy was weakened.
No authoritative feature gate was activated. The fix is client allowlist only.

Files changed for this regression:

- `client/src/auth/httpAuthService.ts`
- `client/src/api/__tests__/sessionApi.test.ts`

## 4. Verification

| Check | Result |
| --- | --- |
| Targeted `sessionApi.test.ts` | 53/53 pass |
| Isolated Submission MVP browser suite (gates enabled in isolated fixture only) | **43/43 PASS** |
| Group message encryption/decryption | PASS |
| Group attachment upload/download | PASS |
| Group epoch rotation after removal | PASS |
| Removed member authorization loss | PASS |
| Reconnect and group history persistence | PASS |
| Full client suite | 150/150 suites, 1,610/1,610 tests pass |
| Client TypeScript/lint/build | PASS |
| Browser E2EE acceptance | 40/40 pass |
| Full server tests | 625 pass / 37 TODO / 0 fail |
| DATA focused migration suite | 216/216 pass |
| DB5/DB6 interface test | 1/1 pass |

The count change from the 1,608-test client baseline is explained by two added regression tests:
the repaired group-device allowlist test and the truthful incompatible-contract fallback test.

## 5. Runtime scope

The authoritative v19 runtime still has groups, group messaging and canonical attachments off. The
43/43 Submission MVP run used the existing isolated harness with gates enabled only for that
temporary database/process. No authoritative gate was changed.

## 6. Remaining blockers

- Group management/messaging activation still requires the existing owner/Gate_Record/OP-10
  requirements.
- No commit, push, deployment or Phase J implementation was performed.
- The optional `compose.calls.yaml` LiveKit overlay remains unavailable without its local secrets and
  separate call/LiveKit approvals.
