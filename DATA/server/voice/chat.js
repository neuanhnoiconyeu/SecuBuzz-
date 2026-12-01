'use strict';

const express = require('express');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { AuthError } = require('../auth/errors');
const { createSqliteRateLimiter } = require('../auth/rateLimiter');
const { query, invalid } = require('../social/validation');
const {
    MAX_MESSAGE_FILES,
    MAX_MESSAGE_TOTAL_BYTES,
    resolveAttachmentSpec,
    createVoiceAttachmentStorage,
    downloadHeaders,
} = require('./attachmentMedia');

const ROOM_ID_PATTERN = /^(?:lounge|study-room|dev-corner|g?room-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
const UUID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Cs}]/u;
const MAX_BODY_LENGTH = 2000;
const STAGED_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_STAGED_BYTES_PER_USER = 200 * 1024 * 1024;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

function parseRoomId(value) {
    if (typeof value !== 'string' || !ROOM_ID_PATTERN.test(value)) invalid('roomId');
    return value;
}

function parseUuid(value, field) {
    if (typeof value !== 'string' || !UUID_PATTERN.test(value)) invalid(field);
    return value;
}

function parseNormalizedBody(rawBody) {
    if (typeof rawBody !== 'string' || !rawBody.isWellFormed() || CONTROL_CHARS.test(rawBody)) invalid('body');
    const normalized = rawBody.replace(/\r\n?/g, '\n');
    if (normalized.length > MAX_BODY_LENGTH) invalid('body');
    return normalized;
}

function parseMessagePayload(input) {
    const allowed = new Set(['body', 'requestId', 'attachmentIds', 'voiceAttachmentId']);
    if (!input || typeof input !== 'object' || Array.isArray(input)) invalid();
    for (const key of Object.keys(input)) {
        if (!allowed.has(key)) invalid(key);
    }

    const requestId = parseUuid(input.requestId, 'requestId');

    let attachmentIds = [];
    if (input.attachmentIds !== undefined) {
        if (!Array.isArray(input.attachmentIds) || input.attachmentIds.length > MAX_MESSAGE_FILES) {
            invalid('attachmentIds');
        }
        const seen = new Set();
        for (const id of input.attachmentIds) {
            const parsed = parseUuid(id, 'attachmentIds');
            if (seen.has(parsed)) invalid('attachmentIds');
            seen.add(parsed);
            attachmentIds.push(parsed);
        }
    }

    let voiceAttachmentId = null;
    if (input.voiceAttachmentId !== undefined && input.voiceAttachmentId !== null) {
        voiceAttachmentId = parseUuid(input.voiceAttachmentId, 'voiceAttachmentId');
        if (attachmentIds.includes(voiceAttachmentId)) invalid('voiceAttachmentId');
    }

    const hasMedia = attachmentIds.length > 0 || voiceAttachmentId !== null;
    const normalized = parseNormalizedBody(input.body === undefined && hasMedia ? '' : input.body);
    if (!hasMedia && normalized.trim().length === 0) invalid('body');

    return { body: normalized, requestId, attachmentIds, voiceAttachmentId };
}

function parseEditPayload(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) invalid();
    const keys = Object.keys(input);
    if (keys.length !== 1 || keys[0] !== 'body') invalid();
    const body = parseNormalizedBody(input.body);
    if (body.trim().length === 0) invalid('body');
    return { body };
}

function ensureEmptyDeleteBody(input) {
    if (input === undefined) return;
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length > 0) invalid();
}

function parseCursor(value, field) {
    if (value === undefined) return null;
    if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value)) invalid(field);
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1) invalid(field);
    return parsed;
}

function parseListQuery(input) {
    query(input, ['limit', 'before', 'after']);
    const before = parseCursor(input.before, 'before');
    const after = parseCursor(input.after, 'after');
    if (before !== null && after !== null) invalid();
    let limit = DEFAULT_LIMIT;
    if (input.limit !== undefined) {
        if (!/^[1-9][0-9]{0,2}$/.test(input.limit)) invalid('limit');
        limit = Number(input.limit);
        if (limit < 1 || limit > MAX_LIMIT) invalid('limit');
    }
    return { limit, before, after };
}

function attachmentUrl(roomId, attachmentId) {
    return `/api/voice/rooms/${roomId}/attachments/${attachmentId}/download`;
}

function projectAttachment(row) {
    return {
        id: row.attachment_id,
        name: row.original_name,
        type: row.media_kind === 'voice' ? 'audio' : row.media_kind,
        mimeType: row.mime_type,
        sizeBytes: row.byte_size,
        url: attachmentUrl(row.room_id, row.attachment_id),
    };
}

function projectMessage(row, mediaRows = []) {
    const isDeleted = Boolean(row.deleted_at);
    const senderAvatar = row.sender_avatar || 'initials';
    const senderAvatarUrl = row.sender_avatar_sha256
        ? `/api/users/${row.sender_id}/avatar?v=${row.sender_avatar_sha256.slice(0, 12)}`
        : null;
    const message = {
        id: row.message_id,
        roomId: row.room_id,
        sequence: row.message_seq,
        senderId: row.sender_id,
        senderName: row.sender_name,
        senderAvatar,
        ...(senderAvatarUrl ? { senderAvatarUrl } : {}),
        body: isDeleted ? '' : row.body,
        ...(isDeleted ? { deleted: true, deletedAt: row.deleted_at } : {}),
        ...(!isDeleted && row.edited_at ? { editedAt: row.edited_at } : {}),
        createdAt: row.created_at,
    };
    if (!isDeleted) {
        const fileRows = mediaRows.filter((item) => item.media_kind !== 'voice');
        const voiceRow = mediaRows.find((item) => item.media_kind === 'voice') || null;
        if (fileRows.length) {
            message.attachments = fileRows.map(projectAttachment);
        }
        if (voiceRow) {
            message.voice = {
                audioUrl: attachmentUrl(voiceRow.room_id, voiceRow.attachment_id),
                durationSeconds: voiceRow.duration_seconds,
                attachment: projectAttachment(voiceRow),
            };
        }
    }
    return message;
}

function createVoiceRoomChat({ db, auth, voiceRooms, rooms = voiceRooms, limiter = createSqliteRateLimiter(db), options = {} }) {
    const roomCatalog = rooms;
    let storage = null;
    let lastCleanupAt = 0;

    function disk() {
        if (!storage) storage = createVoiceAttachmentStorage({ db, options });
        return storage;
    }

    const MESSAGE_SELECT = `
        SELECT m.*, coalesce(nullif(trim(p.display_name), ''), nullif(trim(u.display_name), ''), u.username) AS sender_name,
               p.avatar AS sender_avatar, av.sha256 AS sender_avatar_sha256
        FROM VoiceRoomMessages m
        JOIN Users u ON u.user_id = m.sender_id
        LEFT JOIN UserProfiles p ON p.user_id = m.sender_id
        LEFT JOIN UserProfileAvatars av ON av.user_id = m.sender_id
    `;
    const selectByRequest = db.prepare(`
        ${MESSAGE_SELECT}
        WHERE m.room_id = ? AND m.sender_id = ? AND m.request_id = ?
    `);
    const selectByMessageId = db.prepare(`
        ${MESSAGE_SELECT}
        WHERE m.message_id = ?
    `);
    const selectByRoomAndMessageId = db.prepare(`
        ${MESSAGE_SELECT}
        WHERE m.room_id = ? AND m.message_id = ?
    `);
    const selectLatest = db.prepare(`
        ${MESSAGE_SELECT}
        WHERE m.room_id = ?
        ORDER BY m.message_seq DESC
        LIMIT ?
    `);
    const selectBefore = db.prepare(`
        ${MESSAGE_SELECT}
        WHERE m.room_id = ? AND m.message_seq < ?
        ORDER BY m.message_seq DESC
        LIMIT ?
    `);
    const selectAfter = db.prepare(`
        ${MESSAGE_SELECT}
        WHERE m.room_id = ? AND m.message_seq > ?
        ORDER BY m.message_seq ASC
        LIMIT ?
    `);
    const selectAnyOlder = db.prepare('SELECT 1 FROM VoiceRoomMessages WHERE room_id = ? AND message_seq < ? LIMIT 1');
    const insertMsg = db.prepare(`
        INSERT INTO VoiceRoomMessages(message_id, room_id, sender_id, request_id, body, created_at)
        VALUES(?, ?, ?, ?, ?, ?)
    `);
    const updateMsgBody = db.prepare(`
        UPDATE VoiceRoomMessages
        SET body = ?, edited_at = ?
        WHERE room_id = ? AND message_id = ? AND sender_id = ? AND deleted_at IS NULL
    `);
    const tombstoneMsg = db.prepare(`
        UPDATE VoiceRoomMessages
        SET body = '', edited_at = NULL, deleted_at = ?
        WHERE room_id = ? AND message_id = ? AND sender_id = ? AND deleted_at IS NULL
    `);
    const selectAttachment = db.prepare('SELECT * FROM VoiceRoomAttachments WHERE attachment_id = ?');
    const selectRoomAttachment = db.prepare(`
        SELECT a.*
        FROM VoiceRoomAttachments a
        JOIN VoiceRoomMessages m ON m.message_id = a.message_id AND m.room_id = a.room_id
        WHERE a.attachment_id = ? AND a.room_id = ? AND a.status = 'attached' AND m.deleted_at IS NULL
    `);
    const selectMessageMedia = db.prepare(`
        SELECT *
        FROM VoiceRoomAttachments
        WHERE room_id = ? AND message_id = ? AND status = 'attached'
        ORDER BY position ASC
    `);
    const markMessageMediaDeleted = db.prepare(`
        UPDATE VoiceRoomAttachments
        SET status = 'deleted'
        WHERE room_id = ? AND message_id = ? AND status = 'attached'
    `);
    const countActiveStorageRefs = db.prepare(`
        SELECT COUNT(*) AS n
        FROM VoiceRoomAttachments
        WHERE storage_key = ? AND status <> 'deleted'
    `);
    const selectStagedBytes = db.prepare(`
        SELECT COALESCE(SUM(byte_size), 0) AS total
        FROM VoiceRoomAttachments
        WHERE uploaded_by = ? AND status = 'staged'
    `);
    const insertAttachment = db.prepare(`
        INSERT INTO VoiceRoomAttachments(
            attachment_id, room_id, message_id, uploaded_by, storage_key,
            original_name, mime_type, media_kind, byte_size, sha256,
            duration_seconds, position, status, expires_at, created_at
        )
        VALUES(?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'staged', ?, ?)
    `);
    const attachMediaRow = db.prepare(`
        UPDATE VoiceRoomAttachments
        SET message_id = ?, status = 'attached', position = ?, expires_at = NULL
        WHERE attachment_id = ? AND room_id = ? AND uploaded_by = ? AND status = 'staged'
    `);

    function loadMediaForMessages(roomId, rows) {
        const activeRows = rows.filter((row) => !row.deleted_at);
        if (!activeRows.length) return new Map();
        const ids = activeRows.map((row) => row.message_id);
        const placeholders = ids.map(() => '?').join(',');
        const attached = db.prepare(`
            SELECT *
            FROM VoiceRoomAttachments
            WHERE room_id = ? AND status = 'attached' AND message_id IN (${placeholders})
            ORDER BY position ASC
        `).all(roomId, ...ids);
        const map = new Map();
        for (const row of attached) {
            const list = map.get(row.message_id) || [];
            list.push(row);
            map.set(row.message_id, list);
        }
        return map;
    }

    function requireAccessibleRoom(context, roomId) {
        const room = roomCatalog.authorize(context, roomId);
        if (!room) throw new AuthError('NOT_FOUND', 404);
        return room;
    }

    function checkCsrf(context, proof) {
        if (!proof || proof.type !== 'session' || proof.userId !== context.userId || proof.sessionId !== context.sessionId) {
            throw new AuthError('CSRF_INVALID', 403);
        }
        auth.repository.verifyProof(proof, auth.now());
    }

    function cleanupExpiredStaged() {
        const nowMs = auth.now();
        if (nowMs - lastCleanupAt < 60_000) return;
        lastCleanupAt = nowMs;
        const nowIso = new Date(nowMs).toISOString();
        const expired = db.prepare(`
            SELECT attachment_id, storage_key
            FROM VoiceRoomAttachments
            WHERE status = 'staged' AND expires_at IS NOT NULL AND expires_at <= ?
            LIMIT 200
        `).all(nowIso);
        if (!expired.length) return;
        const store = disk();
        db.transaction(() => {
            const markDeleted = db.prepare("UPDATE VoiceRoomAttachments SET status = 'deleted' WHERE attachment_id = ? AND status = 'staged'");
            for (const row of expired) {
                markDeleted.run(row.attachment_id);
            }
        }).immediate();
        for (const row of expired) {
            store.remove(row.storage_key);
        }
    }

    return {
        rate(context, writing) {
            const result = limiter.consume(
                [{ key: `voice-chat:${writing ? 'write' : 'read'}:${context.userId}`, limit: writing ? 60 : 180, windowMs: 60000 }],
                auth.now(),
            );
            if (!result.allowed) {
                const err = new AuthError('RATE_LIMITED', 429);
                err.retryAfterSeconds = result.retryAfterSeconds;
                throw err;
            }
        },

        listMessages(context, rawRoomId, rawQuery) {
            const roomId = parseRoomId(rawRoomId);
            const { limit, before, after } = parseListQuery(rawQuery);
            requireAccessibleRoom(context, roomId);

            if (after !== null) {
                const fetched = selectAfter.all(roomId, after, limit + 1);
                const hasMoreNewer = fetched.length > limit;
                const items = (hasMoreNewer ? fetched.slice(0, limit) : fetched);
                const mediaByMsg = loadMediaForMessages(roomId, items);
                const projected = items.map((row) => projectMessage(row, mediaByMsg.get(row.message_id)));
                return {
                    roomId,
                    items: projected,
                    hasMoreOlder: projected.length ? Boolean(selectAnyOlder.get(roomId, projected[0].sequence)) : false,
                    hasMoreNewer,
                    oldestCursor: projected.length ? String(projected[0].sequence) : null,
                    newestCursor: projected.length ? String(projected[projected.length - 1].sequence) : null,
                };
            }

            const fetchedDesc = before !== null
                ? selectBefore.all(roomId, before, limit + 1)
                : selectLatest.all(roomId, limit + 1);
            const hasMoreOlder = fetchedDesc.length > limit;
            const sliced = (hasMoreOlder ? fetchedDesc.slice(0, limit) : fetchedDesc).reverse();
            const mediaByMsg = loadMediaForMessages(roomId, sliced);
            const items = sliced.map((row) => projectMessage(row, mediaByMsg.get(row.message_id)));
            return {
                roomId,
                items,
                hasMoreOlder,
                hasMoreNewer: false,
                oldestCursor: items.length ? String(items[0].sequence) : null,
                newestCursor: items.length ? String(items[items.length - 1].sequence) : null,
            };
        },

        async uploadAttachment(context, proof, rawRoomId, rawQuery, request) {
            const roomId = parseRoomId(rawRoomId);
            query(rawQuery, []);
            db.transaction(() => {
                requireAccessibleRoom(context, roomId);
                checkCsrf(context, proof);
                if (selectStagedBytes.get(context.userId).total >= MAX_STAGED_BYTES_PER_USER) {
                    throw new AuthError('PAYLOAD_TOO_LARGE', 413);
                }
            }).immediate();

            const spec = resolveAttachmentSpec(request.headers);
            cleanupExpiredStaged();
            const store = disk();
            let saved = null;
            try {
                saved = await store.storeRequestStream(request, spec);
                const attachmentId = randomUUID();
                const row = db.transaction(() => {
                    requireAccessibleRoom(context, roomId);
                    checkCsrf(context, proof);
                    const stagedTotal = selectStagedBytes.get(context.userId).total;
                    if (stagedTotal + saved.sizeBytes > MAX_STAGED_BYTES_PER_USER) {
                        throw new AuthError('PAYLOAD_TOO_LARGE', 413);
                    }
                    const nowMs = auth.now();
                    const createdAt = new Date(nowMs).toISOString();
                    const expiresAt = new Date(nowMs + STAGED_TTL_MS).toISOString();
                    insertAttachment.run(
                        attachmentId,
                        roomId,
                        context.userId,
                        saved.storageKey,
                        spec.name,
                        spec.mimeType,
                        spec.mediaKind,
                        saved.sizeBytes,
                        saved.sha256,
                        spec.durationSeconds,
                        expiresAt,
                        createdAt,
                    );
                    return selectAttachment.get(attachmentId);
                }).immediate();
                if (row?.storage_key === saved.storageKey) saved = null;
                return {
                    attachment: {
                        ...projectAttachment(row),
                        roomId: row.room_id,
                        ...(row.media_kind === 'voice' ? { durationSeconds: row.duration_seconds, isVoice: true } : {}),
                    },
                };
            } finally {
                if (saved) store.remove(saved.storageKey);
            }
        },

        downloadAttachment(context, rawRoomId, rawAttachmentId, rawQuery) {
            const roomId = parseRoomId(rawRoomId);
            const attachmentId = parseUuid(rawAttachmentId, 'attachmentId');
            query(rawQuery, []);
            return db.transaction(() => {
                requireAccessibleRoom(context, roomId);
                const row = selectRoomAttachment.get(attachmentId, roomId);
                if (!row) throw new AuthError('NOT_FOUND', 404);
                const filePath = disk().resolveKey(row.storage_key);
                if (!fs.existsSync(filePath)) throw new AuthError('NOT_FOUND', 404);
                return {
                    filePath,
                    headers: downloadHeaders(row),
                };
            }).deferred();
        },

        sendMessage(context, proof, rawRoomId, bodyInput) {
            const roomId = parseRoomId(rawRoomId);
            const { body, requestId, attachmentIds, voiceAttachmentId } = parseMessagePayload(bodyInput);

            return db.transaction(() => {
                requireAccessibleRoom(context, roomId);
                checkCsrf(context, proof);

                const existing = selectByRequest.get(roomId, context.userId, requestId);
                if (existing) {
                    const existingMedia = selectMessageMedia.all(roomId, existing.message_id);
                    const existingFileIds = existingMedia.filter((m) => m.media_kind !== 'voice').map((m) => m.attachment_id);
                    const existingVoice = existingMedia.find((m) => m.media_kind === 'voice')?.attachment_id || null;
                    if (
                        existing.body !== body
                        || JSON.stringify(existingFileIds) !== JSON.stringify(attachmentIds)
                        || existingVoice !== voiceAttachmentId
                    ) {
                        throw new AuthError('IDEMPOTENCY_CONFLICT', 409);
                    }
                    return { outcome: 'duplicate', roomId, message: projectMessage(existing, existingMedia) };
                }

                const nowIso = new Date(auth.now()).toISOString();
                const allMediaRows = [];
                let totalFileBytes = 0;

                for (const id of attachmentIds) {
                    const row = selectAttachment.get(id);
                    if (!row || row.room_id !== roomId || row.uploaded_by !== context.userId) {
                        throw new AuthError('NOT_FOUND', 404);
                    }
                    if (row.media_kind === 'voice') invalid('attachmentIds');
                    if (row.status !== 'staged' || (row.expires_at && Date.parse(row.expires_at) <= auth.now())) {
                        throw new AuthError('CONFLICT', 409);
                    }
                    totalFileBytes += row.byte_size;
                    allMediaRows.push(row);
                }

                if (totalFileBytes > MAX_MESSAGE_TOTAL_BYTES) {
                    throw new AuthError('PAYLOAD_TOO_LARGE', 413);
                }

                if (voiceAttachmentId) {
                    const voiceRow = selectAttachment.get(voiceAttachmentId);
                    if (!voiceRow || voiceRow.room_id !== roomId || voiceRow.uploaded_by !== context.userId) {
                        throw new AuthError('NOT_FOUND', 404);
                    }
                    if (voiceRow.media_kind !== 'voice') invalid('voiceAttachmentId');
                    if (voiceRow.status !== 'staged' || (voiceRow.expires_at && Date.parse(voiceRow.expires_at) <= auth.now())) {
                        throw new AuthError('CONFLICT', 409);
                    }
                    allMediaRows.push(voiceRow);
                }

                const messageId = randomUUID();
                insertMsg.run(messageId, roomId, context.userId, requestId, body, nowIso);

                let position = 0;
                for (const id of attachmentIds) {
                    const updated = attachMediaRow.run(messageId, position, id, roomId, context.userId);
                    if (updated.changes !== 1) throw new AuthError('CONFLICT', 409);
                    position += 1;
                }
                if (voiceAttachmentId) {
                    const updated = attachMediaRow.run(messageId, position, voiceAttachmentId, roomId, context.userId);
                    if (updated.changes !== 1) throw new AuthError('CONFLICT', 409);
                }

                const inserted = selectByMessageId.get(messageId);
                const media = allMediaRows.length ? selectMessageMedia.all(roomId, messageId) : [];
                return { outcome: 'created', roomId, message: projectMessage(inserted, media) };
            }).immediate();
        },

        getMessage(context, rawRoomId, rawMessageId) {
            const roomId = parseRoomId(rawRoomId);
            const messageId = parseUuid(rawMessageId, 'messageId');
            return db.transaction(() => {
                requireAccessibleRoom(context, roomId);
                const row = selectByRoomAndMessageId.get(roomId, messageId);
                if (!row) throw new AuthError('NOT_FOUND', 404);
                const media = row.deleted_at ? [] : selectMessageMedia.all(roomId, messageId);
                return { roomId, message: projectMessage(row, media) };
            }).deferred();
        },

        editMessage(context, proof, rawRoomId, rawMessageId, bodyInput) {
            const roomId = parseRoomId(rawRoomId);
            const messageId = parseUuid(rawMessageId, 'messageId');
            const { body } = parseEditPayload(bodyInput);

            return db.transaction(() => {
                requireAccessibleRoom(context, roomId);
                checkCsrf(context, proof);
                const row = selectByRoomAndMessageId.get(roomId, messageId);
                if (!row || row.deleted_at !== null) throw new AuthError('NOT_FOUND', 404);
                if (row.sender_id !== context.userId) throw new AuthError('FORBIDDEN', 403);
                if (selectMessageMedia.all(roomId, messageId).length > 0) {
                    throw new AuthError('VALIDATION_ERROR', 400, ['body']);
                }
                if (row.body === body) {
                    return { outcome: 'unchanged', roomId, message: projectMessage(row, []) };
                }
                const editedAt = new Date(auth.now()).toISOString();
                const updated = updateMsgBody.run(body, editedAt, roomId, messageId, context.userId);
                if (updated.changes !== 1) throw new AuthError('CONFLICT', 409);
                return { outcome: 'updated', roomId, message: projectMessage(selectByRoomAndMessageId.get(roomId, messageId), []) };
            }).immediate();
        },

        deleteMessage(context, proof, rawRoomId, rawMessageId, bodyInput) {
            const roomId = parseRoomId(rawRoomId);
            const messageId = parseUuid(rawMessageId, 'messageId');
            ensureEmptyDeleteBody(bodyInput);

            const keysToRemove = [];
            const result = db.transaction(() => {
                requireAccessibleRoom(context, roomId);
                checkCsrf(context, proof);
                const row = selectByRoomAndMessageId.get(roomId, messageId);
                if (!row) throw new AuthError('NOT_FOUND', 404);
                if (row.sender_id !== context.userId) throw new AuthError('FORBIDDEN', 403);
                if (row.deleted_at !== null) {
                    return { outcome: 'duplicate', roomId, message: projectMessage(row, []) };
                }
                const attached = selectMessageMedia.all(roomId, messageId);
                const deletedAt = new Date(auth.now()).toISOString();
                const updated = tombstoneMsg.run(deletedAt, roomId, messageId, context.userId);
                if (updated.changes !== 1) throw new AuthError('CONFLICT', 409);
                if (attached.length > 0) {
                    markMessageMediaDeleted.run(roomId, messageId);
                    for (const item of attached) {
                        if (countActiveStorageRefs.get(item.storage_key).n === 0) {
                            keysToRemove.push(item.storage_key);
                        }
                    }
                }
                return { outcome: 'deleted', roomId, message: projectMessage(selectByRoomAndMessageId.get(roomId, messageId), []) };
            }).immediate();

            if (keysToRemove.length > 0) {
                const store = disk();
                for (const storageKey of keysToRemove) {
                    store.remove(storageKey);
                }
            }
            return result;
        },
    };
}

function createVoiceRoomChatRouter(service, middleware) {
    const r = express.Router();
    r.use((req, _res, next) => (
        /^\/[^/]+\/(?:messages(?:\/[^/]+)?\/?|attachments\/?|attachments\/[^/]+\/download\/?)$/.test(req.path)
            ? next()
            : next('router')
    ));
    r.use(middleware.requireAuth);
    r.use((req, res, next) => {
        try {
            service.rate(req.auth, !['GET', 'HEAD'].includes(req.method));
            next();
        } catch (err) {
            next(err);
        }
    });
    r.use((req, res, next) => (['GET', 'HEAD'].includes(req.method) ? next() : middleware.requireCsrf(req, res, next)));

    r.get('/:id/messages', (req, res) => {
        res.json(service.listMessages(req.auth, req.params.id, req.query));
    });
    r.get('/:id/messages/:messageId', (req, res) => {
        res.json(service.getMessage(req.auth, req.params.id, req.params.messageId));
    });
    r.post('/:id/messages', express.json({ limit: '16kb', strict: true, inflate: false }), (req, res) => {
        const result = service.sendMessage(req.auth, req.csrfProof, req.params.id, req.body);
        res.status(result.outcome === 'created' ? 201 : 200).json(result);
    });
    r.patch('/:id/messages/:messageId', express.json({ limit: '16kb', strict: true, inflate: false }), (req, res) => {
        res.json(service.editMessage(req.auth, req.csrfProof, req.params.id, req.params.messageId, req.body));
    });
    r.delete('/:id/messages/:messageId', (req, res, next) => {
        if (!req.headers['transfer-encoding'] && !Number(req.headers['content-length'] || 0)) return next();
        return express.json({ limit: '2kb', strict: true, inflate: false })(req, res, next);
    }, (req, res) => {
        res.json(service.deleteMessage(req.auth, req.csrfProof, req.params.id, req.params.messageId, req.body));
    });
    r.post('/:id/attachments', (req, res, next) => {
        service.uploadAttachment(req.auth, req.csrfProof, req.params.id, req.query, req).then(
            (result) => res.status(201).json(result),
            next,
        );
    });
    r.get('/:id/attachments/:attachmentId/download', (req, res) => {
        const file = service.downloadAttachment(req.auth, req.params.id, req.params.attachmentId, req.query);
        res.set(file.headers);
        const stream = fs.createReadStream(file.filePath);
        res.on('close', () => stream.destroy());
        stream.on('error', () => res.destroy());
        stream.pipe(res);
    });
    return r;
}

module.exports = { createVoiceRoomChat, createVoiceRoomChatService: createVoiceRoomChat, createVoiceRoomChatRouter };
