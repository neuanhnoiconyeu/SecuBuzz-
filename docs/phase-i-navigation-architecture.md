# Phase I — Navigation Architecture (I3/I4)

## Desktop

Measured rail: **76 px** wide, full content height below a **2.2 rem** compact title bar.

```text
┌───────────────────────────────────────────────────────────────┐
│ Afterlife  SecuBuzz                         status / alert   │
├──────┬──────────────────┬─────────────────────────────────────┤
│ rail │ conversation     │ primary workspace                   │
│      │ sidebar          │                                     │
│ ghost│ Messages / search│ conversation header + timeline      │
│ Chats│ New conversation │ composer                            │
│ ...  │ list / states    │                                     │
│ prof │                  │                                     │
│ out  │                  │                                     │
└──────┴──────────────────┴─────────────────────────────────────┘
```

- Grid: `4.75rem 20rem minmax(0,1fr)` (real workspace uses `4.75rem minmax(0,1fr)` with the existing
  two-column secure workspace inside).
- Rail order: ghost brand, Chats, Friends, Groups, Files, AI Hub, Security, then account and Sign Out.
- Selected destination: chrome-edged surface + left indicator + subtle motion.
- Accessible names remain stable (`Main navigation`, `Chats`, `Friends`, `Groups`, `Files`, `AI Hub`,
  `Security`, `Open profile for …`, `Sign Out`).
- The real workspace keeps a server-session sign-out control at the rail bottom; the demo has no remote
  sign-out. The profile dialog remains the full account/settings surface.
- Advanced secure settings render in the sidebar on desktop and in a compact disclosure at the top of
  the chat on mobile, so controls remain reachable after the sidebar collapses.

## Mobile

At ≤680 px the rail becomes a **bottom navigation** row (measured ~54 px including safe-area padding).
The content row sits above it, so the composer is never covered.

- Title bar: compact `Afterlife` identity; sub-label and status hidden at very narrow widths.
- Bottom row: six icon destinations + profile + (remote) sign-out; labels become visually hidden but
  remain accessible text/tooltips.
- Conversation list and selected conversation use the existing `is-mobile-open`/`is-mobile-hidden`
  state; back navigation is in the conversation header.
- Real secure workspace uses its existing `listOpen` behavior: full-width list or full-width chat.
- Advanced settings move to the chat top on mobile; no technical controls are lost.
- Safe-area bottom padding and dynamic viewport height are used; no fixed overlay covers the composer.

## Tablet

- 768 × 1024 retains the rail + sidebar + workspace; sidebars remain usable.
- 901–1180 px auth retains the two-column composition; ≤900 px stacks with a compact hero.
- The real chat section is a fill-grid (`minmax(0,1fr)` rows) so the composer stays visible at 1280×720
  and smaller desktop heights. This was verified after a regression caught by the E2EE browser suite.

## Account / footer consolidation

The real account footer was removed. A hidden account identity preserves the existing assistive text
contract, the rail profile button is the single visible account entry, and a rail sign-out control remains
for direct access. Logout errors surface in the title bar with `role="alert"`. Duplicate visible account
copy is gone.
