# File lifecycle and deletion policy (submission MVP)

The Project Owner approved retaining this lifecycle on 2026-11-25. Standalone deletion
of committed attachments for everyone is explicitly deferred. Approval of this policy
does not certify group implementation or authorize production group activation. No
operation claims to erase copies a recipient already downloaded or decrypted.

## Supported now

| Operation | Behavior | Authorization |
| --- | --- | --- |
| Cancel an upload | The client aborts the request; the server removes partial `.part` bytes and creates no attachment row. | Uploader only |
| Discard a pending attachment | `DELETE /api/attachments/:id` marks a pending, unsealed, uncommitted upload deleted; bytes are cleaned up by the existing cleanup path. Sealed/committed attachments are not discarded by this call. | Uploader only |
| Hide from my File Center | Local browser preference only; no server change and no effect for other users or devices. | Local user |
| Delete a message (Delete for me) | Local hidden-message preference; existing server/history behavior is unchanged. | Local user |
| Unsend a message for everyone | Tombstone the message; associated encrypted attachments become `deleted`, downloads are denied, and the server cleanup path removes stored bytes. Previously downloaded copies remain with recipients. | Message sender only |
| Physical storage reclamation | Server cleanup removes stored bytes for deleted records and abandoned temporary files. It is not a user-facing button and is not a guarantee of immediate erasure. | Server |

## Explicitly deferred

**Deleting a sent file for all recipients while keeping the message.** This is different
from unsend. It would invalidate an attachment reference inside an already-delivered
encrypted message, require a new authorization rule (uploader vs message sender vs group
owner/admin), and change message-history consistency. No such endpoint exists and the File
Center does not expose it.

If this capability is required, the owner must approve a policy covering:

- who may delete (uploader, message sender, group owner/admin);
- whether the message remains with a placeholder or is tombstoned;
- behavior for direct vs group conversations and removed members;
- audit records and retention timing;
- whether other members' already-downloaded copies are acknowledged as irrevocable;
- a forward migration only if new metadata is required.

Group administrators gain no authority to delete another member's files. Group unsend
may use only the existing sender-authorized message contract once its attachment
integration is implemented and verified. Group encrypted files are implemented in isolated
group-messaging configuration; production group messaging remains disabled pending review.

## File Center behavior

- The server returns only authorization-filtered metadata for ready, non-deleted direct
  messages in conversations where interaction is allowed.
- Filenames remain inside encrypted message content and are decrypted in the browser.
- The server never returns storage keys, ciphertext, filenames or private metadata to
  unauthorized users.
- Group files follow current membership and the group history policy. They are implemented in
  isolated group-messaging configuration; public activation remains gated by the OD-19 review and
  `GROUP-MESSAGING` Gate_Record.
- Filename search, type/conversation filters and sorting currently apply to loaded pages.
  Load more files to expand that local search; this is not a global private-content index.
- “Hide here” is a local view preference, not deletion.
