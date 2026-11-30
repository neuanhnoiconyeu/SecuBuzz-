const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');
const { databaseConfig } = require('./config');
const { migrate } = require('./migrate');

// Caller owns and closes the connection. Importing this module has no DB side effects.
function openDatabase(options = {}) {
    const config = { ...databaseConfig(), ...options };
    const readonly = Boolean(config.readonly);
    const fileMustExist = Boolean(config.fileMustExist);
    if (config.filename !== ':memory:' && !readonly && !fileMustExist) {
        fs.mkdirSync(path.dirname(config.filename), { recursive: true });
    }
    const driverOptions = readonly
        ? { readonly: true, fileMustExist: true }
        : { timeout: config.timeout, ...(fileMustExist ? { fileMustExist: true } : {}) };
    const db = new Database(config.filename, driverOptions);
    try {
        db.pragma('foreign_keys = ON');
        if (!readonly) db.pragma('journal_mode = WAL');
        if (!readonly && config.migrate !== false) migrate(db);
        return db;
    } catch (error) {
        db.close();
        throw error;
    }
}
module.exports = { openDatabase };
