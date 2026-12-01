# SecuBuzz competition remediation

## Progress ledger

| Milestone | Result | Recovery checkpoint |
| --- | --- | --- |
| Takeover | Inspected feature branch, compose stack, Direct and Group Chat, original Voice Rooms, staged DATA work and local voice wrapper | 00 |
| Group workspace | Viewport grid, group search and list, compact header, timeline and anchored composer | 01-group-workspace |
| Group Info and parity | Focusable panel, management dialogs, encrypted shared files, role controls, replies, drafts, quick emoji and authorized read position | 02-group-info-and-parity |
| Persistent media | Workspace-hosted group media, minimized dock, explicit conflict controls and server eviction | 03-persistent-group-media |
| Messaging feedback | Pending text on both transports, early composer clear and draft recovery | 04-messaging-feedback |
| Acceptance | Authoritative Docker rebuild, full regression logs and browser evidence | 05-browser-and-call-fixes, 06-final-acceptance |

Branch at takeover was `feat/competition-deployment` at `092b40d`. The index already held 171 changed paths, with additional unstaged and untracked work. Checkpoints under `%TEMP%\secubuzz-takeover-20261130` preserve the base HEAD, separate staged and worktree binary patches, status and copies of untracked files. The checkpoint script creates a fresh destination per milestone. For recovery, start from the recorded HEAD in a separate checkout, apply the index patch with `git apply --index`, apply the worktree patch with `git apply`, then restore the matching untracked copies. Keep the original working tree available for comparison.

## Owner issues

| Issue | Cause | Resolution and status |
| --- | --- | --- |
| A. Group Chat layout | Page-level scrolling and permanently stacked administration below a fixed-height chat window | Group grid dedicates scroll regions to the list, timeline and Group Info. The composer stays with the conversation. Group Info is collapsed initially, opens from the header and fills the workspace on mobile. |
| B. Voice Rooms migration | Deterministic group room ID plus a community-only persistent catalog and room chat | Dedicated room dialog and existing media controls implemented for one authorized room per group. Multiple rooms, room management, room chat and community entry removal remain dependent on DATA. |
| C. Nicknames and themes | DATA's preferences resolver requires an authenticated direct conversation | Group Info exposes supported customization actions. Group theme and nickname editing, persistence and synchronization remain blocked on a group preferences contract. |
| D. Messaging responsiveness | Composer and sender feedback waited for encryption, acknowledgment and history refresh. Group recipient also had a fixed refresh delay | Both text composers clear early and show a pending row keyed by the outgoing message ID. Failure preserves the draft. The Direct Chat history refresh runs independently of send completion and the group callback drops the fixed 120 ms delay. Performance measurements remain a distinct acceptance requirement. |
| E. Voice Room lifetime | The media controller belonged to the selected group component | The authenticated messenger hosts media above section and group navigation. Close minimizes to a dock with microphone, camera, restore and leave actions. Active room identity stays bound until explicit leave or media cleanup. |

See the [feature parity matrix](group-chat-parity-matrix.md) for messaging contracts and gaps.

## Group Voice Rooms migration

| Original capability | Group implementation and verification |
| --- | --- |
| Catalog, create, rename, delete and ownership | Authorized group header resolves the current group's deterministic room. The existing community catalog, ownership checks, idempotent creation and tombstones still serve community rooms. Group room persistence and management require DATA. |
| Pre-join occupancy and participants | Reuses `useRoomPresence` with per-viewer server projection. Group rooms stay out of catalog broadcasts. The original participant tiles show actual remote participants and speakers after joining. |
| Join, leave, token issuance and reconnection | Reuses `useLiveKitConnection`, `useLiveVoiceRoom` and `VoiceRoomPanel`. DATA rechecks authenticated, active, unarchived group membership at issuance. Explicit leave and authenticated workspace disposal stop media. |
| Media controls | Reuses the microphone, camera, video, screen share viewer, audio playback, active speaking and participant volume/mute controls. Browser and automated results below track which controls were exercised. |
| Persistent media and minimization | The authenticated messenger owns the group session. The group presentation can close while the media and audio output stay mounted. A second-room attempt requires leaving the active room. The workspace also prevents starting or answering a private call while room media is active and displays the reason. |
| Room text, editing, attachments and voice notes | Original community chat and media use their own authorized DATA catalog rows and routes. The group room has no row in that catalog. Pending group-room-backed authorization and persistence. |
| Realtime room lifecycle and moderation | The original community service continues to authorize room events and owner actions. Group catalog lifecycle, room events, manager moderation and scoped chat need first-class DATA rooms. |
| Authorization and eviction | Server records current group media grants in memory keyed by room and LiveKit identity. Every two seconds it checks the participant's DATA session and active group membership and retries failed evictions. The existing LiveKit JWT is usable until its short admission lifetime expires. Group admission is rechecked when the app requests a new token. Grants are process-local, so continuous enforcement across backend restarts or replicas remains open. |
| Security disclosure | Group messages and attachments retain E2EE. Group room media uses LiveKit transport encryption. Existing community room chat uses its existing transport and storage security. |

Community history and existing entry points remain available under the original feature gate pending a verified replacement. Private calls keep their own media runtime and overlay. No DATA files or storage contracts were changed.

## DATA authorization needed for completion

1. **Group themes and nicknames.** `DATA/server/conversations/service.js` resolves the current `PATCH /api/conversations/:id/preferences` and nickname events through the direct conversation and participant contract. Add a group-authorized preference read/write and event projection using active group membership and actor/target validation in the same transaction. Reuse the existing theme IDs, nickname validation, operation IDs, group-scoped persistence, identity preservation and shared nickname event semantics. Tests must cover cross-group and direct isolation, outsider and removed-member denials, retry idempotency, reload and two-member synchronization.
2. **Multi-room catalog and room chat.** `DATA/server/voice/rooms.js` persists community rows in `VoiceRooms`. `DATA/server/voice/chat.js` validates the existing room namespace and authorizes via that catalog for history, sends, edits, deletes and attachment operations. Add group ownership of room rows, independent room IDs, name uniqueness within a group and audited CRUD. Preserve legacy room rows and the community catalog. Apply group-role and active membership checks to catalog reads, each room action, chat and attachment paths, room events and token admission. Reuse the original chat/media workflow behind the new scope. Tests must prove outsider and removed-member denials everywhere, two rooms within one group, unrelated-group isolation, room-level isolation, persistence, concurrent updates and deletion cleanup.
3. **Remaining messaging parity.** Group get-receipts G25 in `DATA/server/messaging/group.js` explicitly returns 503. A scoped projection is needed to show per-member statuses. Authenticated group edit, reactions, pins, forwarding, background typing and BUZZ or notifications need approved group contracts and group-specific authorization and fanout tests. Group unread list counts and read-position writes already exist.

The first two dependencies block competition completion. After owner authorization and DATA implementation, wire the shared customization dialogs and room catalog/chat presentation, verify authorization with multiple groups and an outsider, then remove the standalone entry point and gate legacy routes while preserving historical records.

## Measurement procedure

Run `node client/scripts/verify-competition-remediation.cjs before` and `after` against the matching builds, or run `acceptance` for the browser and media checks. A Playwright init script records synthetic WebRTC traffic counters. The timing probe uses performance timestamps for Enter, the first sender row, composer clear, the confirmed sender row and first recipient row. It emits numeric timings only. The confirmed row is a UI observation after acknowledgment, so it also includes browser scheduling. A valid measurement uses one cold message and twelve warm messages per scope. The initial localhost attempts did not produce a valid pre-change sample set. Fixture registration hit the DATA IP bucket, and an earlier run stopped while one peer's composer was disabled. The development frontend bind mounts its source, so subsequent runs characterize the current build.

## Runtime and evidence

The authoritative stack was rebuilt using `compose.yaml`, `compose.calls.yaml`, `compose.group-messaging.yaml` and `compose.voice-rooms.yaml` under project `secubuzz-`. The browser runs against `http://localhost:3001`. The backend and frontend are healthy. LiveKit is running and returned HTTP 200 on loopback port 7880. The original `secubuzz-afterlife-sqlite-v20` and `secubuzz-afterlife-private-storage-v20` volumes remain mounted. Group API and messaging, direct calls, Voice Rooms and encrypted attachments follow the same activated local scopes. Remote AI remains gated. Existing Railway and Gemini work remains staged as it was at takeover. This task did not publish or activate a hosted release.

Browser screenshots and test logs are under `tmp/competition-remediation/`. Evidence uses synthetic accounts on the authoritative stack. Playwright checked desktop at 1440×920 and mobile at 390×740 and observed no document overflow in the group workspace. Browser checks used two authorized group members and a third account outside the group. The outsider was denied token admission and could not see that room's presence. The running group room showed two participants and carried synthetic audio in both directions. The session survived Chats, Files, another group and presentation close. Explicit leave removed the dock. The server integration fixture separately checked eviction after both a membership removal and session logout.

| Requested capture | Evidence |
| --- | --- |
| 1–3. Desktop and Group Info | `01-desktop-group.png`, `01-desktop-group-dark.png`, `02-desktop-group-info.png`, `03-group-customize.png` |
| 4–6. Group nickname and theme | Group preferences dependency above |
| 7. Group Voice Rooms | `07-group-voice-discovery.png` |
| 8–9. Multiple rooms and creation | Group catalog dependency above |
| 10. Connected room | `10-active-group-voice.png` |
| 11. Group room chat | Group room-chat dependency above |
| 12–13. Persistent controls | `12-voice-persists-direct.png`, `13-voice-persists-other-group.png` |
| 14. Direct Chat after standalone entry removal | Removal follows the verified group replacement |
| 15. Floating private call | `15-floating-private-call.png` |
| 16–18. Mobile group, info and room | `16-mobile-group.png`, `17-mobile-group-info.png`, `18-mobile-voice.png` |

Synthetic audio, video, screen-share and direct-call display verification describe browser behavior. Physical-device checks require human acceptance.

## Verification results

- Client TypeScript and ESLint passed. Server TypeScript passed. Targeted client runs passed group workspace and message handling, persistent community voice and Direct Chat compatibility, and private-call display and runtime verification.
- The full client run covered 177 suites and 1,790 tests. It had 1,786 passes, one assertion that still expected a send without a message ID and three persistent-voice timeouts. After updating the assertion, all nine suites and 109 tests passed in a serial recheck, including persistent voice and the private-call suites. The subsequent browser-driven call overlay fix passed its three targeted suites and 12 tests. The final group panel and security disclosure check passed five suites and 13 tests.
- The full server run reported 646 passes, 37 historical TODOs and one timing assertion in periodic access revalidation. The test now waits for Bob's actual grant update and passes in isolation. The 27-test LiveKit suite passed, and the isolated group integration also passed server removal of connected participants after membership or session revocation.
- Browser private-call acceptance used a real signaling and LiveKit connection with synthetic devices. Two-way audio, document height, the four display modes and hang-up passed. The original height increase came from the Afterlife theme overriding fixed placement and rendering the disclosure in document flow.
- Screen captures are in the evidence directory above. Group audio, occupancy and persistence passed on a completed browser run. A separate run obtained HTTP 200 room tokens but failed to connect, so browser media admission also has an intermittent failure under repeated local testing.

## Working tree and continuation

The initial index and current index patches have matching hashes. The changed-file inventory, staged and unstaged changes, and untracked paths are recorded in `tmp/competition-remediation/git-status.txt` and in the final checkpoint. All new work is in the working tree. The authoritative application is left running with its existing data mounts.

For a continuation, review the measurement and browser JSON results first. Complete any missing local camera, screen share, encrypted messaging, attachment and physical-device checks with trusted fixtures. Run the DATA-backed acceptance cases after authorized group preferences and group Voice Room catalog/chat contracts land. The existing checkpoint can be reapplied without replacing user history or volumes.

## Final measurement and acceptance status

One cold and twelve warm group text sends completed in headless Chrome against the authoritative Windows Docker development stack while other regression jobs were running. The sender and recipient were enrolled synthetic accounts. All timing values are milliseconds.

| Group Chat metric | Cold | Warm median | Warm p95 |
| --- | ---: | ---: | ---: |
| Sender row first rendered | 73 | 97 | 191 |
| Composer cleared | 73 | 97 | 191 |
| Sender row confirmed | 4,914 | 1,924 | 6,514 |
| Recipient row rendered | 14,782 | 6,490 | 20,030 |

The group timing targets remain open. The group measurements characterize this run only. Exact socket ACK and server persistence duration were outside the browser measurements. The Direct Chat fixture hit contact key review and did not produce a valid timing series. There is no valid paired before/after sample set.

Group camera and screen share controls ran in the browser, and the remote screen appeared in the watch list. The synthetic run did not confirm decoded remote video frames for either source. Two-way synthetic room audio passed in an earlier run. The latest run confirmed two participants, persistent controls and explicit leave, while its unmute locator timed out. Physical devices, private video and private screen share still need owner acceptance.

The full DATA run was still running its independent-process concurrency property tests at handoff. Its live log is `tmp/competition-remediation/data-regression.log`. The targeted DATA-backed voice and authorization integration cases ran to completion.

## December 1 authorized DATA continuation

The owner authorized additive DATA and integration changes. The later evidence in this section supersedes the November 30 measurement and implementation status above. The [DATA integration report](competition-data-integration.md) documents migrations, routes, room capability coverage, authorization and media lifecycle. The [group parity matrix](group-chat-parity-matrix.md) tracks the shared chat features.

| Milestone | Implementation and evidence |
| --- | --- |
| Preservation | Saved separate index and worktree patches and untracked files. Cold backups and independent restores matched |
| Preferences | Group-scoped aliases and themes with idempotency, active membership, concurrent updates, UI dialogs and reload reconciliation |
| Room catalog and chat | Multiple independently authorized rooms using the existing catalog, realtime hints, chat, file, voice and media infrastructure |
| Messaging parity | Sender-only receipts, signed edits, versioned reactions and pins, destination-encrypted forwarding, typing, BUZZ and background notifications |
| Media authorization | Durable room/session grants and periodic recheck with failed-eviction retry. An isolated replacement bridge confirmed restart recovery |
| Runtime | Both authoritative Docker volumes retained. Backend and frontend healthy at `http://localhost:3001`. LiveKit available on port 7880 |

### Preservation and runtime evidence

The authoritative ledger upgraded from 25 to 27. Before and after, SQLite integrity was `ok` and the foreign-key check found zero violations. The preserved baseline included 21 users, 21 credential records, 25 encrypted message rows, 14 groups, two attachment rows, four historical voice rooms, 29 direct devices and 12 group devices. The comparison found zero missing or changed records for the checked fields. The two original encrypted attachment files matched byte-for-byte by SHA-256. Synthetic acceptance added later rows without replacing the starting data.

Results are in `tmp/competition-remediation/authorized-runtime-integrity.json`, `authorized-runtime-volumes.txt`, `authorized-historical-records.json` and `authorized-attachment-integrity.json`. The stack uses `secubuzz-afterlife-sqlite-v20` and `secubuzz-afterlife-private-storage-v20`. Fresh and restored migration rehearsal results are under the backup checkpoint.

### Paired messaging measurements

Each conversation type used one cold send and 12 warm sends in separate enrolled Chrome contexts on the Windows Docker runtime. Both runs reused the authorized synthetic accounts. Direct key review matched the peer fixture's active device directory before acceptance. The UI observations come from a browser mutation observer. Socket measurements correlate outgoing `message:send`, its exact Socket.IO ACK and the peer's incoming event in memory, with only aggregate durations saved. The v26 measurements preceded the final signed-edit migration and also preceded the reversion of a Direct Chat receive optimization that changed unread accounting.

| Scope and metric | Before cold | After cold | Before warm median / p95 | After warm median / p95 |
| --- | ---: | ---: | ---: | ---: |
| Direct first row | 50 | 99 | 71 / 169 | 121 / 165 |
| Direct composer clear | 50 | 99 | 71 / 169 | 121 / 165 |
| Direct sender confirmed UI | 1,351 | 1,544 | 1,841 / 2,517 | 1,719 / 2,735 |
| Direct recipient row | 2,857 | 3,451 | 4,270 / 6,281 | 3,859 / 5,357 |
| Group first row | 50 | 48 | 65 / 126 | 84 / 128 |
| Group composer clear | 50 | 48 | 65 / 126 | 84 / 128 |
| Group sender confirmed UI | 2,144 | 3,744 | 973 / 1,871 | 1,319 / 1,874 |
| Group recipient row | 5,837 | 5,773 | 3,428 / 5,561 | 3,571 / 4,606 |

All values are milliseconds. The actual v26 warm Socket.IO ACK was 82 / 127 ms for Direct Chat and 76 / 189 ms for Group Chat. Time to socket emission was 1,566 / 2,591 ms direct and 1,151 / 1,723 ms group. Recipient event to rendered row was 2,199 / 3,154 ms direct and 2,291 / 2,950 ms group. The ACK criterion passed in this run. Sender feedback and recipient rendering missed the targets. Key preparation, encryption, DATA authorization and SQLite persistence still need independent stage attribution. History-request timing is supported by the updated probe. The timing artifacts are `messaging-before.json` and `messaging-after.json` under `tmp/competition-remediation/`.

### Browser acceptance and remaining checks

Two-member group customization and three-member room flows confirmed themes, aliases, reload persistence, catalog create, rename and delete, room chat text and file receipt, room isolation, audio, occupancy, navigation persistence, explicit leave and disconnection after membership revocation. The browser denied outsiders' catalog, token and room-chat access. Two enrolled browsers verified encrypted group delivery, edit, reaction, delivery receipts, pin, forward, typing, BUZZ and background notification. Private-call evidence confirms two-way audio, camera, screen sharing, normal document height and all four display modes.

The updated virtual camera and screen source produced decoded remote frames for Group Voice Rooms and private calls. The same synthetic run recorded and played a room voice note. The earlier native fake-camera run recorded zero decoded frames and a voice-note capture error. Physical-device acceptance remains required with two physical browsers, microphone/headphones, camera, screen-share picker, network-change reconnect, and revocation during an active session. After the group replacement passed, the competition overlay removed the standalone entry and gated community discovery, chat and admission and the deterministic group token path. The cutover browser check confirmed the new catalog and token admission still worked. Cross-replica media enforcement is outside the single-backend validation.

Screenshots under `tmp/competition-remediation/authorized-final/` include `19-group-shared-theme.png`, `20-group-shared-nickname.png`, `22-group-encrypted-metadata.png`, and `23-group-background-notification.png`. The complete synthetic media recheck is in `authorized-media-recheck/` with `21-group-room-chat.png`, `24-group-camera-decoded.png`, `25-group-screen-decoded.png`, `10-active-group-voice.png`, `12-voice-persists-direct.png`, `13-voice-persists-other-group.png` and `15-floating-private-call.png`. Cutover images `14-direct-chat-group-voice-cutover.png` and `26-group-catalog-after-cutover.png` are in `authorized-cutover/`. All directories are below `tmp/competition-remediation/`.

### Automated regression ledger

Client and server type checking passed. Focused frontend lint passed. The first full v27 client suite counted 1,787 passes and four failures across 177 suites. The Direct Chat unread and proxy contract tests passed after corrections. The five-suite focused recheck reported 98 passes and two demo workspace identity timeouts. All four demo workspace tests then passed in isolation. A separate seven-suite focused client run passed all 89 tests across Group Voice Rooms, parity controls and realtime reconciliation.

The full server run counted 648 passes, 37 historical TODOs and one failure in the exact legacy event inventory assertion. After listing the new optional catalog hint explicitly, the compatibility assertion passed along with both real DATA-backed scope and media restart tests. The initial full v27 DATA run counted 1,000 passes, 22 failures and three cancellations. Targeted checks fixed the stale migration and OpenAPI expectations, retained the SQL boundaries and exercised signed edits and uniform refusal. The full log preserves the property-run failures and cancellations, including the multi-process sequence case. The final tree does not have a clean full run. Full-run logs and focused recheck logs are under `tmp/competition-remediation/`.

The live restart report is `authorized-restart/messaging-acceptance.json`. It records group room edit, deletion, voice note, attachment, decoded camera and screen, membership revocation, an actual DATA process ID change, two participants remaining connected through that change, and subsequent session-revocation eviction. An earlier container restart stopped external port routing because the runtime shares the backend network namespace. The completed check replaced the DATA worker in place. The authoritative Compose stack was rebuilt and recovered after these tests.

### Recovery and changed-file inventory

The final worktree inventory is in `tmp/competition-remediation/authorized-git-status.txt`. It includes the branch, HEAD, index and worktree groups, and the paths added during the authorized continuation. Recovery snapshots, including separate binary patches and untracked copies, are under `C:\Users\chuon\AppData\Local\Temp\secubuzz-takeover-20261130\`. The browser script supports `group-messaging`, `acceptance`, `private`, `legacy-gate` and `after`. Use the authorized local fixture file and set `COMPETITION_EVIDENCE_DIR` to preserve earlier evidence.

Remaining work starts in the current worktree and uses the existing volumes. Rerun the full DATA, client and server suites separately from Chrome and from each other. Inspect the P-17 child request failure and the P-01 and P-21 timeout/cancellation logs before retrying their original seeds. The final v27 timing rerun stopped at secure-device enrollment for the reused fixtures, so the v26 paired results remain the latest complete timing comparison. Use a pre-enrolled disposable browser profile with confirmed fixture key review before remeasuring. Isolate key preparation, encryption, server authorization, SQLite commit and recipient decryption with correlation-only stage timings. Verify fresh and retry behavior and cross-group media forwarding before accepting revised latency distributions. Complete physical-device and network-change testing, and verify the expired group token window on real LiveKit.

## Feature-freeze stabilization on December 1, 2026

### Enrollment and paired timing

The original two benchmark accounts each had ten active devices, the configured limit. Two existing synthetic fixture accounts with free slots enrolled normally in dedicated persistent Chrome profiles. Both runs used those profiles, the authoritative v27 stack, actual Socket.IO acknowledgments, and one cold plus twelve warm sends per scope. Direct Chat verified the peer device directory through the normal trust workflow. Neither timing run overlapped regression or build workloads. The second Direct Chat run inherited the first run's 13 messages in authorized history. Each Group Chat run opened a separate fresh two-member group.

| Warm stage in milliseconds | Direct baseline median / p95 | Direct candidate median / p95 | Group baseline median / p95 | Group candidate median / p95 |
| --- | ---: | ---: | ---: | ---: |
| Optimistic rendering | 108 / 243 | 231 / 330 | 131 / 205 | 131 / 280 |
| Composer cleared | 108 / 243 | 231 / 330 | 131 / 205 | 131 / 280 |
| Key preparation | 1,652 / 3,010 | 1,594 / 2,804 | 1,154 / 1,859 | 1,454 / 2,453 |
| Encryption and nonce reservation | 4 / 20 | 5 / 14 | 5 / 10 | 11 / 25 |
| Send action to socket emission | 1,811 / 3,159 | 1,974 / 3,145 | 1,327 / 2,089 | 1,708 / 2,618 |
| Socket emission to actual ACK | 90 / 157 | 168 / 259 | 116 / 370 | 171 / 285 |
| Send action to confirmed sender row | 1,968 / 3,320 | 2,379 / 3,375 | 1,497 / 2,571 | 1,990 / 2,866 |
| Send action to recipient socket event | 1,878 / 3,257 | 2,129 / 3,310 | 1,461 / 2,516 | 1,946 / 2,863 |
| Recipient event verification and decryption | 822 / 2,387 | 1,117 / 1,665 | 1,424 / 2,938 | 1,797 / 3,367 |
| Authenticated history fetch | 1,114 / 1,672 | 1,862 / 2,591 | 1,312 / 1,695 | 1,724 / 3,175 |
| History decryption | 31 / 104 | 130 / 492 | 18 / 23 | 23 / 306 |
| Recipient event to reconciliation | 2,212 / 4,247 | 3,264 / 4,341 | 1,541 / 2,915 | 2,298 / 4,413 |
| Recipient socket event to rendered row | 2,211 / 4,247 | 3,580 / 4,653 | 1,622 / 2,999 | 2,415 / 4,485 |
| Send action to recipient row | 4,309 / 7,030 | 6,039 / 7,077 | 3,031 / 5,019 | 4,572 / 7,027 |

The correlated group history spans were available for 10 baseline warm samples and 11 candidate samples. The rest of the stages in the table use twelve. Cold samples, socket and HTTP timings, and sample counts are in `tmp/competition-remediation/stabilization/messaging-before.json` and `messaging-after.json`.

Fresh authenticated conversation and key checks dominate preparation, and authorized fetch and reconciliation dominate recipient time. Recipient history crypto was tens of milliseconds in the baseline. The candidate reduced Direct Chat preparation by 58 ms at the median, with slower overall results and a slower socket and HTTP path in the same run. The production candidate retains the Direct Chat concurrency and batched verified-device writes. Independent conversation and key directory identities still have to agree before any send. The group cache experiment was removed after it showed no benefit, so the candidate group column records the experiment. Across the paired runs, optimistic rendering and composer clearing exceeded 50 ms and the recipient row exceeded 300 ms. All four ACK medians were below 200 ms, and three of the four ACK p95 values exceeded 200 ms. Reuse the enrolled fixture profiles and match the starting history when remeasuring end-to-end changes.

The browser's individual message-history HTTP median was 325–578 ms in Direct Chat and 446–582 ms in Group Chat. History response to rendered row took another 621–1,177 ms direct and 557–813 ms group at the median. The authenticated fetch stage in the table includes the surrounding client work and additional requests. The key and history spans explain where the send and receive paths spend time. The separate optimistic and composer observations measure the browser's DOM update after Enter. They do not isolate JavaScript, layout, and scheduling within that interval. The HTTP spans do not isolate server query or persistence time.

### Focused browser acceptance at `http://localhost:3001`

The combined browser run passed desktop and mobile Group Chat and Group Info layout, light and dark desktop themes, shared nicknames and themes across browsers and reload, multiple independently scoped rooms, create, rename and delete, room text and attachment delivery, outsider denial, membership revocation, and bidirectional group audio. Active room controls stayed visible in Chats, Files and another group through explicit leave. The separate cutover check confirmed the missing standalone entry, denied legacy routes, and working group room admission. Messaging responsiveness is recorded above using actual sends in both conversation types.

The combined run timed out waiting for the outgoing private-call panel. A separate focused private-call rerun connected, confirmed audio in both directions and unchanged document height, and passed mini, minimized, expanded and fullscreen modes. Existing synthetic camera, voice-note and screen-share evidence is under `authorized-media-recheck/`. The focused runs left those paths intact.

Current evidence is under `tmp/competition-remediation/stabilization/browser/`. The JSON reports are `messaging-acceptance.json`, `messaging-legacy-gate.json` and `messaging-private.json`. Representative screenshots include `01-desktop-group.png`, `01-desktop-group-dark.png`, `02-desktop-group-info.png`, `16-mobile-group.png`, `17-mobile-group-info.png`, `21-group-room-chat.png`, `12-voice-persists-direct.png`, `15-floating-private-call.png` and `26-group-catalog-after-cutover.png`.

### Production startup and owner checks

The root production image copies the full DATA migration directory and manifest. Its entrypoint runs `server/src/data/main.ts`, which opens SQLite through DATA's migration runner before it serves requests. Production now defaults the existing frontend and backend legacy-room gates off independently of media enablement. Hosted group messaging still requires the existing Gate Record and production review. Hosted voice and calling require separate owner approval, an approved LiveKit endpoint, matching build-time frontend settings, and owner acceptance over a real network. The example keeps those integrations off.

The production Docker build passed. A disposable loopback container started that image with the production entrypoint and a fresh SQLite file. The frontend returned HTTP 200, `/healthz` returned `ok`, migration ledger entries 26 and 27 were present, the integrity check returned `ok`, and the foreign-key check found zero violations. The authoritative local database separately passed the same integrity checks with both migrations present and the existing SQLite and encrypted-attachment volumes mounted. Evidence is in `tmp/competition-remediation/stabilization/production-build.log`, `production-smoke.json`, `local-integrity.json` and `local-volumes.txt`.

Physical-device acceptance uses two independently enrolled devices on real networks. Verify bidirectional microphone and speaker output, mute, camera frames and actual screen-picker sharing in a Group Voice Room and a private call. Minimize and restore while switching workspace sections. Test leave, reconnection after a network change, membership removal, and sign-out during a live session. The synthetic browser evidence does not cover those physical-device conditions.

### Regression and recovery ledger

| Check | Result |
| --- | --- |
| Root production Docker build and startup | Passed, including fresh migrations 26 and 27 |
| Authoritative SQLite and attachment volume mounts | Present. SQLite integrity passed and the foreign-key check returned zero violations |
| Client TypeScript and full lint | Passed |
| Full client regression | 176 suites passed and one failed. 1,790 tests passed and one timed out at the existing 5-second test limit in private-call disconnect and access-revocation handling. The identical test passed with its original timeout in a targeted rerun |
| Server TypeScript | Passed |
| Full server regression | 648 passed, one failed and 37 marked TODO. The exact environment allowlist omitted the existing standalone voice gate. The boundary test now lists that gate and still rejects any other environment reads. All five boundary tests passed in a targeted rerun |
| Full DATA regression | 1,024 passed, one failed and zero cancelled. Independent-process group concurrency and gap-free message sequences passed, including the prior failing P-17 seed `1561788439`. P-27 passed the focused recheck below |
| Final browser | Group and cutover checks passed. Private calls passed a focused rerun after the combined-run start timeout |
| Messaging thresholds | Sender feedback and recipient rendering remain above target |

The serial pass completed with one failure per suite. All three failures passed their targeted rechecks. A clean full run on the corrected tree remains unverified. Full exits are in `tmp/competition-remediation/stabilization/regression-ledger.txt`. Targeted exits are in `targeted-ledger.txt`, with test output in `client-private-recheck.log` and `server-boundary-recheck.log`.

The full DATA run flagged the P-27 migration property. The focused reproduction found that the schema guard omitted the `iv` overlap between `Messages` and `GroupMessageEditRevisions`. The guard now expects that one field, which migration 27 uses for nonce-reuse enforcement, and still rejects any extra defining columns. The corrected property passed all 100 generated version-7 upgrades with its original seed, `27118`. Both before and after outputs are retained in `data-p27-recheck.log` and `data-p27-corrected.log`.

The branch is `feat/competition-deployment` at `092b40dec3a8cee179d0097b65e3096d2bafedac`. The index patch matches the pre-stabilization checkpoint. The inventory shows 171 staged paths, 115 unstaged paths and 20 untracked paths. The final checkpoint `20-stabilization-final` under `%TEMP%/secubuzz-takeover-20261130/` contains separate index and worktree patches and untracked copies. The inventory is at `tmp/competition-remediation/stabilization/git-status.txt`.

Continue from this worktree and the existing localhost stack. First run the timing harness with the other workloads idle, using the existing enrolled profiles and matched authorized starting history. Profile the submit-to-DOM interval and the authenticated key and history request spans. Confirm any further focused change with the same paired workload. For a clean freeze sign-off on the resulting tree, run the full client, server and DATA suites serially and preserve their original assertions and seeds. Complete the physical-device checklist before enabling hosted media.

FINAL STABILIZATION PARTIAL — EXACT BLOCKERS DOCUMENTED
