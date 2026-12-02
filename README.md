<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/hero-light.svg">
  <img src="docs/assets/readme/hero-dark.svg" alt="SecuBuzz banner: a purple ghost wearing headphones beside the SecuBuzz wordmark and the tagline Where secrets never die." width="100%">
</picture>

<p>
  <img src="docs/assets/readme/badge-next.svg" alt="Next.js 14">
  <img src="docs/assets/readme/badge-react.svg" alt="React 18">
  <img src="docs/assets/readme/badge-typescript.svg" alt="TypeScript 5">
  <img src="docs/assets/readme/badge-node.svg" alt="Node.js 24 in the Docker images">
  <img src="docs/assets/readme/badge-express.svg" alt="Express 5">
  <img src="docs/assets/readme/badge-socketio.svg" alt="Socket.IO 4">
  <img src="docs/assets/readme/badge-sqlite.svg" alt="SQLite in WAL mode">
  <img src="docs/assets/readme/badge-livekit.svg" alt="LiveKit SFU">
  <img src="docs/assets/readme/badge-docker.svg" alt="Docker Compose">
  <a href="LICENSE"><img src="docs/assets/readme/badge-license.svg" alt="MIT license"></a>
</p>

<p>
  <a href="#overview">Overview</a> &middot;
  <a href="#screenshots">Screenshots</a> &middot;
  <a href="#features">Features</a> &middot;
  <a href="#architecture">Architecture</a> &middot;
  <a href="#quick-start">Quick start</a> &middot;
  <a href="#security-architecture">Security</a> &middot;
  <a href="#deployment">Deployment</a> &middot;
  <a href="#built-with-kiro">Built with Kiro</a>
</p>

</div>

## Overview

**SecuBuzz** is a retro-modern, security-focused messenger inspired by the instant messengers of the early 2000s: buddy lists, a BUZZ nudge, a little chrome, and a ghost who keeps the lights on. Underneath the nostalgia it is a working full-stack application with real accounts, real-time delivery, browser-side encryption, private calls, group chat, shared files and optional AI help.

- **Encrypted conversations.** Direct chats, group chats and files are encrypted in the browser before they are sent. The server stores ciphertext.
- **Honest security status.** The interface says what is protected and what is not. Calls and Voice Rooms use transport encryption that ends at the media server. They are not end-to-end encrypted, and the application says so.
- **Groups with Voice Rooms.** Each group has its own text chat and its own voice rooms, with screen sharing, in-room chat and a minimizable call dock.
- **Local first, hosted when approved.** The full feature set runs locally with Docker Compose. A reduced hosted profile is prepared and documented, and optional integrations (LiveKit, Gemini, email) stay off until you configure them.

SecuBuzz was built for the **Kiroween 2026** hackathon (Resurrection and Frankenstein tracks) and was developed with spec-driven help from [Kiro](#built-with-kiro).

> **Status (December 2, 2026).** The full local runtime is the verified way to run SecuBuzz. A hosted deployment is **prepared but not live**: this repository does not link a public instance. See [Deployment](#deployment) and [Known limitations](#roadmap-and-known-limitations).

## Screenshots

All captures come from an isolated recording environment that matches the current application and use synthetic accounts and files only. The demo video that accompanies the submission is a 2 minute 54 second, 1080p walkthrough of the same flows. It is not stored in this repository.

<!-- OWNER: add the public demo video link here after the video is published. -->

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/screens/01-landing.jpg" alt="SecuBuzz sign-in page on a midnight purple background with the ghost mascot, the headline Where secrets never die and a Welcome back form."><br><sub><b>Sign in.</b> Retro gothic, pixel art and liquid chrome.</sub></td>
    <td width="50%"><img src="docs/assets/readme/screens/02-direct-messaging.jpg" alt="Private chat with Riley showing two encrypted messages, a Read receipt, a BUZZ button, attachment and voice-note buttons, and call, video and theme controls in the header."><br><sub><b>Private chat.</b> Encrypted messages with receipts, BUZZ, files and voice notes.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/screens/03-edit-and-reaction.jpg" alt="A sent message marked edited with a thumbs-up reaction, and the message action toolbar showing reply, react and more actions."><br><sub><b>Edit and react.</b> Signed edits, reactions, pins, replies and forwarding.</sub></td>
    <td width="50%"><img src="docs/assets/readme/screens/04-group-workspace.jpg" alt="Group workspace for Midnight Studio with an encrypted message and a Group Info panel listing Customize Chat, Group Members, Shared Media and Files, and Privacy and Security."><br><sub><b>Groups.</b> Encrypted group chat with a Group Info panel. The headphone button opens Voice Rooms.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/screens/05-group-voice-rooms.jpg" alt="Voice Rooms dialog opened from the Midnight Studio group, showing a Lounge room with two connected participants and mute, camera, share screen and leave controls."><br><sub><b>Voice Rooms inside Groups.</b> Rooms are created, joined and managed from the group they belong to.</sub></td>
    <td width="50%"><img src="docs/assets/readme/screens/06-private-call.jpg" alt="A private voice call overlay with two participant tiles, the call timer, microphone, camera, hang up and share screen controls."><br><sub><b>Private calls.</b> A floating call panel with mini, expanded and full-screen modes.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/screens/07-screen-sharing.jpg" alt="A call overlay showing a shared screen with a demo slide titled Midnight launch above the participant tiles."><br><sub><b>Screen sharing.</b> The receiver watches the shared screen inside the call panel.</sub></td>
    <td width="50%"><img src="docs/assets/readme/screens/08-file-center.jpg" alt="File Center listing an encrypted file named launch-brief.txt with search, conversation, type and sort filters and Download, Conversation and Hide here actions."><br><sub><b>File Center.</b> Search, filter and download shared encrypted files. Names are decrypted only in the browser.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/screens/09-light-theme.jpg" alt="The File Center in the light theme with lavender surfaces and dark purple text."><br><sub><b>Light and dark themes.</b> Both are supported, along with a system setting.</sub></td>
    <td width="50%" align="center"><img src="docs/assets/readme/screens/10-mobile-dark.jpg" alt="Mobile File Center in the dark theme with bottom navigation for Chats, Friends, Files and More." width="170"> <img src="docs/assets/readme/screens/11-mobile-light.jpg" alt="Mobile File Center in the light theme." width="170"><br><sub><b>Responsive.</b> Mobile layout, 390 px wide.</sub></td>
  </tr>
</table>

## The problem SecuBuzz addresses

Most messengers ask you to trust a lock icon. Few tell you what the lock covers: which parts are encrypted on your device, which parts only travel over an encrypted connection, and which parts the server can read. SecuBuzz is an attempt to build a friendly, familiar messenger that is specific about those answers, and that keeps the security boundary visible in the interface instead of hiding it.

## Product philosophy

- **Say what is true.** Every security label maps to something the code does. Features that are off show an unavailable state, not a fake success.
- **Keys stay in the browser.** Encryption keys are generated and held in the browser. The server verifies and relays but does not hold the keys to your conversations.
- **Gates before exposure.** Group messaging, calls, Voice Rooms, AI and email are behind explicit feature gates. The hosted profile ships with the risky ones off.
- **Nostalgia with a spine.** The retro look is the surface. The engineering underneath is specified, tested and documented.

## Features

Status labels used below: **Verified** means automated tests and a recorded local run cover it. **Needs configuration** means it works once you supply something (a LiveKit config, a provider key). **Gated** means it is deliberately limited or off by default.

### Identity and accounts

- Registration and sign-in with username or email and a password. Passwords are hashed with Argon2id. **Verified**
- Server-side sessions in `HttpOnly`, `SameSite=Lax` cookies (`__Host-` prefixed and `Secure` over HTTPS) with CSRF protection. **Verified**
- Profiles with avatars, and nicknames and chat themes that can be shared inside a conversation or group. **Verified**
- Online presence indicator. **Verified**
- Password recovery flow. Email delivery needs a Resend configuration and is off by default. **Needs configuration**

### Social

- Friend requests, friends list and blocking. **Verified**
- Groups with owner, admin and member roles, invitations, member removal, ownership transfer, archive and leave. **Verified**

### Messaging

- Real-time direct messaging over Socket.IO with an HTTP fallback. **Verified**
- Typing indicators, delivery and read states (direct chats) and sender-only delivery details (groups). **Verified**
- **BUZZ** nudges with a per-account cooldown. **Verified**
- Signed message edits, reactions, pins, replies, forwarding of text and files, delete for me, and sender unsend. **Verified**
- Encrypted voice notes. **Verified**
- Group messaging uses group key epochs and is local-MVP only. See the matrix. **Gated**

### Communication

- Private voice and video calls between two people with screen sharing. Checked with synthetic media locally. **Needs configuration** (LiveKit)
- **Voice Rooms inside Groups**: several rooms per group, create, rename and delete by the room owner, occupancy shown before you join, join and leave, mute, camera, screen share, per-participant volume, room text chat and voice notes, and a dock that keeps a room connected while you move around the app. **Needs configuration** (LiveKit) and **Gated** (`VOICE_ROOMS_ENABLED`)
- Calls and rooms are encrypted in transit to the LiveKit server. They are **not** end-to-end encrypted.

### Files

- Files are encrypted in the browser with a per-file key before upload. The server stores ciphertext. The file name and key travel inside an encrypted manifest. **Verified**
- The composer states a limit of 25 MB per file including encryption overhead. Type and size rules live in `shared/attachmentPolicy.ts`. **Verified**
- **File Center** lists files you can access, with search, conversation, type and sort filters, download, jump to the conversation and hide for this browser. Deleting a sent file for all recipients is not enabled. **Verified**

### AI productivity

- **AI Hub** and the **@Secu** assistant: chat, summarize, rewrite, translate, action-item extraction and explain, with fixed prompts and cancellation. **Needs configuration**
- AI runs through the SecuBuzz backend with a server-side Gemini key you provide. The browser never calls Gemini. Each session asks for consent, quotas are enforced per user and per project, and messenger content and credential-like text are refused.
- Text you submit to AI Hub is plaintext by definition and leaves the end-to-end boundary. Google free-tier terms allow product-improvement use of prompts, which is why consent is required.
- No key means no AI: the Hub shows an unavailable state. Behavior against the live provider has not been verified in this repository's records. **Needs configuration**

### Experience

- The **SecuBuzz Ambient** interface with Bungee headings, dark, light and system themes, and a responsive mobile layout.
- Accessibility work is documented as partial: automated contrast and interaction checks pass, and there has been no full WCAG audit or screen-reader review. See [phase-i-accessibility-report.md](docs/phase-i-accessibility-report.md).

## Feature availability

| Feature | Basic local | Full local | Hosted core profile | Notes |
| --- | :---: | :---: | :---: | --- |
| Accounts, sessions, profiles, friends, blocks | Yes | Yes | Yes | |
| Direct E2EE messaging, edits, reactions, pins, forwarding, BUZZ | Yes | Yes | Yes | |
| Encrypted attachments and File Center | Yes | Yes | Yes | Direct chats in the hosted core profile |
| Group management (create, invite, roles, archive) | Yes | Yes | Yes | Approved with limits 50 members, 20 and 10 pending invitations |
| Group messaging, group files, group themes and aliases | No | Yes | No | Local MVP only. Hosted use needs OP-10, SR004 and a gate record |
| Private calls and screen sharing | No | Yes | No | Needs LiveKit. Hosted use needs an approved LiveKit endpoint |
| Voice Rooms inside Groups | No | Yes | No | Needs LiveKit and `VOICE_ROOMS_ENABLED` |
| AI Hub and @Secu | Unavailable | Needs your Gemini key | Off | The key is server-side only |
| Password recovery email | Capture only | Capture only | Off | Needs a verified Resend sender |

**Basic local** is `compose.yaml` alone. **Full local** adds the calls, group-messaging and voice-rooms overlays. **Hosted core profile** is the production image configured from `docker/submission.env.example`. Details: [feature activation matrix](docs/competition-feature-activation-matrix.md).

## Architecture

### System overview

The browser talks to one origin. The Next.js frontend proxies `/api/*` and `/socket.io` to the DATA backend, which owns authentication, authorization, SQLite and the encrypted attachment store, and serves Socket.IO from the same HTTP server. Media goes browser to LiveKit directly, using tokens the backend signs.

```mermaid
flowchart TB
  subgraph Browser["Browser: Next.js app and Web Crypto"]
    UI["SecuBuzz UI<br/>Chats, Groups, Files, AI Hub"]
    Keys["Device keys<br/>held in the browser"]
    LKC["livekit-client"]
  end
  subgraph Host["Docker host: Compose project secubuzz-"]
    FE["frontend<br/>Next.js :3001"]
    subgraph BE["backend container"]
      DATA["DATA API and Socket.IO<br/>127.0.0.1:5000"]
      AIM["AI module<br/>/api/ai"]
    end
    DB[("SQLite volume<br/>secubuzz-afterlife-sqlite-v20")]
    FS[("Encrypted attachments volume<br/>secubuzz-afterlife-private-storage-v20")]
    LKS["livekit SFU<br/>:7880 :7881 :7882/udp"]
  end
  GEM["Google Gemini API<br/>optional, server-side key"]
  UI -->|"HTTP and WebSocket<br/>same origin :3001"| FE
  FE -->|"rewrites /api and /socket.io"| DATA
  DATA --> DB
  DATA --> FS
  DATA --- AIM
  AIM -.->|"consented text only"| GEM
  DATA -->|"signs scoped media tokens"| LKC
  LKC <-->|"WebRTC, transport encrypted"| LKS
  Keys -.- UI
```

### Direct message path

```mermaid
sequenceDiagram
  autonumber
  actor A as Sender browser
  participant S as DATA and Socket.IO
  participant D as SQLite
  actor B as Recipient browser
  A->>A: Encrypt with enrolled device keys (E2EE envelope v2)
  A->>S: message:send over authenticated Socket.IO
  S->>S: Check session, origin, membership and recipient key attestation
  S->>D: Store the ciphertext envelope
  S-->>A: ACK after the write
  S-->>B: Deliver the encrypted event
  B->>B: Verify and decrypt locally
  B-->>S: Report read state
```

### What is encrypted where

```mermaid
flowchart LR
  subgraph E2EE["End-to-end encrypted: readable only in enrolled browsers"]
    DM["Direct messages"]
    GM["Group messages"]
    FL["Files and file names"]
  end
  subgraph TR["Transport encrypted only: readable by the media server"]
    CALL["Private calls and screen sharing"]
    ROOM["Voice Room audio, video and screens"]
  end
  subgraph SR["Readable by the server"]
    RC["Voice Room chat and room files"]
    META["Accounts, friendships, group membership, message timing"]
  end
  subgraph EX["Leaves the end-to-end boundary on request"]
    AI["Text you submit to AI Hub, sent to Gemini after consent"]
  end
  E2EE -->|"server stores ciphertext only"| STORE[("SQLite and attachment volumes")]
  SR --> STORE
```

### Docker services

```mermaid
flowchart TB
  host["Host: Windows, macOS or Linux<br/>Docker Desktop or Docker Engine"]
  subgraph compose["Compose project secubuzz-"]
    subgraph ns["One shared network namespace, owned by backend"]
      be["backend<br/>DATA and Socket.IO :5000"]
      fe["frontend<br/>Next.js :3001"]
      lk["livekit<br/>:7880 :7881 :7882/udp"]
    end
  end
  secrets["docker/secrets/livekit<br/>backend.env and config.yaml, gitignored"]
  host -->|"127.0.0.1:3001"| ns
  host -->|"127.0.0.1:7880-7882 (compose.calls.yaml)"| ns
  be --- v1[("secubuzz-afterlife-sqlite-v20")]
  be --- v2[("secubuzz-afterlife-private-storage-v20")]
  secrets -.-> be
  secrets -.-> lk
```

| Compose file | Adds |
| --- | --- |
| `compose.yaml` | `backend` and `frontend`, the two named data volumes, group management on, group messaging off, AI configured but disabled until a key exists |
| `compose.calls.yaml` | The pinned `livekit` service (LiveKit 1.13.11), loopback ports 7880 to 7882, direct calls and screen sharing in the frontend |
| `compose.group-messaging.yaml` | `GROUP_MESSAGING_ENABLED=true` with the local-only gate record |
| `compose.voice-rooms.yaml` | `VOICE_ROOMS_ENABLED=true` and the Voice Rooms entry in Groups. Use it together with `compose.calls.yaml` |
| `compose.cloud.yaml`, `compose.cloudflare.yaml`, `compose.cloudflare-quick.yaml` | Hosted and tunnel profiles. See [Deployment](#deployment) |

## Technology stack

| Layer | Technology | Role |
| --- | --- | --- |
| Frontend | Next.js 14 (App Router), React 18, TypeScript | UI, same-origin proxy to the backend |
| Styling | Tailwind CSS 3, NES.css accents, Lucide icons, `motion`, Bungee and Space Grotesk fonts | Retro-modern Ambient theme |
| Browser crypto | Web Crypto (AES-GCM, ECDH, Ed25519), `@hpke/core`, IndexedDB | Key generation, message and file encryption, signatures |
| Realtime | Socket.IO 4 (server and client) | Message delivery, presence, typing, BUZZ, call signalling |
| API and persistence | Express 5 on Node.js, `better-sqlite3`, SQLite in WAL mode | Accounts, sessions, social graph, groups, ciphertext storage, migrations |
| Passwords | `argon2` (Argon2id) | Password hashing |
| Media | LiveKit server (pinned image), `livekit-client`, `livekit-server-sdk` | Calls, screen sharing, Voice Rooms |
| AI (optional) | Google Gemini `gemini-3.5-flash-lite` through a backend module | AI Hub and @Secu |
| Containers | Docker Compose, Node 24.20.0 images, Caddy 2.8 in the production image | Local runtime and hosted image |
| Tests | Jest 29 and Testing Library, `node:test`, Playwright | Unit, integration, property-based and browser checks |

## Repository structure

```text
SecuBuzz-/
├── client/                Next.js app: UI, browser crypto, client tests
│   ├── src/               app, components, auth, messaging, groups, calls, voice, ai, security, styles
│   ├── public/            branding, ghost mascot and font assets
│   └── scripts/           Playwright verification scripts
├── DATA/                  Authoritative API: auth, groups, messaging, voice, attachments, SQLite migrations
│   ├── server/            routes, services and database/migrations
│   └── tests/             node:test suites, including property-based tests
├── server/                TypeScript services: realtime, E2EE verification, LiveKit adapters, AI backend
│   └── src/               data (entry point), realtime, e2ee, livekit, ai, calls
├── shared/                Types and policies shared by client, server and DATA
├── docker/                LiveKit setup, health checks, Caddyfiles, env examples, backup tools
├── docs/                  Guides, runbooks, reviews, acceptance reports and README assets
├── .kiro/specs/           Kiro requirements, designs and task lists
├── artifacts/             Recorded acceptance evidence (screenshots and JSON)
├── compose*.yaml          Local runtime, overlays, hosted and tunnel profiles
├── Dockerfile             Production image: Next.js, DATA and Caddy
└── LICENSE
```

## Quick start

This starts the **basic runtime**: accounts, friends, direct E2EE messaging, encrypted files and group management. Calls, group messaging, Voice Rooms and AI are covered in [Full-feature local runtime](#4-full-feature-local-runtime).

**Prerequisites:** Git, and Docker with Compose v2. On Windows or macOS install Docker Desktop and select Linux containers. This was verified with Docker Engine 29.9.3 and Docker Compose v5.7.1 on Windows with Docker Desktop. macOS and Linux are expected to work but were not tested. You do not need Node.js for the basic runtime.

```powershell
git clone https://github.com/neuanhnoiconyeu/SecuBuzz-.git
cd SecuBuzz-
docker compose -p secubuzz- config --quiet
docker compose -p secubuzz- up --build -d --wait --wait-timeout 300
docker compose -p secubuzz- ps
```

The same commands work in Bash. Open **http://localhost:3001** when `backend` and `frontend` show `healthy`. Use `localhost`, not `127.0.0.1`: the origin allowlist is exactly `http://localhost:3001`.

> **Already running SecuBuzz on this machine?** The data volumes are named in `compose.yaml` (`secubuzz-afterlife-sqlite-v20` and `secubuzz-afterlife-private-storage-v20`), so a second checkout on the same Docker engine would use the same database. Keep one project name and one checkout per data set, and do not run two stacks on port 3001. On a fresh machine Docker creates empty volumes and the database initializes itself.

Create your first account at **http://localhost:3001/signup**, sign in, and enroll the browser when prompted (details in [Create an account](#6-create-an-account)).

## Installation and configuration

### 1. Prerequisites

| Requirement | Needed for | Notes |
| --- | --- | --- |
| Git | Cloning | |
| Docker Desktop (Windows, macOS) or Docker Engine, with Compose v2 | Every runtime | Linux containers. Run `docker info` and `docker compose version` to confirm |
| Node.js (verified with 24.20.0) | Only `node docker/init-livekit.cjs` | Optional: you can run that script in a container instead (below) |
| Node.js 22.18 or newer, npm | Native development, tests, `npm run ai:check-config` | The Docker images use Node 24.20.0 |
| A Chromium-based or other modern browser | Using the app | Web Crypto and a secure context are required. `localhost` counts as secure. The recorded runs used Chrome |

Free ports on `127.0.0.1`: `3001` (app), and `7880`, `7881`, `7882/udp` if you enable calls.

### 2. Clone the repository

```powershell
git clone https://github.com/neuanhnoiconyeu/SecuBuzz-.git
cd SecuBuzz-
```

The default branch, `main`, is the release. You do not need to check out another branch.

### 3. Environment files

The Docker runtimes need **no copied environment file**. `compose.yaml` carries the values. The only generated file is `docker/secrets/livekit/backend.env` for the full runtime, created by the LiveKit setup script and ignored by Git. Native development uses `DATA/.env`, `server/.env` and `client/.env.local`, copied from the `.env.example` templates. See the [environment variable reference](docs/environment-reference.md).

### 4. Full-feature local runtime

Run this once to generate local-only LiveKit credentials. It never overwrites existing ones and prints no secrets.

```powershell
node docker/init-livekit.cjs
```

No Node on the host? Run it in a container (PowerShell). The result was verified:

```powershell
docker run --rm -v "${PWD}:/w" -w /w node:24.20.0-bookworm-slim node docker/init-livekit.cjs
```

On Linux add `--user "$(id -u):$(id -g)"` so the files are owned by you (not verified here).

Then start every local feature:

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml config --quiet
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml up -d --build --wait --wait-timeout 300
```

This exact file list and project name match the project's authoritative runtime. From a fresh clone it validated, built and started `backend` and `frontend` healthy and `livekit` up, with LiveKit answering on its signalling port and `GROUP_MESSAGING_ENABLED`, `VOICE_ROOMS_ENABLED` and `LIVEKIT_ENABLED` set to `true`. That check ran in an isolated copy on remapped ports, so it did not touch the live stack.

**Enable features step by step.** Each overlay builds on the one before it:

| Goal | Compose files after `-p secubuzz-` | Also needed |
| --- | --- | --- |
| Basic runtime | `-f compose.yaml` | Nothing |
| Private calls and screen sharing | `-f compose.yaml -f compose.calls.yaml` | `node docker/init-livekit.cjs` first |
| Group messaging | add `-f compose.group-messaging.yaml` | Local MVP only. It carries a local gate record |
| Group Voice Rooms | add `-f compose.voice-rooms.yaml` | Needs the calls overlay and LiveKit |

Use the same `-f` list every time you run `up`, `ps`, `logs`, `stop` or `down` for that project. Removing an overlay later turns its feature off and keeps your data.

**LiveKit** runs locally from the pinned image `livekit/livekit-server` (1.13.11 per the docs) with the generated `docker/secrets/livekit/config.yaml`. Check it with `http://127.0.0.1:7880/` (HTTP 200). Media is transport encrypted to this server, not end-to-end encrypted. Hosted media needs an approved LiveKit endpoint: see [Deployment](#deployment).

**Optional AI.** AI is **not available out of the box**. `compose.yaml` switches the AI module on, but it fails closed without a server-side key: the endpoints stay disabled, no consent prompt is shown, no text leaves your machine, and AI Hub reports that AI tools are unavailable. To use it you need your own Gemini API key and eligibility under the provider's terms (the UI discloses free-tier data use). Append these to the ignored `docker/secrets/livekit/backend.env` using placeholders you replace:

```dotenv
GEMINI_API_KEY=<your-server-side-key>
AI_CONSENT_SECRET=<32-to-512-random-characters>
```

`compose.yaml` also sets `AI_PROJECT_RPM`, `AI_PROJECT_TPM` and `AI_PROJECT_RPD` to the project owner's quota. Set them to your own limits from the AI Studio rate-limit page. Then recreate the stack with your usual `up -d --force-recreate` command. `npm run ai:check-config` (from `server/`) prints a sanitized report without contacting Google and was verified to report AI as disabled by default. Never put the key in a `NEXT_PUBLIC_*` variable. The live-provider path has not been verified in this repository.

### 5. Database initialization and migrations

There is nothing to run. On start the backend applies the checksummed SQL migrations in `DATA/server/database/migrations/` before it serves requests. In an isolated fresh-install test a new volume reached migration 27 with a clean SQLite integrity check and no users, and the production image kept its data across a restart. If a migration fails, startup stops by design. Do not edit the ledger or reset the volume: keep the matching code revision and read [docker-development.md](docs/docker-development.md). Older code refuses a newer migration history.

### 6. Create an account

1. Open **http://localhost:3001/signup** and register. Use a throwaway username and password. Local development data is not for real personal information.
2. Sign in explicitly and choose **Enroll this browser** when prompted. Enrollment creates the browser-held keys. A database backup does not contain them.
3. For a two-person test, use a second browser profile and a second account. Add each other under **Friends**, then open a chat.

### 7. Check health and use the app

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml ps
(Invoke-WebRequest http://127.0.0.1:3001/login -UseBasicParsing).StatusCode   # 200
```

Open **http://localhost:3001**. In the development stack `/healthz` is not served on port 3001: rely on `ps` and `/login`.

### 8. Stop and restart safely

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml stop
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml start
```

`stop` and `down` keep your data. **`down -v` deletes it. Do not use it.** The [Docker command reference](docs/docker-command-reference.md) covers logs, single-service restarts, volume inspection, cold backup and recovery.


## Docker commands and runtime profiles

| Profile | Files | Result |
| --- | --- | --- |
| Basic | `compose.yaml` | App, accounts, direct E2EE chat, files, group management |
| Full local | `compose.yaml` + `compose.calls.yaml` + `compose.group-messaging.yaml` + `compose.voice-rooms.yaml` | Adds LiveKit calls, group messaging and Voice Rooms |
| Hosted image | `Dockerfile`, `docker/submission.env.example` | Single container: Caddy, DATA and Next.js. See [Deployment](#deployment) |

Everyday commands for the full local runtime (PowerShell, project `secubuzz-`). Define the file list once:

```powershell
$SB = @('-p','secubuzz-','-f','compose.yaml','-f','compose.calls.yaml','-f','compose.group-messaging.yaml','-f','compose.voice-rooms.yaml')
docker compose @SB up -d --build --wait --wait-timeout 300   # first start or after rebuilding
docker compose @SB up -d --wait --wait-timeout 300           # start without rebuilding
docker compose @SB ps                                        # status and health
docker compose @SB logs -f --tail 40 backend                 # follow logs
docker compose @SB restart backend frontend livekit          # restart services together
docker compose @SB stop                                      # safe shutdown, data kept
docker compose @SB start                                     # start stopped services
```

Bash users define `SB=(-p secubuzz- -f compose.yaml ...)` and write `"${SB[@]}"` in place of `@SB`.

| Command | Containers | Volumes and data |
| --- | --- | --- |
| `stop` | Stopped, kept | Kept |
| `down` | Removed | Kept |
| `up -d --build` | Rebuilt and recreated | Kept |
| `down -v`, `docker volume rm` | Removed | **Deleted. Never routine.** |

The full reference, including volume inspection, cold backup and recovery, and failed-container triage, is in [docs/docker-command-reference.md](docs/docker-command-reference.md).

> **Preserve your data.** The SQLite database and the encrypted attachment files live in two named volumes. A database backup does not contain the encryption keys, which are held in your browser. Back up with the services stopped, store backups privately and outside Git, and restore into new volumes before adopting them.

## Environment variables

You do not need to set anything for the Docker runtimes. The most useful variables are below. The complete reference with services, defaults, required status and secret flags is in [docs/environment-reference.md](docs/environment-reference.md).

| Variable | Service | Purpose | Secret |
| --- | --- | --- | :---: |
| `AUTH_ALLOWED_ORIGINS` | backend | Exact allowed browser origins. Required | No |
| `AUTH_ALLOW_HTTP_LOCAL` | backend | Local plain-HTTP cookies. Refused in production | No |
| `GROUPS_API_ENABLED`, `GROUP_MESSAGING_ENABLED` | backend | Group management and group messaging gates | No |
| `LIVEKIT_ENABLED`, `LIVEKIT_URL` | backend | Media token issuance and server address | No |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | backend | Signing credentials, generated into `docker/secrets/livekit/backend.env` | **Yes** |
| `VOICE_ROOMS_ENABLED` | backend | Group Voice Rooms | No |
| `AI_REMOTE_ENABLED`, `GEMINI_API_KEY`, `AI_CONSENT_SECRET` | backend | Optional AI. The key and consent secret are server-side only | Key and secret: **Yes** |
| `NEXT_PUBLIC_*` | frontend | Public build flags, visible to every browser. Never put secrets here | No |

Hosted deployments set `AUTH_ALLOWED_ORIGINS` to the exact HTTPS origin and keep optional integrations off.

## Local development

The Docker runtime is the supported and verified way to run SecuBuzz. The frontend container bind-mounts `client/src`, `client/public` and `shared`, so UI edits reload without a rebuild. Backend changes need `up -d --build backend`.

Native scripts exist for people who prefer to run the packages directly (not re-run for this README):

| Package | Install | Useful scripts |
| --- | --- | --- |
| `client/` | `npm ci` | `npm run dev`, `type-check`, `lint`, `test`, `test:ci`, `build` |
| `server/` | `npm ci` | `npm run type-check`, `test`, `ai:check-config`, `start:data` |
| `DATA/` | `npm ci` | `npm run dev` (nodemon), `test`, `db:migrate` |

Copy `DATA/.env.example` to `DATA/.env`, `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env.local`. All `.env*` files are gitignored. The server requires Node 22.18 or newer.

## Testing and verification

Run from each package directory (PowerShell or Bash):

```powershell
# client
cd client; npm ci; npm run type-check; npm run lint; npm run test:ci; npm run build
# server
cd ../server; npm ci; npm run type-check; npm test
# DATA
cd ../DATA; npm ci; npm test
```

Browser end-to-end checks are Playwright scripts under `client/scripts/` (for example `npm run test:e2ee:browser`) and run against a live stack. The Docker validation helpers are described in [docker-development.md](docs/docker-development.md).

**Recorded results, December 1, 2026** (release candidate before commit `12946f8`, Windows with Docker Desktop, run serially). Source: [docs/release-inventory.md](docs/release-inventory.md).

| Suite | Result |
| --- | --- |
| Client type-check and lint | Pass |
| Client Jest | 178 suites, 1,802 tests passed |
| Server type-check | Pass |
| Server tests | 649 passed, 0 failed, 37 historical TODO placeholders |
| DATA tests | 1,024 passed, 0 failed, 1 cancelled by a 240 s timeout (property test P-01 under parallel load). It passes alone in 156 s |
| Production image | Built, started on a fresh volume, health check and migrations passed, data survived a restart |

Later changes may differ, so rerun the suites before relying on these numbers. The DATA suite is long (about 17 minutes serially) and includes seeded property-based tests.

## Security architecture

What is implemented and checked in this repository:

- **Authentication.** Argon2id password hashing (19 MiB, 2 passes). Sessions are server-side and travel in `HttpOnly`, `SameSite=Lax` cookies, `__Host-` prefixed and `Secure` over HTTPS. State-changing requests need a CSRF token.
- **Origin control.** The API and Socket.IO accept only origins on an exact allowlist. A foreign origin is refused with 403, including for registration and Socket.IO, as checked against the production image.
- **Authorization.** Group access follows active membership and roles. Realtime events, attachments, Voice Room tokens and room chat re-check membership. Removing a member or ending a session disconnects live media (checked in the integration tests).
- **End-to-end encryption.** Direct and group messages and files are encrypted in the browser with enrolled device keys. Group chat uses key epochs (AES-GCM with HPKE and Ed25519 proofs). The server verifies recipient keys and stores ciphertext. Edits are signed. Keys are held in the browser and are not in database backups.
- **Attachments.** Encrypted client-side with a per-file key carried in an encrypted manifest. File names are decrypted only in the browser. Size and type rules are enforced in shared validators.
- **Rate limits.** Registration, login and CSRF issuance are limited per source. The deployment guide records 5 registrations per hour, 20 logins per 15 minutes and 60 CSRF requests per minute. BUZZ, uploads and AI use have their own limits and quotas. Behind a single proxy the source address is shared.
- **Secrets.** `.env*` files and `docker/secrets/` are gitignored and excluded from Docker build contexts. The Gemini key is server-side only, and the project documents that `NEXT_PUBLIC_` Gemini keys are rejected. The AI consent token is session-bound and single-use.

What this does **not** claim:

- **Calls, screen sharing and Voice Rooms are not end-to-end encrypted.** They are encrypted in transit to the LiveKit server.
- **Voice Room chat and room files are readable by the server.** They do not use the message encryption pipeline.
- **Text sent to AI Hub leaves the end-to-end boundary** and goes to the provider after consent.
- **No independent security audit or certification exists.** The project contains internal security reviews and acceptance reports, and one known High-severity finding is open (see below).
- The server necessarily sees metadata it needs to route and authorize: accounts, friendships, group membership and message timing.

Reports: [security findings A1 and A2](docs/security-findings-a1-a2.md), [final MVP security review](docs/final-mvp-security-review.md), [known limitations](docs/known-limitations-v2.7.md).

## Deployment

SecuBuzz has **no live public deployment**, and this README does not link one. The repository contains prepared, documented paths. Each needs owner approval and, for media, a LiveKit endpoint.

The hosted image runs Caddy on port 8080 in front of DATA (5000) and Next.js (3001) in one container, with one persistent `/data` volume for SQLite and attachments. It is a **single-instance** design: SQLite and the in-process realtime server do not scale across replicas. TLS comes from the platform or tunnel, `AUTH_ALLOWED_ORIGINS` must be the exact HTTPS origin, and the core profile keeps group messaging, calls, Voice Rooms and AI off.

| Guide | Use it for |
| --- | --- |
| [cloudflare-quick-deployment.md](docs/cloudflare-quick-deployment.md) | Temporary, email-restricted demo through a protected Cloudflare Quick Tunnel |
| [cloudflare-tunnel-deployment.md](docs/cloudflare-tunnel-deployment.md) | Named Cloudflare Tunnel from your own machine |
| [cloud-production-deployment.md](docs/cloud-production-deployment.md) | Linux VM deployment |
| [railway-livekit-deployment.md](docs/railway-livekit-deployment.md) | Railway plus LiveKit Cloud |
| [competition-deployment.md](docs/competition-deployment.md) | Variables, access model and validation list |
| [competition-feature-activation-matrix.md](docs/competition-feature-activation-matrix.md) | Per-feature flags and activation status |
| [final-deployment-checklist.md](docs/final-deployment-checklist.md) | Owner checklist |
| [release-inventory.md](docs/release-inventory.md) | What is in the release and its evidence |

Do not remove the gates or the origin checks to make a deployment work.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| `failed to connect to the docker API` | Docker Desktop is not running. Start it, wait for the engine, then `docker compose @SB start`. The local stack has no automatic restart policy |
| Port 3001, 7880, 7881 or 7882 already in use | Identify the owner first: `docker ps --filter publish=3001`, `Get-NetTCPConnection -LocalPort 3001`. Do not stop unrelated processes. You cannot just change the port: the origin allowlist is fixed to `http://localhost:3001` |
| `docker/secrets/livekit/backend.env not found` | Run `node docker/init-livekit.cjs`, or remove `compose.calls.yaml` and its dependent overlays from your file list |
| Container exits at startup | `docker compose @SB logs --tail 120 backend`. A migration failure stops startup on purpose. Do not edit the ledger or reset the volume |
| Frontend shows old code | `docker compose @SB up -d --build frontend`, then hard-refresh the browser |
| Sign-in or realtime fails with 403 | You opened `127.0.0.1` or another host. Use exactly `http://localhost:3001` |
| `localhost` takes about 20 seconds from PowerShell | Windows tries IPv6 first while Docker publishes on IPv4. Browsers fall back quickly. For scripts use `127.0.0.1` |
| Messages show "Unable to decrypt" or "Enroll this browser" | Enroll the browser from a direct chat. A browser that never held the keys cannot read earlier messages |
| No call button, no headphone button, or no group messaging | The overlay is missing. Check `docker compose @SB exec backend printenv GROUP_MESSAGING_ENABLED VOICE_ROOMS_ENABLED LIVEKIT_ENABLED`, then restart `frontend` after changing overlays |
| LiveKit calls do not connect | `http://127.0.0.1:7880/` should return 200. Check `docker compose @SB logs livekit`, that ports 7881 and 7882/udp are free, and that the browser has microphone permission |
| Published ports stop responding after restarting `backend` | `frontend` and `livekit` share its network namespace. Restart all three, or run `up -d --wait` |
| AI Hub is unavailable | Expected without `GEMINI_API_KEY` and `AI_CONSENT_SECRET`. Run `npm run ai:check-config` in `server/` |
| PowerShell syntax errors | Use `@SB` splatting, not `$SB` inside quotes. Windows PowerShell 5.1 has no `&&`: separate commands with `;` or new lines |

Do not disable origin, CSRF or transport checks to work around an error.

## Built with Kiro

SecuBuzz was developed with [Kiro](https://kiro.dev) using specification-driven work. The `.kiro/specs/` directory holds the requirements, designs and task lists that guided the integration work, and they are part of the repository history.

| Spec | What it drove | Size at December 2, 2026 |
| --- | --- | --- |
| `realtime-data-integration` | Connecting the Socket.IO realtime server to DATA sessions, the social graph and E2EE v2 persistence | 10 requirements, 19 tasks done, 2 open |
| `e2ee-recipient-keys` | Authenticated recipient-key verification for direct messages | 10 requirements, 21 tasks done, 5 open |
| `phase9b-gemini-ai` | The Gemini backend for @Secu: consent tokens, quotas, privacy refusals, key custody | 15 requirements, 38 tasks done, 0 open |
| `db5-db6-canonical-integration` | Folding Group Chat and File Sharing into DATA as one authoritative persistence layer | 24 requirements, 196 tasks done, 123 open (in progress) |
| `competition-release-readiness` | Release verification: serial regression, production-image smoke test, release inventory, deployment checklist | Open items are owner approvals |

How Kiro contributed, from the repository record:

- **Requirements and design first.** Each spec states scope, ownership, non-goals and a fail-closed rule, for example that missing dependencies must refuse requests instead of faking success.
- **Task decomposition.** Large changes were broken into numbered task lists and checked off as they landed. The largest spec carries a task dependency graph.
- **Realtime and security work.** The specs assign `server/` (realtime, recipient-key verification, AI backend) to Kiro. Security review findings such as A1 are recorded openly, not hidden.
- **Automated verification.** The DATA suite includes seeded property-based tests that check generated sequences against state models. Release readiness ran the full client, server and DATA regressions serially and a production-image smoke test.

Other tools and people built SecuBuzz as well. The specs record the client as Codex-owned and DATA as the Database Team's, and other AI coding tools, including DeepSeek, assisted. Component credit follows those ownership statements. The repository does not track attribution at commit level, so this section does not claim that Kiro wrote any specific file beyond them.

**The idea.** Kiroween asks for something spooky and nostalgic. SecuBuzz is a "haunted little city" for the quiet hours: a ghost mascot with headphones, a midnight palette of purples, pixel-art and liquid-chrome touches, and the instant-messenger rituals people remember, such as BUZZ. The internal codename "Afterlife" appears in some identifiers. The product name is SecuBuzz.

## Roadmap and known limitations

Known limitations, recorded in the project documents:

- **Open High finding A1.** Edit and unsend rollback observations can be bypassed by replaying valid original ciphertext under a different storage alias in a compromised authenticated response. Remediation is deferred to the security and data owners. See [security-findings-a1-a2.md](docs/security-findings-a1-a2.md).
- **No media end-to-end encryption.** Calls and Voice Rooms are transport encrypted only. Voice Room chat is server-readable.
- **Group messaging is local MVP only.** Hosted use is blocked on OP-10, decision SR004 and an approved gate record.
- **Physical-device media acceptance is pending.** Calls and Voice Rooms were verified with synthetic browser media. Two-device, real-network testing has not been done.
- **Live AI and real email are unverified.** AI is checked with mocks and local tests. Email delivery is capture-only.
- **Messaging responsiveness.** On the local Docker stack, the warm median from pressing send to the recipient's rendered row was roughly 4 to 6 seconds for direct chats across the measured runs (3.9 to 6.0 s, December 1, 2026). Socket acknowledgment medians were under 200 ms. See [competition-remediation.md](docs/competition-remediation.md). Optimization is planned after the competition.
- **Single instance.** SQLite and in-process realtime and media grants do not span replicas. Behind one proxy, per-source rate limits are shared.
- **Sent-file deletion for all recipients is not enabled.** Hiding a file affects only your browser.
- **Accessibility is partial.** There has been no full WCAG audit.
- **Wording in the app.** The Security page still describes itself as "the current browser demo" and lists multi-user E2EE as "Not established". That text predates the encrypted messenger and does not match the rest of the product.
- **Platforms.** Verified on Windows with Docker Desktop. macOS and Linux are untested.

Not implemented: media end-to-end encryption, AI streaming, AI file analysis, conversation-wide summarization, persistent call history, and the autonomous security agents (auditor, sentinel and BUZZ guard) described in `.kiro/specs/security.md`. That document is a specification, and `server/src/agents/` is empty.

Planned next: independent review for hosted group messaging, physical-device media acceptance, latency work, and the deferred security remediation.

## Contributors and acknowledgments

- **Security, end-to-end encryption and UI:** Chuong Le
- **Database and schema:** Hung Nguyen
- **Full stack, realtime and Kiro integration:** Hiep Dao, Chuong Le
- Development support from Kiro, Codex and other AI coding tools, as described above.

Thanks to the open-source projects this builds on: Next.js, React, Socket.IO, LiveKit, SQLite and `better-sqlite3`, Express, Caddy, Playwright, Jest, NES.css and Lucide. The wordmark font [Bungee](https://github.com/djrrb/Bungee) and the body font [Space Grotesk](https://github.com/floriankarsten/space-grotesk) are used under the SIL Open Font License 1.1. The ghost mascot is original SecuBuzz artwork. Documentation graphics and their provenance are listed in [docs/assets/readme/ASSETS.md](docs/assets/readme/ASSETS.md). Earlier client engineering notes are kept in [docs/client-engineering-notes.md](docs/client-engineering-notes.md).

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Yahoo! Security Messenger Contributors, as written in the license file.

<div align="center">

<sub>SecuBuzz &middot; Where secrets never die.</sub>

</div>
