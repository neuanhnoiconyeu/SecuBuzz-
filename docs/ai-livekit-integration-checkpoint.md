# AI & LiveKit integration audit — checkpoint

Workspace: `<LOCAL_PATH>` · branch `feat/submission-mvp` · HEAD `0071b58`.
Audit-only batch: no source, migration, gate or policy changes; no commit/push/deploy.

## Recovery summary

- The teammate's LiveKit implementation **is present and tracked** in the current branch
  (`shared/livekit.ts`, `server/src/livekit/{config,directCalls,http,index}.ts`,
  `server/src/calls/{config,protocol,router,validation,index}.ts`, `client/src/voice/*`,
  `client/src/calls/*`, `compose.calls.yaml`, `docker/init-livekit.cjs`, docs). It is wired into the
  DATA runtime by `server/src/data/bridge.ts` and `DATA/server/app.js` (`/api/calls/token`).
- The AI implementation (Phase 9A/9B) is tracked (`server/src/ai/*`, `client/src/ai/*`,
  `client/src/components/ai/*`). The backend handler is **not mounted** by any running host.
- Both are disabled by the approved release gates (`AI_REMOTE_ENABLED=false`,
  `LIVEKIT_ENABLED=false`, `NEXT_PUBLIC_AI_REMOTE_READY=false`, `NEXT_PUBLIC_LIVEKIT_ENABLED=false`).

## Status by subsystem

| Subsystem | Status | Notes |
| --- | --- | --- |
| AI Hub UI + local demo provider | IMPLEMENTED, VERIFIED (tests) | Tasks: chat/summarize/rewrite/translate/action_items/explain |
| AI remote provider (client) | IMPLEMENTED, VERIFIED (tests) | `NEXT_PUBLIC_AI_REMOTE_READY` gate; consent+CSRF; no streaming |
| AI backend handler/service | IMPLEMENTED, VERIFIED (tests) | Privacy refuses Messenger context; quotas/breaker/consent |
| AI runtime integration | **NOT INTEGRATED** | No host mounts `createAiHttpHandler`; no `/api/ai` route |
| Direct 1:1 calls (LiveKit) | IMPLEMENTED, VERIFIED (local) | Token via DATA-authorized `/api/calls/token`; signaling; room lifecycle |
| Group Voice Rooms | PARTIAL / BLOCKED | `/api/voice/token` requires owner `authorizeRoom`; not supplied → 503 |
| Media E2EE | NOT IMPLEMENTED | WebRTC transport encryption to SFU only (documented) |

## Verification plan

- Server: AI folder tests; `livekit.test.ts`, `direct-calls.test.ts`, `direct-call-media.test.ts`,
  `direct-call-client.test.ts`, `data/calls.test.ts`.
- Client: AI tests (`provider`, `remoteAIProvider`, `useAIWorkspace`, `AIHub`, `remoteAIHub`,
  `messengerAI`); calls/voice tests (`directCallMachine`, `directCallUI`, `liveDirectCalls`,
  `livekitConnection`, `useLiveKitConnection`, `callingCapability`).
- No external Gemini request; tests use mocks. No LiveKit credentials available.

## Verification results (2026-11-26)

- Server AI suite (`node --test test/ai/**/*.test.ts`): **137/137 pass**, 0 fail.
  Evidence `client/tmp/audit-ai-server.log`.
- Server LiveKit/direct-call suite (`livekit`, `direct-calls`, `direct-call-media`,
  `direct-call-client`, `data/calls`): **49/49 pass**, 0 fail. Evidence `client/tmp/audit-livekit-server.log`.
- Client AI + calls + voice (`jest --maxWorkers=2`): **19 suites, 194/194 pass**.
  Evidence `client/tmp/audit-client-ai-calls.log`.
- No external Gemini request, no billable call, no LiveKit credentials; production-image HTTPS browser
  E2E remains blocked by the certificate-trust constraint from the prior batch.

## Final status

- AI: implemented + tested; backend **not mounted**; disabled by gate; Messenger content refused
  server-side (E2EE preserved).
- LiveKit direct 1:1 calls: implemented + integrated + locally verified; disabled by gate. Group Voice
  Rooms blocked (missing `authorizeRoom`); no media E2EE; no call history.
- Deliverable: `docs/ai-livekit-integration-audit.md`.

## Blockers / owner decisions

- AI requires mounting the handler in the combined runtime + durable usage store + `AI_CONSENT_SECRET`
  and Gemini key/quotas (owner/DB team).
- LiveKit direct calls require `LIVEKIT_ENABLED=true` + URL + key/secret (owner) and a managed/self-hosted
  LiveKit server (production image does not include one).
- Group Voice Rooms require an owner `authorizeRoom` policy that respects group membership and the
  remediated device-aware auth; group messaging remains disabled.
- No media E2EE; must not be represented as E2EE calls.
