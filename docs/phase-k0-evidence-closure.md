# Phase K0 — Evidence and Release Audit Closure

Date: 2026-11-27
Branch: `feat/submission-mvp`
Source: merged `49eb3c4` plus uncommitted Phase J/K worktree changes
Runtime: authoritative v19 at `http://localhost:3001`

## 1. Phase J implementation diff reviewed

The worktree contains the expected Phase J/handoff changes:

- Client production fixes: `client/src/auth/httpAuthService.ts`,
  `client/src/security/e2ee/{api,model}.ts`, `SecureConversationPanel`, `MainNavigation`,
  `RealMessengerWorkspace` (AI Hub wiring), `GroupChat`.
- Tests: `sessionApi.test.ts`, `protocol.test.ts`, `SecureConversationPanel.device.test.tsx`,
  `workspaceIntegration.test.tsx`.
- Browser harnesses: `verify-client-e2ee.cjs`, `verify-submission-mvp.cjs`.
- Runtime: `compose.yaml` v19 volume names.
- Documentation: `docs/phase-j*`, `docs/pre-phase-j*`, and post-merge reports.
- No new migration, protocol change, feature gate activation or volume deletion is present.
- `client/tsconfig.tsbuildinfo` is generated and must not be committed.

The Phase J reports were checked against the current source; the AI Hub wiring now present in
`RealMessengerWorkspace` is the only production integration added after the earlier Phase J baseline.

## 2. Targeted AI Hub regression coverage added

`client/src/auth/__tests__/workspaceIntegration.test.tsx` now verifies that a real API workspace,
after authentication, navigates to the authenticated AI Hub and renders the truthful
`Not connected` provider state when remote AI is disabled. This is a targeted assertion in the
existing suite, so the suite/test count remains unchanged. The separate AI provider/AIHub tests still
cover remote, mock, consent, quota, cancellation and error behavior.

## 3. Group reconnect flake investigation

Observed once during Phase J Batch 1 while the Submission MVP browser suite ran concurrently with
the Browser E2EE suite: the suite passed 29 checks and failed waiting for
`Live delivery connected` after Bob's offline/online group reconnect. The backend had no application
error; runtime errors and plaintext leaks were zero.

A clean Submission MVP rerun without concurrent browser load passed 43/43. Classification:
**load/timing-sensitive realtime reconnect test flake**, not a reproducible product failure and not a
reason to weaken the assertion. Evidence: `client/tmp/submission-mvp-762c3a67/artifacts/submission-mvp-evidence.json`
and the retry log in the Batch 1 evidence set.

## 4. Random/concurrency verification completed

`DATA` group atomicity, concurrency, random and restart suites were rerun:
**13/13 tests PASS**, including generated P-32 operations, restart persistence, transaction
atomicity, expired invitations, read-state and membership rollback cases.

## 5. Server TODO classification

All 37 TODO cases are the deferred A1 format-2 acceptance placeholders, not production TODO markers
or failures. Full classification: `docs/phase-k0-server-todo-assessment.md`.
They are not blockers for the restricted v19 MVP. They become release blockers only if A1 format-2
rollback protection is claimed/activated.

## 6. Accessibility and browser performance checks

Automated Playwright checks were run against the authoritative `/login` page at desktop 1440x1000
and mobile 390x844, using a fresh browser context:

| Viewport | First contentful paint | DOMContentLoaded | Load | Horizontal overflow | Unlabeled buttons | Images without alt |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| Desktop | 612 ms | 121 ms | 699 ms | No | 0 | 0 |
| Mobile | 192 ms | 166 ms | 633 ms | No | 0 | 0 |

The document had `lang="en"`, a title, headings, labeled buttons and no unlabeled buttons or
images without alt in this check. Browser E2EE also covers mobile overflow, light/Midnight themes,
font loading and responsive status.

Limitations:

- This is not a full axe/WCAG audit.
- No manual screen-reader acceptance was performed.
- The login page is not a complete performance profile of every authenticated screen.
- No real-device media or production HTTPS performance was measured.

## 7. Verification correspondence

- Phase J baseline and final reports correspond to the current source except the documented AI Hub
  wiring/test addition.
- The prior Submission MVP timing flake is recorded, not hidden; clean rerun passed 43/43.
- Browser E2EE remains 40/40 on the current source.
- No migration or volume was changed by K0.
- K0 did not activate Group Management or any gate.

## 8. Remaining limitations / owner decisions

- Group Management authoritative activation awaits explicit owner approval.
- Group Messaging, AI remote, LiveKit, Voice Rooms, real recovery email and canonical DB6 remain
  gated/external/owner-blocked.
- Manual accessibility, real hardware and production HTTPS acceptance are not claimed.
- No commit, push, merge, deployment or gate activation occurred.
