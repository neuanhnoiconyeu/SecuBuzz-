-- Additive forward-only Voice Room Chat edit & soft-delete tombstone lifecycle.
-- Strictly separate from encrypted DM/group Conversations, Messages, and Attachments contracts.

ALTER TABLE VoiceRoomMessages ADD COLUMN edited_at TEXT;
ALTER TABLE VoiceRoomMessages ADD COLUMN deleted_at TEXT;
