# Phase I.1 — Hotfix Report

## 1. Mobile messenger layout collapse (P0)

**Symptom:** at 390×844 the active chat was a ~76px column at the left; most of the viewport was unused.

**Exact cause (measured):** the real workspace had class `messenger-app--rail real-messenger`. The
desktop rule `.messenger-app--rail.real-messenger { grid-template-columns: 4.75rem minmax(0,1fr) }`
(specificity 0,2) beat the mobile `.messenger-app--rail { grid-template-columns: 1fr }` (0,1). At 390px
the computed app columns were `76px 312px`; the content was placed in the 76px column, leaving 312px
unused. `document.scrollWidth` was 390, so the old overflow check did not catch it.

**Before → after (390×844):**

| Measurement | Before | After |
| --- | --- | --- |
| App grid columns | `76px 312px` | `388px` |
| Content region | 76px | 388px |
| Active chat column | 76px | 388px |
| Sidebar (list state) | 76px | 388px |
| Pane width ratio | 0.195 | **1.000** |
| Composer bottom / nav top | 1160 / 789 | **789 / 789** |

**Fix:** the `(max-width:680px)` rule now targets `.messenger-app--rail, .messenger-app--rail.real-messenger`
with one column and `2.4rem minmax(0,1fr) auto` rows. Demo sidebar/main grid placement is scoped to direct
children so the real workspace keeps its own module grid. All mobile panes occupy the intended width.

## 2. Cursor system

**Cause:** NES.css defines a 32px pixel-hand data URL on `html` and a second pixel-hand data URL on
`a, button` plus `.nes-pointer`/radio/checkbox spans. The ghost link inherited the `html` cursor; the
rail buttons used the `a, button` cursor. The two images/hotspots render at visibly different sizes.

**Fix:** a native semantic cursor layer loaded after NES.css:
`html/body default`, `a[href]`/`button:not(:disabled)`/`summary`/labels/roles `pointer`,
`input/textarea/contenteditable` `text`, disabled `not-allowed`, busy buttons `progress`, image preview
`zoom-in`. Computed values: brand, rail mascot, Chats, profile, sign-out, New conversation and
conversation rows are all `pointer` in dark and light. Chats `title` is `null`. No `/cursors/` asset is
referenced; no cursor request or 404 occurred.

## 3. Tooltips

**Cause:** native `title` attributes on the ghost brand, every rail destination, profile, sign-out and New
conversation. The ghost and Chats showed browser-native tooltips.

**Fix:** `client/src/components/afterlife/AfterlifeTooltip.tsx` — one portalled, fixed-position tooltip:
320ms hover/keyboard-focus delay, Escape close, scroll/resize close, viewport clamping, `role="tooltip"`,
`aria-describedby` only while open, `pointer-events:none`, theme-aware compact monospace styling. Native
titles were removed from the rail/account/New-conversation and the conversation name/type; tooltips were
added to icon-only composer controls (voice, emoji), message React/Reply/More and the conversation name.
Visible-labelled nav destinations do not get redundant tooltips. The attachment button keeps its
`title={attachmentUnavailableReason ?? ATTACHMENT_HINT}` because that hint is an independent required
contract (covered by `YahooChatWindow.attachments.test`). Full timestamp/filename titles remain as
full-text affordances.

**More menu:** 320ms tooltip-style focus behaviour is not needed because menu items have visible labels;
the menu focuses its first item, supports arrow/Home/End navigation, Escape closes and returns focus to
More. Keyboard tooltip check: Tab → brand → tooltip “SecuBuzz Afterlife home”; Escape → closed.

## 4. Mobile navigation

Bottom bar now has **Chats, Friends, Files, More** with visible labels. More contains Groups, AI Hub,
Security, Account & settings and Sign Out (remote). The footer profile/sign-out controls are hidden only
on mobile; all destinations and capabilities remain. Measured bottom bar: 54px, full content width,
bottom 843 at an 844px viewport, composer bottom = nav top. Active secondary destinations mark More with
`aria-current="page"`.

## 5. Tablet adaptation

`SecureConversationPanel` narrow threshold and module media query changed from 680 to **900px**. At
768×1024 and 820×1180 the secure workspace is a one-column list/chat with a Back button; measured chat
pane ratio **1.0** and sidebar does not reserve space. At 1024×768 the existing three-column layout
returns (sidebar 312px, chat 593px, ratio 0.655). The 76px vertical rail remains at tablet widths.

## 6. Desktop/selected-row polish

- Active conversation text no longer uses `--color-brand-pressed` on the purple gradient; explicit
  dark/light high-contrast selected colors are set for name, preview and timestamp.
- Sidebar action/footer spacing reduced; secondary actions retain all functionality.
- Rail destinations measured 64×50; icons 19px; ghost 34px; profile/sign-out unchanged in position.
- Long display names (38 characters, within the 40-character server limit) captured in list/chat and
  mobile/desktop; ellipsis/overflow-wrap preserve actions.
- The device-enrollment explanation is now an accessible `<details>` disclosure; the action is compact
  “Enroll this browser” with the older-history warning retained in the disclosure.

## 7. Cross-page copy/consistency

- Groups no longer exposes “approved group-management gate” wording. Disabled: “Group management is
  currently unavailable”. Header uses runtime `groupMessaging` to say available vs currently unavailable.
- Demo Security eyebrow changed from “LOCAL CLIENT STATUS” to “THIS BROWSER”.
- Friends already used runtime-aware messaging/presence copy from Phase I.
- AI/File/Security/Calls continue to describe only supported states; no gates or providers activated.

## 8. Files changed

`client/src/styles/afterlife-v3.css`,
`client/src/components/afterlife/AfterlifeTooltip.tsx` (new),
`client/src/components/messenger/MainNavigation.tsx`,
`ConversationSidebar.tsx`, `SecureConversationPanel.tsx`,
`SecureConversationPanel.module.css`, `MessageComposer.tsx`, `MessageList.tsx`, `EmojiPicker.tsx`,
`MessengerApp.tsx`, `client/src/components/groups/GroupsPage.tsx`,
`client/scripts/verify-client-e2ee.cjs`, `client/scripts/verify-client-realtime.cjs`,
plus the Phase I.1 docs and temporary evidence scripts. No migration SQL, ledger, server security,
authentication policy, feature gate, Compose volume or approved PNG artwork was changed.
