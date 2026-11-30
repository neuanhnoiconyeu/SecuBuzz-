# Phase K - Consolidated External-Service Setup and Owner Checklist

Date: 2026-11-27
Status: **SETUP DOCUMENTATION ONLY; NO EXTERNAL SERVICE CONFIGURED, BILLED OR ACTIVATED**

This is the single actionable checklist for the owner. Never paste API keys into chat or commit
secrets. Use the server/platform secret store. Do not activate a service merely because its tests
pass.

## 1. Activation order and separation

1. Keep the base v19 application and Group Management as currently configured.
2. Configure only the service the owner has approved; use an isolated/disposable instance first.
3. Run the documented minimal smoke and record non-sensitive evidence.
4. Enable one service at a time; keep unrelated gates off.
5. Group Messaging is a separate security gate and must stay off unless OP-10, SR004, its Gate_Record
   and separate activation authorization are complete.

## 2. Gemini AI

### Verified model note

Official Google AI documentation checked 2026-11-27 lists `gemini-3.5-flash-lite` as a stable model
code. This does not establish project access, regional availability, price or quota. Do not invent
prices/limits; copy project RPM/RPD from AI Studio and configure a provider budget/alerts policy.

### Server environment

```text
AI_REMOTE_ENABLED=true
AI_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=<server secret>
AI_PROJECT_RPM=<real AI Studio project RPM>
AI_PROJECT_RPD=<real AI Studio project RPD>
AI_CONSENT_SECRET=<32-512 chars, shared>
AI_ALLOWED_ORIGINS=<exact HTTPS origin>
AI_QUOTA_SCOPE=<project scope>
AI_USER_RPM=3
AI_USER_RPD=25
AI_MAX_CONCURRENT=2
AI_MAX_INPUT_CHARS=8000
AI_MAX_OUTPUT_TOKENS=2048
AI_TIMEOUT_MS=12000
```

Client: `NEXT_PUBLIC_AI_REMOTE_READY=true` only after server validation. Run
`npm run ai:check-config` in `server/`; it is network-free and redacts secrets.

Smoke: synthetic text → consent disclosure → one summarize/chat request → verify result, one usage
reservation, no logs containing text/key/tokens; test cancel, provider error, quota and Messenger
context rejection. No owner messages or attachments.

Rollback: set both remote flags false; recreate; revoke key if needed; keep usage counters.

## 3. LiveKit direct calls, screen sharing and Voice Rooms

### Options

- Managed LiveKit Cloud, or
- self-hosted LiveKit behind WSS/TURN.
- Local optional overlay: `compose.calls.yaml` plus
  `docker/secrets/livekit/backend.env`/`config.yaml` created by `node docker/init-livekit.cjs`.
  The overlay is not required for the base app and is not active in authoritative v19.

### Configuration

```text
LIVEKIT_ENABLED=true
LIVEKIT_URL=wss://<exact-livekit-host>
LIVEKIT_API_KEY=<server secret>
LIVEKIT_API_SECRET=<server secret>
```

Client: direct call/LiveKit flags and public WSS URL. Exact `AUTH_ALLOWED_ORIGINS`, CSP/connect-src,
TURN/ICE reachability. Catalog/legacy rooms may use `LIVEKIT_ROOM_CONVERSATIONS` only under their
existing contract.

### Verification

- Voice/video call, ring, accept, decline, cancel, hangup, mute/camera, permission denial, reconnect,
  cleanup.
- Screen share start/stop/permission/call-end cleanup.
- Token scope/lifetime, outsider/block/session revocation denial.
- Voice Room joined as a community room only after the owner approves that policy; delete/revocation
  cleanup; max 32 / 300 s empty / 30 s departure settings reviewed.
- Hardware checklist: two physical devices, real mic/camera/screen; no claim from synthetic tests.

Media E2EE is **not implemented**; LiveKit transport encryption is not end-to-end media encryption.
No external LiveKit/TURN was configured or called.

**2026-11-28 local activation:** authoritative local direct calls are active through the reviewed
`compose.calls.yaml` overlay and pinned LiveKit `1.13.11` on loopback. Community voice rooms remain
disabled through the independent `VOICE_ROOMS_ENABLED` / `NEXT_PUBLIC_VOICE_ROOMS_ENABLED` gates.
Physical two-device hardware, native screen-picker Stop-sharing, WSS/TURN and any public deployment
remain pending. See `docs/phase-k5-authoritative-livekit-activation-report.md` and
`docs/phase-k6-completion-report.md`.

## 4. Resend password recovery

```text
PASSWORD_RESET_EMAIL_PROVIDER=resend
RESEND_API_KEY=<server secret>
PASSWORD_RESET_EMAIL_FROM=<verified sender>
PASSWORD_RESET_APP_ORIGIN=<exact HTTPS origin>
PASSWORD_RESET_TTL_SECONDS=900
```

Setup: verify sender/domain in Resend; store key server-side; set exact app origin; keep generic
forgot responses/rate limits; run capture-provider tests; obtain separate authorization for one
real email to an owner-controlled mailbox. Verify expiry, single use, session revocation, existing
device preservation and that a new unenrolled browser cannot recover encrypted history.

**Batch 3 fix:** browser forgot/reset requests are now proxied by `client/authProxy.cjs`; browser
capture recovery passed 9/9. No real email was sent.

**K7 finalization (2026-11-28):** capture-provider recovery, reset session revocation, active-call
termination, E2EE device/history preservation and recovery UI acceptance all pass. The Resend adapter
is ready with mock success/failure and a placeholder-only example at `docker/resend.env.example`.
Real credentials, verified sender/domain, exact HTTPS origin and one authorized real-email smoke
remain PENDING; real delivery is disabled.

Rollback: disable provider/remove key; recreate; existing tokens expire; do not delete accounts or
browser keys.

## 5. Common safety rules

- Use exact HTTPS origins in production; loopback HTTP only for explicit development.
- Keep credentials server-side; never `NEXT_PUBLIC_*` secrets.
- Do not log prompts/outputs, recovery tokens, session/CSRF material, LiveKit JWTs or API keys.
- No billable request, real email, external infrastructure or production gate without separate owner
  authorization.
- Preserve v19/v16/legacy volumes; no destructive migration/retention.
- Group Messaging remains off independently of AI/media/recovery readiness.

## 6. Owner sign-off checklist

- [ ] Gemini project/key/model access, project RPM/RPD, budget/terms, data-disclosure review.
- [ ] Gemini exact origin, secret storage, live-smoke window and rollback owner.
- [ ] LiveKit hosting choice, credentials, WSS/TURN, CSP and budget/plan review.
- [ ] Two-device hardware call/screen-share and community Voice Room audio/ICE acceptance.
- [x] Voice Room access policy finalized as authenticated community rooms; private/group-scoped and legacy mappings remain off. Physical/activation approval still pending.
- [ ] Resend verified sender/domain, key, exact origin and real-email smoke recipient.
- [ ] Production HTTPS origin/certificate acceptance.
- [ ] Group Messaging OP-10/SR004/Gate_Record decision (separate).
- [ ] Separate Git commit/push/PR authorization.

## 6. K8 final external readiness (2026-11-28)

- Gemini: production countTokens counter implemented and mock-verified; live execution remains OFF
  pending eligible credentials, terms/billing, model/quota verification, exact HTTPS origin and an
  authorized live smoke.
- Resend: capture/mock acceptance complete; real delivery remains OFF pending verified sender/domain,
  server-only key, exact HTTPS origin and one authorized real-email smoke.
- LiveKit: direct calls/screen sharing active locally; Community Voice Rooms remain OFF pending
  physical two-device/ICE acceptance and separate owner activation.

## 7. Voice Rooms local activation (2026-11-28)

Community Voice Rooms are active on the loopback local runtime after authoritative 19/19 acceptance.
Physical two-device audio/ICE remains pending before public release. Gemini live and real Resend
remain disabled. Active startup uses the four overlays (calls + group messaging + voice rooms).
