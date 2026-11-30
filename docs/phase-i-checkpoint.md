# Phase I — Checkpoint

Branch / HEAD: `feat/submission-mvp` / `0071b58` (unchanged)
Date: 2026-11-27

| Stage | Status | Evidence |
| --- | --- | --- |
| I0 Baseline audit | PASS (limited visual) | `docs/phase-i-baseline-audit.md`; Phase H baseline shots |
| I1 Design system | PASS | `styles/afterlife-v3.css` Phase I tokens/overrides; `AfterlifeUI` |
| I2 Authentication | PASS (automated) / visual acceptance external | `AuthExperience`, `AuthShell`, auth shots |
| I3 Desktop Messenger | PASS (automated) | Vertical rail, title bar, sidebar, chat, composer; E2EE/submission suites |
| I4 Mobile/tablet | PASS (reflow) / visual acceptance external | 390/768 shots; E2EE mobile overflow check |
| I5 Friends/Groups | PASS | Populated Friends, pending request, group shots; submission suite |
| I6 AI Hub/File Center | PASS (AI unavailable truthfully; File Center populated) | Final shots + submission File Center checks |
| I7 Profile/Settings/Security/Calls | PASS / PARTIAL (live calls not enabled) | Settings layout, security copy, call-preview UI |
| I8 Motion | PASS (code + reduced-motion check) | Motion/CSS transitions; reduced-motion `none` verified |
| I9 Performance | PASS (measured) | WebP derivatives; 0.50 MB auth / 0.24 MB app asset transfer |
| I10 Accessibility | PARTIAL | Contrast/focus/reflow automated checks; no full WCAG audit |
| I11 Regression | PARTIAL (historical) | 1399 tests, 40/40 E2EE, 43/43 submission, Docker healthy; historical DATA 53/3 fixture drift resolved by the owner-approved Phase I.1 correction |

## Completed work

- Vertical desktop rail (76 px measured) with six destinations + account + remote sign-out.
- Compact title bar (`Afterlife` / `SecuBuzz`) and compact loading brand; removed duplicated wordmarks.
- Conversation sidebar: no-wrap Messages heading, New conversation action, search, unread and selection states.
- Chat: surface hierarchy, ghost empty state with CTA, diagnostics moved to the sidebar, responsive
  Advanced settings (sidebar on desktop, chat top on mobile).
- Auth: reduced chrome, consistent single form surface, readable primary buttons, light scrim, compact
  mobile/tablet composition, picture-based display-size wordmark.
- Profile/settings: two-column section navigation, grouped edit sections, removed header gradient,
  styled scrollbars, shorter accessibility copy.
- Daybreak light tokens with verified text contrast; dark malicious-copy not introduced.
- WebP delivery: night/day, display-size wordmark/ghost/ribbon; originals preserved; PNG fallback.
- No migration, gate, security-policy, COMPOSE volume, or database change in Phase I.

## Evidence

- `client/tmp/phase-i-final-shots/` — 38 screenshots + `manifest.json`.
- `client/tmp/phase-i-a11y.json` — contrast/focus/reflow/reduced-motion results.
- `client/tmp/phase-i-perf.json` — cold asset transfer measurements.
- `client/tmp/phase-i-client-final.log` — 134 suites / 1399 tests.
- `client/tmp/phase-i-build-final.log` — production build.
- `client/tmp/phase-i-browser-e2ee-final.log` — 40/40.
- `client/tmp/phase-i-browser-submission-final.log` — 43/43.
- Docker: backend/frontend healthy; v16 16 migrations; legacy volume unchanged.

## Open items

- Owner visual review of final screenshots (model cannot inspect images).
- DATA 3 failing migration tests: pre-existing fixture/manifest drift; resolved by the owner-approved Phase I.1 correction (see addendum).
- LiveKit calls and unsupported group voice remain disabled.
- No Lighthouse/axe/full WCAG audit; no FPS benchmark.

## Phase I.1 addendum (2026-11-27)

Phase I.1 maintained the approved identity and completed the closure batch. This addendum supersedes the
Phase I visual/responsive details where they differ; the historical Phase I matrix above remains as the
record of that batch.

- **Mobile grid root cause:** real-messenger desktop specificity kept `76px + 1fr` at 390px; content was
  in the 76px column. Fixed; measured pane ratio 0.195 → **1.000** at 320/360/390/430 and 1.0 at 768/820;
  1024/1280/1440/1920 intentional ratios 0.655/0.729/0.761/0.795. No horizontal overflow in 20/20
  dark/light runs.
- **Cursor:** NES.css’s two embedded pixel-hand cursors replaced by one native semantic system; all
  representative controls compute `pointer`; no cursor assets/requests/404s.
- **Tooltips:** native rail/account titles replaced by one portalled `AfterlifeTooltip`; keyboard hover
  and Escape verified; attachment upload-reason title intentionally retained.
- **Mobile nav:** Chats/Friends/Files/More; More holds Groups/AI/Security/Account/Sign Out; visible labels,
  focus/Escape/Arrow behavior and 44px targets; composer = nav boundary at every mobile width.
- **Tablet:** one-column list/chat through 900px (768/820 ratio 1.0) with Back; 3-column returns at 1024.
- **320×568:** short-viewport scroll + sticky composer; composer bottom 513 = nav top 513; More menu fully
  in viewport.
- **Selected row:** explicit high-contrast theme-aware colors replace purple-on-purple.
- **Enrollment:** compact “Enroll this browser” action + accessible disclosure; account/device/key-media
  distinctions preserved.
- **Copy:** Groups no longer exposes internal gate terms; runtime capability decides wording.
- **Accessibility:** axe 4.10.2 six scans, **0 violations** (remaining color-contrast incompletes over
  gradients/pseudo); final touch-target list empty; reduced motion `none`; no manual screen reader.
- **Performance:** final build `/` 218kB/382kB; auth assets 501,416/513,576 B; app 241,850 B; no new
  dependency.
- **Regression:** 134/1399 client, 40/40 E2EE final, 43/43 submission final; server typecheck + DB5/DB6;
  Docker restart healthy, v16 Users 11→11, legacy volume hash unchanged.
- **Migration:** owner-approved six-file test-only correction applied to the actual tests. Actual
  repository results: **56/56 targeted**, **67/67 full**; fresh v16, v13->v16, repeat no-op, mismatch
  rejection, integrity/FK verified. Historical manifest, migration SQL, ledger and enforcement unchanged.
  See `docs/phase-i1-migration-baseline-review.md`.
- **Owner decisions:** preserve the current Afterlife UI/UX and artwork; keep vertical/adaptive navigation,
  native cursors, AfterlifeTooltip, compact enrollment disclosure, attachment reason title and mobile More
  Sign Out; no further UI redesign.
- **Evidence:** 48 screenshots + `manifest.json` in `client/tmp/phase-i1-final-shots/`; full reports under
  `docs/phase-i1-*.md` and `docs/phase-j-readiness-handoff.md`.

**Phase I and I.1 are CLOSED (2026-11-27) on owner authorization.** Phase J implementation has not
started; production deployment is not authorized.
