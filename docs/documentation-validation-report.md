# Documentation validation report

Scope: the README redesign of December 2, 2026 and its supporting documents. Documentation and documentation assets only. No application code, Docker configuration, feature flag, database or running service was changed.

The documentation checks ran against the working tree on December 2, 2026, before it was published to main through a pull request.

## Deliverables

| File | Status |
| --- | --- |
| `README.md` | Rewritten |
| `docs/docker-command-reference.md` | New |
| `docs/environment-reference.md` | New |
| `docs/client-engineering-notes.md` | New. Holds the previous README's client design-system and phase notes, with links re-based for `docs/` |
| `docs/assets/readme/` | New: 2 hero banners, 2 dividers, 10 badges, `build_svgs.py`, `ASSETS.md`, 11 screenshots (about 0.9 MB in total) |
| `docs/documentation-validation-report.md` | This file |

## Feature inventory

Classification used while auditing (sources: K8 feature matrix, K8.4 acceptance report, parity matrix, activation matrix, known limitations, source inspection).

| Class | Features |
| --- | --- |
| 1. Implemented and verified | Registration, login, sessions, CSRF, profiles and avatars, nicknames and themes, presence indicator, friends and blocks, group management, direct E2EE messaging, typing, receipts, BUZZ, edit, reactions, pins, replies, forwarding, delete for me, unsend, voice notes, encrypted attachments, File Center, dark and light themes, mobile layout |
| 2. Implemented with configuration | Private calls and screen sharing (LiveKit), Group Voice Rooms (LiveKit and `VOICE_ROOMS_ENABLED`), AI Hub and @Secu (own Gemini key, consent secret and quotas), password-recovery email (Resend) |
| 3. Local-only or deployment-gated | Group messaging (local MVP, hosted use needs OP-10, SR004 and a gate record), hosted media (needs an approved LiveKit endpoint) |
| 4. Experimental or incomplete | Physical-device media acceptance (pending), live Gemini behavior (unverified), real email delivery (capture only), accessibility (partial), sent-file deletion for all recipients (not enabled), open High finding A1 |
| 5. Not implemented | Media end-to-end encryption, AI streaming, AI file analysis, conversation-wide summarization, persistent call history, autonomous security agents (`auditor_bot`, `sentinel_bot`, `buzz_guard`) |

Classes 4 and 5 appear only in the limitations section, never as completed features.

## Claims removed or corrected from the previous README

| Previous claim | Finding | Action |
| --- | --- | --- |
| "Kiro AI Agents": auditor, sentinel and BUZZ guard | `server/src/agents/` is empty. The agents are a specification only (`.kiro/specs/security.md`) | Removed from features. Listed under "Not implemented" |
| "Security Dashboard" and continuous automated auditing | The Security page is a client status panel for "the current browser demo". It is not an auditing dashboard | Removed. The panel's outdated wording is listed as a limitation |
| "TLS 1.3 + application-level encryption" and "perfect forward secrecy with key rotation" | Not backed by the code or documents reviewed | Removed |
| "Faithful Windows XP UI" | The current interface is the SecuBuzz Ambient theme | Replaced |
| Demo text conversations live in browser memory | Superseded. The app uses real accounts, Socket.IO and SQLite | Replaced |
| Compliance checklist with unchecked items | Stale planning table | Removed. Status is described in the sections above |
| Quick start with host `npm install` of the client only | The supported runtime is Docker Compose | Replaced |

## Verification performed

| Check | Result |
| --- | --- |
| Relative links, image references and heading anchors in `README.md` and the four new docs | 85 links, 24 image references, 20 anchors, all resolve. Script: GitHub-style slugs |
| Remote images | None. All badges and graphics are local files |
| Code fences and table shapes | Balanced and consistent |
| Mermaid | 4 diagrams parsed and rendered with Mermaid 11.17 in Chrome. The first was re-laid out top-to-bottom for readability |
| Hero banners and badges | Rendered in light and dark backgrounds and checked visually |
| Secret and private-path scan | No credentials, tokens, local user paths or non-loopback IPs in the new text or SVGs |
| Emoji and AI vocabulary | No emoji. Old marketing claims removed |
| `docker compose config --quiet` for the basic, calls-only and full file lists | Exit 0. Services `backend, frontend` and `backend, frontend, livekit`. Ports published on `127.0.0.1` only (3001, 7880, 7881, 7882) |
| Fresh clone of HEAD into a temporary directory | Cloned and `node docker/init-livekit.cjs` created `backend.env` and `config.yaml`, preserved them on a second run, and left Git clean (files are ignored) |
| `init-livekit` through `docker run node:24.20.0-bookworm-slim` | Created the files without host Node |
| Basic runtime from the fresh clone (isolated project name, volumes and port) | Built and became healthy. `/login` 200. Ledger 27, integrity `ok`, 0 users. Group management on, group messaging off. AI stayed disabled without a key |
| Full runtime from the fresh clone (isolated project name, volumes and ports) | `backend`, `frontend` healthy, `livekit` up and answering HTTP 200. Backend flags `GROUP_MESSAGING_ENABLED`, `VOICE_ROOMS_ENABLED`, `LIVEKIT_ENABLED` were `true` |
| Registration API against the isolated full stack | `POST /api/auth/register` returned 201 |
| `npm run ai:check-config` | Ran with no install and reported "Remote AI is disabled; no Gemini request can be made" |
| Cold-backup `tar` pattern | Archive and restore round trip verified on two disposable volumes |
| Live stack `/login` timing | `127.0.0.1` 104 ms, `localhost` 21 s from PowerShell. Documented in troubleshooting |
| `/healthz` on port 3001 of the development stack | Returns 404. Documented, since it exists only in the production image |
| Test results quoted | From `docs/release-inventory.md`, dated December 1, 2026, labelled as pre-commit and to be rerun |

All temporary Compose projects, volumes and containers created for these checks were removed. The authoritative stack (`secubuzz--*`), the competition app container and the volumes `secubuzz-afterlife-sqlite-v20` and `secubuzz-afterlife-private-storage-v20` were not modified. The helper image `node:24.20.0-bookworm-slim` was pulled for the container-based `init-livekit` check.

## Screenshots

Eleven images from the corrected v2 capture set in the video workspace (`public/footage`), captured from the application with synthetic accounts (`@showcase…`) and synthetic files. Each was inspected before use. Frames from the earlier capture were rejected because their Chats sidebar still showed the retired standalone **Open Voice Rooms** button. Fixture-run screenshots from `tmp/competition-remediation/` were rejected because they showed the old "AFTERLIFE" header, enrollment banners and decryption errors.

| README image | Source frame |
| --- | --- |
| `01-landing` | `landing` |
| `02-direct-messaging` | `dm` |
| `03-edit-and-reaction` | `reaction` |
| `04-group-workspace` | `group-info` |
| `05-group-voice-rooms` | `media-voice` (Voice Rooms dialog opened from a group) |
| `06-private-call` | `media-call` |
| `07-screen-sharing` | `media-screen` |
| `08-file-center` | `files` |
| `09-light-theme` | `light` |
| `10-mobile-dark`, `11-mobile-light` | `mobile-dark`, `mobile-light` |

No AI Hub or Security screenshot is included: there is no verified current capture, and remote AI is off by default.

## Unverified or limited

- **Bash variants.** Commands are standard Bash and Compose syntax, but the checks ran on Windows PowerShell only. The Linux `--user` hint for `init-livekit` is untested.
- **macOS and Linux.** Not tested.
- **Native (non-Docker) development.** The package scripts are listed from the manifests but were not re-run for this README.
- **Browser sign-up and enrollment through the UI.** The API registration was verified and the UI flow comes from the project's documentation and the recorded capture. It was not driven manually.
- **AI with a live key.** Not run. No provider request was made.
- **Production-image Compose profiles** (`compose.cloud.yaml`, `compose.cloudflare*.yaml`). Only referenced, not started.
- **Screenshots.** They are from the corrected v2 recording of December 2, 2026. The application was not recaptured, so later UI changes are not reflected.
- **Test counts** are from the December 1 run and predate commit `12946f8` and the uncommitted DATA auth changes now in the tree.

## Publication notes and remaining decisions

1. **Branch step.** Resolved. The README uses the normal clone workflow. `main` is the release and no other branch needs to be checked out.
2. **Link targets.** Resolved. Every file the README links to is part of the release, including the cloud, Railway and Cloudflare Quick Tunnel guides and compose files.
3. **Demo video link.** Open. A placeholder comment sits under Screenshots. Add the public URL after the video is published. The README does not invent one.
4. **Security page wording.** Open. The in-app Security page says "current browser demo" and "Multi-user E2EE: Not established". This is application text, so it was not changed.
5. **Contributor names.** Open. The credits keep the names from the previous README. Confirm or expand them.
6. **License holder.** `LICENSE` names "Yahoo! Security Messenger Contributors", a legacy project name. It was preserved unchanged.
7. **Default AI configuration.** Open. `compose.yaml` sets `AI_REMOTE_ENABLED=true` and `NEXT_PUBLIC_AI_REMOTE_READY=true`, while `origin/main` had both `false`. The change matches the owner's active local runtime, so it was not reverted during publication. AI fails closed without a server-side key: the endpoints stay disabled, no consent prompt appears and AI Hub reports that AI tools are unavailable. The README says AI is not available out of the box. The values in `AI_PROJECT_RPM`, `AI_PROJECT_TPM` and `AI_PROJECT_RPD` are the owner's Google project quota. Setting both flags back to `false` would make the published default neutral, at the cost of changing the owner's local stack on its next recreate.
8. **Historical SQLite snapshot.** Open. Commit `db2be15` (a legacy four-table database with one user row, no messages) is already part of the public history of `main` and other branches. This release removes the files from the tree but cannot remove them from history. Verifying the account's provenance, and deciding whether history should ever be rewritten, are owner actions.