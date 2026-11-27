# Phase I — Visual Verification (I11.F)

Evidence directory: `client/tmp/phase-i-final-shots/`
Machine-readable manifest: `client/tmp/phase-i-final-shots/manifest.json` (38 entries with viewport, theme,
route, state, source and result).

**Limitation:** this model cannot view images. Screenshots, DOM text assertions and browser checks are
evidence of rendering; they are **not** a claim of visual fidelity. Final visual acceptance belongs to the
owner.

## Screenshot inventory (38)

### Authentication — 13

`login-dark-1440`, `login-dark-1920x1080`, `login-dark-1280x720`, `login-dark-768x1024`,
`login-dark-390x844`, `login-dark-360x800`, `signup-dark-1440`, `forgot-dark-1440`, `reset-dark-1440`,
`login-light-1440`, `signup-light-1440`, `login-light-390x844`, `login-reduced-motion-1440`.

### Messenger / workspace — 8

`messenger-populated-dark-1440`, `messenger-populated-light-1440`,
`messenger-populated-dark-768x1024`, `messenger-populated-dark-390x844`,
`messenger-active-dark-390x844`, `conversation-device-dark-1440`,
`messenger-encrypted-desktop-redacted`, `messenger-encrypted-light-desktop-redacted`.

### Encrypted actual messages (redacted) — 4

`messenger-encrypted-submission-redacted`, `messenger-encrypted-receiver-redacted`,
`messenger-encrypted-mobile-redacted`, `messenger-encrypted-midnight-mobile-redacted`.

Message text is blurred (`filter: blur(5px)`) so synthetic content is not exposed; layout, timestamps,
bubbles, composer and navigation remain visible. These were captured during the real E2EE/submission
browser flows after device enrollment and actual encrypt/decrypt checks.

### Friends / Groups / Files — 8

`friends-populated-dark-1440`, `friends-requests-dark-1440`, `friends-requests-verified-dark-1440`,
`friends-contacts-dark-desktop`, `groups-populated-dark-1440`,
`groups-populated-submission-dark-desktop`, `files-dark-1440`, `files-populated-dark-desktop`.

The pending-request screenshot was re-captured on the authoritative Compose stack: real registration
201/login 200, friend request 201, and “Jules Park” visible in the Incoming panel.

### AI / Security / Profile / Settings — 4

`ai-unavailable-dark-1440`, `security-dark-1440`, `profile-dark-1440`, `settings-dark-1440`.

### Voice Rooms — 1

`voice-rooms-unavailable-dark-1440` — the existing Voice Rooms workspace with LiveKit unavailable. No
live media, participants or connection state is fabricated. Call-preview UI is demo-only and is covered by
the existing call UI tests; no live call screenshot was possible without enabling LiveKit.

## Assertions recorded

| Screen | Assertion | Result |
| --- | --- | --- |
| Seeded Messenger | Mira Vale visible | PASS |
| Conversation / device | Mira Vale visible | PASS |
| Friends — All | Mira Vale visible; API read-back 1 friend | PASS |
| Friends — Pending | Jules Park visible (Compose verified) | PASS |
| Groups | Midnight Circle visible | PASS |
| Profile | status message visible | PASS |
| Settings | “Profile settings” visible | PASS |
| File Center (submission) | authorized file visible; download hash checked | PASS |
| Groups (submission) | 2 members visible | PASS |
| Encrypted chat | E2EE 40/40; submission 43/43 | PASS |
| Mobile active chat | selected conversation renders | PASS |

## Console/network notes

- Compose pending capture: **no console errors**; WebP requests 200.
- Phase I screenshot harness: 401s and aborted `/api/auth/me` probes on unauthenticated/auth-transition
  pages are expected; there were no 404s after the recovery cursor fix.
- The disposable screenshot copy of the submission suite passed 40 checks and produced the five new
  screenshot states, then hit a post-restart `Chats` locator timeout. The supported submission suite was
  re-run separately and passed **43/43**; the copied screenshots are still valid evidence.

## Screenshot timing caveat

The screenshot set was captured before the final display-derivative/compact-loading delivery pass. The
same approved artwork is rendered at the same display sizes; the performance report includes MAE/alpha
evidence. No claim of visual acceptance is made.
