# Phase I — Baseline Audit (I0)

Date: 2026-11-27
Repository: `<LOCAL_PATH>`
Branch / HEAD: `feat/submission-mvp` / `0071b58` (unchanged)
Docker Compose project: `secubuzz-`
Legacy volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>` (preserved, not mounted)
Current volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`

## 1. Working tree and environment

The worktree already contained the Phase A–H and Docker-recovery changes before Phase I. Nothing was
staged, committed, reverted or pruned. The Docker recovery report (`docs/docker-startup-recovery-report.md`)
is the authority for the v16 volume split.

At entry:

- `docker compose ps`: backend **healthy**, frontend **healthy**.
- `http://localhost:3001/login`: 200.
- Current DB: 16 migrations; integrity `ok`; foreign keys 0.
- Feature switches: `GROUPS_API_ENABLED`, `GROUP_MESSAGING_ENABLED`, `ATTACHMENTS_API_ENABLED` all **off**.
- The legacy volume still has `0008-groups.sql`, 8 migrations and the original synthetic rows; it remains
  untouched.

## 2. Current component architecture (entry)

| Layer | Entry points / components |
| --- | --- |
| App shell | `client/src/app/page.tsx`, `client/src/auth/AuthenticatedWorkspace.tsx` |
| Demo messenger | `components/messenger/MessengerApp.tsx` + `YahooChatWindow`, MessageList, MessageComposer |
| Real messenger | `components/messenger/RealMessengerWorkspace.tsx` + `SecureConversationPanel` |
| Navigation | `components/messenger/MainNavigation.tsx` (horizontal tabs at entry) |
| Authentication | `components/auth/AuthShell.tsx`, `AuthForm.tsx`, `components/afterlife/AuthExperience.tsx` |
| Friends | `components/friends/FriendsPage.tsx` + `styles/friends.css` |
| Groups | `components/groups/GroupsPage.tsx`, `GroupChat.tsx` + CSS modules |
| Files | `components/files/FileManagementCenter.tsx` + CSS module |
| AI | `components/ai/AIHub.tsx`, `AIChatHistory.tsx` + `styles/ai.css` |
| Profile/settings | `components/profile/ProfileDialog.tsx`, `AppearanceSelector.tsx` |
| Calls/voice | `components/calls/*`, `components/voice/*` + `styles/voice-rooms.css`, `direct-calls.css` |
| Design system | `styles/themes.css`, `styles/afterlife.css`, `styles/afterlife-auth.css`, `styles/afterlife-v3.css`, `app/globals.css` |

## 3. User-facing screens and paths

- `/login`, `/signup`, `/forgot-password`, `/reset-password` (auth shell)
- `/` — authenticated shell; sections: Chats, Friends, Groups, Files, AI Hub, Security
- Profile & settings dialog, appearance controls, security details, device enrollment, call preview,
  voice rooms, and the AI draft-review dialog.

## 4. Theme and styling audit

- Semantic tokens lived in `styles/themes.css`; dark and light were both lavender-based.
- Afterlife overrides were layered across `afterlife.css`, `afterlife-v3.css`, and `globals.css`.
- At entry the messenger used a horizontal navigation row (19.5 rem sidebar + chat), with a 1.8 rem
  title bar. The MESSAGES heading inherited a display font size that could wrap in the narrow sidebar.
- Decorative chrome was loaded through CSS backgrounds; several ornaments were denser than the final
  direction. Authentication used a nested panel-chrome bar inside the form frame.
- Profile/settings was one long dialog with a header gradient and native scrollbar; appearance cards
  were present but visually flat.

## 5. Reusable components and duplication

Reusable: `components/ui` (Button, Dialog, TextInput, Dropdown, Badge, Avatar), Afterlife UI/ornaments,
ProfileAvatar, AppearanceSelector, ConversationSidebar, MessageList/Composer, and the CSS-module
surfaces. Duplication existed in account identity (real footer + rail/header), security copy, and
repeated wordmark/brand treatments (title bar, rail, empty states).

## 6. Accessibility entry state

- Native `<dialog>` focus trap/restore, `aria-labelledby`, form labels and `role=alert` feedback existed.
- Navigation had accessible names; profile access had a descriptive `aria-label`.
- A global custom cursor referenced a missing `/cursors/pixel-hand.png` (removed during Docker recovery).
- No formal axe/Lighthouse run existed; prior evidence was interaction- and test-based.

## 7. Assets at entry

Approved originals (unchanged through Phase I):

| Asset | Dimensions | Bytes |
| --- | --- | --- |
| `night-landscape.png` | 1672 × 941 | 1,477,314 |
| `daylight-landscape.png` | 1672 × 941 | 1,569,629 |
| `afterlife-wordmark.png` | 2172 × 724 | 2,479,882 |
| `ghost-mascot.png` | 1312 × 1199 | 935,826 |
| `chrome-ribbon.png` | 2172 × 724 | 1,591,551 |
| `chrome-halo.png` | 1947 × 808 | 1,151,368 |

References `design/afterlife/login-reference.png` and `messenger-reference.png` are 1672 × 941; this
model cannot view images, so only dimensions/size were verified.

## 8. Build and tests at entry

- Production build: `/login` 168 kB, `/` 381 kB First Load JS; shared 87.5 kB.
- Client Jest: 134 suites / 1399 tests passing.
- Browser E2EE: 40/40 previously passing; submission MVP: 43/43 previously passing.
- DATA migration suite: 53 passing / 3 failing — pre-existing fixture/manifest drift involving the
  untracked 0014–0016 migrations; investigated in `docs/phase-i-regression-report.md`.

## 9. Baseline screenshots

The owner-reviewed Phase H baseline remains at `client/tmp/phaseH-final-shots/` (25 images). This run
did not destructively replace that historical folder. Final Phase I evidence is in
`client/tmp/phase-i-final-shots/` (38 images) with a manifest.

## 10. Audit conclusions

Priority targets matched the owner feedback: vertical navigation, sidebar hierarchy/wrapping, compact
branding, authentication chrome/contrast, responsive authentication, surface differentiation, profile
settings hierarchy, appropriate placement of technical controls, and intentional asset delivery. No
framework upgrade, security-policy change, migration edit, gate change or volume reset was authorized.
