'use strict';

// OD-19 group key service: group-scoped security state, epoch publication and epoch retrieval.
// Every authorization decision runs inside the Group_Service transaction and reuses
// visibleGroup, so membership, archive state and CSRF are enforced exactly once by the
// existing group boundary.

const { protocol } = require('./protocol');
const { createGroupKeyRepository } = require('./groupRepository');
const { createSqliteGroupKeyDirectory } = require('./groupDirectory');
const { createRepositories } = require('../database/repositories');
const { AuthError } = require('../auth/errors');
const { query } = require('../social/validation');

const unavailable = () => { throw new AuthError('RECIPIENT_KEYS_UNAVAILABLE', 503); };
const notFound = () => { throw new AuthError('NOT_FOUND', 404); };
const conflict = code => { throw new AuthError(code || 'RECIPIENT_KEYS_CHANGED', 409); };
const invalid = () => { throw new AuthError('VALIDATION_ERROR', 400); };

function refuse(reason) {
    const code = (() => {
        switch (reason) {
            case 'invalid_publication': return ['VALIDATION_ERROR', 400];
            case 'stale_publication': case 'signature_invalid': return ['KEY_PROOF_INVALID', 400];
            case 'not_member': return ['NOT_FOUND', 404];
            case 'stale_state': return ['STALE_STATE', 409];
            case 'recipient_without_devices': return ['RECIPIENT_KEYS_UNAVAILABLE', 409];
            default: return ['RECIPIENT_KEYS_CHANGED', 409];
        }
    })();
    const error = new AuthError(code[0], code[1]);
    error.protocolReason = reason;
    throw error;
}

function createGroupKeyService({ db, auth, groups } = {}) {
    if (!db || !auth || !groups || typeof groups.groupRead !== 'function' || typeof groups.groupWrite !== 'function' ||
        typeof groups.visibleGroup !== 'function') {
        throw new TypeError('createGroupKeyService needs db, auth and the group service.');
    }
    const repository = createGroupKeyRepository(db);
    const directory = createSqliteGroupKeyDirectory(db);
    const repositories = createRepositories(db);
    const ready = () => { if (!protocol) unavailable(); };
    const verifier = protocol ? protocol.createGroupKeyVerifier({ directory }) : null;

    const epochView = epoch => epoch ? {
        conversationId: epoch.conversationId,
        keyId: epoch.keyId,
        epoch: epoch.epoch,
        previousKeyId: epoch.previousKeyId,
        membershipRevision: epoch.membershipRevision,
        deviceSetDigest: epoch.deviceSetDigest,
        creatorUserId: epoch.creatorUserId,
        creatorGroupDeviceKeyId: epoch.creatorGroupDeviceKeyId,
        createdAt: epoch.createdAt,
        wraps: epoch.wraps,
        signature: epoch.signature
    } : null;

    const service = {
        directory,
        verifier,
        repository,

        // Verifies a realtime handshake device-possession proof. The binder has already validated
        // the CSRF proof against the authenticated session; this method re-checks that binding,
        // requires an ACTIVE group device (whose certifying direct device is also active) owned by
        // this user, and verifies the Ed25519 signature over the canonical statement. Any failure
        // returns null so the caller fails closed.
        realtimeDevice(context, proof, claim) {
            ready();
            if (!proof || proof.type !== 'session' || proof.sessionId !== context.sessionId || proof.userId !== context.userId) return null;
            if (!claim || typeof claim !== 'object' || typeof claim.groupDeviceKeyId !== 'string' ||
                typeof claim.signature !== 'string' || typeof claim.csrfToken !== 'string') return null;
            const device = repository.activeGroupDevice(claim.groupDeviceKeyId, context.userId);
            if (!device) return null;
            const statement = protocol.groupRealtimeProofStatement(claim.groupDeviceKeyId, claim.csrfToken);
            if (!protocol.verifyGroupSignature(device.signingPublicKey, statement, claim.signature)) return null;
            return Object.freeze({ groupDeviceKeyId: device.groupDeviceKeyId });
        },

        state(context, id, input) {
            ready();
            query(input, []);
            return groups.groupRead(context, (actor) => {
                const visible = groups.visibleGroup(actor, id);
                const participants = repository.activeMemberIds(id);
                const devices = repository.activeGroupDevices(participants);
                const current = repository.currentGroupEpoch(id);
                return {
                    conversationId: id,
                    membershipRevision: visible.group.membership_revision,
                    participantIds: participants,
                    devices,
                    currentEpoch: current,
                    epoch: current ? epochView(repository.groupEpoch(id, current.keyId)) : null
                };
            });
        },

        epoch(context, id, keyId, input) {
            ready();
            query(input, []);
            return groups.groupRead(context, (actor) => {
                // Membership is decided before any key-id shape check so a removed member always
                // receives the one uniform 404, never a validation oracle.
                groups.visibleGroup(actor, id);
                if (typeof keyId !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(keyId) || Buffer.from(keyId, 'base64url').toString('base64url') !== keyId) invalid();
                const epoch = repository.groupEpoch(id, keyId);
                if (!epoch) notFound();
                return { epoch: epochView(epoch) };
            });
        },

        publish(context, proof, id, body) {
            ready();
            return groups.groupWrite(context, proof, (actor, at) => {
                const visible = groups.visibleGroup(actor, id);
                if (visible.group.archived_at !== null && visible.group.archived_at !== undefined) conflict('STALE_STATE');
                const participants = repository.activeMemberIds(id);
                const devices = repository.activeGroupDevices(participants);
                const currentEpoch = repository.currentGroupEpoch(id);
                const existingEpoch = body && typeof body.keyId === 'string' ? repository.groupEpoch(id, body.keyId) : null;
                const plan = protocol.planGroupEpochPublication(body, {
                    actorUserId: actor,
                    conversationId: id,
                    participantIds: participants,
                    membershipRevision: visible.group.membership_revision,
                    activeDevices: devices,
                    currentEpoch,
                    existingEpoch,
                    nowMs: auth.now()
                });
                if (plan.action === 'refuse') refuse(plan.reason);
                if (plan.action === 'duplicate') return { created: false, epoch: epochView(repository.groupEpoch(id, plan.epoch.keyId)) };
                const creator = devices.find(device => device.groupDeviceKeyId === plan.epoch.creatorGroupDeviceKeyId);
                if (!creator) conflict('RECIPIENT_KEYS_CHANGED');
                let epoch;
                try {
                    epoch = repository.insertGroupEpoch({ ...plan.epoch, creatorDeviceKeyId: creator.directDeviceKeyId }, at);
                } catch {
                    conflict('RECIPIENT_KEYS_CHANGED');
                }
                repositories.audit.insert({ actor_user_id: actor, event_type: 'keys.group-epoch.published',
                    source: 'e2ee', subject_id: epoch.keyId, metadata: { operation: 'group-epoch.published', outcome: 'confirmed' } });
                return { created: true, epoch: epochView(epoch) };
            });
        }
    };
    return Object.freeze(service);
}

module.exports = { createGroupKeyService };
