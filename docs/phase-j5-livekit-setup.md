# Phase J5 — LiveKit Direct Calls Setup Guide

Status: **NOT ACTIVATED; OWNER/EXTERNAL PREREQUISITES**

## Server-only configuration

- `LIVEKIT_ENABLED=true` only in the authorized environment.
- `LIVEKIT_URL=wss://<exact-livekit-host>`; local development may use the pinned
  `compose.calls.yaml` overlay.
- `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` in server/platform secrets only.
- `AUTH_ALLOWED_ORIGINS` must contain the exact browser origin; keep CSRF/Origin validation unchanged.
- CSP/connect-src must permit the LiveKit WSS origin; TURN/ICE must be reachable.
- Direct client flags: `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true`,
  `NEXT_PUBLIC_LIVEKIT_ENABLED=true`, `NEXT_PUBLIC_LIVEKIT_URL` matching the public WSS endpoint.

## Hosting choices

- Managed LiveKit Cloud, or
- Self-hosted pinned LiveKit behind WSS with TURN. The production application image does not include
  a LiveKit server.

## Local overlay

`compose.calls.yaml` is optional and requires:

- `docker/secrets/livekit/backend.env`
- `docker/secrets/livekit/config.yaml`

Initialize with `node docker/init-livekit.cjs`; do not commit secret material. The overlay is not
required for the base Afterlife runtime and is not used by the authoritative v19 stack.

## Required acceptance

1. Two physical devices/browsers with real mic/camera.
2. Authorized outgoing call, incoming ring, accept/decline/cancel/end.
3. Voice, video, mute, camera off, reconnect and cleanup.
4. Screen share start/stop, permission denial and call-end cleanup.
5. Blocked user and session/logout revocation behavior.
6. Token scope/lifetime and unauthorized join rejection.
7. Confirm UI does not claim media E2EE; LiveKit is transport-encrypted to the SFU only.
8. Record evidence; activation requires owner approval and the feature matrix update.
