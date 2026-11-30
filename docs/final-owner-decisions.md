# SecuBuzz — Final Owner Decisions

One packet for every remaining decision. Recommendations are advisory; the owner decides. No decision
below was made on the owner's behalf, and nothing was activated or deployed.

## D1. MVP-SR-004 — group AEAD/nonce key separation
- **Context**: the same raw 32-byte group epoch key feeds AES-256-GCM content and the HMAC nonce key.
  The epoch/envelope has no key-schedule marker, so separating keys changes how every epoch is
  interpreted.
- **Recommended**: approve a versioned `keySchedule` design (raw-v1 for existing epochs, hkdf-v2 for new
  epochs) with deterministic vectors and historical-compatibility tests; implement only after OP-10.
- **Alternative**: accept the current shared-key derivation with a written rationale.
- **Impact**: any compatible implementation is a protocol change affecting group messaging only; it does
  not block the restricted submission.
- **Prerequisites**: OP-10 review; migration/compat plan; client+server release coordination.

## D2. Proposed post-MVP deferrals (confirm or change)
AI streaming; AI document/attachment analysis; conversation-wide summarization; Group Voice Rooms;
media E2EE; persistent call history; canonical DB-5/DB-6; A1 format-2; Node 26 migration; Task 8.54/F01;
enterprise scalability; standalone sent-file deletion for all recipients.
- **Recommended**: confirm all as deferred; none is required for the restricted submission.
- **Impact**: each remains unclaimed in marketing/acceptance.

## D3. Gemini provider configuration, budget and terms
- **Context**: AI is implemented and mounted but off; a real call needs `GEMINI_API_KEY`,
  `AI_PROJECT_RPM`/`AI_PROJECT_RPD` copied from AI Studio, `AI_CONSENT_SECRET`, and exact
  `AI_ALLOWED_ORIGINS`. Free-tier data may be used by Google; the UI discloses this.
- **Recommended**: keep `AI_REMOTE_ENABLED=false` for the restricted release; when approved, provide a
  project key, real per-project quotas, and accept the provider retention/terms.
- **Impact**: AI cost/quota protection is only meaningful with real provider limits.
- **Prerequisites**: secrets management; live smoke with a small authorized request; owner approval.

## D4. Actual AI user/project quotas
- `AI_USER_RPM=3`, `AI_USER_RPD=25`, `AI_MAX_CONCURRENT=2` are policy defaults. Project RPM/RPD must be
  the real AI Studio values (no invented numbers). **Recommended**: confirm project limits before enabling.

## D5. LiveKit hosting model
- **Recommended**: managed LiveKit Cloud for the MVP (fastest, handles TURN/scaling); alternative:
  self-host the pinned LiveKit server (as `compose.calls.yaml` does locally) behind WSS with TURN.
- **Impact**: production image does not include a LiveKit server; either choice needs a public `wss://`
  URL, `LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET`, ICE/TURN and CSP/network review.
- **Prerequisites**: credentials in server secrets only; two-user real-hardware acceptance.

## D6. Media encryption expectation
- **Context**: calls use WebRTC transport encryption to the SFU; there is **no media E2EE**. Message E2EE
  is independent and unchanged.
- **Recommended**: accept transport-encrypted (non-E2EE) calls for the MVP with accurate UI wording and
  no E2EE claim; treat media E2EE as a separate future project.
- **Alternative**: require media E2EE before any call activation (significant new work).

## D7. Trusted HTTPS for production-image browser verification
- **Context**: production enforces HTTPS origins and `__Host-` Secure cookies; a full production-image
  browser E2E needs a trusted local certificate (host CA) or a staging HTTPS domain. Installing a CA or
  disabling validation was not done.
- **Recommended**: provide a temporary isolated staging HTTPS origin (preferred) or authorize a scoped,
  removable local CA for the verification only.
- **Impact**: closes the last production-image browser E2E gap; does not change application controls.

## D8. Real-hardware call acceptance
- **Recommended**: two physical devices/browsers, real mic/camera, on the chosen LiveKit host; verify
  voice, video, screen share, mute, reconnect, hang-up, block-ends-call, logout-ends-call.
- **Prerequisites**: D5 hosting + credentials; owner or delegate participation.

## D9. Independent OP-10 review
- **Recommended**: commission OP-10 against `docs/od19-review-package.md` (corrected) and the remediation
  reports before any public group messaging or risk acceptance.
- **Impact**: required gate; AI-assisted work is not a substitute.

## D10. Feature activation order
- **Recommended**: (1) restricted submission (current defaults) → (2) AI Remote → (3) direct 1:1 calls →
  (4) group messaging after OP-10 + Gate_Record → (5) group Voice Rooms only with its own policy approval.
- **Prerequisites**: each step needs its own acceptance evidence and owner authorization.

## D11. Git integration
- **Recommended**: review the changed-file inventory, commit in the proposed groups (AI integration,
  migration/store, tests, docs), open a PR against the submission branch, and keep `client/tmp/`,
  generated `tsconfig.tsbuildinfo`, `railway.toml` and evidence out of the commit.
- **Note**: nothing was committed/pushed/merged in this batch.

## D12. Public deployment authorization
- **Recommended**: authorize deployment only after D7/D9/D10 prerequisites; start with the restricted
  configuration and staged activation. No infrastructure was provisioned.
