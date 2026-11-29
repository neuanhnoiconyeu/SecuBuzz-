# GROUP-MESSAGING Gate Record - Phase K2 Draft

Status: **NOT APPROVED / NO-GO FOR ACTIVATION**

Record ID (proposed): `GR-GROUP-MESSAGING-PHASE-K2-20261127`

This is a prepared gate record, not an owner approval or independent review.

## 1. Exact revision and versions

- Repository: `<LOCAL_PATH>`
- Branch: `feat/submission-mvp`
- Base integrated merge: `49eb3c4`
- Worktree: Phase J/K uncommitted changes (no commit/push)
- Authoritative runtime: local Docker Compose v19, `http://localhost:3001`
- Group protocol: `<APPLICATION_VOLUME>` version 1
- Message envelope: version 3
- Key schedule: raw-v1 (same raw epoch key for AES-GCM and HMAC nonce derivation)
- Database: migrations `0001-0019`, integrity `ok`, FK `[]`
- Group Management: `GROUPS_API_ENABLED=true`, limits 50/20/10
- Group Messaging: `GROUP_MESSAGING_ENABLED=false`

## 2. Security approvals

| Requirement | Status |
| --- | --- |
| OP-10 independent group E2EE review | **NOT APPROVED** |
| MVP-SR-004 key-schedule decision | **OPEN / OWNER DECISION** |
| Group Management Gate_Record `GR-GROUP-MANAGEMENT-2026-11-23` | Stage approved; local runtime activation separately owner-approved |
| GROUP-MESSAGING Gate_Record (this record) | **NOT APPROVED** |
| No self-approval of OP-10 | Enforced; this document is AI-assisted preparation only |

MVP-SR-004 proposal: `docs/phase-k2-sr004-key-schedule-proposal.md`. Recommended Option B with an
explicit protocol version boundary; not implemented pending owner and independent review.

## 3. Required environment configuration

When approved for the intended environment:

```text
GROUPS_API_ENABLED=true
GROUP_MESSAGING_ENABLED=true
GROUPS_API_GATE_RECORD=GR-GROUP-MANAGEMENT-2026-11-23   # production gate record
GROUP_MAX_MEMBERS=50
GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20
GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10
```

The current local authoritative runtime intentionally keeps `GROUP_MESSAGING_ENABLED=false`.
Required additional config: exact `AUTH_ALLOWED_ORIGINS`, session/CSRF settings, group messaging
limits, the production Gate_Record for any enabled group switch in production, and a tested group
key verifier/directory composition. No test-only verifier is allowed in production.

## 4. Database compatibility

- `0012-groups.sql`, `0017-group-key-epochs.sql` are forward-only and applied.
- Group devices, wraps, epochs, proofs, messages, membership and attachments are retained under
  authorization/trigger constraints.
- No new migration is required for raw-v1 activation.
- A future hkdf-v2 schedule may require a forward migration after 0019; no ledger edit or historical
  rewrite.
- Historical ciphertext/epochs must remain readable according to the approved policy.

## 5. Required browser and security acceptance

Before activation:

- Browser group E2EE: device registration, epoch publication, text/attachment round trip, reload,
  reconnect, duplicate suppression.
- Membership invitation/acceptance/removal and key rotation; removed member loses future keys/history/
  attachments.
- Revoked device loses delivery and new-epoch access; per-delivery device authorization.
- Stale epoch/revision and malformed signature/wrap/envelope rejection.
- Concurrent epoch/membership operations and restart persistence.
- Nonce-reservation failure and uncertain/pending retry behavior.
- No plaintext/key leakage to the server or logs.
- Isolated Submission MVP target: 43/43; server/client group security suites; DATA group suites;
  migration subset 216/216; full current regression.

## 6. Monitoring and observability

Monitor without logging content/secrets:

- group verification refusal reasons and counts;
- epoch publication duplicates/refusals;
- realtime delivery withheld/authorization failures;
- device revocation and socket closure;
- pending/retry and stale-state rates;
- group attachment denials/quotas;
- database integrity/foreign keys and restart health;
- feature-status values and config errors (no secrets).

## 7. Activation procedure

1. Obtain OP-10 review outcome and written MVP-SR-004 decision.
2. Complete this Gate_Record and owner approval; obtain separate activation authorization.
3. Configure the intended environment exactly; preserve exact Origin/CSRF/HTTPS policy.
4. Deploy server support before client features; verify protocol/capability readiness.
5. Enable Group Messaging only in the approved environment; keep canonical DB6/AI/LiveKit unchanged.
6. Run the full group browser acceptance and security regression.
7. Record evidence and stop on any failure.

## 8. Rollback procedure

1. Set `GROUP_MESSAGING_ENABLED=false` immediately; preserve `GROUPS_API_ENABLED` according to the
   approved management policy.
2. Recreate backend/frontend containers without deleting volumes:
   `docker compose -p secubuzz- -f compose.yaml up -d --force-recreate --wait --wait-timeout 300`.
3. Verify group message endpoints return fail-closed feature unavailable and direct messaging/auth
   remain healthy.
4. Preserve epochs, wraps, proofs, messages, attachments and audit evidence; do not edit the ledger,
   delete data or rewrite ciphertext.
5. Investigate and obtain owner approval before re-attempt.

## 9. Residual risks / limitations

- Raw-v1 shared-key schedule (MVP-SR-004) until owner/review decision; proposed hkdf-v2 not implemented.
- OP-10 independent review absent.
- Historical epochs remain readable to devices that already held them; removed/revoked devices cannot
  gain new access, but historical access cannot be retroactively revoked.
- TOFU direct-device trust remains; no independent identity verifier.
- No media E2EE; group Voice Rooms are out of scope/deferred.
- Group delivery/realtime and attachment authorization depend on current DATA state; operational
  monitoring is required.
- A1 format-2 37 TODO cases remain deferred and are not group-messaging acceptance.

## 10. Decision

**NO-GO for Group Messaging activation** at this record. Group Management remains active; Group
Messaging remains off until OP-10, MVP-SR-004, owner Gate_Record approval, separate activation
authorization and the required acceptance evidence are complete.

## 11. K2 review refinement and production-gate separation

- K2-R01..R07 responses: `docs/phase-k2-design-refinement.md`.
- Review source snapshot: `docs/phase-k2-source-snapshot-manifest.md`.
- Group Management's `GR-GROUP-MANAGEMENT-2026-11-23` does not authorize Group Messaging.
- GROUP-MESSAGING remains NO-GO pending OP-10, SR004 owner decision (recommended Option B with
  explicit v2/v4), a separate approved Gate_Record, migration/rollback readiness if hkdf-v2 is
  implemented, and separate activation authorization.
- The current runtime remains raw-v1 and `GROUP_MESSAGING_ENABLED=false`.

## 12. Restricted local MVP scope revision (2026-11-28)

- Owner explicitly authorized functional Group Messaging for the restricted local hackathon MVP.
- Temporary SR004 Option A selected: retain raw-v1; residual risk accepted for local demonstration.
- OP-10 independent review remains **NOT PERFORMED / NOT PASSED**.
- Public Group Messaging release remains **NOT AUTHORIZED**.
- Local overlay `compose.group-messaging.yaml` sets `GROUP_MESSAGING_ENABLED=true` and local record
  `GR-GROUP-MESSAGING-LOCAL-MVP-20261128`.
- Production Gate_Record/HTTPS/public requirements are unchanged.
- No migration, protocol change or cryptographic rewrite was made.
- Decision record: `docs/phase-k2-group-messaging-local-mvp-decision.md`;
  activation: `docs/phase-k2-group-messaging-activation-report.md`.
