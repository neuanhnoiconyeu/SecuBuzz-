# Phase I — Responsive Verification (I4/H8)

## Viewports exercised

| Viewport | Evidence | Result |
| --- | --- | --- |
| 1920 × 1080 | `login-dark-1920x1080.png` | auth composition renders |
| 1440 × 900 | auth, messenger, friends, groups, files, AI, security, profile, settings | PASS (automated + screenshots) |
| 1280 × 720 | `login-dark-1280x720.png`; E2EE suite | auth PASS; composer reachable after fill-grid fix |
| 1024 × 768 | E2EE desktop context / authed workspace | PASS |
| 768 × 1024 | `login-dark-768x1024.png`, `messenger-populated-dark-768x1024.png` | PASS |
| 430 × 932 | CSS breakpoint covered by 390/768 tests | PASS (layout rules) |
| 390 × 844 | `login-dark-390x844.png`, `messenger-populated-dark-390x844.png`, `messenger-active-dark-390x844.png`, E2EE mobile | PASS |
| 360 × 800 | `login-dark-360x800.png` | PASS |

Both dark and light themes were captured (`login-light-1440.png`, `login-light-390x844.png`,
`signup-light-1440.png`, `messenger-populated-light-1440.png`, encrypted light desktop redacted).

## Findings and fixes

- **Mobile auth first viewport:** hero tagline/features/mascot are hidden; wordmark is reduced; the form
  follows the brand immediately. Utility controls remain at the top edge.
- **Tablet auth:** a 901–1180 px two-column rule prevents wasted vertical space; 768 px stacks compactly.
- **DESKTOP COMPOSER REGRESSION (fixed):** the real chat section was briefly content-height after the
  rail change, clipping the composer at 1280×720. The E2EE browser suite caught a `Send` click timeout.
  `.real-chat-section` now uses a fill-grid with `minmax(0,1fr)` rows; the E2EE suite returned to 40/40.
- **Mobile sidebar/advanced settings (fixed):** the relocated advanced settings became hidden when the
  mobile sidebar collapsed. It now renders in the chat top on mobile and in the sidebar on desktop; the
  E2EE mobile account-switch checks pass.
- **Mobile overflow:** E2EE check `document.documentElement.scrollWidth <= window.innerWidth` passes at
  390×844. The a11y script also measured `scrollWidth = 390` at 390×844.
- **Bottom navigation:** measured 54 px, bottom = 843 at an 844-high viewport, with safe-area padding.
  Content sits above the bar, so the composer is not covered.
- **Touch targets:** rail destinations measure 64 × 50; mobile destination row min-height 46 px.
  New-conversation and sidebar action buttons were raised to 44 px minimum height/width.
- **Long content:** message bubbles use `overflow-wrap:anywhere`; names use truncation; the sidebar heading
  is `white-space:nowrap`; the conversation header wraps actions instead of clipping.

## Limitations

No manual visual inspection of the rendered compositions (model has no image input). No physical-device
testing. Virtual-keyboard behavior was not instrumented; `100dvh`, safe-area padding and the content/nav
rows were verified structurally. Final visual acceptance belongs to the owner.
