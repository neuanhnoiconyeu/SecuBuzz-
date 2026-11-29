# Phase I.1 — Final Accessibility Audit

Status: **PARTIAL** — automated interaction, keyboard, contrast-token and axe checks pass; no manual
screen-reader or instrumented browser-zoom session was possible.

Evidence: `client/tmp/phase-i1-axe.json`, `client/tmp/phase-i1-a11y.json`,
`client/tmp/phase-i1-keyboard.json`, `client/tmp/phase-i1-responsive.json`.

## axe-core 4.10.2 (temporary tool install outside the repo)

Six scans: login dark/light, app dark, app with tooltip open, app mobile with More menu open, app light.
**Violations: 0 in every scan.**

Remaining axe **incomplete** items are exclusively `color-contrast` where axe cannot determine the
background because it is a gradient, pseudo-element or the landscape image. These are not counted as
violations; token/pixel contrast was checked separately. The earlier critical `aria-valid-attr-value`
incomplete on the closed More button was removed by dropping the stale `aria-controls` reference.

## Contrast (computed tokens)

| Pair | Dark | Light |
| --- | --- | --- |
| primary text / surface | 15.98:1 | 14.10:1 |
| muted text / surface | 9.96:1 | 7.12:1 |
| primary text / chat | 13.89:1 | 12.62:1 |
| on-brand / brand | 4.64:1 | 6.80:1 |
| white / auth button mid-stop | 8.38:1 | 8.38:1 |
| white / auth button dark-stop | 11.01:1 | 11.01:1 |

Selected conversation text was changed from purple-on-purple to explicit theme-aware colors
(dark `#f8f5ff` name / `#e5ddf2` preview on the dark violet gradient; light `#30213f` / `#5e4e70` on the
light lavender gradient). axe reports the gradient as incomplete; the literal color pairs are high
contrast.

## Keyboard / focus

- Login order: SecuBuzz home → Appearance summary → identifier → password → show/hide → forgot link →
  Sign In; every control is reachable.
- Tooltip: Tab to the brand opened “SecuBuzz Afterlife home”; Escape closed it.
- More menu: opens to its first item, Arrow/Home/End navigation, Escape closes and returns focus to More.
- Profile dialog: opens with focus on Close profile; Escape closes; focus returned to the opener.
- Main navigation exposes `Main navigation`, selected `aria-current="page"`, and named destinations.
- Decorative artwork is `aria-hidden`/CSS background and cannot take focus.
- Status/error messages use `role=status`/`role=alert`; security states include text, not color alone.

## Touch / reflow

- Final `smallTargets` audit: **empty** at 390×844 (44px minimum).
- 20/20 dark/light viewport runs pass at 320, 360, 390, 430, 768, 820, 1024, 1280, 1440 and 1920.
- 320×568: active pane ratio 1.0, no horizontal overflow, composer bottom = nav top (513), More menu fully
  in viewport.
- 768/820: one-column list/chat ratio 1.0; 1024/1280/1440/1920: intentional sidebar + chat with the chat
  pane 65.5–79.5% of the content region.
- Browser zoom was simulated through equivalent narrow viewport reflow (320/360 widths) rather than an
  instrumented OS zoom; 200%/400% equivalents were covered by the 720/360/320 width checks.

## Reduced motion

`prefers-reduced-motion: reduce` yields `animationName: none` for the auth mascot and scene ribbon; the
global stylesheet removes transitions/animations and Motion `Reveal` uses zero duration.

## Remaining limitations

- No manual NVDA/VoiceOver or zoom-to-400% session was performed; no full WCAG 2.2 AA conformance claim.
- axe color-contrast remains incomplete over the landscape/gradient surfaces; owner visual review is
  required for those combinations.
- The `on-brand / brand` pair at 4.64:1 passes AA normal text but not AAA.
