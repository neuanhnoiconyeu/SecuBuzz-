'use strict';

require('dotenv').config({ path: require('node:path').join(__dirname, '../.env'), quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const { databaseConfig } = require('../server/database/config');
const { openDatabase } = require('../server/database/connection');
const { inspectLegacyLedger, reconcileLegacyLedger } = require('../server/database/reconcileLegacyLedger');

function parseArgs(argv) {
    let mode = null;
    let dbPath = null;
    let checkpoint = false;
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--check') {
            if (mode && mode !== 'check') throw new Error('Specify only one of --check or --apply.');
            mode = 'check';
        } else if (arg === '--apply') {
            if (mode && mode !== 'apply') throw new Error('Specify only one of --check or --apply.');
            mode = 'apply';
        } else if (arg === '--checkpoint') {
            checkpoint = true;
        } else if (arg === '--db') {
            if (i + 1 >= argv.length) throw new Error('--db requires a file path.');
            dbPath = argv[i + 1];
            i += 1;
        } else {
            throw new Error(`Unknown argument: ${arg}`);
        }
    }
    return { mode: mode || 'check', dbPath, checkpoint };
}

function main() {
    const { mode, dbPath, checkpoint } = parseArgs(process.argv.slice(2));
    const configured = dbPath || databaseConfig().filename;
    if (!configured || configured === ':memory:') {
        throw new Error('Explicit file DB path is required via --db or DB_PATH.');
    }
    const resolved = path.resolve(configured);
    if (!fs.existsSync(resolved)) {
        throw new Error(`Database file does not exist: ${resolved}`);
    }

    if (mode === 'check') {
        const db = openDatabase({ filename: resolved, readonly: true, fileMustExist: true, migrate: false });
        try {
            const report = inspectLegacyLedger(db);
            const { ledger, ...summary } = report;
            console.log(JSON.stringify({
                mode: 'check',
                dbPath: resolved,
                ...summary,
                tailLedger: ledger.slice(12),
            }, null, 2));
            if (!report.compatible || report.integrity !== 'ok' || report.foreignKeyViolations !== 0) {
                process.exitCode = 1;
            }
        } finally {
            db.close();
        }
        return;
    }

    const db = openDatabase({ filename: resolved, fileMustExist: true, migrate: false });
    try {
        const result = reconcileLegacyLedger(db);
        if (checkpoint) {
            db.pragma('wal_checkpoint(TRUNCATE)');
        }
        console.log(JSON.stringify({
            mode: 'apply',
            dbPath: resolved,
            ...result,
        }, null, 2));
    } finally {
        db.close();
    }
}

try {
    main();
} catch (error) {
    const detail = error && error.code ? `${error.code}: ${error.message}` : (error?.message || 'Unknown reconciliation failure.');
    console.error(detail);
    process.exitCode = 1;
}
