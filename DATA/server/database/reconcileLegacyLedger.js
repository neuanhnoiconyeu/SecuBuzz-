'use strict';

const { loadMigrations, migrate } = require('./migrate');

const LEGACY_13_NAME = '0013-voice-rooms.sql';
const LEGACY_14_NAME = '0014-conversation-customization.sql';
const CANON_13_NAME = '0013-attachment-lifecycle.sql';
const CANON_14_NAME = '0014-voice-rooms.sql';
const CANON_15_NAME = '0015-conversation-customization.sql';
const PRESERVED_COUNT_TABLES = Object.freeze([
    'Users',
    'Conversations',
    'Messages',
    'Attachments',
    'VoiceRooms',
    'UserProfileAvatars',
    'ConversationThemes',
    'ConversationNicknames',
]);
const RECONCILED_0013_COLUMNS = Object.freeze([
    'integrity_digest',
    'deleted_at',
    'purge_state',
    'declared_algorithm',
    'declared_format_version',
]);

function fail(code, detail, cause) {
    const suffix = detail ? ` (${detail})` : '';
    const error = new Error(`Legacy ledger reconciliation stopped: ${code}${suffix}.`);
    error.code = code;
    if (cause !== undefined) error.cause = cause;
    throw error;
}

function loadCanonicalMigrations(directory) {
    const migrations = loadMigrations(directory);
    if (!migrations.length || migrations.some((entry, index) => entry.version !== index + 1)) {
        fail('INVALID_MIGRATION_ORDER');
    }
    if (
        migrations.length < 15
        || migrations[12].name !== CANON_13_NAME
        || migrations[13].name !== CANON_14_NAME
        || migrations[14].name !== CANON_15_NAME
    ) {
        fail('INVALID_CANONICAL_MIGRATIONS');
    }
    return migrations;
}

function tableExists(db, name) {
    return Boolean(
        db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)
    );
}

function columnNames(db, table) {
    return new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map((col) => col.name));
}

function captureCounts(db) {
    const counts = {};
    for (const table of PRESERVED_COUNT_TABLES) {
        counts[table] = db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count;
    }
    return counts;
}

function evaluateState(db, migrations) {
    if (!tableExists(db, 'SchemaMigrations')) {
        return { compatible: false, status: 'incompatible', reasonCode: 'MISSING_MIGRATION_LEDGER' };
    }
    const history = db.prepare('SELECT version, name, checksum, applied_at FROM SchemaMigrations ORDER BY version').all();
    if (history.length < 12) {
        return {
            compatible: false,
            status: 'incompatible',
            reasonCode: 'UNSUPPORTED_LEDGER_VERSION',
            version: history.length,
        };
    }
    for (let i = 0; i < 12; i += 1) {
        const row = history[i];
        const expected = migrations[i];
        if (!row || row.version !== expected.version || row.name !== expected.name || row.checksum !== expected.checksum) {
            return {
                compatible: false,
                status: 'incompatible',
                reasonCode: 'MIGRATION_HISTORY_MISMATCH',
                version: i + 1,
            };
        }
    }

    if (history.length >= 13 && history[12].name === CANON_13_NAME) {
        for (let i = 12; i < history.length; i += 1) {
            const row = history[i];
            const expected = migrations[i];
            if (!expected || row.version !== expected.version || row.name !== expected.name || row.checksum !== expected.checksum) {
                return {
                    compatible: false,
                    status: 'incompatible',
                    reasonCode: 'MIGRATION_HISTORY_MISMATCH',
                    version: i + 1,
                };
            }
        }
        return {
            compatible: true,
            status: 'already_canonical',
            fromVersion: history.length,
            pendingMigrations: migrations.slice(history.length).map((m) => m.name),
            history,
        };
    }

    if (history.length !== 14) {
        return {
            compatible: false,
            status: 'incompatible',
            reasonCode: 'UNSUPPORTED_LEGACY_LEDGER',
            version: history.length,
        };
    }
    const row13 = history[12];
    const row14 = history[13];
    const m14 = migrations[13];
    const m15 = migrations[14];
    if (
        row13.version !== 13 || row13.name !== LEGACY_13_NAME || row13.checksum !== m14.checksum
        || row14.version !== 14 || row14.name !== LEGACY_14_NAME || row14.checksum !== m15.checksum
    ) {
        return {
            compatible: false,
            status: 'incompatible',
            reasonCode: 'MIGRATION_HISTORY_MISMATCH',
        };
    }

    if (
        tableExists(db, 'AttachmentReservations')
        || !tableExists(db, 'Attachments')
        || !tableExists(db, 'VoiceRooms')
        || !tableExists(db, 'UserProfileAvatars')
        || !tableExists(db, 'ConversationThemes')
        || !tableExists(db, 'ConversationNicknames')
    ) {
        return {
            compatible: false,
            status: 'incompatible',
            reasonCode: 'SCHEMA_STATE_MISMATCH',
        };
    }
    const attCols = columnNames(db, 'Attachments');
    if (RECONCILED_0013_COLUMNS.some((col) => attCols.has(col))) {
        return {
            compatible: false,
            status: 'incompatible',
            reasonCode: 'SCHEMA_STATE_MISMATCH',
        };
    }
    return {
        compatible: true,
        status: 'needs_reconciliation',
        fromVersion: 14,
        pendingMigrations: [migrations[12].name, ...migrations.slice(15).map((m) => m.name)],
        history,
    };
}

/**
 * Inspect whether an existing database matches the legacy 14-migration pre-merge state
 * or canonical history without mutating any data.
 */
function inspectLegacyLedger(db, options = {}) {
    const migrations = loadCanonicalMigrations(options.directory);
    const state = evaluateState(db, migrations);
    const integrity = db.pragma('integrity_check', { simple: true });
    const fkViolations = db.pragma('foreign_key_check');
    return {
        ...state,
        integrity,
        foreignKeyViolations: fkViolations.length,
        canonicalTargetVersion: migrations[migrations.length - 1].version,
        ledger: (state.history || []).map(({ version, name, checksum }) => ({ version, name, checksum })),
    };
}

function executeMigrationStep(db, migration) {
    try {
        db.exec(migration.sql);
        if (db.pragma('foreign_key_check').length) {
            fail('FOREIGN_KEY_VIOLATION', migration.name);
        }
    } catch (cause) {
        if (cause && cause.code && String(cause.code).startsWith('MIGRATION_')) {
            throw cause;
        }
        const error = new Error(`Migration ${migration.name} failed during reconciliation; the entire batch was rolled back.`);
        error.code = 'MIGRATION_FAILED';
        error.cause = cause;
        throw error;
    }
}

/**
 * Atomically reconcile a legacy 14-migration database ([0001..0012, 0013-voice-rooms, 0014-conversation-customization])
 * to canonical migration order ([0001..0017+]) inside a single BEGIN IMMEDIATE transaction.
 */
function reconcileLegacyLedger(db, options = {}) {
    if (!db) fail('DATABASE_REQUIRED');
    if (db.inTransaction) fail('MIGRATION_REQUIRES_OWN_TRANSACTION');
    if (db.pragma('foreign_keys', { simple: true }) !== 1) fail('FOREIGN_KEYS_DISABLED');

    const migrations = loadCanonicalMigrations(options.directory);
    let outcome = null;

    db.transaction(() => {
        if (db.pragma('integrity_check', { simple: true }) !== 'ok') fail('CORRUPT_SOURCE_DATABASE');
        if (db.pragma('foreign_key_check').length) fail('FOREIGN_KEY_VIOLATION', 'preflight');

        const state = evaluateState(db, migrations);
        if (!state.compatible) {
            fail(state.reasonCode, state.version ? `version ${state.version}` : undefined);
        }

        if (state.status === 'already_canonical') {
            const pending = migrations.slice(state.fromVersion);
            const applied = [];
            let currentVersion = state.fromVersion;
            for (const migration of pending) {
                executeMigrationStep(db, migration);
                db.prepare('INSERT INTO SchemaMigrations(version, name, checksum) VALUES(?, ?, ?)')
                    .run(migration.version, migration.name, migration.checksum);
                applied.push(migration.name);
                currentVersion = migration.version;
            }
            if (db.pragma('foreign_key_check').length) fail('FOREIGN_KEY_VIOLATION', 'post-upgrade');
            if (db.pragma('integrity_check', { simple: true }) !== 'ok') fail('CORRUPT_POST_UPGRADE');
            outcome = {
                status: applied.length ? 'upgraded_canonical' : 'already_canonical',
                fromVersion: state.fromVersion,
                version: currentVersion,
                applied,
                remapped: [],
            };
            return;
        }

        const countsBefore = captureCounts(db);
        const [m13, m14, m15] = [migrations[12], migrations[13], migrations[14]];
        const row13 = state.history[12];
        const row14 = state.history[13];

        // 1. Apply canonical 0013-attachment-lifecycle.sql before advancing ledger versions.
        executeMigrationStep(db, m13);

        // 2. Re-slot legacy versions 13 & 14 -> canonical 14 & 15, preserving original timestamps.
        db.prepare('DELETE FROM SchemaMigrations WHERE version IN (13, 14)').run();
        db.prepare('INSERT INTO SchemaMigrations(version, name, checksum) VALUES(?, ?, ?)')
            .run(m13.version, m13.name, m13.checksum);
        db.prepare('INSERT INTO SchemaMigrations(version, name, checksum, applied_at) VALUES(?, ?, ?, ?)')
            .run(m14.version, m14.name, m14.checksum, row13.applied_at);
        db.prepare('INSERT INTO SchemaMigrations(version, name, checksum, applied_at) VALUES(?, ?, ?, ?)')
            .run(m15.version, m15.name, m15.checksum, row14.applied_at);

        const applied = [m13.name];
        let currentVersion = 15;

        // 3. Apply remaining canonical migrations (0016, 0017, ...) in the same atomic transaction.
        for (const migration of migrations.slice(15)) {
            executeMigrationStep(db, migration);
            db.prepare('INSERT INTO SchemaMigrations(version, name, checksum) VALUES(?, ?, ?)')
                .run(migration.version, migration.name, migration.checksum);
            applied.push(migration.name);
            currentVersion = migration.version;
        }

        // 4. Verify invariants and exact preserved row counts before committing.
        if (db.pragma('foreign_key_check').length) fail('FOREIGN_KEY_VIOLATION', 'post-reconciliation');
        if (db.pragma('integrity_check', { simple: true }) !== 'ok') fail('CORRUPT_POST_RECONCILIATION');

        const countsAfter = captureCounts(db);
        for (const table of PRESERVED_COUNT_TABLES) {
            if (countsAfter[table] !== countsBefore[table]) {
                fail('ROW_COUNT_MISMATCH', `${table}: ${countsBefore[table]} -> ${countsAfter[table]}`);
            }
        }

        const ledgerAfter = db.prepare('SELECT version, name, checksum FROM SchemaMigrations ORDER BY version').all();
        if (
            ledgerAfter.length !== migrations.length
            || ledgerAfter.some((row, i) => row.version !== migrations[i].version
                || row.name !== migrations[i].name
                || row.checksum !== migrations[i].checksum)
        ) {
            fail('POST_RECONCILIATION_LEDGER_MISMATCH');
        }

        outcome = {
            status: 'reconciled',
            fromVersion: 14,
            version: currentVersion,
            applied,
            remapped: [
                { fromVersion: 13, toVersion: 14, name: m14.name, checksum: m14.checksum },
                { fromVersion: 14, toVersion: 15, name: m15.name, checksum: m15.checksum },
            ],
            preservedCounts: countsAfter,
        };
    }).immediate();

    // Cross-verify with the standard canonical runner only when applying against real canonical directory or tests.
    if (options.verifyWithMigrate !== false) {
        const checkResult = migrate(db, { directory: options.directory });
        if (checkResult.applied.length !== 0) {
            fail('POST_RECONCILIATION_PENDING_MIGRATIONS');
        }
    }

    return outcome;
}

module.exports = { inspectLegacyLedger, reconcileLegacyLedger };
