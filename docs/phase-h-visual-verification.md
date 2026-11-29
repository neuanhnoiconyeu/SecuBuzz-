# Phase H — Visual Verification (Afterlife V3)

## Healthy isolated configuration

The screenshot harness (`client/tmp/phaseH3-shots.cjs`) started:

- an isolated DATA backend on a free loopback port with a disposable SQLite database;
- a Next dev frontend with the real API proxy (`NEXT_PUBLIC_AUTH_MODE=api`,
  `NEXT_PUBLIC_AUTH_API_READY=true`, `AUTH_BACKEND_URL`), isolated `CLIENT_TEST_DIST_DIR`;
- Chrome headless through Playwright.

Results from `client/tmp/phaseH-final-shots/report.json`:

- `POST /api/auth/register` → **201**
- `POST /api/auth/login` → **200**
- Seeded populated state through the real API: friendship **200**, pending incoming request **201**,
  group **201**, direct conversation **201**, profile patch **200**
- API read-back: `friendsList: ["Mira Vale"]`, `requestList: ["incoming:Jules Park"]`

## Screenshots

Directory: `client/tmp/phaseH-final-shots/` (1440 × 900 unless named otherwise).

| File | Bytes |
| --- | --- |
| `login-dark-1440.png` | 1,525,585 |
| `login-dark-1920x1080.png` | 2,364,357 |
| `login-dark-1280x720.png` | 1,096,878 |
| `login-dark-768x1024.png` | 858,042 |
| `login-dark-390x844.png` | 281,614 |
| `login-dark-360x800.png` | 253,246 |
| `signup-dark-1440.png` | 1,460,961 |
| `forgot-dark-1440.png` | 1,564,318 |
| `reset-dark-1440.png` | 1,532,577 |
| `login-light-1440.png` | 1,811,915 |
| `signup-light-1440.png` | 1,725,964 |
| `login-light-390x844.png` | 359,541 |
| `login-reduced-motion-1440.png` | 1,525,633 |
| `messenger-populated-dark-1440.png` | 376,040 |
| `messenger-populated-dark-390x844.png` | 95,756 |
| `messenger-populated-light-1440.png` | 543,994 |
| `conversation-device-dark-1440.png` | 497,915 |
| `friends-populated-dark-1440.png` | 303,856 |
| `friends-requests-dark-1440.png` | 304,180 |
| `groups-populated-dark-1440.png` | 427,459 |
| `files-dark-1440.png` | 287,935 |
| `security-dark-1440.png` | 310,808 |
| `ai-unavailable-dark-1440.png` | 308,160 |
| `profile-dark-1440.png` | 220,332 |
| `settings-dark-1440.png` | 217,872 |

## DOM/state assertions recorded by the harness

| Screen | Assertion | Result |
| --- | --- | --- |
| Messenger (seeded DM) | “Mira Vale” visible | PASS |
| Conversation / device state | “Mira Vale” visible | PASS |
| Friends — All Friends | “Mira Vale” visible (1 friend) | PASS |
| Groups | “Midnight Circle” visible | PASS |
| Friends — Pending Requests | “Jules Park” visible | PASS |
| Profile | “Listening to the chrome choir.” visible | PASS |
| Settings (edit) | “Profile settings” visible | PASS |

The Friends section text was additionally read back from the live DOM and contained
`Your friends / 1 friend / Mira Vale / @… / FRIENDS`.

## Console and failed requests (not suppressed)

The final harness recorded **32** error entries, all expected unauthenticated `/api/auth/me` probes on
auth pages:

- 13 console messages: `401 (Unauthorized)`
- 13 response entries: `GET /api/auth/me` → 401
- 6 request-failure entries for the same probe

There were **no 404s and no page runtime errors** in the final run. The previous run’s 115 404s were all
the missing `/cursors/pixel-hand.png`; that broken global cursor reference was removed.

## Automated checks

- `npx tsc --noEmit` → PASS
- `npm run lint` → PASS (0 warnings/errors)
- `npm run build` → PASS
- `npm run test:ci` → **134 suites / 1399 tests pass**
- `npm run test:e2ee:browser` → **40/40 browser checks pass** against isolated DATA, including:
  - real auth, device enrollment, HPKE/epoch, bidirectional decrypt, revocation;
  - **mobile layout has no horizontal overflow**;
  - light and dark appearance preserved;
  - Bungee and Space Grotesk active;
  - no plaintext in captured network requests;
  - no browser runtime exceptions.
- `node scripts/verify-submission-mvp.cjs` → **43/43 browser checks pass**, including:
  - friend request/accept and direct conversation through the redesigned UI;
  - realtime message delivery/decryption and encrypted attachments;
  - File Center download/navigation and outsider denial;
  - group creation, invitation, member accept, encrypted group messaging, rename and leave;
  - restart persistence and no plaintext/browser runtime leaks.

Evidence: `client/tmp/client-e2ee-30e05f94/artifacts/browser-evidence.json`,
`client/tmp/submission-mvp-a9072591/artifacts/submission-mvp-evidence.json`,
`client/tmp/phaseH-final-browser-e2ee.log`, `client/tmp/phaseH-final-browser-submission.log`.

## Limitation — visual acceptance is external

This model **cannot view images**. Screenshot dimensions and non-trivial file sizes, live DOM text
assertions and browser checks are evidence that the screens rendered, but composition, chrome quality,
atmosphere and contrast were **not** visually inspected here. Final pixel-level acceptance belongs to the
project owner. No visual-fidelity claim is made.
