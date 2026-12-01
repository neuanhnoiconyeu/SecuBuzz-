# Direct Chat and Group Chat feature parity

Checked against the source for the November 30, 2026 takeover. Group message and attachment access follows DATA group membership, history policy and enrolled-device checks. Direct Chat continues to use the authenticated direct-conversation protocol.

| Feature | Direct Chat | Group Chat | Persistence, authorization or dependency |
| --- | --- | --- | --- |
| Text and realtime delivery | Socket.IO with REST fallback | Group-scope Socket.IO with same-envelope REST fallback | Original DATA persistence, scope and transport gates |
| Message encryption | Authenticated E2EE v2 | Group epochs with AES-GCM, HPKE and Ed25519 | Existing key directory, proof and membership validation |
| Optimistic text, composer, ACK | Pending row, early composer clear, failure restores draft | Same interaction | Plaintext feedback lives in memory. ACK and history determine confirmed status and storage order |
| Retry after uncertain send | Reconcile existing ID and encrypted bytes | Reconcile or discard existing group envelope | Existing authorized persisted outbox. A failed draft with no encrypted envelope can be resubmitted from the composer |
| Timeline and pagination | Shared message renderer and older-history control | Shared renderer, date separators, grouping, avatars, timestamps and older-history control | Authorized history. Group avatars use the roster’s supported presets or initials |
| Auto-scroll and new-message indicator | Shared renderer | Shared renderer | Per session, while reading the timeline |
| Conversation search | Search direct conversations | Search loaded groups | Group list reads the authorized catalog. Server group summaries do not provide message previews |
| Draft and reply selection | In-memory per conversation | In-memory per group | Draft text and reply selection survive group switches during the authenticated session. Attachment and recording drafts stay with their composer |
| Emoji picker and quick send | Shared composer and theme-dependent quick emoji | Shared composer and group theme quick emoji | Preferences use the same preset collection |
| Encrypted replies | Authenticated content reference | Same codec and UI, group scoped | Quotes come from a matching, decrypted original in the authorized loaded timeline. Hidden or unavailable originals expose no snippet |
| Copy and message action controls | Shared renderer | Shared renderer and applicable actions | Clipboard and menu access stay on the client |
| Delete for me | Local profile preference | Local profile preference | Uses the authenticated actor and conversation ID |
| Unsend | Sender-scoped tombstone | Sender-scoped group tombstone | Existing DATA write authorization |
| Files, images, videos, drag and drop | Encrypted manifests, previews and upload limit | Same attachment path, with group and message binding | DATA validates access to group ciphertext. Group Info links to File Center and lists loaded shared attachments |
| Voice recording and playback | Encrypted voice attachment | Same composer and encrypted group voice attachment | Existing File Center and group attachment authorization |
| Conversation unread | Live direct workspace | DATA group-list counts and visible read position | Verified background realtime delivery refreshes the group counts. Active reads write the authoritative sequence |
| Delivery and read states | Per-message receipt display | Sender-only delivery-details dialog | Group receipt reads apply current membership and history policy. Realtime delivery is acknowledged after verification |
| Typing and notifications | Direct Socket.IO and workspace notifications | Active composer typing, background group-list typing and workspace notifications | Fresh recipient membership and device checks. Background message notifications require verifiable group ciphertext |
| BUZZ | Direct membership and existing rate limit | Group-scoped BUZZ from the connected composer | Shares the per-account cooldown. Fanout checks active membership and excludes blocked pairs |
| Reactions and pins | Shared message actions | Shared message actions for signed group messages | DATA applies active membership and message visibility. Versioned operations remain idempotent and send metadata hints |
| Edit | Signed encrypted Direct Chat revisions | Signed encrypted group text revisions | Group device proof binds replacement ciphertext to the original and preceding revision. Both surfaces preserve identity, order and protected reply metadata |
| Forward | Text and media to authorized destinations | Text and media to authorized group or direct destinations | Destination session encrypts new text and re-uploads attachments with new keys. Cross-group media browser verification remains open |
| Themes and nicknames | Shared preferences, nickname history and events | Shared themes and group display aliases | Group aliases retain authoritative account IDs. Version 27 shares the existing preference persistence, with a dedicated group-authorized route and reload fallback |
| Device enrollment and key review | Local enrollment, device review and revoke | Shares the enrolled device and uses group epochs, rotated membership proofs and decryption guidance | Existing account and DATA gates |
| Private voice/video, screen share, call history | Direct call overlay and signaling | Group Voice Rooms entry | Group and Direct Chat media use explicit conflict controls. Private call buttons stay in Direct Chat |
| Group management | Not applicable | Create, search, invitations, roles, remove, archive and leave through Group Info | Existing role checks. Archive has an owner confirmation and preserves records |

Verification coverage and remaining acceptance items are in the [takeover report](competition-remediation.md) and [DATA integration details](competition-data-integration.md).
