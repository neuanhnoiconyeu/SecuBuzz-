# Phase I.1 — Responsive Evidence

Source: `client/tmp/phase-i1-responsive.json` — **20/20 viewport/theme runs passed**. Each run created a
fresh context with the real synthetic account, loaded the long-display-name DM, measured the list and
active chat, opened More at mobile widths, and asserted width/reachability. Dark and light themes were
tested at every viewport.

## Pane-width and reachability matrix

| Viewport | Theme | Active pane | Pane ratio | Overflow | Composer bottom | Nav top | More in view |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 320×568 | dark/light | chat | **1.000** | no | 513 | 513 | yes |
| 360×800 | dark/light | chat | **1.000** | no | 745 | 745 | yes |
| 390×844 | dark/light | chat | **1.000** | no | 789 | 789 | yes |
| 430×932 | dark/light | chat | **1.000** | no | 877 | 877 | yes |
| 768×1024 | dark/light | chat (list/chat toggle) | **1.000** | no | 1008 | vertical rail | n/a |
| 820×1180 | dark/light | chat (list/chat toggle) | **1.000** | no | 1163 | vertical rail | n/a |
| 1024×768 | dark/light | chat + sidebar | 0.655 | no | 747 | vertical rail | n/a |
| 1280×720 | dark/light | chat + sidebar | 0.729 | no | 694 | vertical rail | n/a |
| 1440×900 | dark/light | chat + sidebar | 0.761 | no | 871 | vertical rail | n/a |
| 1920×1080 | dark/light | chat + sidebar | 0.795 | no | 1051 | vertical rail | n/a |

At ≤900px the active primary pane width ratio is **1.0** (list full width or chat full width); the
inactive pane has `display:none` and consumes no layout width. At ≥1024px the intentional sidebar + chat
layout keeps the chat at 65.5–79.5% of the content region.

## 320×568 correction

Before the short-viewport fix the composer was at y=618–823 while the navigation began at 513; it was
outside the visible content row. After the fix:

- content: 318px wide × 474px high (x=1, y=39)
- composer: sticky at the bottom, bottom = 513 = nav top
- More menu: left 8, right 312, top 249, bottom 502, fully in the 320×568 viewport
- no horizontal overflow; both themes pass

## Modal/dialog and navigation notes

- The profile dialog is scrollable within `90dvh`; settings sections are reachable at narrow heights.
- The mobile More menu is fixed above the bottom bar with viewport-collision-safe insets; it does not
  scroll the document horizontally.
- The bottom bar has visible labels and 44px-minimum touch targets; it occupies its own grid row so the
  composer is not covered.
- At 768/820 the secure workspace uses the existing list/chat state with a visible Back button; drafts,
  selection and scroll state are owned by the existing components and were not changed.

## Screenshot coverage (selected)

- Mobile list/chat dark/light, More dark/light, long-content list/chat, settings.
- Tablet chat/list 768×1024 and 820×1180, landscape 1024×768.
- Desktop empty/populated/active dark/light, tooltips, nav hover, profile/settings.
- Encrypted desktop/mobile redacted evidence.
- 320/360/430/1280/1920 were measured live (matrix above); the final screenshot set covers 360/390/768/
  820/1024/1280/1440/1920 auth and 390/768/820/1024/1440 app states.

## Limitation

Browser zoom was simulated through narrow viewport reflow (320/360 widths, 200%/400% equivalents of a
1440 window) rather than an instrumented OS zoom session. No physical-device or virtual-keyboard testing
was performed. Final visual acceptance remains with the owner.
