'use strict';

// OD-19 group key ledger. Group epochs live in the immutable ConversationKeyEpochs ledger with
// key_domain='group'; group wraps, group device keys and group message proofs have their own
// tables (migration 0014). No direct-message row or trigger is changed.

const { createGroupRepository } = require('../database/groupRepository');

function groupDevice(row) {
    return row ? {
        groupDeviceKeyId: row.group_device_key_id,
        userId: row.user_id,
        directDeviceKeyId: row.direct_device_key_id,
        deviceId: row.device_id,
        keyVersion: row.key_version,
        createdAt: row.created_at,
        agreementPublicKey: row.agreement_public_key,
        signingPublicKey: row.signing_public_key,
        certification: row.certification,
        status: row.status,
        registeredAt: row.registered_at,
        directSigningPublicKey: row.direct_signing_public_key
    } : null;
}

function wrap(row) {
    return {
        recipientUserId: row.recipient_user_id,
        recipientGroupDeviceKeyId: row.recipient_group_device_key_id,
        enc: row.enc,
        ciphertext: row.wrapped_ciphertext
    };
}

function createGroupKeyRepository(db) {
    const get = (sql, ...args) => db.prepare(sql).get(...args);
    const all = (sql, ...args) => db.prepare(sql).all(...args);
    const groups = createGroupRepository(db);
    const deviceSelect = `SELECT g.*,d.signing_public_key AS direct_signing_public_key
        FROM GroupDeviceKeys g JOIN DeviceKeys d ON d.device_key_id=g.direct_device_key_id AND d.user_id=g.user_id`;

    const repository = {
        // Bounded, single-transaction view of the current group security state.
        activeMemberIds: conversationId => groups.activeMemberIds(conversationId),
        groupDevice: id => groupDevice(get(`${deviceSelect} WHERE g.group_device_key_id=?`, id)),
        activeGroupDevice: (id, user) => groupDevice(get(`${deviceSelect} WHERE g.group_device_key_id=? AND g.user_id=? AND g.status='active' AND d.status='active'`, id, user)),
        deviceActive(id, user) {
            return Boolean(get(`SELECT 1 FROM GroupDeviceKeys g JOIN DeviceKeys d
                ON d.device_key_id=g.direct_device_key_id AND d.user_id=g.user_id
                WHERE g.group_device_key_id=? AND g.user_id=? AND g.status='active' AND d.status='active'`, id, user));
        },
        groupDeviceByDirect: id => groupDevice(get(`${deviceSelect} WHERE g.direct_device_key_id=? ORDER BY g.key_version DESC LIMIT 1`, id)),
        groupDeviceHistory: directDeviceKeyId => all(`${deviceSelect} WHERE g.direct_device_key_id=? ORDER BY g.key_version`, directDeviceKeyId).map(groupDevice),
        userGroupDevices: user => all(`${deviceSelect} WHERE g.user_id=? ORDER BY g.registered_at DESC,g.group_device_key_id DESC LIMIT 50`, user).map(groupDevice),
        activeGroupDevices(users) {
            if (!Array.isArray(users) || users.length === 0) return [];
            const marks = users.map(() => '?').join(',');
            return all(`${deviceSelect} WHERE g.status='active' AND d.status='active' AND g.user_id IN (${marks})
                ORDER BY g.user_id,g.group_device_key_id`, ...users).map(groupDevice);
        },
        insertGroupDevice(record, at) {
            db.prepare(`INSERT INTO GroupDeviceKeys(group_device_key_id,direct_device_key_id,user_id,device_id,key_version,
                created_at,agreement_public_key,signing_public_key,certification,status,registered_at)
                VALUES(@groupDeviceKeyId,@directDeviceKeyId,@userId,@deviceId,@keyVersion,@createdAt,@agreementPublicKey,
                @signingPublicKey,@certification,'active',@at)`).run({ ...record, at });
            return repository.groupDevice(record.groupDeviceKeyId);
        },
        statusGroupDevices(ids, status, at) {
            for (const id of ids) {
                db.prepare('UPDATE GroupDeviceKeys SET status=?,status_changed_at=? WHERE group_device_key_id=?').run(status, at, id);
            }
        },
        groupEpoch(conversationId, keyId) {
            const row = get("SELECT * FROM ConversationKeyEpochs WHERE conversation_id=? AND key_id=? AND key_domain='group'", conversationId, keyId);
            if (!row) return null;
            return {
                conversationId,
                keyId: row.key_id,
                epoch: row.epoch,
                previousKeyId: row.previous_key_id,
                membershipRevision: row.membership_revision,
                deviceSetDigest: row.recipient_set_digest,
                creatorUserId: row.creator_user_id,
                creatorGroupDeviceKeyId: row.creator_group_device_key_id,
                createdAt: row.created_at,
                wraps: all('SELECT * FROM GroupKeyWraps WHERE conversation_id=? AND key_id=? ORDER BY position', conversationId, keyId).map(wrap),
                signature: row.signature,
                publishedAt: row.published_at
            };
        },
        currentGroupEpoch(conversationId) {
            const row = get("SELECT key_id,epoch,membership_revision,recipient_set_digest FROM ConversationKeyEpochs WHERE conversation_id=? AND key_domain='group' ORDER BY epoch DESC LIMIT 1", conversationId);
            return row ? {
                keyId: row.key_id,
                epoch: row.epoch,
                membershipRevision: row.membership_revision,
                deviceSetDigest: row.recipient_set_digest
            } : null;
        },
        insertGroupEpoch(epoch, at) {
            db.prepare(`INSERT INTO ConversationKeyEpochs(conversation_id,key_id,epoch,previous_key_id,creator_user_id,
                creator_device_key_id,created_at,signature,recipient_set_digest,published_at,key_domain,membership_revision,
                creator_group_device_key_id)
                VALUES(@conversationId,@keyId,@epoch,@previousKeyId,@creatorUserId,@creatorDeviceKeyId,@createdAt,@signature,
                @deviceSetDigest,@at,'group',@membershipRevision,@creatorGroupDeviceKeyId)`).run({ ...epoch, at });
            const insert = db.prepare(`INSERT INTO GroupKeyWraps(conversation_id,key_id,position,recipient_user_id,
                recipient_group_device_key_id,enc,wrapped_ciphertext) VALUES(?,?,?,?,?,?,?)`);
            epoch.wraps.forEach((entry, index) => insert.run(epoch.conversationId, epoch.keyId, index,
                entry.recipientUserId, entry.recipientGroupDeviceKeyId, entry.enc, entry.ciphertext));
            return repository.groupEpoch(epoch.conversationId, epoch.keyId);
        },
        insertGroupProof(proof) {
            db.prepare(`INSERT INTO GroupMessageProofs(conversation_id,message_id,key_id,membership_revision,
                device_set_digest,sender_group_device_key_id,signature,created_at)
                VALUES(@conversationId,@messageId,@keyId,@membershipRevision,@deviceSetDigest,@senderGroupDeviceKeyId,@signature,@createdAt)`)
                .run(proof);
        },
        groupProof(conversationId, messageId) {
            const row = get('SELECT * FROM GroupMessageProofs WHERE conversation_id=? AND message_id=?', conversationId, messageId);
            return row ? {
                keyId: row.key_id,
                membershipRevision: row.membership_revision,
                deviceSetDigest: row.device_set_digest,
                senderGroupDeviceKeyId: row.sender_group_device_key_id,
                signature: row.signature
            } : null;
        }
    };
    return repository;
}

module.exports = { createGroupKeyRepository };
