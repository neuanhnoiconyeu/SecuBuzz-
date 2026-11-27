-- Phase A (MVP completion): durable AI usage accounting. Forward-only; migrations 0001-0014 are frozen.
-- Stores only counters, concurrency leases and consent nonces. Never prompts, responses or provider data.
CREATE TABLE AiUsageEvents (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL CHECK(length(scope) BETWEEN 1 AND 200),
    user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT CHECK(length(user_id) BETWEEN 1 AND 200),
    at_ms INTEGER NOT NULL CHECK(typeof(at_ms)='integer' AND at_ms >= 0),
    day_key TEXT NOT NULL CHECK(length(day_key) = 10)
);
CREATE INDEX idx_ai_usage_scope_at ON AiUsageEvents(scope, at_ms);
CREATE INDEX idx_ai_usage_user_at ON AiUsageEvents(scope, user_id, at_ms);
CREATE INDEX idx_ai_usage_scope_day ON AiUsageEvents(scope, day_key);
CREATE INDEX idx_ai_usage_user_day ON AiUsageEvents(scope, user_id, day_key);

CREATE TABLE AiUsageLeases (
    scope TEXT NOT NULL CHECK(length(scope) BETWEEN 1 AND 200),
    reservation_id TEXT NOT NULL CHECK(length(reservation_id) BETWEEN 1 AND 128),
    user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT CHECK(length(user_id) BETWEEN 1 AND 200),
    expires_at_ms INTEGER NOT NULL CHECK(typeof(expires_at_ms)='integer' AND expires_at_ms >= 0),
    PRIMARY KEY(scope, reservation_id)
);
CREATE INDEX idx_ai_leases_user ON AiUsageLeases(scope, user_id);
CREATE INDEX idx_ai_leases_expiry ON AiUsageLeases(expires_at_ms);

CREATE TABLE AiConsentNonces (
    scope TEXT NOT NULL CHECK(length(scope) BETWEEN 1 AND 200),
    user_id TEXT REFERENCES Users(user_id) ON DELETE RESTRICT,
    nonce TEXT NOT NULL CHECK(length(nonce) BETWEEN 1 AND 128),
    expires_at_ms INTEGER NOT NULL CHECK(typeof(expires_at_ms)='integer' AND expires_at_ms >= 0),
    PRIMARY KEY(scope, nonce)
);
CREATE INDEX idx_ai_nonces_expiry ON AiConsentNonces(expires_at_ms);

