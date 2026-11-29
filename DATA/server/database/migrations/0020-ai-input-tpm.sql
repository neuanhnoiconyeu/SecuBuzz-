-- K4: additive, durable input-token accounting. Historical 0018 rows have NULL token fields.
-- Only opaque reservation IDs and integer token counts are stored.
ALTER TABLE AiUsageEvents ADD COLUMN reservation_id TEXT CHECK(reservation_id IS NULL OR length(reservation_id) BETWEEN 1 AND 128);
ALTER TABLE AiUsageEvents ADD COLUMN estimated_input_tokens INTEGER CHECK(estimated_input_tokens IS NULL OR (typeof(estimated_input_tokens) = 'integer' AND estimated_input_tokens BETWEEN 0 AND 250000));
ALTER TABLE AiUsageEvents ADD COLUMN reserved_input_tokens INTEGER CHECK(reserved_input_tokens IS NULL OR (typeof(reserved_input_tokens) = 'integer' AND reserved_input_tokens BETWEEN 1 AND 250000));
ALTER TABLE AiUsageEvents ADD COLUMN actual_input_tokens INTEGER CHECK(actual_input_tokens IS NULL OR (typeof(actual_input_tokens) = 'integer' AND actual_input_tokens BETWEEN 0 AND 250000));
ALTER TABLE AiUsageEvents ADD COLUMN token_state TEXT CHECK(token_state IS NULL OR token_state IN ('reserved', 'reported', 'unknown'));
CREATE UNIQUE INDEX idx_ai_usage_reservation ON AiUsageEvents(scope, reservation_id) WHERE reservation_id IS NOT NULL;
CREATE INDEX idx_ai_usage_scope_tokens ON AiUsageEvents(scope, at_ms, reserved_input_tokens);
CREATE TRIGGER ai_usage_new_requires_tokens BEFORE INSERT ON AiUsageEvents
WHEN NEW.reservation_id IS NULL OR NEW.estimated_input_tokens IS NULL OR NEW.reserved_input_tokens IS NULL OR NEW.token_state IS NULL
    OR NEW.actual_input_tokens IS NOT NULL OR NEW.token_state <> 'reserved'
BEGIN SELECT RAISE(ABORT, 'AI_TOKEN_EVENT_REQUIRED'); END;
CREATE TRIGGER ai_usage_token_update_guard BEFORE UPDATE ON AiUsageEvents
WHEN OLD.reservation_id IS NULL OR NEW.reservation_id IS NOT OLD.reservation_id
    OR NEW.scope IS NOT OLD.scope OR NEW.user_id IS NOT OLD.user_id OR NEW.at_ms IS NOT OLD.at_ms OR NEW.day_key IS NOT OLD.day_key
    OR NEW.estimated_input_tokens IS NOT OLD.estimated_input_tokens OR NEW.reserved_input_tokens IS NOT OLD.reserved_input_tokens
    OR (OLD.token_state <> 'reserved' AND (NEW.token_state IS NOT OLD.token_state OR NEW.actual_input_tokens IS NOT OLD.actual_input_tokens))
    OR (OLD.token_state = 'reserved' AND NOT (
        (NEW.token_state = 'reported' AND NEW.actual_input_tokens IS NOT NULL) OR
        (NEW.token_state = 'unknown' AND NEW.actual_input_tokens IS NULL)))
BEGIN SELECT RAISE(ABORT, 'AI_TOKEN_EVENT_IMMUTABLE'); END;

CREATE TABLE AiQuotaInvariantFailures (
    scope TEXT PRIMARY KEY CHECK(length(scope) BETWEEN 1 AND 200),
    reason_code TEXT NOT NULL CHECK(reason_code IN ('actual_exceeds_reservation', 'clock_reversal', 'quota_state_invalid')),
    at_ms INTEGER NOT NULL CHECK(typeof(at_ms) = 'integer' AND at_ms >= 0)
);
CREATE TABLE AiQuotaClock (
    scope TEXT PRIMARY KEY CHECK(length(scope) BETWEEN 1 AND 200),
    last_seen_ms INTEGER NOT NULL CHECK(typeof(last_seen_ms) = 'integer' AND last_seen_ms >= 0)
);
CREATE TABLE AiTokenPreflights (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL CHECK(length(scope) BETWEEN 1 AND 200),
    user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    at_ms INTEGER NOT NULL CHECK(typeof(at_ms) = 'integer' AND at_ms >= 0),
    day_key TEXT NOT NULL CHECK(length(day_key) = 10)
);
CREATE INDEX idx_ai_preflight_scope_at ON AiTokenPreflights(scope, at_ms);
CREATE INDEX idx_ai_preflight_user_at ON AiTokenPreflights(scope, user_id, at_ms);
CREATE INDEX idx_ai_preflight_scope_day ON AiTokenPreflights(scope, day_key);
CREATE INDEX idx_ai_preflight_user_day ON AiTokenPreflights(scope, user_id, day_key);
