# Phase I.1 — Final Regression

## Frontend

| Command | Result | Evidence |
| --- | --- | --- |
| `npx tsc --noEmit` | **PASS** | terminal |
| `npm run lint` | **PASS** (0 warnings/errors) | terminal |
| `npm run build` | **PASS** | `client/tmp/phase-i1-build-final.log` |
| `npm run test:ci` | **134 suites / 1399 tests PASS** | `client/tmp/phase-i1-client-final.log` |
| `npm run test:e2ee:browser` | **40/40 PASS** | `client/tmp/phase-i1-browser-e2ee-final.log`, `client-e2ee-e5439997` |
| `node scripts/verify-submission-mvp.cjs` | **43/43 PASS** | `client/tmp/phase-i1-browser-submission-final.log`, `submission-mvp-9bba8d6b` |

Test counts are unchanged (134/1399; 40 E2EE; 43 submission). No assertion was weakened. The attachment
upload-unavailable `title` contract was preserved after a full-suite failure showed it is an independent
required hint.

### Intentional verification-script updates

- `client/scripts/verify-client-e2ee.cjs` and `verify-client-realtime.cjs`: the exact enrollment button
  assertion now uses the compact “Enroll this browser” label introduced for narrow/high-zoom layouts.
  The enrollment behavior and warning disclosure are unchanged.
- `verify-client-e2ee.cjs` logout helper opens the mobile More menu at ≤680px and selects Sign Out; at
  desktop it still uses the rail Sign Out. Logout/security assertions are unchanged.

### Recorded flakiness (not suppressed)

During repeated continuous runs:
- E2EE twice flaked at different non-deterministic points (a composer-busy send wait; a device-enrollment
  visibility wait). Subsequent final runs passed 40/40 with no runtime errors or plaintext leaks.
- Submission once flaked at Friends → Message Bob (a click timeout). The next run passed 43/43.
- The disposable submission screenshot copy passed 40 checks, produced the new screenshot states, then
  timed out on the final post-restart Chats locator. The supported suite passed 43/43 independently.
These are recorded as environment/timing flakes; there is no reproducible failing assertion in the final
supported runs.

## Backend

| Command | Result |
| --- | --- |
| `server: npm run type-check` | **PASS** |
| `server: node --test test/db5_db6.test.cjs` | **1/1 PASS** |

No server, DATA, auth, password-recovery, CSRF, E2EE, authorization or gate behavior was changed.

## Migration baseline

- Owner-approved six-file test-only correction applied to the actual repository tests.
- Actual repository results: **56/56 targeted**, **67/67 full**.
- Fresh v16, v13->v16 (0014/0015/0016), repeat no-op, history-mismatch rejection, integrity ok and FK 0
  verified on disposable DBs; legacy v8 mismatch rejected read-only.
- Historical manifest, migration SQL, ledger and enforcement unchanged. See
  `docs/phase-i1-migration-baseline-review.md`.

## Docker and preservation

- `docker compose restart` completed; backend and frontend healthchecks exit 0; `/login` 200.
- v16 volume before/after restart: 16 migrations, integrity `ok`, foreign keys 0, **Users 11 → 11**.
- Legacy volume unchanged: SHA-256 `[snapshot digest withheld]`,
  8 migrations with `0008-groups.sql`, 2 users, 6 messages, integrity `ok`.
- WebP assets served 200; no cursor asset requests/404s; no missing asset requests in final browser checks.
- Gates unchanged: `GROUPS_API_ENABLED off`, `GROUP_MESSAGING_ENABLED off`,
  `ATTACHMENTS_API_ENABLED off`.

## Targeted I.1 coverage added

- Responsive browser assertions: `client/tmp/phaseI1-responsive.cjs` / `phase-i1-responsive.json` —
  20/20 viewport/theme runs, pane ratios and composer/nav/More reachability.
- Accessibility: axe 6-scan audit, keyboard tooltip check, existing dialog focus checks.
- Final screenshot harness: `client/tmp/phaseI1-final-shots.cjs`, 48-image manifest.
- Migration proposal verification: `client/tmp/phaseI1-*migration*` disposable suites.

## Release status

Functional/security regression: **PASS** on the final supported runs. Migration-baseline correction:
**APPLIED/CLOSED**. Owner accepted the external visual package. No Git/deploy action; Phase J not started.
