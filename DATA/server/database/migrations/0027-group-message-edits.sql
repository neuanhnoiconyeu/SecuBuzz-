CREATE TABLE GroupMessageEditRevisions (
    message_id TEXT NOT NULL REFERENCES Messages(message_id) ON DELETE RESTRICT,
    revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 20),
    operation_id TEXT NOT NULL UNIQUE CHECK(length(operation_id)=36),
    previous_hash TEXT NOT NULL CHECK(length(previous_hash)=64),
    envelope_hash TEXT NOT NULL UNIQUE CHECK(length(envelope_hash)=64),
    signer_id TEXT NOT NULL REFERENCES GroupDeviceKeys(group_device_key_id) ON DELETE RESTRICT,
    signature TEXT NOT NULL CHECK(length(signature)=86),
    key_id TEXT NOT NULL CHECK(length(key_id)=22),
    iv TEXT NOT NULL CHECK(length(iv)=16),
    envelope_json TEXT NOT NULL CHECK(json_valid(envelope_json) AND length(envelope_json)<131072),
    created_at TEXT NOT NULL,
    PRIMARY KEY(message_id,revision), UNIQUE(key_id,iv)
);

CREATE TRIGGER group_edit_insert_guard BEFORE INSERT ON GroupMessageEditRevisions BEGIN
    SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM Messages m JOIN GroupMessageProofs p USING(message_id)
      WHERE m.message_id=NEW.message_id AND m.origin='authenticated' AND m.deleted_at IS NULL
        AND m.conversation_id=json_extract(NEW.envelope_json,'$.conversationId')
        AND m.sender_id=json_extract(NEW.envelope_json,'$.senderId'))
      OR EXISTS(SELECT 1 FROM Attachments a WHERE a.message_id=NEW.message_id AND a.e2ee_version=1)
      OR NEW.revision<>1+coalesce((SELECT max(revision) FROM GroupMessageEditRevisions WHERE message_id=NEW.message_id),0)
      OR NEW.previous_hash<>coalesce((SELECT envelope_hash FROM GroupMessageEditRevisions WHERE message_id=NEW.message_id ORDER BY revision DESC LIMIT 1),
        (SELECT fingerprint FROM Messages WHERE message_id=NEW.message_id))
      OR json_extract(NEW.envelope_json,'$.encryption.version') IS NOT 3
      OR json_extract(NEW.envelope_json,'$.id') IS NOT NEW.operation_id
      OR json_extract(NEW.envelope_json,'$.encryption.senderGroupDeviceKeyId') IS NOT NEW.signer_id
      OR json_extract(NEW.envelope_json,'$.encryption.keyId') IS NOT NEW.key_id
      OR json_extract(NEW.envelope_json,'$.encryption.iv') IS NOT NEW.iv
      OR EXISTS(SELECT 1 FROM Messages WHERE envelope_version=2 AND key_id=NEW.key_id AND iv=NEW.iv)
      OR EXISTS(SELECT 1 FROM MessageEditRevisions WHERE key_id=NEW.key_id AND iv=NEW.iv)
      THEN RAISE(ABORT,'group_edit_invalid') END;
END;

CREATE TRIGGER group_edit_immutable BEFORE UPDATE ON GroupMessageEditRevisions BEGIN SELECT RAISE(ABORT,'group_edit_immutable'); END;
CREATE TRIGGER group_edit_no_delete BEFORE DELETE ON GroupMessageEditRevisions BEGIN SELECT RAISE(ABORT,'group_edit_immutable'); END;
CREATE TRIGGER group_edit_message_nonce BEFORE INSERT ON Messages WHEN NEW.envelope_version=2
  AND EXISTS(SELECT 1 FROM GroupMessageEditRevisions WHERE key_id=NEW.key_id AND iv=NEW.iv)
BEGIN SELECT RAISE(ABORT,'group_edit_nonce_reuse'); END;
CREATE TRIGGER group_edit_direct_nonce BEFORE INSERT ON MessageEditRevisions
  WHEN EXISTS(SELECT 1 FROM GroupMessageEditRevisions WHERE key_id=NEW.key_id AND iv=NEW.iv)
BEGIN SELECT RAISE(ABORT,'group_edit_nonce_reuse'); END;
