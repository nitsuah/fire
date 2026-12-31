/* ==========================================================================
   side-gig-ebay.js — Side Hustle Hub eBay connect, status and order sync
   Split from side-gig.js. Classic script: functions are page globals.
   Depends on globals: state, saveState, refreshAllUI, FireDeployMode
   ========================================================================== */

// ─── Browser-only (Netlify) eBay mode ────────────────────────────────────────
// With no Express backend (state never synced from /api/state), eBay
// connect/sync run through Netlify Functions (netlify/functions/ebay-*).
// The grant, AES-GCM-encrypted server-side with SYNC_MASTER_KEY, lives in an
// HttpOnly cookie (app/lib/grant-cookie.js); this file keeps only the
// `cookie` marker under its own localStorage key (so JSON backups of
// fire_tracker_state never carry it). Status and the sync toggle are
// derived locally.
const EBAY_TOKEN_KEY = 'fire_tracker_ebay_token';
const EBAY_LAST_SYNC_KEY = 'fire_tracker_ebay_last_sync';
const EBAY_CONNECT_PENDING_KEY = 'fire_tracker_ebay_connect_pending';
const EBAY_GRANT_MARKER = 'cookie';

// Mirrors isApiSyncedEbayEntry in app/lib/ebay-connector.js: only rows the
// Order API sync created (id exactly `ebay-<orderId>`).
function isApiSyncedEbayEntry(entry) {
    return Boolean(entry?.orderId) && entry.id === `ebay-${entry.orderId}`;
}

// The OAuth `state` cookie protects eBay -> callback; a per-attempt nonce
// (see oauthStartFlow in html-utils.mjs) protects callback -> SPA, so a
// crafted /#ebay-connected=<blob> link can't silently connect someone
// else's eBay account in this browser.

function isBrowserOnlyMode() {
    // deploy-mode.mjs knows for certain once state.js's /api/state probe has
    // answered. Until then, fall back to the revision heuristic — but only
    // after waiting for the probe (see isBrowserOnlyModeAsync) so a status
    // card never paints from the wrong store (#292).
    if (typeof FireDeployMode !== 'undefined' && !FireDeployMode.isUnknown())
        return FireDeployMode.isHosted();
    return typeof syncedRevision === 'undefined' || syncedRevision === null;
}

// For callers that paint a status card: waits (bounded) for the deploy mode
// to be known rather than guessing from an unresolved /api/state.
async function isBrowserOnlyModeAsync() {
    if (typeof FireDeployMode !== 'undefined') {
        const known = await FireDeployMode.whenKnown();
        if (known !== null) return known;
    }
    return isBrowserOnlyMode();
}

function readEbayLocal(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeEbayLocal(key, value) {
    try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
    } catch {
        /* storage unavailable — nothing to persist */
    }
}

function localEbayStatus() {
    return {
        connected: Boolean(readEbayLocal(EBAY_TOKEN_KEY)),
        lastSync: readEbayLocal(EBAY_LAST_SYNC_KEY),
        lastSyncOutcome: ebayReadOutcome(),
        syncEnabled: state.ebaySyncEnabled !== false,
    };
}

async function fetchEbayStatus() {
    if (await isBrowserOnlyModeAsync()) {
        const configured = await fetchEbayConfigured((url, opts) =>
            fetch(url, opts),
        );
        return { ...localEbayStatus(), configured, hosted: true };
    }
    const res = await fetch('/api/sync/ebay/status');
    // An error body has no `connected`, which would read as "Disconnected".
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

// ebay-callback returns to /#ebay-connected=<blob> or /#ebay-error=<code>.
async function consumeEbayOauthFragment() {
    const result = oauthTakeResult('ebay', EBAY_CONNECT_PENDING_KEY);
    if (!result) return;
    if (!result.ok) {
        console.warn('[eBay] Ignored an OAuth result this tab did not start.');
        return;
    }
    if (result.kind === 'connected') {
        if (result.value !== EBAY_GRANT_MARKER) {
            console.warn('[eBay] Unexpected connect marker; ignoring.');
            showSideGigToast(
                'eBay connection failed (unexpected marker). Please try again.',
                'error',
            );
            return;
        }
        writeEbayLocal(EBAY_TOKEN_KEY, EBAY_GRANT_MARKER);
        ebayWriteOutcome(null, null);
        showSideGigToast('eBay connected — syncing your sales…');
        await checkEbayConnection();
        try {
            await runEbaySyncNow({ silent: true });
            showSideGigToast('eBay connected and sales synced.');
        } catch (err) {
            showSideGigToast(
                `eBay connected, but the first sync failed: ${err.message}`,
                'error',
            );
        }
    } else {
        showSideGigToast(
            `eBay connection failed (${result.value}). Please try again.`,
            'error',
        );
    }
}

// eBay revoked the grant (user disconnected the app or closed/deleted
// their eBay account): drop the token and, for a revocation, the rows
// the Order API sync created, then tell the user. Manually logged sales
// and uploaded CSV reports are the user's own records and are kept.
async function handleEbayConnectionLost(code, message) {
    writeEbayLocal(EBAY_TOKEN_KEY, null);
    writeEbayLocal(EBAY_LAST_SYNC_KEY, null);
    ebayWriteOutcome(null, null);
    let removed = 0;
    if (code === 'ebay_revoked') {
        if (await isBrowserOnlyModeAsync()) {
            const before = state.sideGigLedger.length;
            state.sideGigLedger = state.sideGigLedger.filter(
                (e) => !isApiSyncedEbayEntry(e),
            );
            removed = before - state.sideGigLedger.length;
            await saveState();
        } else if (typeof resyncStateFromServer === 'function') {
            // The server already purged its tokens and synced rows.
            await resyncStateFromServer({ force: true });
        }
        if (typeof refreshAllUI === 'function') refreshAllUI();
    }
    alert(
        `${message}${removed ? ` Removed ${removed} eBay-synced sale${removed === 1 ? '' : 's'} from this browser.` : ''}`,
    );
    checkEbayConnection();
}

async function checkEbayConnection() {
    const statusEl = document.getElementById('ebay-sync-status');
    if (!statusEl) return;
    try {
        const data = await fetchEbayStatus();
        const badge = ebayStatusBadge(data);
        const connectBtn = document.getElementById('btn-ebay-oauth');
        const health = syncHealthText(data);
        const label = health ? `${badge.label} · ${health}` : badge.label;
        statusEl.textContent = `Status: ${label}`;
        statusEl.style.color = badge.color;
        if (connectBtn) connectBtn.hidden = !badge.connectable;
        showEbayAvailability(data.hosted === true && data.configured === false);
    } catch (err) {
        statusEl.textContent = 'Status: Error checking connection';
        statusEl.style.color = 'var(--color-danger)';
    }
}

// On a hosted deploy without eBay, drop the controls that cannot work and
// point the calculator at CSV upload instead of at the connect button.
function showEbayAvailability(unavailable) {
    const syncBtn = document.getElementById('btn-sidegig-ebay-sync');
    if (syncBtn) syncBtn.hidden = unavailable;
    const toggle = document.getElementById('setting-ebay-sync-enabled');
    const toggleRow = toggle?.closest('label');
    if (toggleRow) toggleRow.hidden = unavailable;
    const note = document.getElementById('ebay-calc-connect-note');
    if (note && unavailable) {
        note.textContent =
            'eBay connection is not available on the hosted site. To add past sales, upload a sales report (CSV) in the Side Gig Ledger.';
    }
}

// Settings tab — eBay Sync card. Reads/writes the server-side
// `ebaySyncEnabled` gate via /api/sync/ebay/*; the OAuth connect flow itself
// stays on the Financial Overview card (checkEbayConnection above).
async function loadEbaySettingsPanel() {
    const toggle = document.getElementById('setting-ebay-sync-enabled');
    const statusEl = document.getElementById('settings-ebay-status');
    const syncBtn = document.getElementById('btn-ebay-sync-now');
    if (!toggle || !statusEl) return;
    try {
        const data = await fetchEbayStatus();
        toggle.checked = data.syncEnabled !== false;
        const badge = ebayStatusBadge(data);
        const lastSyncText = data.lastSync
            ? new Date(data.lastSync).toLocaleString()
            : null;
        statusEl.textContent = lastSyncText
            ? `${badge.label} · Last sync: ${lastSyncText}`
            : badge.label;
        statusEl.style.color = badge.color;
        if (syncBtn) syncBtn.disabled = !data.connected || !toggle.checked;
    } catch (err) {
        statusEl.textContent = 'Unable to check eBay sync status.';
        statusEl.style.color = 'var(--color-danger)';
    }
}

async function toggleEbaySyncSetting() {
    const toggle = document.getElementById('setting-ebay-sync-enabled');
    if (!toggle) return;
    const enabled = toggle.checked;
    if (await isBrowserOnlyModeAsync()) {
        state.ebaySyncEnabled = enabled;
        await saveState();
        loadEbaySettingsPanel();
        return;
    }
    try {
        const res = await fetch('/api/sync/ebay/toggle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled }),
        });
        if (!res.ok) {
            const d = await res.json().catch(() => ({}));
            alert(d.error || 'Failed to update eBay sync setting.');
            toggle.checked = !enabled;
            return;
        }
    } catch (err) {
        alert('Failed to update eBay sync setting: ' + err.message);
        toggle.checked = !enabled;
        return;
    }
    loadEbaySettingsPanel();
}

async function runEbaySyncNow({ silent = false } = {}) {
    const btn =
        document.getElementById('btn-sidegig-ebay-sync') ||
        document.getElementById('btn-ebay-sync-now');
    const statusEl = document.getElementById('ebay-sync-status');
    if (!btn) return;
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = 'Syncing…';
    try {
        const data = (await isBrowserOnlyModeAsync())
            ? await syncEbayViaFunction()
            : await syncEbayViaServer();
        if (!data)
            throw new Error(
                'eBay connection is no longer valid. Reconnect eBay and try again.',
            );
        if (statusEl) {
            statusEl.textContent = `Status: Connected · Synced ${data.added} new order${data.added === 1 ? '' : 's'} of ${data.fetched} fetched`;
            statusEl.style.color = 'var(--color-success)';
        }
        if (!silent)
            showSideGigToast(
                `eBay sync complete — ${data.added} new order${data.added === 1 ? '' : 's'}.`,
            );
        if (typeof refreshAllUI === 'function') refreshAllUI();
    } catch (err) {
        if (statusEl) {
            statusEl.textContent = `Sync failed: ${err.message}`;
            statusEl.style.color = 'var(--color-danger)';
        }
        if (!silent)
            showSideGigToast(`eBay sync failed: ${err.message}`, 'error');
    } finally {
        btn.textContent = original;
        loadEbaySettingsPanel();
    }
}

async function syncEbayViaServer() {
    const res = await fetch('/api/sync/ebay/sync', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.code) {
        await handleEbayConnectionLost(data.code, data.error);
        return null;
    }
    if (!res.ok) throw new Error(data.error || 'Sync failed');
    return data;
}

async function syncEbayViaFunction() {
    if (state.ebaySyncEnabled === false) {
        throw new Error('eBay sync is disabled. Enable it above first.');
    }
    const blob = readEbayLocal(EBAY_TOKEN_KEY);
    if (!blob) throw new Error('eBay is not connected.');
    const isCurrentAttempt = () => readEbayLocal(EBAY_TOKEN_KEY) === blob;
    const recordFailure = (errorCode) => {
        if (isCurrentAttempt()) {
            ebayWriteOutcome(
                null,
                ebayBuildOutcome({
                    at: new Date().toISOString(),
                    ok: false,
                    errorCode,
                }),
            );
        }
    };
    let res;
    try {
        res = await fetch('/api/sync/ebay/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tokens: blob }),
        });
    } catch (err) {
        recordFailure('network_error');
        throw err;
    }
    let data;
    try {
        data = await res.json();
    } catch {
        if (res.ok) {
            recordFailure('invalid_response');
            throw new Error('Invalid sync response');
        }
        data = {};
    }
    if (res.status === 401 && data.code) {
        await handleEbayConnectionLost(data.code, data.error);
        return null;
    }
    if (!res.ok) {
        recordFailure(data.code || 'http_' + res.status);
        throw new Error(data.error || 'Sync failed');
    }
    if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        !Array.isArray(data.entries) ||
        typeof data.syncedAt !== 'string' ||
        !data.syncedAt ||
        (data.tokens !== undefined &&
            (typeof data.tokens !== 'string' || !data.tokens))
    ) {
        recordFailure('invalid_response');
        throw new Error('Invalid sync response');
    }

    const canCommitSuccess = isCurrentAttempt();
    if (!canCommitSuccess) {
        throw new Error('eBay connection changed during sync; retry');
    }

    const successBlob =
        data.tokens === EBAY_GRANT_MARKER ? EBAY_GRANT_MARKER : blob;

    const previousBlob = readEbayLocal(EBAY_TOKEN_KEY);
    const pushed = [];

    if (data.tokens === EBAY_GRANT_MARKER) {
        writeEbayLocal(EBAY_TOKEN_KEY, EBAY_GRANT_MARKER);
    }

    let added = 0;
    for (const entry of data.entries) {
        if (!state.sideGigLedger.some((e) => e.id === entry.id)) {
            state.sideGigLedger.push(entry);
            pushed.push(entry);
            added++;
        }
    }
    try {
        await saveState();
    } catch (err) {
        state.sideGigLedger = state.sideGigLedger.filter(
            (e) => !pushed.includes(e),
        );
        if (
            data.tokens === EBAY_GRANT_MARKER &&
            readEbayLocal(EBAY_TOKEN_KEY) === EBAY_GRANT_MARKER
        ) {
            writeEbayLocal(EBAY_TOKEN_KEY, previousBlob);
        }
        if (readEbayLocal(EBAY_TOKEN_KEY) === previousBlob) {
            ebayWriteOutcome(
                null,
                ebayBuildOutcome({
                    at: new Date().toISOString(),
                    ok: false,
                    errorCode: 'storage_error',
                }),
            );
        }
        throw err;
    }
    if (readEbayLocal(EBAY_TOKEN_KEY) !== successBlob) {
        throw new Error('eBay connection changed during sync; retry');
    }
    writeEbayLocal(EBAY_LAST_SYNC_KEY, data.syncedAt);
    ebayWriteOutcome(
        null,
        ebayBuildOutcome({
            at:
                typeof data.syncedAt === 'string' && data.syncedAt
                    ? data.syncedAt
                    : new Date().toISOString(),
            ok: true,
            errorCode: null,
        }),
    );
    return { ...data, added };
}

export {
    EBAY_CONNECT_PENDING_KEY,
    isApiSyncedEbayEntry,
    isBrowserOnlyMode,
    isBrowserOnlyModeAsync,
    readEbayLocal,
    writeEbayLocal,
    localEbayStatus,
    fetchEbayStatus,
    consumeEbayOauthFragment,
    handleEbayConnectionLost,
    checkEbayConnection,
    showEbayAvailability,
    loadEbaySettingsPanel,
    toggleEbaySyncSetting,
    runEbaySyncNow,
    syncEbayViaServer,
    syncEbayViaFunction,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    EBAY_CONNECT_PENDING_KEY,
    isApiSyncedEbayEntry,
    isBrowserOnlyMode,
    isBrowserOnlyModeAsync,
    readEbayLocal,
    writeEbayLocal,
    localEbayStatus,
    fetchEbayStatus,
    consumeEbayOauthFragment,
    handleEbayConnectionLost,
    checkEbayConnection,
    showEbayAvailability,
    loadEbaySettingsPanel,
    toggleEbaySyncSetting,
    runEbaySyncNow,
    syncEbayViaServer,
    syncEbayViaFunction,
});
