-- Additive room-scoped plaintext chat persistence for Voice Rooms.
-- Completely separate from encrypted DM/group Conversations and Messages contracts.
CREATE TABLE VoiceRoomMessages (
    message_seq INTEGER PRIMARY KEY,
    message_id TEXT NOT NULL UNIQUE CHECK(length(message_id) BETWEEN 1 AND 64),
    room_id TEXT NOT NULL REFERENCES VoiceRooms(room_id) ON DELETE RESTRICT,
    sender_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    request_id TEXT CHECK(request_id IS NULL OR length(request_id) BETWEEN 1 AND 64),
    body TEXT NOT NULL CHECK(length(trim(body)) > 0 AND length(body) <= 2000),
    created_at TEXT NOT NULL
);
CREATE INDEX idx_voice_room_messages_room_seq ON VoiceRoomMessages(room_id, message_seq DESC);
CREATE UNIQUE INDEX idx_voice_room_messages_sender_request ON VoiceRoomMessages(room_id, sender_id, request_id) WHERE request_id IS NOT NULL;

