-- Additive forward-only Voice Room Chat media & voice message persistence.
-- Strictly separate from encrypted DM/group Conversations, Messages, and Attachments contracts.

CREATE TABLE VoiceRoomMessages_v18 (
    message_seq INTEGER PRIMARY KEY,
    message_id TEXT NOT NULL UNIQUE CHECK(length(message_id) BETWEEN 1 AND 64),
    room_id TEXT NOT NULL REFERENCES VoiceRooms(room_id) ON DELETE RESTRICT,
    sender_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    request_id TEXT CHECK(request_id IS NULL OR length(request_id) BETWEEN 1 AND 64),
    body TEXT NOT NULL CHECK(length(body) <= 2000),
    created_at TEXT NOT NULL
);

INSERT INTO VoiceRoomMessages_v18(message_seq, message_id, room_id, sender_id, request_id, body, created_at)
    SELECT message_seq, message_id, room_id, sender_id, request_id, body, created_at FROM VoiceRoomMessages;

DROP TABLE VoiceRoomMessages;
ALTER TABLE VoiceRoomMessages_v18 RENAME TO VoiceRoomMessages;

CREATE INDEX idx_voice_room_messages_room_seq ON VoiceRoomMessages(room_id, message_seq DESC);
CREATE UNIQUE INDEX idx_voice_room_messages_sender_request ON VoiceRoomMessages(room_id, sender_id, request_id) WHERE request_id IS NOT NULL;

CREATE TABLE VoiceRoomAttachments (
    attachment_id TEXT PRIMARY KEY CHECK(length(attachment_id) = 36),
    room_id TEXT NOT NULL REFERENCES VoiceRooms(room_id) ON DELETE RESTRICT,
    message_id TEXT REFERENCES VoiceRoomMessages(message_id) ON DELETE RESTRICT,
    uploaded_by TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    storage_key TEXT NOT NULL UNIQUE,
    original_name TEXT NOT NULL CHECK(length(original_name) BETWEEN 1 AND 255),
    mime_type TEXT NOT NULL CHECK(length(mime_type) BETWEEN 1 AND 127),
    media_kind TEXT NOT NULL CHECK(media_kind IN ('image','video','audio','file','voice')),
    byte_size INTEGER NOT NULL CHECK(typeof(byte_size) = 'integer' AND byte_size > 0 AND byte_size <= 52428800),
    sha256 TEXT NOT NULL CHECK(length(sha256) = 64),
    duration_seconds REAL CHECK(duration_seconds IS NULL OR (duration_seconds > 0 AND duration_seconds <= 300)),
    position INTEGER NOT NULL DEFAULT 0 CHECK(typeof(position) = 'integer' AND position >= 0 AND position <= 10),
    status TEXT NOT NULL DEFAULT 'staged' CHECK(status IN ('staged','attached','deleted')),
    expires_at TEXT,
    created_at TEXT NOT NULL,
    CHECK((media_kind = 'voice' AND duration_seconds IS NOT NULL) OR (media_kind <> 'voice' AND duration_seconds IS NULL))
);

CREATE INDEX idx_voice_room_attachments_room_msg ON VoiceRoomAttachments(room_id, message_id, position) WHERE status = 'attached';
CREATE INDEX idx_voice_room_attachments_staged ON VoiceRoomAttachments(uploaded_by, status, expires_at) WHERE status = 'staged';
