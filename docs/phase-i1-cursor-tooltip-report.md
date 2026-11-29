# Phase I.1 — Cursor and Tooltip Report

## Cursor cascade findings

- `client/src` contains no `/cursors/` reference; the old `/cursors/pixel-hand.png` is not mounted or
  requested (removed during the Docker recovery).
- The inconsistency comes from **NES.css** (`client/node_modules/nes.css/css/nes-core.css`): it defines a
  32px pixel-hand data URL on `html`, a second pixel-hand data URL on `a, button`, and more on
  `.nes-pointer`, `.nes-radio + span`, `.nes-checkbox + span` and selected controls. The two images/hotspots
  render at different visual sizes, so the ghost link (inheriting `html`) and rail buttons (`a/button`)
  looked different.

## Standardized system

A late-loaded native cursor layer in `afterlife-v3.css`:

| State | Cursor |
| --- | --- |
| Page / decorative art | `default` |
| Links, enabled buttons, summary, labels, tabs, menu items | `pointer` |
| Text inputs / textareas / contenteditable | `text` |
| Disabled button/input/select/`aria-disabled` | `not-allowed` |
| Busy button (`aria-busy`) | `progress` |
| Image preview button | `zoom-in` |
| Ghost mascot (brand link) | `pointer` (inherits/overrides link) |

No `!important` global override was added; NES selectors are overridden by later semantic rules. No
custom cursor asset, no cursor DOM follower, no animation.

## Computed verification (Compose, dark and light)

| Element | Computed cursor |
| --- | --- |
| `.messenger-navigation-brand` | `pointer` |
| `.al3-rail-brand` | `pointer` |
| Chats nav button | `pointer` |
| profile button | `pointer` |
| sign-out button | `pointer` |
| New conversation | `pointer` |
| conversation row | `pointer` |
| same values in light | `pointer` |
| Chats `title` attribute | `null` |

Network/console check: no `/cursors/` requests, no 404s, no runtime errors.

## Tooltip implementation

`client/src/components/afterlife/AfterlifeTooltip.tsx`:

- clones one trigger and adds `onPointerEnter/Leave`, `onFocus/Blur`, `onKeyDown`, `ref` merge and
  `aria-describedby` while open;
- portals a `role="tooltip"` to `document.body` with fixed positioning, 8px viewport clamping and
  auto left/top/bottom fallback;
- 320ms opening delay; pointer-leave/blur/Escape/scroll/resize close; touch pointers do not open on hover;
- theme-aware compact monospace panel, subtle border/shadow, `pointer-events:none`, no heavy motion;
- never the only source of essential information (triggers retain aria-label/visible text).

Applied to: ghost brand, profile, sign-out, New conversation, conversation display name, composer voice,
composer emoji, message React/Reply/More. Visible-labelled rail destinations and More items intentionally
have no redundant tooltip.

Native `title` attributes were removed from the rail/account/New-conversation/conversation type/name.
The attachment control retains its title (`attachmentUnavailableReason ?? ATTACHMENT_HINT`) because the
upload-unavailable hint is an independent required contract; timestamps and attachment filenames keep
titles as full-text affordances.

## Keyboard/focus evidence

`client/tmp/phase-i1-keyboard.json`:

```json
{
  "order": [{ "cls": "messenger-navigation-brand", "tag": "A",
              "label": "Yahoo Security Messenger home" }],
  "tooltip": ["SecuBuzz Afterlife home"],
  "closed": true
}
```

Tab focused the brand, the custom tooltip appeared, Escape closed it. The mobile More menu focuses its
first item on open, supports Arrow/Home/End, closes on Escape and returns focus to More
(`phase-i1-browser-check.json`: `closed: true`, `focusReturned: true`). The profile dialog close returns
focus to its opener.

## Limitations

Operating-system/hardware cursors cannot be captured in Playwright screenshots. The evidence is computed
CSS, absence of cursor asset requests and interaction tests. Final visual cursor acceptance belongs to the
owner.
