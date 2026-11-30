-- Shared conversation nicknames start empty. Historical and viewer-owned rows remain unchanged.
CREATE TABLE SharedConversationNicknames (
    conversation_id TEXT NOT NULL REFERENCES Conversations(conversation_id) ON DELETE RESTRICT,
    target_user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    nickname TEXT NOT NULL CHECK(length(trim(nickname)) > 0 AND length(nickname) <= 40),
    updated_by TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (conversation_id, target_user_id)
);

CREATE TABLE ConversationNicknameEvents (
    event_seq INTEGER PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    conversation_id TEXT NOT NULL REFERENCES Conversations(conversation_id) ON DELETE RESTRICT,
    actor_user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    target_user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    actor_name TEXT NOT NULL,
    target_name TEXT NOT NULL,
    nickname TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX idx_conversation_nickname_events ON ConversationNicknameEvents(conversation_id, event_seq DESC);

CREATE TABLE ConversationNicknameOperations (
    conversation_id TEXT NOT NULL REFERENCES Conversations(conversation_id) ON DELETE RESTRICT,
    actor_user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    operation_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    change_count INTEGER NOT NULL CHECK(change_count BETWEEN 0 AND 2),
    created_at TEXT NOT NULL,
    PRIMARY KEY (conversation_id, actor_user_id, operation_id)
);
