# Phase K2 Source Snapshot Manifest

Generated: 2026-11-27
Purpose: reproducible source snapshot for the proposed SR004/OP-10 review basis.

## Snapshot identity

- Repository: `<LOCAL_PATH>`
- Branch: `feat/submission-mvp`
- Base integrated commit: `49eb3c4`
- Worktree: uncommitted Phase J/K remediation and documentation changes
- Authoritative runtime: v19 Docker Compose, `http://localhost:3001`
- Group protocol: `<APPLICATION_VOLUME>` v1; envelope v3; key schedule raw-v1
- Group Management: enabled (50/20/10)
- Group Messaging: disabled
- No commit, push, merge or deployment

The full git state is not captured here as a commit because Git operations are unauthorized. This
manifest pins the actual file contents used for the review. Reproduce each hash with:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath <path>
```

Excluded: generated `client/tsconfig.tsbuildinfo`, temporary browser profiles/evidence under
`client/tmp`, `node_modules`, `.next*`, and all Docker/private data.

## Source and test hashes

| File | SHA-256 |
| --- | --- |
| `client/src/groups/groupCrypto.ts` | `[snapshot digest withheld]` |
| `client/src/groups/groupSession.ts` | `[snapshot digest withheld]` |
| `client/src/groups/groupApi.ts` | `[snapshot digest withheld]` |
| `client/src/groups/groupRealtime.ts` | `[snapshot digest withheld]` |
| `client/src/groups/groupModel.ts` | `[snapshot digest withheld]` |
| `server/src/e2ee/groupProtocol.ts` | `[snapshot digest withheld]` |
| `server/src/e2ee/groupRegistration.ts` | `[snapshot digest withheld]` |
| `server/src/e2ee/groupEpochs.ts` | `[snapshot digest withheld]` |
| `server/src/e2ee/groupEnvelope.ts` | `[snapshot digest withheld]` |
| `server/src/e2ee/groupEvaluation.ts` | `[snapshot digest withheld]` |
| `server/src/e2ee/groupVerifier.ts` | `[snapshot digest withheld]` |
| `server/src/e2ee/codec.ts` | `[snapshot digest withheld]` |
| `server/src/e2ee/signatures.ts` | `[snapshot digest withheld]` |
| `DATA/server/e2ee/groupService.js` | `[snapshot digest withheld]` |
| `DATA/server/e2ee/groupDirectory.js` | `[snapshot digest withheld]` |
| `DATA/server/e2ee/protocol.js` | `[snapshot digest withheld]` |
| `DATA/server/groups/service.js` | `[snapshot digest withheld]` |
| `DATA/server/routes/groups.js` | `[snapshot digest withheld]` |
| `DATA/server/messaging/group.js` | `[snapshot digest withheld]` |
| `DATA/server/database/migrations/0017-group-key-epochs.sql` | `[snapshot digest withheld]` |
| `shared/groupRealtimeProof.ts` | `[snapshot digest withheld]` |
| `client/src/groups/__tests__/groupCrypto.test.ts` | `[snapshot digest withheld]` |
| `client/src/groups/__tests__/groupPending.test.ts` | `[snapshot digest withheld]` |
| `server/test/e2ee/group-protocol.test.ts` | `[snapshot digest withheld]` |
| `server/test/integration/group-device-realtime.test.ts` | `[snapshot digest withheld]` |
| `DATA/tests/groups-e2ee.test.js` | `[snapshot digest withheld]` |
| `DATA/tests/groups-http.test.js` | `[snapshot digest withheld]` |
| `docs/phase-k2-sr004-key-schedule-proposal.md` | `[snapshot digest withheld]` |
| `docs/phase-k2-op10-independent-review-package.md` | `[snapshot digest withheld]` |
| `docs/phase-k2-group-messaging-gate-record.md` | `[snapshot digest withheld]` |

This is a review snapshot, not a release commit. Any review must be repeated if these files change.
