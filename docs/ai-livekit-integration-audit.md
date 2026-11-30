# SecuBuzz — AI Assistant & LiveKit Integration Audit

Audit-only batch. No application source, migration, feature gate or policy was modified; nothing was
committed, pushed, merged or deployed. This is not independent OP-10 approval.

- Workspace `<LOCAL_PATH>` · branch `feat/submission-mvp` · HEAD `0071b58`
- Approved release gates preserved: `GROUPS_API_ENABLED=true`, `GROUP_MESSAGING_ENABLED=false`,
  `ATTACHMENTS_API_ENABLED=false`, `AI_REMOTE_ENABLED=false`, `LIVEKIT_ENABLED=false`.

## 1. Executive summary

- **AI**: The assistant UI, the local demo provider, the full remote (Gemini) client and the complete
  server AI API (privacy, consent, quotas, breaker, single-call adapter) exist and pass their suites.
  The AI **server handler is not mounted by any running host**, and the client remote flag is off, so
  real-account remote AI is unavailable. Messenger content is refused server-side by design, so AI
  never sees E2EE conversations.
- **LiveKit**: The teammate's calling implementation **is present and integrated** into the current
  branch and the DATA runtime. Authenticated **direct 1:1 voice/video/screen calls** are implemented
  and were locally verified against a real LiveKit SFU (synthetic media). **Group Voice Rooms are
  blocked** (missing owner `authorizeRoom` policy; flags off). There is **no media E2EE** — only WebRTC
  transport encryption to the SFU.
- Both features remain **off by gate**. Enabling them is an owner/deployment decision plus small,
  well-scoped integration work; the implementations do not need rebuilding.

## 2. Existing AI implementation inventory

| Area | Status | Location / references |
| --- | --- | --- |
| AI Hub UI (chat + tools, history) | IMPLEMENTED AND VERIFIED (tests) | `client/src/components/ai/AIHub.tsx`, `AIChatHistory.tsx`; mounted in `MessengerApp.tsx:344`, nav `MainNavigation.tsx` (`'ai'`) |
| Provider factory / selection | IMPLEMENTED | `client/src/ai/demoAIProvider.ts:61` — demo in dev demo sessions, remote only with `NEXT_PUBLIC_AI_REMOTE_READY==='true'` + API session, else unavailable |
| Local demo provider | IMPLEMENTED AND VERIFIED | `client/src/ai/demoAIProvider.ts` |
| Remote provider (client) | IMPLEMENTED AND VERIFIED | `client/src/ai/remoteAIProvider.ts` — `/api/ai/consent` then `/api/ai/requests`, CSRF meta, same-origin, abort, no streaming |
| Request execution (consent, 15 s deadline, cancellation) | IMPLEMENTED AND VERIFIED | `client/src/ai/executeAIRequest.ts`, `useAIWorkspace.ts` |
| Server HTTP handler | IMPLEMENTED AND VERIFIED (tests); **NOT MOUNTED** | `server/src/ai/http.ts` (`createAiHttpHandler`), exported as `<APPLICATION_VOLUME>/ai` |
| Pipeline service | IMPLEMENTED AND VERIFIED | `server/src/ai/service.ts` (validate → privacy → breaker → consent → reserve → one call → release) |
| Privacy rules | IMPLEMENTED AND VERIFIED | `server/src/ai/privacy.ts` — refuses any request with `conversationId`; credential scan |
| Consent tokens | IMPLEMENTED AND VERIFIED | `server/src/ai/consent.ts` — disclosure, payload digest, HMAC, TTL |
| Gemini adapter | IMPLEMENTED AND VERIFIED (mocked) | `server/src/ai/gemini.ts`; no live request in tests |
| Usage/quota/breaker | IMPLEMENTED (memory store only) | `server/src/ai/usage.ts` — per-project/user RPM/RPD, concurrency, breaker; durable store missing |
| Configuration/validation | IMPLEMENTED AND VERIFIED | `server/src/ai/config.ts`, `configReport.ts`, `checkConfig.ts`, `ai:check-config` |

Not integrated: no host imports `createAiHttpHandler`; there is no `/api/ai` route in the DATA runtime.

## 3. AI capability matrix

| Capability | Status | Notes |
| --- | --- | --- |
| Assistant interface | IMPLEMENTED AND VERIFIED | Mounted in Messenger; visible to real accounts but shows unavailable while remote flag is off |
| SecureBot / @Secu chat | IMPLEMENTED (demo + remote contract) | Remote disabled by gate |
| Remote AI backend | IMPLEMENTED BUT UNVERIFIED at runtime | Handler exists; **not mounted**; `AI_REMOTE_ENABLED=false` |
| Model provider integration | IMPLEMENTED (Gemini only) | `gemini-3.5-flash-lite`; server-side key; mocked tests only |
| Streaming responses | NOT IMPLEMENTED | `supportsStreaming=false`; single response |
| Conversation summarization | PARTIAL | Task exists, but Messenger `conversationId` is refused server-side → only user-pasted text; cannot summarize E2EE conversations |
| Message drafting/rewriting | IMPLEMENTED (supplied text) | `rewrite` with tones |
| Translation | IMPLEMENTED (supplied text) | Fixed language set |
| Document question answering | NOT IMPLEMENTED | No document/file ingestion |
| File analysis | NOT IMPLEMENTED | Attachments are never decrypted or sent to AI |
| Task/action-item extraction | IMPLEMENTED (supplied notes) | `action_items` |
| Explain/simplify | IMPLEMENTED (supplied text) | `explain` |
| Error handling | IMPLEMENTED AND VERIFIED | Fixed codes, retryability map |
| Cancellation/retry | IMPLEMENTED | AbortSignal + 15 s deadline; no automatic provider retry |
| Authentication | IMPLEMENTED (handler) | Requires session resolver + CSRF verifier adapters (owner) |
| Rate limiting | IMPLEMENTED (handler) | In-process token bucket + per-user/project quotas |
| Request size limits | IMPLEMENTED | 64 KiB body, input chars/output tokens caps |
| Usage/cost controls | IMPLEMENTED (memory) | Quotas + breaker; durable store missing |
| Feature gate | DISABLED BY FEATURE GATE | `AI_REMOTE_ENABLED=false`, `NEXT_PUBLIC_AI_REMOTE_READY=false` |

## 4. AI privacy and security assessment

- **Origin of requests**: browser → same-origin `/api/ai/consent` and `/api/ai/requests`; only the
  server calls Google (`generativelanguage.googleapis.com`). The browser never sees the key.
- **Provider**: Gemini only. **Credentials remain server-side** (`config.ts` keeps key/secret private;
  a boundary test forbids Google URLs/keys in client sources).
- **E2EE integrity**: `privacy.ts` **refuses any request carrying `conversationId`** and refuses
  credential-like text. The Messenger hides AI handoffs when the provider refuses Messenger content
  (`supportsMessengerContent=false`). AI **cannot** silently read encrypted conversations, keys, epoch
  keys or attachment plaintext; it only receives text the user explicitly pastes/selects.
- **Explicit authorization**: per-request consent checkbox with a disclosure, a server-issued consent
  token bound to the session, payload digest and disclosure version, plus a single-use nonce.
- **Data handling**: no persistence of prompt/response; logs carry reason codes only. Requests are
  bounded (64 KiB, 12 s provider timeout, 15 s client deadline) and cancellable.
- **Output rendering**: responses are treated as text (no HTML injection path found in the UI).
- **Account/conversation authorization**: handler requires session + CSRF + origin; quotas are
  per-user; conversation content is out of scope by policy.
- **Residual**: enabling AI requires mounting the handler with real session/CSRF adapters and a durable
  usage store. Do not relax the `conversationId` refusal to obtain "summarize this chat".

## 5. Existing LiveKit implementation inventory

| Area | Status | Location / references |
| --- | --- | --- |
| LiveKit client SDK integration | IMPLEMENTED AND VERIFIED | `client/src/voice/livekitConnection.ts`, `useLiveKitConnection.ts`; lazy-loaded SDK, session generations |
| Direct-call signaling | IMPLEMENTED AND VERIFIED | `server/src/calls/router.ts`, `shared/directCalls.ts`; invite/accept/decline/cancel/end, ring timeout, max accepted, terminal TTL, caps |
| Incoming call UI / accept / decline | IMPLEMENTED AND VERIFIED | `client/src/calls/*`, `client/src/components/calls/IncomingCallNotification.tsx`, `DirectCallLayer.tsx` |
| Server token issuance | IMPLEMENTED AND VERIFIED | `server/src/livekit/config.ts` (`issueDirectCallToken`), `server/src/livekit/http.ts`, mounted via `server/src/data/bridge.ts` + `DATA/server/app.js` `/api/calls/token` |
| Room lifecycle | IMPLEMENTED AND VERIFIED | `server/src/livekit/directCalls.ts` — create (max 2) / delete, race-safe |
| Voice calling | IMPLEMENTED AND VERIFIED (local real SFU) | Phase 10C synthetic microphone |
| Video calling | IMPLEMENTED AND VERIFIED (local real SFU) | synthetic camera |
| Screen sharing | IMPLEMENTED | grant `SCREEN_SHARE`; client controls |
| Microphone/camera controls, device permissions | IMPLEMENTED AND VERIFIED | mute/unmute, camera on/off, retry on permission denial |
| Connection recovery / participant state | IMPLEMENTED AND VERIFIED | reconnect, speaking rings, audio renderer, fullscreen |
| Group calling (Voice Rooms) | PARTIAL / BLOCKED | Client UI + `/api/voice/token` handler exist; `authorizeRoom` policy missing → 503; flags off |
| Call history | NOT IMPLEMENTED | In-memory terminal records only; no DB table |
| Automated tests | VERIFIED | server 49/49, client 194/194 (see §12) |

## 6. Teammate implementation location

The calling implementation is **committed/tracked in the current branch** (present at baseline HEAD):
`shared/livekit.ts`, `shared/directCalls.ts`, `server/src/livekit/*`, `server/src/calls/*`,
`server/src/data/calls.ts`, `server/src/data/bridge.ts`, `DATA/server/app.js`, `client/src/voice/*`,
`client/src/calls/*`, `client/src/components/calls/*`, `compose.calls.yaml`, `docker/init-livekit.cjs`,
`docs/livekit.md`, `docs/authenticated-direct-calls.md`, `docs/direct-call-*.md`. It is wired into the
combined DATA runtime (`bridge.ts` installs the handler; DATA exposes `/api/calls/token`). No missing
branch or commit was found; nothing needs recovery from a remote branch for the code itself.

## 7. Calling capability matrix

| Capability | Status | Notes |
| --- | --- | --- |
| 1:1 voice call | IMPLEMENTED AND VERIFIED (local) | Gated by `LIVEKIT_ENABLED`/client flags |
| 1:1 video call | IMPLEMENTED AND VERIFIED (local) | Camera optional |
| Screen sharing | IMPLEMENTED | Direct-call grant |
| Caller invitation / ringing | IMPLEMENTED AND VERIFIED | Socket signaling, DATA-authorized |
| Accept / decline / cancel / hang up | IMPLEMENTED AND VERIFIED | Role-checked events |
| Missed/timeout/expiry | IMPLEMENTED | Ring timeout, accepted max duration |
| Group calls | BLOCKED | Voice Rooms need `authorizeRoom`; group messaging off |
| Call history | NOT IMPLEMENTED | Not persisted |
| Media E2EE | NOT IMPLEMENTED | Transport encryption only |
| Feature gate | DISABLED BY FEATURE GATE | `LIVEKIT_ENABLED=false`, client flags false |

## 8. LiveKit security assessment

- **Token issuance** is server-side only, requires origin + session + CSRF, derives identity from the
  authenticated session (never client claims), binds direct-call tokens to `callId` + `userId`, allows
  only caller/recipient, only when the call is `accepted`, TTL ≤ 30 s, grants only mic/camera/screen
  publish and subscribe (no data/admin/recording/listing).
- **Authorization**: direct calls use DATA's live direct-conversation policy
  (`interactionAllowed`, type `direct`, exactly two participants, actor a participant) plus the
  realtime block index and room grant; signaling events are role-checked (recipient accepts/declines,
  caller cancels/ends). Media token endpoint re-checks the call and live authorization.
- **Room scoping/lifecycle**: per-call hashed room, `maxParticipants: 2`, deleted on end (twice, to
  defeat a slow create); participant identity is a hash of `callId`+`userId`.
- **Group Voice Rooms**: token handler requires an owner-supplied `authorizeRoom`; the DATA bridge does
  **not** supply it, so `/api/voice/token` fails closed (503). Conversation membership alone is not
  accepted as media authority.
- **Revocation**: short token TTL plus room deletion on call end; **no instant JWT revocation** and no
  propagation of logout/expiry/block/membership revocation to already-joined media participants.
- **Credential handling**: key/secret server-only (`LiveKitConfig` private fields), excluded from
  logs/JSON; client receives only the public WSS URL and a short token.
- **Encryption**: WebRTC **transport** encryption to the SFU only. **No media E2EE** (no frame-level
  keys). Docs state this explicitly; it must not be marketed as E2EE calling.
- **Compatibility with remediated device-aware group auth**: direct calls are independent of group
  device binding and remain compatible. If group Voice Rooms are enabled, `authorizeRoom` must combine
  group membership with the device-aware/revocation policy; this is unimplemented.

## 9. Core messaging compatibility

- Auth/session: AI and LiveKit both reuse the existing session cookie, CSRF proof and origin allowlist;
  no duplicate auth path.
- Direct E2EE: AI refuses Messenger content; calling media is separate from message encryption (no key
  copy/reset). Compatible.
- Group E2EE / device revocation: AI never receives group content; direct calls do not touch epoch
  keys. Voice Rooms would need device-aware group policy (see §8). No conflict found.
- Realtime/Socket.IO: call signaling and buzz reuse the authenticated realtime server; no second server.
- File Center/attachments: AI does not read attachments; calls do not touch the attachment ledger.
- Route ownership: AI wants same-origin `/api/ai/*` (not mounted); LiveKit owns `/api/calls/token`
  (mounted) and `/api/voice/token` (fail-closed). No overlap with existing routes.
- Feature gates/persistence: AI/LiveKit gates respected; no schema changes required for calling; AI
  durable usage store would add persistence.

## 10. Deployment architecture

- Current production image (single Railway container, Caddy → DATA/realtime + Next) sets AI/LiveKit off
  and needs neither credential. AI is an optional unmounted Node module; no Python service exists.
- **AI deployment** requires: mounting `createAiHttpHandler` in the combined Node runtime; real
  session resolver + CSRF verifier (reuse DATA auth); a durable `AiUsageStore` (SQLite table or
  equivalent); `AI_CONSENT_SECRET` shared across processes; Gemini key + project quotas; exact
  `AI_ALLOWED_ORIGINS`; outbound egress to Google. No extra container is strictly required.
- **LiveKit deployment** requires a LiveKit server: managed LiveKit Cloud **or** self-hosted (the
  production image does not include one; `compose.calls.yaml` is a local-only dev overlay). Needs
  public `wss://` URL, API key/secret, ICE/TURN for NAT, CSP/network review, and a revocation strategy.
  No additional persistent storage is required by the current code.
- Verified vs assumed: token issuance/room lifecycle are verified by tests/local runs; production
  public-network audio/video, TURN traversal and hardware devices are **not** verified.

## 11. Environment variable inventory (no secret values)

Server-only:

| Variable | Purpose | Req | Secret | Validation | Gate dependency |
| --- | --- | --- | --- | --- | --- |
| `AI_REMOTE_ENABLED` | Master AI gate | opt | no | exact `true` | AI |
| `AI_PROVIDER` | `gemini` | when on | no | enum | AI |
| `GEMINI_MODEL` | model id | when on | no | exact allowed | AI |
| `GEMINI_API_KEY` | provider key | when on | **yes** | 20–512 printable | AI |
| `AI_PROJECT_RPM` / `AI_PROJECT_RPD` | Google project quotas | when on | no | 1–100000 | AI |
| `AI_USER_RPM` / `AI_USER_RPD` | per-user quotas | opt | no | bounded | AI |
| `AI_MAX_CONCURRENT` / `AI_MAX_INPUT_CHARS` / `AI_MAX_OUTPUT_TOKENS` / `AI_TIMEOUT_MS` | limits | opt | no | bounded | AI |
| `AI_QUOTA_SCOPE` | quota scope id | opt | no | identifier | AI |
| `AI_ALLOWED_ORIGINS` | exact origins | when on | no | exact list | AI |
| `AI_SESSION_COOKIE` | cookie name | opt | no | identifier | AI |
| `AI_CONSENT_SECRET` | consent HMAC | prod when on | **yes** | 32–512 | AI |
| `AI_LOCAL_DEV_MEMORY_QUOTA` | dev-only memory quota | dev | no | exact `true` | AI |
| `LIVEKIT_ENABLED` | master media gate | opt | no | exact `true` | LiveKit |
| `LIVEKIT_URL` | SFU WSS URL | when on | no | URL; prod requires `wss` | LiveKit |
| `LIVEKIT_API_KEY` | signing key id | when on | **yes** | printable | LiveKit |
| `LIVEKIT_API_SECRET` | signing secret | when on | **yes** | ≥32 chars | LiveKit |
| `LIVEKIT_ROOM_CONVERSATIONS` | Voice Rooms room→conversation map | Voice Rooms | no | JSON, bounded | Voice Rooms |

Client (build-time, public, non-secret): `NEXT_PUBLIC_AI_REMOTE_READY`,
`NEXT_PUBLIC_LIVEKIT_ENABLED`, `NEXT_PUBLIC_LIVEKIT_URL`, `NEXT_PUBLIC_DIRECT_CALLS_ENABLED`
(falls back to `NEXT_PUBLIC_LIVEKIT_ENABLED`). Dev-harness only: `<APPLICATION_VOLUME>`,
`DEV_CALLS_BACKEND_URL`, `NEXT_PUBLIC_DEV_CALLS_ENABLED`.

Loader guards: AI refuses any `NEXT_PUBLIC_*` name containing `GEMINI` or equal to the key, and
`NODE_TLS_REJECT_UNAUTHORIZED=0` when enabled. LiveKit rejects credentials in client env by design.

## 12. Test results

| Suite | Command | Result |
| --- | --- | --- |
| Server AI | `node --test test/ai/**/*.test.ts` | **137/137 pass**, 0 fail |
| Server LiveKit/direct calls | `livekit`, `direct-calls`, `direct-call-media`, `direct-call-client`, `data/calls` | **49/49 pass**, 0 fail |
| Client AI + calls + voice | `jest --maxWorkers=2 src/ai src/components/ai src/calls src/voice src/messaging/__tests__/callingCapability.test.ts` | **19 suites, 194/194 pass** |

Evidence logs: `client/tmp/audit-ai-server.log`, `client/tmp/audit-livekit-server.log`,
`client/tmp/audit-client-ai-calls.log`. No external Gemini request and no billable call was made; no
LiveKit credentials were available, so live-network calling was not re-run (existing Phase 10C local
evidence and `docs/authenticated-direct-calls.md` are the authority for real-media verification).

## 13. Confirmed integration gaps

1. **AI handler not mounted** — no `/api/ai` route; real-account AI unavailable. (`server/src/ai/*`
   exists; `createAiHttpHandler` imported only by its own index/test.)
2. **AI durable usage store** missing (memory store only).
3. **AI production config** absent (consent secret, Gemini key, project quotas, exact origins).
4. **AI streaming and file/document analysis** not implemented; Messenger content intentionally refused
   (keep the refusal; it protects E2EE).
5. **LiveKit server not deployed**; no credentials; direct calls gated off.
6. **Group Voice Rooms `authorizeRoom` policy** missing → group calling fails closed.
7. **No media E2EE**; **no call history**; **no live media revocation propagation** beyond room delete.
8. **Production-image HTTPS browser E2E** for either feature remains blocked by the prior certificate
   trust constraint.

## 14. Remaining implementation roadmap

- **Batch A — AI Remote completion**: mount `createAiHttpHandler` in the combined runtime; implement a
  durable `AiUsageStore`; add production config (`AI_CONSENT_SECRET`, key, quotas, origins); surface AI
  Hub for real accounts when `NEXT_PUBLIC_AI_REMOTE_READY`; keep Messenger-content refusal. Acceptance:
  `/api/ai` reachable same-origin, consent+quota enforced, no E2EE content accepted, tests + privacy
  regression green. Owner: DB/API team + Kiro.
- **Batch B — Existing LiveKit integration**: deploy a LiveKit server (managed or self-hosted), set
  `LIVEKIT_*` + `NEXT_PUBLIC_DIRECT_CALLS_ENABLED`/URL; run two-user real-hardware voice/video/screen
  acceptance; add logout/expiry/block revocation propagation; optionally persist call history. Do not
  rebuild the working direct-call code. Owner: LiveKit teammate + infra.
- **Batch C — Cross-feature security/integration verification**: AI privacy vs E2EE; calling
  authorization vs device-aware group policy; route ownership; rate limits; no duplicate services.
- **Batch D — Production HTTPS verification**: resolve the trust/TLS constraint (owner) and run
  production-image browser E2E for messaging + AI + calls.
- **Batch E — Release approval and deployment**: owner decisions, OP-10, Gate_Record, staged enablement.

## 15. Required owner decisions

1. Whether/when to enable AI and LiveKit for public use; provider and budget (Gemini free tier terms).
2. Hosting model for LiveKit (managed vs self-hosted) and network/TURN plan.
3. Whether media E2EE is required (not implemented; significant work) or transport encryption is
   accepted for calls.
4. Group Voice Rooms policy (`authorizeRoom`) and whether group calling is in scope while group
   messaging is disabled.
5. Authorization for a trusted local CA / production-image HTTPS browser verification.
6. Keep or change the AI Messenger-content refusal (recommendation: keep).

## 16. Required teammate coordination

- **LiveKit teammate**: production hosting, credentials handoff (secret-managed), real-hardware
  acceptance, revocation propagation design, call-history decision.
- **Database/API team**: mount the AI handler in the combined runtime, implement the durable usage
  store, provide session/CSRF adapters, and add any persistence.
- **QA**: two-user real-media and AI consent/quota acceptance after enablement.

## 17. Release blockers

- Public AI and LiveKit remain **disabled** and are blocked on the gaps in §13 (mounting/deploy,
  credentials, revocation, owner decisions). These do not block the current submission MVP, which runs
  with both off.
- Production-image HTTPS browser verification (previous batch) remains blocked on the trust constraint.
- OP-10 and the `GROUP-MESSAGING` Gate_Record remain pending; MVP-SR-004 remains an owner decision.

## 18. Recommended next batch

**Batch A (AI Remote completion) first**, because it is small, self-contained and preserves E2EE; then
**Batch B (LiveKit deploy + acceptance)** using the teammate's existing code. Run **Batch C** alongside
both, and only then **D/E**. Do not enable either feature in production until the owner approves and the
corresponding acceptance completes.
