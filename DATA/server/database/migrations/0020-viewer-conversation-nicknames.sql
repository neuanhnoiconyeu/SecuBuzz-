-- Add viewer-owned nickname maps; retain all historical shared rows unchanged.
-- No backfill: updated_by is last-writer metadata, not proven historical ownership.
CREATE TABLE ViewerConversationNicknames (
    conversation_id TEXT NOT NULL REFERENCES Conversations(conversation_id) ON DELETE RESTRICT,
    viewer_user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    target_user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    nickname TEXT NOT NULL CHECK(length(trim(nickname)) > 0 AND length(nickname) <= 40),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (conversation_id, viewer_user_id, target_user_id)
);
CREATE INDEX idx_viewer_conversation_nicknames
    ON ViewerConversationNicknames(viewer_user_id, conversation_id);
