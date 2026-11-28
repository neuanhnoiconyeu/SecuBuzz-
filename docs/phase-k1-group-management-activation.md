# Phase K1 - Group Management Activation

Status: **OWNER-APPROVED; AUTHORITATIVE GROUP MANAGEMENT ACTIVATED AND VERIFIED; GROUP MESSAGING OFF**

## Actual configuration contract

Verified in `DATA/server/features/config.js`:

- `GROUPS_API_ENABLED` - exact string `true` enables Group Management.
- `GROUP_MAX_MEMBERS`
- `GROUP_MAX_PENDING_INVITATIONS_PER_GROUP`
- `GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE`
- `GROUPS_API_GATE_RECORD` - required only in `NODE_ENV=production`, format `GR-...`.
- `GROUP_MESSAGING_ENABLED` stays `false`; it is a separate switch and is reported only while
  `GROUPS_API_ENABLED` is true.
- Invitation expiry is the fixed `INVITATION_EXPIRY_SECONDS` 604800 (7 days), not an environment
  setting.

Owner-approved configuration applied to the backend service:

```text
GROUPS_API_ENABLED=true
GROUP_MESSAGING_ENABLED=false
GROUP_MAX_MEMBERS=50
GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20
GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10
```

The values match the approved OD-08 policy values and the existing
`GR-GROUP-MANAGEMENT-2026-11-23` stage record. The stage record itself did not activate runtime;
the separate owner approval in this batch did.

## Isolated acceptance before activation

A disposable v19-compatible backend/frontend harness with the exact configuration above and a fresh
SQLite/attachment directory passed **15/15 checks**:

- group creation and invitations;
- accept and decline;
- owner/member list synchronization;
- rename propagation and member leave;
- outsider/declined membership read denial;
- Management available while encrypted messaging is disabled;
- reload and backend-restart persistence;
- desktop/mobile no-horizontal-overflow;
- no browser runtime exceptions.

Evidence: `client/tmp/k1-group-*/artifacts/k1-evidence.json`.

The separate isolated Submission MVP suite remains 43/43 with group messaging enabled in its
disposable harness; that is not evidence of authoritative group messaging activation.

## Authoritative activation performed

The approved configuration was added to `compose.yaml` and the containers were recreated without
rebuilding or deleting volumes:

```powershell
docker compose -p secubuzz- -f compose.yaml up -d --force-recreate --wait --wait-timeout 300
```

Actual runtime state after activation:

- `GROUPS_API_ENABLED`: **on**
- `GROUP_MESSAGING_ENABLED`: **off**
- `ATTACHMENTS_API_ENABLED`: **off**
- AI remote / LiveKit client flags: unchanged **false**
- Backend/frontend containers: healthy
- Database: migrations `0001-0019`, integrity `ok`, FK `[]`

## Authoritative browser acceptance

Using synthetic accounts on the authoritative v19 runtime, the following passed:

- group creation and invitation;
- invited non-member membership denial before acceptance;
- invitation acceptance and owner member list;
- Group Management enabled while Group Messaging remains disabled (disabled notice visible, no group
  message composer);
- group rename and member leave;
- removed-member membership denial;
- group persistence across reload;
- mobile layout without horizontal overflow;
- direct E2EE and encrypted attachment upload/download remain functional;
- direct session persists after reload;
- no browser runtime exceptions or plaintext request leakage.

Result: **15/15 authoritative checks PASS**.

## Activation and rollback procedure

Activation (already applied):

1. Owner approved this exact Group Management activation and the 50/20/10 values.
2. Add the five values to the backend environment in `compose.yaml`; leave
   `GROUP_MESSAGING_ENABLED=false`.
3. Recreate application containers with the command above.
4. Verify feature status, group management flows, disabled messaging notice, persistence and
   outsider denial.

Rollback:

1. Set `GROUPS_API_ENABLED=false` (or remove it) and keep `GROUP_MESSAGING_ENABLED=false`.
2. Recreate the backend/frontend containers with the same command.
3. Verify group management is unavailable and direct messaging remains unchanged.
4. Preserve all group rows, evidence and volumes; do not edit the migration ledger or use
   `docker compose down -v`.

## Current state

Group Management is enabled on the authoritative v19 local runtime. Group Messaging, canonical
attachments, AI remote, LiveKit and all unrelated gates remain off. No Group Messaging activation or
cryptographic protocol change occurred.
