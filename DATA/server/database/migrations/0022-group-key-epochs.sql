-- OD-19 group key epochs. Additive only: no direct-message envelope, table column value or
-- existing trigger is changed. Group epochs share the immutable epoch ledger with an explicit
-- key_domain, which lets a group message keep the existing Messages.key_id foreign key without
-- rebuilding Messages or its dependent metadata tables.
--
-- Group crypto is X25519 / Ed25519 / HPKE / AES-256-GCM. A group device key is certified by an
-- enrolled direct P-256 device, so it cannot be introduced without an authenticated account device.

ALTER TABLE ConversationKeyEpochs ADD COLUMN key_domain TEXT NOT NULL DEFAULT 'direct'
    CHECK(key_domain IN ('direct','group'));
ALTER TABLE ConversationKeyEpochs ADD COLUMN membership_revision INTEGER
    CHECK(membership_revision IS NULL OR (typeof(membership_revision)='integer' AND membership_revision BETWEEN 1 AND 1000000000));
ALTER TABLE ConversationKeyEpochs ADD COLUMN creator_group_device_key_id TEXT
    CHECK(creator_group_device_key_id IS NULL OR length(creator_group_device_key_id)=43);

CREATE TABLE GroupDeviceKeys (
    group_device_key_id TEXT NOT NULL PRIMARY KEY CHECK(length(group_device_key_id)=43),
    direct_device_key_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    device_id TEXT NOT NULL CHECK(length(device_id)=22),
    key_version INTEGER NOT NULL CHECK(typeof(key_version)='integer' AND key_version BETWEEN 1 AND 1000000),
    created_at TEXT NOT NULL,
    agreement_public_key TEXT NOT NULL CHECK(length(agreement_public_key)=43),
    signing_public_key TEXT NOT NULL CHECK(length(signing_public_key)=43),
    certification TEXT NOT NULL CHECK(length(certification)=86),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','superseded','revoked')),
    registered_at TEXT NOT NULL,
    status_changed_at TEXT,
    UNIQUE(group_device_key_id,user_id),
    FOREIGN KEY(direct_device_key_id,user_id) REFERENCES DeviceKeys(device_key_id,user_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX uq_group_device_active ON GroupDeviceKeys(device_id) WHERE status='active';
CREATE UNIQUE INDEX uq_group_device_direct_active ON GroupDeviceKeys(direct_device_key_id) WHERE status='active';
CREATE INDEX idx_group_devices_user ON GroupDeviceKeys(user_id,status);
CREATE TRIGGER group_device_insert BEFORE INSERT ON GroupDeviceKeys BEGIN
    SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM DeviceKeys d WHERE d.device_key_id=NEW.direct_device_key_id
        AND d.user_id=NEW.user_id AND d.device_id=NEW.device_id AND d.status='active')
      OR EXISTS(SELECT 1 FROM GroupDeviceKeys g WHERE g.direct_device_key_id=NEW.direct_device_key_id
        AND (g.user_id<>NEW.user_id OR g.device_id<>NEW.device_id OR g.status='revoked' OR g.key_version>=NEW.key_version))
      OR (SELECT count(*) FROM GroupDeviceKeys WHERE user_id=NEW.user_id AND status='active')>=10
      OR NEW.agreement_public_key=NEW.signing_public_key
      THEN RAISE(ABORT,'invalid_group_device') END;
END;
CREATE TRIGGER group_device_immutable BEFORE UPDATE OF group_device_key_id,direct_device_key_id,user_id,device_id,
    key_version,created_at,agreement_public_key,signing_public_key,certification,registered_at ON GroupDeviceKeys BEGIN
    SELECT RAISE(ABORT,'group_device_immutable');
END;
CREATE TRIGGER group_device_status BEFORE UPDATE OF status,status_changed_at ON GroupDeviceKeys BEGIN
    SELECT CASE WHEN OLD.status='revoked' OR (OLD.status='superseded' AND NEW.status='active')
        OR NEW.status NOT IN ('active','superseded','revoked')
        THEN RAISE(ABORT,'invalid_group_device_status') END;
END;
CREATE TRIGGER group_device_keep BEFORE DELETE ON GroupDeviceKeys BEGIN SELECT RAISE(ABORT,'group_device_retained'); END;

CREATE TABLE GroupKeyWraps (
    conversation_id TEXT NOT NULL,
    key_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(typeof(position)='integer' AND position BETWEEN 0 AND 511),
    recipient_user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
    recipient_group_device_key_id TEXT NOT NULL,
    enc TEXT NOT NULL CHECK(length(enc)=43),
    wrapped_ciphertext TEXT NOT NULL CHECK(length(wrapped_ciphertext)=64),
    PRIMARY KEY(conversation_id,key_id,recipient_group_device_key_id),
    UNIQUE(conversation_id,key_id,position),
    FOREIGN KEY(conversation_id,key_id) REFERENCES ConversationKeyEpochs(conversation_id,key_id) ON DELETE RESTRICT,
    FOREIGN KEY(recipient_group_device_key_id,recipient_user_id) REFERENCES GroupDeviceKeys(group_device_key_id,user_id) ON DELETE RESTRICT,
    FOREIGN KEY(conversation_id,recipient_user_id) REFERENCES ConversationMembers(conversation_id,user_id) ON DELETE RESTRICT
);
CREATE INDEX idx_group_key_wraps_device ON GroupKeyWraps(recipient_group_device_key_id,conversation_id,key_id);
CREATE TRIGGER group_key_wraps_immutable BEFORE UPDATE ON GroupKeyWraps BEGIN SELECT RAISE(ABORT,'group_wrap_immutable'); END;
CREATE TRIGGER group_key_wraps_keep BEFORE DELETE ON GroupKeyWraps BEGIN SELECT RAISE(ABORT,'group_wrap_retained'); END;

-- A group epoch row is an ordinary immutable epoch in ConversationKeyEpochs with key_domain
-- 'group'. The direct P-256 device that certified the group key is named by
-- creator_device_key_id (satisfying the existing foreign key); the actual Ed25519 signer is
-- creator_group_device_key_id.
CREATE TRIGGER group_epoch_domain_insert BEFORE INSERT ON ConversationKeyEpochs
WHEN NEW.key_domain='group' BEGIN
    SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM Conversations c WHERE c.conversation_id=NEW.conversation_id
        AND c.kind='group' AND c.origin='authenticated')
      OR NEW.membership_revision IS NULL OR NEW.creator_group_device_key_id IS NULL
      THEN RAISE(ABORT,'invalid_group_epoch') END;
    SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM GroupDeviceKeys g WHERE g.group_device_key_id=NEW.creator_group_device_key_id
        AND g.user_id=NEW.creator_user_id AND g.direct_device_key_id=NEW.creator_device_key_id AND g.status='active')
      THEN RAISE(ABORT,'invalid_group_epoch_creator') END;
END;
CREATE TRIGGER direct_epoch_domain_insert BEFORE INSERT ON ConversationKeyEpochs
WHEN NEW.key_domain='direct' BEGIN
    SELECT CASE WHEN EXISTS(SELECT 1 FROM Conversations c WHERE c.conversation_id=NEW.conversation_id AND c.kind='group')
      OR NEW.membership_revision IS NOT NULL OR NEW.creator_group_device_key_id IS NOT NULL
      THEN RAISE(ABORT,'invalid_direct_epoch') END;
END;
CREATE INDEX idx_group_epoch_state ON ConversationKeyEpochs(conversation_id,membership_revision,recipient_set_digest)
    WHERE key_domain='group';

-- Group messages keep the existing Messages row shape (envelope_version 2 is the storage tag for
-- the AES-256-GCM ciphertext) and a group key_id in the shared ledger. The authenticated group
-- wire format is version 3; its sender/epoch proofs and security state live here.
CREATE TABLE GroupMessageProofs (
    conversation_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    key_id TEXT NOT NULL CHECK(length(key_id)=22),
    membership_revision INTEGER NOT NULL CHECK(typeof(membership_revision)='integer' AND membership_revision BETWEEN 1 AND 1000000000),
    device_set_digest TEXT NOT NULL CHECK(length(device_set_digest)=43),
    sender_group_device_key_id TEXT NOT NULL,
    signature TEXT NOT NULL CHECK(length(signature)=86),
    created_at TEXT NOT NULL,
    PRIMARY KEY(conversation_id,message_id),
    FOREIGN KEY(conversation_id,message_id) REFERENCES Messages(conversation_id,message_id) ON DELETE RESTRICT,
    FOREIGN KEY(conversation_id,key_id) REFERENCES ConversationKeyEpochs(conversation_id,key_id) ON DELETE RESTRICT,
    FOREIGN KEY(sender_group_device_key_id) REFERENCES GroupDeviceKeys(group_device_key_id) ON DELETE RESTRICT
);
CREATE INDEX idx_group_message_proofs_device ON GroupMessageProofs(sender_group_device_key_id);
CREATE TRIGGER group_message_proof_insert BEFORE INSERT ON GroupMessageProofs BEGIN
    SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM Messages m WHERE m.conversation_id=NEW.conversation_id
        AND m.message_id=NEW.message_id AND m.origin='authenticated' AND m.envelope_version=2
        AND m.key_id=NEW.key_id AND m.deleted_at IS NULL)
      OR NOT EXISTS(SELECT 1 FROM ConversationKeyEpochs e WHERE e.conversation_id=NEW.conversation_id
        AND e.key_id=NEW.key_id AND e.key_domain='group')
      OR NOT EXISTS(SELECT 1 FROM GroupDeviceKeys d JOIN Messages m ON m.message_id=NEW.message_id
        WHERE d.group_device_key_id=NEW.sender_group_device_key_id AND d.user_id=m.sender_id AND d.status='active')
      THEN RAISE(ABORT,'invalid_group_message_proof') END;
END;
CREATE TRIGGER group_message_proof_immutable BEFORE UPDATE ON GroupMessageProofs BEGIN SELECT RAISE(ABORT,'group_message_proof_immutable'); END;
CREATE TRIGGER group_message_proof_keep BEFORE DELETE ON GroupMessageProofs BEGIN SELECT RAISE(ABORT,'group_message_proof_retained'); END;

-- A message may only commit under an epoch of the conversation's own kind. This keeps direct v2
-- epochs out of groups and group epochs out of direct conversations even if a future route tries.
CREATE TRIGGER messages_key_domain_guard BEFORE INSERT ON Messages WHEN NEW.key_id IS NOT NULL BEGIN
    SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ConversationKeyEpochs e JOIN Conversations c
        ON c.conversation_id=e.conversation_id
        WHERE e.conversation_id=NEW.conversation_id AND e.key_id=NEW.key_id
          AND ((e.key_domain='group' AND c.kind='group') OR (e.key_domain='direct' AND c.kind='direct')))
      THEN RAISE(ABORT,'message_key_domain_mismatch') END;
END;
