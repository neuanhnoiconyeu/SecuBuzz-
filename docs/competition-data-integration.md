# Competition DATA integration

## Database and recovery

Migration 26 adds an immutable `VoiceRooms.group_id`, scoped active-name indexes, and `GroupVoiceMediaGrants`. Existing community rows retain their IDs and a null group association. Room chat and its attachment references continue to use the original room IDs and tables. Migration 27 adds the append-only `GroupMessageEditRevisions` table and nonce-reuse guards across message and revision tables. Both migrations are pinned in both accepted histories.

The coordinated cold backup includes SQLite and private attachment volumes. The source and independently restored archives matched. The source ledger ended at 25 with SQLite integrity `ok` and zero foreign-key violations. A fresh migration to 27 applied 27 steps, and a separate restore of the v25 archive applied two. Both reruns applied zero steps. Both integrity checks returned `ok` with zero foreign-key violations, and all four historical Voice Room rows survived the upgrade.

Backup evidence and checkpoints are under `C:\Users\chuon\AppData\Local\Temp\secubuzz-takeover-20261130\`. The backup subdirectory contains the archives, checksums, mount and source manifests, independent restore checks and `rehearsal-v27.jsonl`.

## Group preferences

`GET /api/conversations/:id/group-preferences` returns `{ preferences: { id, themeId, nicknames, archived } }`. `PATCH` accepts an operation UUID and a theme identifier, up to two member nickname changes, or both. An alias of null clears it. A successful update also returns `changed`. An exact retry is safe, and a different patch with the same operation ID returns 409. Active group membership, targets, archive state and CSRF are checked inside the relevant DATA transaction. Disjoint concurrent updates compose. A committed change sends the allowed group devices a `conversation:updated` hint. The client reloads authorized preferences and also reconciles periodically.

The group and direct routes use the same theme, nickname, nickname-event and operation tables with independent conversation IDs. A nickname changes rendering only. Group message sender IDs, account profiles and key identity remain stable.

## Group Voice Room capability inventory

| Original capability | Group integration | Evidence |
| --- | --- | --- |
| List, create, details, rename, delete and owner label | Shared catalog with `groupId` query and independent room IDs. Active members create and read. Room creator and group managers rename and delete | DATA isolation and browser create, rename and details. DATA deletion |
| Unique room names | Case-insensitive within a group. Separate groups and the community can reuse a name | DATA integration test |
| Participant count and preview | LiveKit occupancy with per-viewer authenticated presence. Join-stage participants and account block filtering use the existing controls | Three-member browser count and outsider denial |
| Chat history, sends, edits and deletion | Original room chat service and message controls, with room-level audience checks. Includes history pagination and committed realtime hints | Room chat automated lifecycle, browser send, two-room history isolation |
| File and image attachment preview and download | Reused room attachment API, storage rules and renderers | API storage and authorization tests, browser text-file receipt |
| Voice note recording and playback | Original recorder, upload validation, remote blob and native playback controls | API media fixture passed. Synthetic browser recheck recorded, uploaded and played a note in another browser |
| Microphone, remote audio, mute and volume | Original persistent media controller and participant controls | Three-member browser audio and original controller tests |
| Camera and screen share with watch controls | Original track subscription, playback and viewer controls | Virtual Chrome fixtures delivered decoded remote camera and screen frames. Screenshots `24-group-camera-decoded.png` and `25-group-screen-decoded.png` |
| Lifecycle hints and polling | Authenticated creation, rename, deletion and message hints. The member-only presence snapshot reconciles separately | DATA-backed room scope and browser refresh paths |
| Floating controls and explicit leave | Workspace-owned controller and active-room dock | Browser navigation across Chats, Files and another group, followed by explicit leave |
| Administrative and participant management | Existing room-owner and group manager controls. Participant audio controls are local to the viewer | DATA role checks and original controller tests |

Catalog requests use `GET` and `POST /api/voice/rooms?groupId=<id>`, then `GET`, `PATCH` and `DELETE /api/voice/rooms/:id`. Group room IDs use the `groom-` prefix. Group room chat reuses `messages` and `attachments` below the same room path. Room chat is server-stored. LiveKit media uses transport encryption. Main Group Chat retains its existing end-to-end encrypted group epochs.

The competition Compose overlay disables both the historical community routes and the deterministic `group-<groupId>` admission path. Both paths remain available to explicitly compatible deployments through the existing voice setting and the `LEGACY_VOICE_ROOMS_ENABLED` switch. The frontend uses the matching `NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED` switch. The cutover was verified on the local stack, and historical schemas, records and attachments remain preserved.

## Group messaging contracts

`GET /api/groups/:id/messages/:storageId/receipts` returns the sender's per-member delivered/read projection subject to active group membership and message visibility. Removed accounts and other members cannot read the sender's projection. Existing per-group read positions still drive unread counts.

`PATCH /api/groups/:id/messages/:storageId` accepts `{ envelope, proof }` for sender-authored v3 text without attachments. The proof binds the new ciphertext hash, original message identity, sender, signer, operation UUID, revision number and previous hash. DATA rechecks the active signer, current membership and group epoch after async verification and before the write. The original signed message and its order remain intact. The client verifies the proof chain and latest ciphertext and records an authenticated revision head in IndexedDB. Confirmed hints contain message identity only.

Group reactions and pins reuse the existing message metadata endpoints. DATA checks active membership and the target's permitted history interval and requires a signed group message. Operation retries use existing revisions and UUIDs. Forwarding reuses the authorized destination session and the existing attachment uploader. Typing and BUZZ are ephemeral and require a valid session, group device and current group scope. Workspace notifications contain sender and group labels only.

## Media grants

The API checks session and room membership before signing a scoped media JWT. A final durable grant registration transaction rechecks active membership before the response. The grant stores a hashed LiveKit participant identity, room, account, session ID and retention deadline. The LiveKit sweep rereads grants every two seconds, rechecks members and sessions and retries failed evictions. Successful active grants extend their retention. Inactive entries age out and deleted rooms are reaped. The isolated replacement-bridge test confirms a persisted grant survives replacement and that session revocation triggers eviction with retry. The three-member browser test removed a member, kept the two remaining participants connected through a DATA worker replacement, and then removed one of them on sign-out.

LiveKit admission tokens retain their existing validity of up to 30 seconds. A token usable within that window can reconnect until LiveKit expires it, and the sweep rechecks the connected participant. The supported runtime uses one backend and its persistent SQLite volume. In the local Compose stack the backend container owns the network namespace used by Next and LiveKit. A backend worker reload can use the launcher’s `SIGHUP` handler to replace DATA while retaining the container and LiveKit listeners. A full container recreation restarts the dependent services as part of Compose reconciliation. Cross-replica enforcement and physical-device acceptance remain separate checks.
