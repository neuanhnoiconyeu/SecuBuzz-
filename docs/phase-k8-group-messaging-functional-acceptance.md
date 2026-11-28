# Phase K8 - Group Messaging Functional Acceptance

Status: **PASS FOR RESTRICTED LOCAL MVP; SR004 DEFERRED; OP-10 NOT PERFORMED**

Date: 2026-11-28
Authoritative runtime: v20 at `http://localhost:3001`
Group Messaging: `GROUP_MESSAGING_ENABLED=true` (local overlay only)
Evidence:
`tmp/k8/evidence/authoritative-group-smoke.json` (12/12),
`tmp/k8/evidence/group-three.json` (17/17),
`tmp/k8/evidence/isolated-full-group-suite.log` (40 functional checks passed before a harness-only restart-navigation failure).

## 1. Authoritative actual-application smoke (12/12)

Two synthetic members on the authoritative runtime plus a synthetic outsider:

- feature-status reports Group Messaging on;
- group creation through the real UI;
- invitation and acceptance; member count visible;
- first encrypted group message established the epoch and decrypted for both members;
- group attachment uploaded through the real browser and downloaded with exact SHA-256 bytes;
- outsider group-key and history access denied (404);
- group rename;
- backend restart: group history and attachment persisted and decrypted after reload;
- member leave and owner membership count updated;
- no browser runtime errors.

This proves Group Messaging works on the actual local application, not only an isolated fixture.

## 2. Isolated three-participant acceptance (17/17)

Fresh disposable accounts and database:

- three participants join one group;
- Alice, Bob and Charlie each send messages; all three decrypt every message;
- group attachment exact-byte recovery;
- dark theme and desktop/mobile no-overflow checks;
- owner removes Charlie; removed member key/history access denied;
- Bob leaves; owner sees membership removal;
- no plaintext group content in HTTP bodies or WebSocket frames;
- no browser runtime errors.

## 3. Reused isolated full workflow

The existing submission workflow exercised 40 functional checks before its test-only restart
navigation step failed: group creation, invitation, realtime delivery, duplicate suppression,
encrypted group file, reconnect, in-flight upload cancellation not committed, File Center group
file, rename, member leave, epoch rotation and removed-member denial.

The restart-navigation failure was a harness page-navigation issue, not a product assertion. Restart
persistence was separately accepted on the authoritative runtime.

## 4. Behavior notes

- Group chat lives in the Groups workspace; the current UI exposes group name, member count, live
  delivery state and encrypted history. It does not expose a separate group unread counter or message
  preview list; no such behavior is claimed.
- Pending/retry and upload-cancellation behavior is covered by the isolated workflow and client
  group-pending tests.
- Group messages use existing raw-v1 epoch keys, protocol v1 and envelope v3. Historical messages
  remain unchanged.
- Removed members lose future keys/history access; already downloaded content cannot be revoked.

## 5. Scope statement

This acceptance supports the restricted local MVP only. It does not constitute OP-10, does not
resolve SR004, and does not authorize public Group Messaging release.
