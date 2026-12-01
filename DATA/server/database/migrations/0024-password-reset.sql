-- Phase G (password recovery): password reset token digests. Forward-only; 0001-0018 are frozen.
-- Only a SHA-256 digest of the 256-bit token is stored. No plaintext password or raw token is persisted.
CREATE TABLE PasswordResetTokens (
    reset_id TEXT NOT NULL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
    issued_at_ms INTEGER NOT NULL CHECK(typeof(issued_at_ms) = 'integer' AND issued_at_ms >= 0),
    expires_at_ms INTEGER NOT NULL CHECK(typeof(expires_at_ms) = 'integer' AND expires_at_ms > issued_at_ms),
    consumed_at_ms INTEGER CHECK(consumed_at_ms IS NULL OR typeof(consumed_at_ms) = 'integer'),
    invalidated_at_ms INTEGER CHECK(invalidated_at_ms IS NULL OR typeof(invalidated_at_ms) = 'integer')
);
CREATE INDEX idx_password_reset_active ON PasswordResetTokens(user_id, expires_at_ms)
    WHERE consumed_at_ms IS NULL AND invalidated_at_ms IS NULL;
CREATE INDEX idx_password_reset_expiry ON PasswordResetTokens(expires_at_ms);
