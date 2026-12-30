/* global require, module, process */
'use strict';

/* ==========================================================================
   drive-auto-backup.js — one encrypted Google Drive backup a day (#935)

   The self-hosted server calls runDailyDriveBackup() hourly. The first run of
   a day that succeeds is that day's backup; a failed run is tried again the
   next hour. Uploading goes through gdrive-backup.js, which always creates a
   new file, so older backups are never deleted or overwritten.

   The last success and the last error are kept in
   DATA_DIR/drive-backup-status.json for the Settings panel.
   ========================================================================== */

const fs = require('fs');
const path = require('path');

const STATUS_FILE = 'drive-backup-status.json';

function dayKey(d) {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
}

// The day this process last uploaded for each data folder, so a status file
// that cannot be written does not mean a new upload every hour.
const uploadedDay = new Map();

const isEnabled = (env = process.env) => env.FIRE_DRIVE_AUTO_BACKUP !== '0';

function readStatus(dataDir) {
    const empty = { lastSuccessAt: null, lastFileName: null, lastError: null };
    try {
        // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal -- dataDir is the server's configured data folder and the name is a constant
        const raw = fs.readFileSync(path.join(dataDir, STATUS_FILE), 'utf8');
        return { ...empty, ...JSON.parse(raw) };
    } catch {
        return empty;
    }
}

function writeStatus(dataDir, status) {
    // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal -- dataDir is the server's configured data folder and the name is a constant
    const file = path.join(dataDir, STATUS_FILE);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(status));
    fs.renameSync(`${file}.tmp`, file);
}

// Also called by the Backup Now route, so the shown time covers both.
function recordSuccess(dataDir, fileName, finishedAt = new Date()) {
    const at = finishedAt.toISOString();
    const { lastSuccessAt } = readStatus(dataDir);
    // A newer success (say Backup Now during a slow upload) stays.
    if (lastSuccessAt > at) return;
    writeStatus(dataDir, {
        lastSuccessAt: at,
        lastFileName: fileName || null,
        lastError: null,
    });
}

function recordFailure(dataDir, message, now = new Date()) {
    writeStatus(dataDir, {
        ...readStatus(dataDir),
        lastError: { message: String(message), at: now.toISOString() },
    });
}

// Resolves { uploaded, skipped }, plus statusError when the upload worked but
// could not be recorded. Rejects, after recording why, when the upload fails.
async function runDailyDriveBackup({
    now = new Date(),
    clock = () => new Date(),
    dataDir,
    readState,
    isConfigured,
    uploadBackup,
    env = process.env,
}) {
    const skip = (skipped) => ({ uploaded: false, skipped });
    if (!isEnabled(env)) return skip('disabled');
    const status = readStatus(dataDir);
    if (!/^[0-9a-fA-F]{64}$/.test(env.SYNC_MASTER_KEY || ''))
        return skip('not-configured');
    if (!isConfigured()) {
        // A grant that worked before and is gone now needs the user.
        if (status.lastSuccessAt && !status.lastError)
            recordFailure(
                dataDir,
                'Google Drive is disconnected. Connect it again to resume daily backups.',
                now,
            );
        return skip('not-configured');
    }
    if (
        uploadedDay.get(dataDir) === dayKey(now) ||
        (status.lastSuccessAt &&
            dayKey(new Date(status.lastSuccessAt)) === dayKey(now))
    )
        return skip('already-today');
    let result;
    try {
        result = await uploadBackup(JSON.stringify(readState(), null, 2));
    } catch (err) {
        recordFailure(dataDir, err.message, now);
        throw err;
    }
    // The upload counts for the day it finished, not the day it started.
    const finishedAt = clock();
    uploadedDay.set(dataDir, dayKey(finishedAt));
    try {
        recordSuccess(dataDir, result?.fileName, finishedAt);
    } catch (err) {
        return { uploaded: true, skipped: null, statusError: err.message };
    }
    return { uploaded: true, skipped: null };
}

module.exports = {
    runDailyDriveBackup,
    readStatus,
    recordSuccess,
    recordFailure,
    isEnabled,
};
