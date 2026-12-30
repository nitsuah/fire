/* global require, module, console, setInterval */
'use strict';

// The server's recurring jobs: hourly re-price and net-worth snapshot, and
// the daily local and Google Drive backups. Split from server.js (#788), which starts them once
// it is listening.

const { DATA_DIR, DB_FILE, readState, mutateState } = require('./db');
const { recordNetWorthSnapshot } = require('./net-worth-history.mjs');
const { collectLiveQuotes } = require('./server-reprice');
const { applyLiveValues } = require('./live-values');
const { runDailyBackup } = require('./local-backup');

// Re-price holdings, then record today's net-worth snapshot — now and
// hourly (today's entry is updated in place), so the dashboard/MCP have
// real history to chart. Prices used to refresh only while a dashboard tab
// was open, so with none open every snapshot repeated the last total; the
// server now fetches quotes itself (app/lib/server-reprice.js). Only started
// when the server actually listens — never on a bare require() (tests,
// tooling).
function scheduleNetWorthSnapshots() {
    const record = async () => {
        let quotes = { positions: [], metals: [] };
        try {
            quotes = await collectLiveQuotes(readState());
        } catch (err) {
            console.warn('[Reprice] Failed:', err.message);
        }
        await mutateState((db) => {
            const n = applyLiveValues(db, quotes);
            if (n) console.log(`[Reprice] Updated ${n} holding(s).`);
            recordNetWorthSnapshot(db);
        });
    };
    const run = () =>
        record().catch((err) =>
            console.warn('[NetWorth] Snapshot failed:', err.message),
        );
    run();
    setInterval(run, 60 * 60 * 1000).unref();
}

// Daily rotated local copy of db.json (data/backups/, newest 14 kept).
// Checked hourly; only the first run of each day writes a copy.
function scheduleLocalBackups() {
    const run = () => {
        try {
            const r = runDailyBackup({ dbFile: DB_FILE });
            if (r.created) console.log(`[Backup] Saved ${r.created}`);
            if (r.pruned.length)
                console.log(`[Backup] Pruned ${r.pruned.join(', ')}`);
            if (r.tmpErrors.length)
                console.warn(
                    `[Backup] Could not remove stale temp files: ${r.tmpErrors.join(', ')}`,
                );
            if (r.tmpRemoved.length)
                console.log(
                    `[Backup] Removed stale temp files: ${r.tmpRemoved.join(', ')}`,
                );
        } catch (err) {
            console.warn('[Backup] Local backup failed:', err.message);
        }
    };
    run();
    setInterval(run, 60 * 60 * 1000).unref();
}

// Daily encrypted Google Drive backup. Checked hourly, so a failed upload is
// retried; does nothing until Drive is connected.
function scheduleDriveBackups() {
    const { isConfigured, uploadBackup } = require('./gdrive-backup');
    const { runDailyDriveBackup } = require('./drive-auto-backup');
    let running = false;
    const run = async () => {
        if (running) return;
        running = true;
        try {
            const r = await runDailyDriveBackup({
                dataDir: DATA_DIR,
                readState,
                isConfigured,
                uploadBackup,
            });
            if (r.uploaded) console.log('[DriveBackup] Uploaded');
            if (r.statusError)
                console.warn(
                    '[DriveBackup] Could not record the backup:',
                    r.statusError,
                );
        } catch (err) {
            console.warn('[DriveBackup] Failed:', err.message);
        } finally {
            running = false;
        }
    };
    run();
    setInterval(run, 60 * 60 * 1000).unref();
}

module.exports = {
    scheduleNetWorthSnapshots,
    scheduleLocalBackups,
    scheduleDriveBackups,
};
