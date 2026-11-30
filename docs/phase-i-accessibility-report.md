# Phase I — Accessibility Report (I10)

Status: **PARTIAL** — automated interaction/contrast checks pass; no full WCAG 2.2 AA audit, axe run or
manual screen-reader review was possible.

Evidence: `client/tmp/phase-i-a11y.json`, `client/tmp/phase-i-final-shots/`, E2EE browser suite.

## Automated results (Compose stack, Chrome headless)

### Text/background contrast (computed tokens)

| Pair | Dark | Light | Threshold |
| --- | --- | --- | --- |
| primary text / surface | 15.98:1 | 14.10:1 | 4.5 |
| muted text / surface | 9.96:1 | 7.12:1 | 4.5 |
| primary text / chat | 13.89:1 | 12.62:1 | 4.5 |
| on-brand / brand | 4.64:1 | 6.80:1 | 4.5 |
| white / auth button mid-stop | 8.38:1 | 8.38:1 | 4.5 |
| white / auth button dark-stop | 11.01:1 | 11.01:1 | 4.5 |

The auth primary button uses a dark violet gradient; both tested stops exceed AA for normal text. The
auth hero is additionally backed by a light/dark scrim, but text over the landscape was not pixel-sampled.

### Keyboard and focus

Login focus order observed:

```text
SecuBuzz home → Appearance summary → Username/email → Password →
Show password → Forgot-password link → Sign In button
```

- Every login control has one accessible label; submit is a single `form` with `aria-busy`.
- Native dialog: `open` verified, close button focused (`Close profile`), Escape closes, and focus returned
  to the rail profile opener (`focusReturned: true`, identity comparison).
- Navigation uses native buttons/links with names `Chats`, `Friends`, `Groups`, `Files`, `AI Hub`,
  `Security`; selected state exposes `aria-current="page"`.
- The profile button retains its descriptive name (`Open profile for …; … preference`) and `aria-haspopup`.

### Responsive reflow / touch

- 390 × 844: `scrollWidth = 390`; no horizontal overflow.
- Bottom navigation: top 789, bottom 843 at 844 viewport height (54 px including safe-area padding).
- Desktop rail: 76 px wide; destinations 64 × 50 px.
- Final `smallTargets` list: **empty** after raising New conversation and sidebar action controls to a
  44 px minimum.
- The composer sits above the mobile navigation row; the E2EE suite sends and scrolls at mobile widths.

### Reduced motion

With `prefers-reduced-motion: reduce`:

```json
{ "mascotAnimation": "none", "ribbonAnimation": "none" }
```

The global reduced-motion stylesheet removes animations/transitions; Motion `Reveal` uses zero duration.
Decorative assets are CSS backgrounds / `aria-hidden` and cannot take pointer or keyboard focus.

### Semantics / status

- `role="status"` and `role="alert"` are used for connection, enrollment, validation and logout errors.
- Tabs (Friends, File Center) retain role/tab semantics; radios use native groups with legends.
- Decorative artwork is not in the accessibility tree (`aria-hidden`).
- `lang="en"` is present.

## Findings that required fixes

1. **Mobile sidebar actions below 44 px** — raised to a 44 px minimum; final audit has no undersized
   visible targets.
2. **Advanced settings hidden with the mobile sidebar** — now rendered in the chat top on mobile and in the
   sidebar on desktop; keyboard reachability preserved.
3. **Real composer clipped at 1280×720** — fixed with a fill-grid; E2EE suite returned to 40/40.
4. **Global missing cursor asset** — removed during Docker recovery; no 404s.

## Limitations / owner review

- No axe-core/Lighthouse integration in this environment; no automated WCAG conformance claim.
- Text over photographic landscapes and gradient chrome must be visually reviewed by the owner.
- No manual screen-reader (NVDA/VoiceOver) or zoom-to-400% session was performed; responsive reflow was
  checked at the listed viewport widths and with browser zoom not instrumented.
- `on-brand / brand` at 4.64:1 passes AA normal text but not AAA; acceptable for the interface.
- Final visual acceptance remains with the owner.
