# Phase K Batch 1 — Completion Report

Date: 2026-11-27
Branch: `feat/submission-mvp`
Runtime: authoritative v19 at `http://localhost:3001`
Status: **BATCH 1 COMPLETE; GROUP MANAGEMENT ACTIVATED AND VERIFIED; OTHER GATES UNCHANGED**

## Completed work

### K0 — Evidence closure

- Reviewed the Phase J implementation diff and current worktree; no hidden migration, protocol or
  gate change found.
- Added a targeted authenticated AI Hub assertion to the existing real-workspace integration test:
  the real API workspace navigates to AI Hub and shows the truthful `Not connected` provider state.
- Investigated the group reconnect flake: 29 checks passed under concurrent browser load, then the
  group reconnect text timed out; clean isolated Submission rerun passed 43/43. Classified as a
  load/timing flake; no assertion was weakened or code changed.
- Reran group atomicity/concurrency/random/restart suites: **13/13 PASS**.
- Classified all **37 server TODO** cases as deferred A1 format-2 placeholders; not restricted-MVP
  blockers. See `docs/phase-k0-server-todo-assessment.md`.
- Ran automated login-page accessibility/performance smoke at desktop and mobile. Basic checks pass:
  no horizontal overflow, unlabeled buttons or images without alt; desktop FCP 612 ms/load 699 ms,
  mobile FCP 192 ms/load 633 ms. Full axe/WCAG/manual screen-reader verification is not claimed.
- Cross-checked Phase J reports against current source; the documented AI workspace integration is
  now covered by the new assertion.

### K1 — Group Management preparation

- Verified the actual configuration names:
  `GROUPS_API_ENABLED`, `GROUP_MAX_MEMBERS`,
  `GROUP_MAX_PENDING_INVITATIONS_PER_GROUP`,
  `GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE`, `GROUP_MESSAGING_ENABLED`, and production
  `GROUPS_API_GATE_RECORD`.
- Created a disposable isolated v19-compatible harness with exactly:
  `GROUPS_API_ENABLED=true`, max members 50, pending/group 20, pending/invitee 10,
  `GROUP_MESSAGING_ENABLED=false`.
- Isolated browser checks: **15/15 PASS** (create, invitations, accept/decline, membership, rename,
  leave, outsider denial, truthful messaging-disabled distinction, reload, mobile overflow, backend
  restart, no runtime exceptions).
- The separate isolated Submission suite remains 43/43 with messaging enabled and covers the UI
  invitation path.
- Prepared exact authoritative activation and rollback procedure in
  `docs/phase-k1-group-management-activation.md`.
- Owner approval was applied: authoritative Group Management is on with the exact 50/20/10
  configuration; Group Messaging remains off. Authoritative acceptance passed 15/15.

### K3 — Encrypted File Sharing acceptance

- Retained the existing encrypted attachment subsystem; no canonical DB6 activation.
- Verified file selection, encryption before upload, progress/cancel/retry, direct/group message
  attachment, authorized exact-byte download, File Center/search/filter/navigation, reload/restart
  persistence and outsider denial.
- Submission MVP: **43/43 PASS**; authoritative v19 synthetic attachment smoke PASS.
- Audited actual limits and storage:
  - client 5 files, 100 MB total, category caps 5/10/20/25/50 MB;
  - main path 25 MiB ciphertext default, 5 files, 100 MiB total, 7-day pending TTL;
  - encrypted bytes currently in the v19 SQLite volume `encrypted-attachments`; dedicated
    `private-storage-v19` is empty.
- Verified a synthetic stored ciphertext contained neither the plaintext marker nor filename.
- Recommended an owner storage-policy decision before production; destructive retention remains off.

## Final verification

| Check | Result |
| --- | --- |
| Client TypeScript/lint/build | PASS |
| Full client Jest | **150/150 suites, 1,610/1,610 tests PASS** |
| Server TypeScript | PASS |
| Full server tests | **662 tests, 625 pass, 37 TODO, 0 fail** |
| DATA full baseline | 73 files verified post-merge |
| Group concurrency/random/atomicity/restart | **13/13 PASS** |
| Migration subset | **216/216 PASS** |
| Browser E2EE | **40/40 PASS** |
| Submission MVP | **43/43 PASS** (clean isolated rerun) |
| DB5/DB6 interface | **1/1 PASS** |
| Docker v19 | healthy; migrations 1-19; integrity/FK pass; restart/recreate idempotent |

Client test-count changes: 1,610 baseline remains unchanged; the AI Hub assertion was added inside
an existing test. No tests were removed or TODO markers converted to passes. The previously reported
concurrency flake is recorded, not hidden.

## Files/docs changed

- `client/src/auth/__tests__/workspaceIntegration.test.tsx` — authenticated AI Hub assertion and
  stable account-label regex.
- `docs/phase-k0-evidence-closure.md`
- `docs/phase-k0-server-todo-assessment.md`
- `docs/phase-k1-group-management-activation.md`
- `docs/phase-k3-file-sharing-acceptance.md`
- `docs/phase-k-checkpoint.md`
- `docs/phase-k-batch1-completion-report.md`
- `docs/phase-k-owner-decisions.md`

No commit, push, merge, deployment, external billable request, canonical DB6 activation, retention
activation, Group Messaging activation or unrelated gate activation was performed. The only
authoritative activation is the owner-approved Group Management switch.

## Remaining blockers / owner decisions

1. Existing Phase J decisions remain for group messaging/OP-10/SR004, AI, LiveKit/hardware, Voice
   Rooms, Resend real-email smoke, production HTTPS and Git integration.
2. Future public release still requires the documented encrypted-storage growth/backup/operational
   assessment; restricted-MVP SQLite co-location is approved.

## Batch 1 assessment

- Group management: **ACTIVATED AND VERIFIED** for the restricted local runtime.
- Encrypted File Sharing: **GO** for the restricted MVP main path.
- Evidence closure: **COMPLETE**.
- Overall restricted submission: **GO with Group Management on and all other optional gates off**.

## Owner approval addendum (applied)

After the preparation report above, the owner explicitly approved:

1. **Group Management activation** with `GROUPS_API_ENABLED=true`,
   `GROUP_MESSAGING_ENABLED=false`, max members 50, pending/group 20, pending/invitee 10.
2. **Restricted-MVP encrypted attachment storage** on the existing SQLite-backed path; canonical
   DB6/deferred, no migration, destructive retention off.

The configuration was applied to `compose.yaml` and containers were recreated without rebuilding or
deleting volumes. Actual authoritative state:

- `GROUPS_API_ENABLED=on`; `GROUP_MESSAGING_ENABLED=off`; `ATTACHMENTS_API_ENABLED=off`.
- AI remote and LiveKit flags unchanged/off.
- v19 migrations `0001-0019`; integrity `ok`; FK `[]`; backend/frontend healthy.
- Authoritative browser acceptance: **15/15 PASS** (group creation, invitation, non-member denial,
  acceptance, member list, rename, leave, removed-member denial, management/messaging distinction,
  reload persistence, mobile, direct E2EE, encrypted attachment, no runtime/plaintext leaks).
- Isolated exact-config Group Management harness: **15/15 PASS**.

Rollback: set `GROUPS_API_ENABLED=false`, keep `GROUP_MESSAGING_ENABLED=false`, recreate containers;
preserve volumes and data. Full procedure is in `docs/phase-k1-group-management-activation.md`.

No Group Messaging, canonical DB6, destructive retention, AI, LiveKit or unrelated gate was activated.
No commit, push, merge or deployment was performed.
