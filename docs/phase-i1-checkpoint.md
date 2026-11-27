# Phase I.1 — Checkpoint

Branch / HEAD: `feat/submission-mvp` / `0071b58` (unchanged)
Runtime: Docker Compose at `http://localhost:3001`
Volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`
Legacy volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>` (untouched)

## Entry state

- Backend/frontend healthy; `/login` 200; real synthetic auth working.
- v16 DB: 16 migrations, integrity `ok`, foreign keys 0.
- Gates all off: `GROUPS_API_ENABLED`, `GROUP_MESSAGING_ENABLED`, `ATTACHMENTS_API_ENABLED`.
- Client baseline: 1399 tests, E2EE 40/40, submission 43/43.
- Phase I screenshots were the before-state evidence; owner feedback identified the mobile collapse,
  cursor inconsistency, native tooltips, mobile nav density, tablet columns and selected-row contrast.

## Status matrix

| Task | Status | Evidence |
| --- | --- | --- |
| I.1.0 Baseline audit | **PASS** | This checkpoint; `phase-i1-audit.json`; before screenshots |
| I.1.1 Mobile layout collapse | **PASS** | Fixed specificity; measured ratio 1.0 at 320/360/390/430/768/820 |
| I.1.2 Cursor standardization | **PASS** | NES.css custom cursors overridden; computed `pointer`; no cursor assets |
| I.1.3 Afterlife tooltips | **PASS** | `AfterlifeTooltip`; keyboard/hover/Escape verified; native titles removed |
| I.1.4 Mobile navigation | **PASS** | Chats/Friends/Files/More; More menu with Groups/AI/Security/Account/Sign out |
| I.1.5 Tablet adaptation | **PASS** | 768/820 one-column list/chat; 1024 three-column; measured |
| I.1.6 Desktop polish | **PASS** | Selected-row contrast, compact sidebar actions, truncation, rail measurements |
| I.1.7 Enrollment/security UX | **PASS** | Compact enrollment disclosure; accurate account/device/call distinctions |
| I.1.8 Cross-page consistency | **PASS** | Friends/Groups/File/AI/Security/Settings copy and states reviewed |
| I.1.9 Animation consistency | **PASS** | No new libraries; reduced motion `none`; no layout-shift loops |
| I.1.10 Accessibility | **PARTIAL** | axe 0 violations; contrast incompletes; no manual screen reader |
| I.1.11 Performance | **PASS (measured)** | 0.50 MB auth / 0.24 MB app assets; build measured; no Lighthouse |
| I.1.12 Migration baseline | **PASS — APPLIED/CLOSED** | 56/56 targeted, 67/67 full; fresh v16, v13→v16, mismatch/integrity verified |
| I.1.13 Regression/Docker | **PASS with recorded flakes** | 1399 tests, 40/40 E2EE, 43/43 submission, healthy restart |
| I.1.14 Final visual evidence | **PASS (capture) / visual acceptance external** | 48 screenshots + `manifest.json` |

## Root causes fixed

1. **Mobile collapse:** `.messenger-app--rail.real-messenger` (0,2 specificity) kept the desktop
   `76px + 1fr` grid at 390px, overriding the `.messenger-app--rail` (0,1) mobile `1fr` rule; content was
   placed in the 76px column leaving 312px unused. The mobile rule now targets both selectors.
2. **Cursor inconsistency:** NES.css applies two different embedded pixel-hand cursors (`html` versus
   `a, button`) that produced different-sized hands. Replaced with native semantic cursors.
3. **Native tooltips:** `title` attributes in the rail/account/new-conversation controls. Replaced with
   one portalled Afterlife tooltip; the attachment reason title is intentionally retained.
4. **Mobile nav density:** 8 controls compressed into the bottom bar. Replaced with 4 primary + More.
5. **Tablet columns:** the secure workspace stayed 3-column down to 681px. It now switches to the
   list/chat one-column layout through 900px, with the 76px rail retained.
6. **320×568 composer:** the enrollment notice and composer overflowed the content row. Short-viewport
   scroll + sticky composer and a compact enrollment action now keep it reachable (composer bottom 513 =
   nav top 513).
7. **Selected-row contrast:** active row used purple `--color-brand-pressed` text on a purple gradient;
   explicit theme-aware selected colors are now used.
8. **Groups copy:** removed internal gate terminology; runtime `groupMessaging` decides “available” vs
   “currently unavailable”.
9. **ARIA:** closed More button no longer references a non-existent controlled ID.
10. **Attachment contract:** the upload-unavailable title was preserved because it is an independent
    required hint; only the native nav/account tooltips were replaced.

## Evidence package

- `client/tmp/phase-i1-final-shots/` — 48 screenshots + `manifest.json`.
- `client/tmp/phase-i1-responsive.json` — 20/20 viewport/theme runs.
- `client/tmp/phase-i1-a11y.json`, `client/tmp/phase-i1-axe.json`, `client/tmp/phase-i1-keyboard.json`.
- `client/tmp/phase-i1-perf.json`, `client/tmp/phase-i1-build-final.log`.
- `client/tmp/phase-i1-client-final.log` — 134 suites / 1399 tests.
- `client/tmp/phase-i1-browser-e2ee-final.log` — 40/40.
- `client/tmp/phase-i1-browser-submission-final.log` — 43/43.
- `client/tmp/phase-i1-migration-proposal-tests.log` / `-full.log` — proposal 46/46 and 67/67.
- `client/tmp/migration-baseline-proposed.diff` — exact unapplied test-only proposal.

## Open items

- Owner accepted the external Phase I.1 screenshot package and approved the migration correction.
- Manual screen-reader audit; no full WCAG/Lighthouse conformance claim.
- LiveKit/remote AI/group gates remain off; no Phase J implementation started.

**Phase I and I.1 are CLOSED (2026-11-27) on owner authorization.** Phase J readiness is recorded in
`docs/phase-j-readiness-handoff.md`; Phase J has not begun.
