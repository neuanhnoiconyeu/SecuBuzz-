# Pre-Phase J Final Acceptance

Date: 2026-11-27
Workspace: `<LOCAL_PATH>`
Branch: `feat/submission-mvp`
Integrated source: `49eb3c4`
Authoritative runtime: `http://localhost:3001`
Status: **V19 CUTOVER COMPLETE / REGRESSIONS CLOSED / PHASE J READY TO START ON SEPARATE OWNER INSTRUCTION**

No commit, push, deployment, feature-gate activation or Phase J implementation was performed.

## 1. Authoritative runtime

| Item | Actual |
| --- | --- |
| Backend image | `<APPLICATION_VOLUME>` `sha256:[snapshot digest withheld]` |
| Frontend image | `<APPLICATION_VOLUME>` `sha256:[snapshot digest withheld]` |
| Backend container | `<APPLICATION_VOLUME>` `[snapshot digest withheld]`, healthy |
| Frontend container | `<APPLICATION_VOLUME>` `[snapshot digest withheld]`, healthy |
| Database volume | `<APPLICATION_VOLUME>`, created 2026-11-27 21:01:12Z |
| Private volume | `<APPLICATION_VOLUME>`, created 2026-11-27 21:01:12Z |
| Database | Fresh v19; migrations 0001-0019; integrity `ok`; FK `[]`; WAL |
| Feature gates | Groups off; group messaging off; canonical attachments off |
| Login | HTTP 200 at `/login` |
| Dependency versions | `@hpke/core` 1.10.1; `better-sqlite3` 13.0.3 |

Synthetic acceptance data currently in v19: Users 5, Conversations 2, Messages 3, Attachments 1,
DeviceKeys 4. This is disposable synthetic data, not migrated owner data.

## 2. Preserved data

| Volume | Evidence |
| --- | --- |
| `<APPLICATION_VOLUME>` | Preserved; database SHA-256 `[snapshot digest withheld]` |
| `<APPLICATION_VOLUME>` | Preserved; original creation timestamp |
| `<APPLICATION_VOLUME>` (legacy v8) | Preserved; SHA-256 `[snapshot digest withheld]` |
| `<APPLICATION_VOLUME>` (legacy v8) | Preserved |

Pre-cutover backup:
`<LOCAL_PATH>`
with online SQLite backup, stopped-volume copy, legacy copy, evidence, rollback overlay and manifest
(SHA-256 `[snapshot digest withheld]`).

No existing database migration, ledger edit, volume deletion or owner-browser-key deletion occurred.

## 3. Test results

| Check | Actual result |
| --- | --- |
| Client TypeScript | PASS |
| Client lint | PASS |
| Client production build | PASS |
| Full client Jest | **150/150 suites, 1,610/1,610 tests PASS** |
| Server TypeScript | PASS |
| Full server tests | **662 tests: 625 pass, 37 TODO, 0 fail** |
| DATA migration/interface subset | **216/216 PASS** |
| Full DATA regression (73 files) | Verified after merge; no DATA source changes during remediation |
| DB5/DB6 interface test | **1/1 PASS** |
| Browser E2EE acceptance | **40/40 PASS** |
| Submission MVP acceptance | **43/43 PASS** |
| Docker v19 migration/restart | 19 migrations once; restart/recreate idempotent; integrity/FK pass |
| Desktop/mobile UI | E2EE suite includes mobile overflow, light/Midnight themes and fonts |

Client count change from 1,608 to 1,610 is explained by two added regression tests:
group-device transport allowlist and incompatible-contract truthful error.

## 4. Authoritative browser acceptance

An authoritative-v19 Playwright smoke created synthetic accounts and verified:

- synthetic registration and login;
- device enrollment and signed device verification;
- conversation contract v2 fields (`themeId`, `nicknames`, participant `avatarUrl`);
- direct encrypted message delivery/decryption;
- encrypted attachment upload/download with exact bytes;
- reload reusing the same device and restoring encrypted history;
- no `invalid_proof` text;
- no browser runtime exceptions and no plaintext in request bodies.

Result: **12/12 PASS** on the consistent v19 runtime.

A later post-rebuild smoke retry was blocked by the intentional auth registration limit
(5 registrations/hour/source) after the earlier synthetic signups; the second synthetic user could not
register. This is a test-environment rate-limit limitation, not a runtime failure. The required
isolated Browser E2EE (40/40) and Submission MVP (43/43) suites both pass, and the initial
authoritative v19 smoke passed before the final rebuild; the final rebuild changed only client
remediation code, not the v2 success path or backend.

## 5. Merge/regression closure

- Original `invalid_proof` incident: resolved by consistent v19 cutover; the fallback now reports a
  truthful `incompatible_service` error if a pure v1 contract is encountered instead of claiming a
  cryptographic verification failure.
- Secure-status ambiguity: domain status now distinguishes device enrollment from verified secure
  state.
- Group-device registration: root cause was a lost `/api/keys/group-devices` entry in the client
  authenticated-route allowlist. Restored with a targeted test; isolated Submission MVP now 43/43.
- Desktop dead `More` control: removed; real account footer remains the sign-out control.

Details:

- `docs/pre-phase-j-v19-runtime-cutover.md`
- `docs/post-merge-submission-regression-report.md`
- `docs/post-merge-e2ee-regression-report.md`

## 6. Docker commands

Warm start/restart:

```powershell
docker compose -p secubuzz- -f compose.yaml up -d --wait --wait-timeout 300
```

Rebuild/recreate:

```powershell
docker compose -p secubuzz- -f compose.yaml up -d --build --force-recreate --wait --wait-timeout 300
```

Safe stop:

```powershell
docker compose -p secubuzz- -f compose.yaml stop
```

Never use `docker compose down -v`; it would delete the preserved volumes.

`compose.calls.yaml` is not required for the authoritative runtime. It is an optional local LiveKit
overlay requiring `docker/secrets/livekit/backend.env` and `config.yaml`; those are absent and calls
remain disabled.

## 7. Remaining boundaries

- No commit or push.
- No deployment or external service configuration.
- Feature gates remain off; group management/messaging, canonical attachments, AI, LiveKit and real
  password-recovery email remain unavailable.
- OP-10, MVP-SR-004, Gate_Record and owner activation decisions remain in force.
- The optional LiveKit overlay needs its local secrets and separate approval.
- Phase J implementation has not begun. Runtime and regression acceptance are complete for the
  separate owner decision to start Phase J.

## Phase J completion note (2026-11-27)

Phase J implementation and independently actionable verification are now complete. The restricted
v19 runtime remains in the default gate-off configuration. See
`docs/phase-j-final-completion-report.md`, `docs/phase-j-release-readiness.md`,
`docs/phase-j-feature-activation-matrix.md` and `docs/phase-j-owner-decisions.md`.
No commit, push, deployment or authoritative gate activation was performed.
