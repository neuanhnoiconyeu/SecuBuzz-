# Phase I — Design System Refinement (I1)

## Direction

**SecuBuzz: Afterlife — Where secrets never die.**
Retro Gothic × Pixel Art × Liquid Chrome × Y2K, with modern messenger usability. No new theme was
introduced; the Phase H identity, wordmark, ghost mascot and approved backgrounds are preserved.

## Semantic palette

Dark (Afterlife) tokens remain the app foundation and were reinforced in `styles/afterlife-v3.css`.
Light (Daybreak) tokens were replaced with a differentiated lavender system.

| Role | Dark (representative) | Light (Daybreak) |
| --- | --- | --- |
| Canvas | `#100e17` / obsidian family | `#f2eff7` |
| Primary surface | `#1d1927` | `#fbf8fd` |
| Elevated surface | `#2d243b` | `#ffffff` |
| Muted surface | `#15131c` | `#ede6f4` |
| Border | `#332a42` | `#d6c9e3` |
| Primary text | `#f5f2fa` | `#30213f` |
| Secondary text | `#b6b0c3` | `#5e4e70` |
| Accent | `#8b5cf6` / `#8254cf` | `#7043ac` |
| Focus | `#c5a1f3` | `#6a3aa5` |
| Incoming bubble | `#1d1926` | `#ffffff` |
| Outgoing bubble | `#57338c` gradient | `#6a3aa5` gradient |
| Error / success | `#f27b85` / `#51c58a` | `#a52235` / `#187449` |

Existing `--color-*` tokens were overridden for Daybreak surfaces rather than introducing a second
parallel token system. Components continue to consume the same semantic names.

## Typography

- **Bungee** (`--font-bungee`, Afterlife pixel display): wordmark, page titles, section headings,
  `Messages`, product identity.
- **Space Grotesk** (`--font-space-grotesk`): body copy, message content, form inputs, descriptions.
- **Monospace** (`--al3-font-mono`): metadata, security facts, navigation labels, compact status,
  technical settings. No decorative display face is used for long paragraphs, usernames, message bodies
  or inputs.

## Components standardized

- Chrome-framed windows/title bars, glass panels, pixel badges.
- Vertical navigation rail (desktop), mobile bottom navigation, profile/account footer.
- Buttons, icon buttons, inputs/search, cards, tabs, dialog, dropdown, toasts, states.
- Empty/loading/error/offline panels; reduced-motion and focus-visible styles.
- Thin, tokenized scrollbars across chat, sidebar and dialogs.

## Decorative density

Authentication no longer renders wings, thorns, orbit or butterfly. The halo is hidden on auth and app;
the app ribbon/halo are hidden from layout. The ghost mascot is the deliberate accent. Login chrome is
limited to a bottom-edge ribbon and the landscape; wordmark, copy and controls remain foreground.

## Key files

- `client/src/styles/afterlife-v3.css` — Phase I token/light/rail/auth/settings/mobile overrides.
- `client/src/components/afterlife/AfterlifeUI.tsx` — scene/ornaments/primitives.
- `client/src/components/afterlife/AfterlifeMotion.tsx` — Motion boundary.
- `client/src/styles/globals.css` — shared controls retained; no new conflicting global theme.

## Verified contrast pairs (computed tokens)

| Pair | Dark | Light |
| --- | --- | --- |
| primary text / surface | 15.98:1 | 14.1:1 |
| muted text / surface | 9.96:1 | 7.12:1 |
| primary text / chat | 13.89:1 | 12.62:1 |
| on-brand / brand | 4.64:1 | 6.8:1 |
| white / auth button mid-stop | 8.38:1 | 8.38:1 |
| white / auth button dark-stop | 11.01:1 | 11.01:1 |

These are token-level checks; text over photographic landscapes was additionally backed by a scrim but
was not pixel-sampled. Visual acceptance remains with the owner.
