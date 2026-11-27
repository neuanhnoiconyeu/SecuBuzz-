'use strict';

const { createGroupKeyRepository } = require('./groupRepository');
const { createGroupRepository } = require('../database/groupRepository');

// One consistent snapshot for the production group verifier. It is read in a single deferred
// transaction and never returns material for a non-member, a direct conversation, a legacy-origin
// group or an archived group.
function createSqliteGroupKeyDirectory(db) {
    const repository = createGroupKeyRepository(db);
    const groups = createGroupRepository(db);
    function read(conversationId, keyId) {
        if (!db.inTransaction) throw new TypeError('Group key snapshot requires a transaction');
        const row = db.prepare('SELECT conversation_id,kind,origin,archived_at FROM Conversations WHERE conversation_id=?').get(conversationId);
        if (!row || row.kind !== 'group' || row.origin !== 'authenticated' || row.archived_at !== null) return null;
        const membershipRevision = groups.groupRevision(conversationId);
        if (membershipRevision === null) return null;
        const participantIds = repository.activeMemberIds(conversationId);
        if (participantIds.length === 0) return null;
        return {
            conversationId,
            membershipRevision,
            participantIds,
            activeDevices: repository.activeGroupDevices(participantIds),
            currentEpoch: repository.currentGroupEpoch(conversationId),
            epoch: repository.groupEpoch(conversationId, keyId)
        };
    }
    return Object.freeze({
        read,
        loadGroupKeyState: ({ conversationId, keyId }) => db.transaction(() => read(conversationId, keyId)).deferred()
    });
}

module.exports = { createSqliteGroupKeyDirectory };
