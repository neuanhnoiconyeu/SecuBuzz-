'use strict';

const { pacificDayKey, secondsUntilNextPacificMidnight } = require('../../../server/src/ai/usage.ts');

const MINUTE_MS = 60_000;
const EVENT_RETENTION_MS = 25 * 60 * 60 * 1_000;

/**
 * Durable AiUsageStore over the existing SQLite database (better-sqlite3).
 *
 * - `reserve` is one BEGIN IMMEDIATE transaction: prune maintenance, refuse on an active user lease
 *   or a full scope, check the sliding 60 s and Pacific-day counters, and only then record the lease
 *   and the counted event. Refusals do not change counters.
 * - `release` deletes the lease only; counters are never refunded.
 * - `consumeConsentNonce` is an atomic insert-if-absent kept until expiry, so a consumed token cannot
 *   be replayed across restarts or processes.
 * - Expired leases and nonces are pruned on every call, and events older than 25 h are removed, so the
 *   tables stay bounded. Only counts/leases/nonces are stored: never prompt or response text.
 */
function createSqliteAiUsageStore(db, options = {}) {
    if (!db || typeof db.prepare !== 'function' || typeof db.transaction !== 'function') {
        throw new TypeError('createSqliteAiUsageStore needs a SQLite database connection.');
    }
    const prepare = sql => db.prepare(sql);
    const statements = {
        pruneEvents: prepare('DELETE FROM AiUsageEvents WHERE at_ms < ?'),
        pruneLeases: prepare('DELETE FROM AiUsageLeases WHERE expires_at_ms <= ?'),
        pruneNonces: prepare('DELETE FROM AiConsentNonces WHERE expires_at_ms <= ?'),
        userLease: prepare('SELECT 1 AS present FROM AiUsageLeases WHERE scope = ? AND user_id = ? LIMIT 1'),
        scopeLeases: prepare('SELECT count(*) AS total FROM AiUsageLeases WHERE scope = ?'),
        userMinute: prepare('SELECT count(*) AS total FROM AiUsageEvents WHERE scope = ? AND user_id = ? AND at_ms > ?'),
        scopeMinute: prepare('SELECT count(*) AS total FROM AiUsageEvents WHERE scope = ? AND at_ms > ?'),
        userDay: prepare('SELECT count(*) AS total FROM AiUsageEvents WHERE scope = ? AND user_id = ? AND day_key = ?'),
        scopeDay: prepare('SELECT count(*) AS total FROM AiUsageEvents WHERE scope = ? AND day_key = ?'),
        oldestUserEvent: prepare('SELECT min(at_ms) AS oldest FROM AiUsageEvents WHERE scope = ? AND user_id = ? AND at_ms > ?'),
        oldestScopeEvent: prepare('SELECT min(at_ms) AS oldest FROM AiUsageEvents WHERE scope = ? AND at_ms > ?'),
        insertLease: prepare('INSERT INTO AiUsageLeases(scope, reservation_id, user_id, expires_at_ms) VALUES(?,?,?,?)'),
        insertEvent: prepare('INSERT INTO AiUsageEvents(scope, user_id, at_ms, day_key) VALUES(?,?,?,?)'),
        release: prepare('DELETE FROM AiUsageLeases WHERE scope = ? AND reservation_id = ?'),
        insertNonce: prepare('INSERT OR IGNORE INTO AiConsentNonces(scope, nonce, expires_at_ms) VALUES(?,?,?)'),
    };

    function minuteRetry(scope, userId, nowMs) {
        const row = userId === null
            ? statements.oldestScopeEvent.get(scope, nowMs - MINUTE_MS)
            : statements.oldestUserEvent.get(scope, userId, nowMs - MINUTE_MS);
        const oldest = row && typeof row.oldest === 'number' ? row.oldest : null;
        if (oldest === null) return 1;
        return Math.max(1, Math.ceil((oldest + MINUTE_MS - nowMs) / 1_000));
    }

    const reserveTransaction = db.transaction(request => {
        const { scope, userId, reservationId, limits } = request;
        const nowMs = request.now.getTime();
        const day = pacificDayKey(nowMs);
        statements.pruneEvents.run(nowMs - EVENT_RETENTION_MS);
        statements.pruneLeases.run(nowMs);
        statements.pruneNonces.run(nowMs);
        if (statements.userLease.get(scope, userId)) return { status: 'user_busy' };
        if (statements.scopeLeases.get(scope).total >= limits.maxConcurrentPerScope) return { status: 'scope_busy' };
        const minuteStart = nowMs - MINUTE_MS;
        if (statements.userMinute.get(scope, userId, minuteStart).total >= limits.userPerMinute) {
            return { status: 'user_minute', retryAfterSeconds: minuteRetry(scope, userId, nowMs) };
        }
        if (statements.scopeMinute.get(scope, minuteStart).total >= limits.scopePerMinute) {
            return { status: 'scope_minute', retryAfterSeconds: minuteRetry(scope, null, nowMs) };
        }
        if (statements.userDay.get(scope, userId, day).total >= limits.userPerDay) {
            return { status: 'user_day', retryAfterSeconds: secondsUntilNextPacificMidnight(nowMs) };
        }
        if (statements.scopeDay.get(scope, day).total >= limits.scopePerDay) {
            return { status: 'scope_day', retryAfterSeconds: secondsUntilNextPacificMidnight(nowMs) };
        }
        statements.insertLease.run(scope, reservationId, userId, request.leaseExpiresAt.getTime());
        statements.insertEvent.run(scope, userId, nowMs, day);
        return { status: 'reserved' };
    });

    const nonceTransaction = db.transaction((scope, nonce, expiresAtMs, nowMs) => {
        statements.pruneNonces.run(nowMs);
        const result = statements.insertNonce.run(scope, nonce, expiresAtMs);
        return result.changes === 1;
    });

    return Object.freeze({
        kind: 'durable',
        async reserve(request) {
            if (!request || typeof request !== 'object' || typeof request.scope !== 'string' || typeof request.userId !== 'string'
                || typeof request.reservationId !== 'string' || !(request.now instanceof Date)
                || !(request.leaseExpiresAt instanceof Date) || !request.limits) {
                throw new TypeError('Invalid AI reservation request.');
            }
            return reserveTransaction.immediate(request);
        },
        async release(scope, reservationId) {
            statements.release.run(scope, reservationId);
        },
        async consumeConsentNonce(scope, nonce, expiresAt, now) {
            if (typeof scope !== 'string' || typeof nonce !== 'string' || !(expiresAt instanceof Date) || !(now instanceof Date)) {
                throw new TypeError('Invalid AI consent nonce.');
            }
            return nonceTransaction.immediate(scope, nonce, expiresAt.getTime(), now.getTime());
        },
    });
}

module.exports = { createSqliteAiUsageStore };
