/* ==========================================================================
   etsy-sync.js — Etsy connection cards (Side Hustle Hub + Settings)
   Depends on globals: state, saveState, refreshAllUI, showSideGigToast,
   isBrowserOnlyMode (side-gig-ebay.js).

   Self-hosted: /api/sync/etsy/* keeps the tokens in the server's encrypted
   token store and merges receipts into the server ledger. Browser-only
   (Netlify): the sealed grant lives in an HttpOnly cookie the page cannot
   read, and this file keeps only a `cookie` marker under its own
   localStorage key (never in fire_tracker_state or its backups); status
   and the sync toggle are handled here.
   ========================================================================== */

const ETSY_TOKEN_KEY = 'fire_tracker_etsy_token';
const ETSY_LAST_SYNC_KEY = 'fire_tracker_etsy_last_sync';
const ETSY_LAST_OUTCOME_KEY = 'fire_tracker_etsy_last_sync_outcome';
const ETSY_CONNECT_PENDING_KEY = 'fire_tracker_etsy_connect_pending';
// Set when a sync stopped at its page cap; the next sync starts here.
const ETSY_RESUME_KEY = 'fire_tracker_etsy_resume_from';
// Only these mean the grant is gone; other 401s (e.g. a rejected app key)
// keep the connection and any refreshed tokens.
const ETSY_DEAD_GRANT_CODES = new Set(['etsy_revoked', 'etsy_token_invalid']);
// Later syncs re-read a week before the last one; dedupe drops repeats.
const ETSY_RESYNC_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

// "Last sync failed (code)" for a recorded failed outcome, else null. Only
// the Etsy error code is shown, never a provider message (#262).
function etsyFailedSyncText(outcome) {
    if (!outcome || outcome.ok !== false) return null;
    const code = outcome.errorCode ? ` (${outcome.errorCode})` : '';
    const when = outcome.at
        ? ` at ${new Date(outcome.at).toLocaleString()}`
        : '';
    return `Last sync failed${code}${when}`;
}

function etsyRead(key, storage = localStorage) {
    try {
        return storage.getItem(key);
    } catch {
        return null;
    }
}

function etsyWrite(key, value, storage = localStorage) {
    try {
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
    } catch {
        /* storage unavailable — nothing to persist */
    }
}

function etsyBuildOutcome(value = {}) {
    const input =
        value && typeof value === 'object' && !Array.isArray(value)
            ? value
            : {};
    const errorCode =
        typeof input.errorCode === 'string' &&
        /^[a-z0-9_-]{1,64}$/i.test(input.errorCode)
            ? input.errorCode.toLowerCase()
            : null;
    return {
        at: typeof input.at === 'string' ? input.at : null,
        ok: input.ok === true,
        errorCode,
    };
}

function etsyReadOutcome(storage) {
    let raw;
    try {
        raw = etsyRead(ETSY_LAST_OUTCOME_KEY, storage);
    } catch {
        return null;
    }
    if (typeof raw !== 'string') return null;
    try {
        const parsed = JSON.parse(raw);
        if (
            !parsed ||
            typeof parsed !== 'object' ||
            Array.isArray(parsed) ||
            typeof parsed.ok !== 'boolean'
        ) {
            return null;
        }
        return etsyBuildOutcome(parsed);
    } catch {
        return null;
    }
}

function etsyWriteOutcome(storage, outcome) {
    const value =
        outcome == null ? null : JSON.stringify(etsyBuildOutcome(outcome));
    try {
        etsyWrite(ETSY_LAST_OUTCOME_KEY, value, storage);
    } catch {
        /* localStorage unavailable — fail open */
    }
}

// Mirrors isApiSyncedEtsyEntry in app/lib/etsy-connector.js.
function isApiSyncedEtsyEntry(entry) {
    return (
        Boolean(entry?.etsyReceiptId) &&
        entry.id === `etsy-${entry.etsyReceiptId}`
    );
}

async function fetchEtsyStatus() {
    if (await isBrowserOnlyModeAsync()) {
        // Connected is knowable locally (the sealed blob); configured is not
        // — the Etsy client id and SYNC_MASTER_KEY live on the function, not
        // in this bundle. Ask it rather than guessing, or a missing
        // credential looks exactly like "connected, try again".
        let configured = null;
        try {
            const res = await fetch('/api/sync/etsy/status', {
                cache: 'no-store',
            });
            if (res.ok) configured = Boolean((await res.json()).configured);
        } catch {
            /* offline: fall through with configured unknown */
        }
        return {
            connected: Boolean(etsyRead(ETSY_TOKEN_KEY)),
            configured,
            hosted: true,
            lastSync: etsyRead(ETSY_LAST_SYNC_KEY),
            lastSyncOutcome: etsyReadOutcome(),
            syncEnabled: state.etsySyncEnabled !== false,
        };
    }
    const res = await fetch('/api/sync/etsy/status', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

// Paints every Etsy card (Side Hustle Hub and Settings share the markup:
// .etsy-status, [data-etsy-action], .etsy-sync-toggle).
async function renderEtsyStatus(note) {
    const statusEls = document.querySelectorAll('.etsy-status');
    if (!statusEls.length) return;
    let data;
    try {
        data = await fetchEtsyStatus();
    } catch {
        statusEls.forEach((el) => {
            el.textContent = 'Status: Error checking Etsy connection';
            el.style.color = 'var(--color-danger)';
        });
        return;
    }
    const lastSync = data.lastSync
        ? new Date(data.lastSync).toLocaleString()
        : 'never';
    // "Disconnected" is the wrong answer when the deploy has no credentials:
    // reconnecting would fail the same way, so say what is actually missing.
    const notConfigured = data.configured === false;
    const failed = etsyFailedSyncText(data.lastSyncOutcome);
    const text = failed
        ? `Status: Connected · ${failed}`
        : note?.text ||
          (notConfigured
              ? data.hosted === true
                  ? 'Status: Etsy is not available on the hosted site'
                  : 'Status: Etsy is not configured on this deployment (ETSY_CLIENT_ID / SYNC_MASTER_KEY)'
              : data.connected
                ? `Status: Connected · Last sync: ${lastSync}`
                : 'Status: Disconnected');
    const color = failed
        ? 'var(--color-danger)'
        : note?.color ||
          (notConfigured
              ? 'var(--color-warning, var(--color-danger))'
              : data.connected
                ? 'var(--color-success)'
                : 'var(--text-muted)');
    statusEls.forEach((el) => {
        el.textContent = text;
        el.style.color = color;
    });
    document.querySelectorAll('[data-etsy-action]').forEach((btn) => {
        const action = btn.dataset.etsyAction;
        // Nothing to connect to without credentials — don't offer a button
        // that can only fail.
        if (action === 'connect') btn.hidden = data.connected || notConfigured;
        if (action === 'disconnect') btn.hidden = !data.connected;
        if (action === 'sync') {
            btn.hidden = !data.connected;
            btn.disabled = data.syncEnabled === false;
        }
    });
    document.querySelectorAll('.etsy-sync-toggle').forEach((t) => {
        t.checked = data.syncEnabled !== false;
    });
}

function startEtsyConnect() {
    // The OAuth state cookie protects Etsy → callback; this marker protects
    // callback → SPA, so a crafted /#etsy-connected=<blob> link can't
    // silently connect someone else's shop in this browser.
    oauthStartFlow(ETSY_CONNECT_PENDING_KEY, '/api/sync/etsy/authorize');
}

// etsy callback returns to /#etsy-connected=<blob|stored> or
// /#etsy-error=<code>.
async function consumeEtsyOauthFragment() {
    const result = oauthTakeResult('etsy', ETSY_CONNECT_PENDING_KEY);
    if (!result) return;
    if (!result.ok) {
        console.warn('[Etsy] Ignored an OAuth result this tab did not start.');
        return;
    }
    if (result.kind === 'error') {
        showSideGigToast(
            `Etsy connection failed (${result.value}). Please try again.`,
            'error',
        );
        return;
    }
    const value = result.value;
    if ((await isBrowserOnlyModeAsync()) && value !== 'stored') {
        etsyWrite(ETSY_TOKEN_KEY, value);
        etsyWrite(ETSY_LAST_SYNC_KEY, null);
        etsyWrite(ETSY_RESUME_KEY, null);
        etsyWriteOutcome(undefined, null);
    }
    showSideGigToast('Etsy connected — syncing your sales…');
    await runEtsySyncNow({ silent: true, toastOnDone: true });
}

// The grant is dead (revoked in Etsy, or an unreadable blob): drop it and,
// for a revocation, the rows the receipts sync created. Manually logged
// Etsy sales are the user's own and stay.
async function handleEtsyConnectionLost(code, message) {
    etsyWrite(ETSY_TOKEN_KEY, null);
    etsyWrite(ETSY_LAST_SYNC_KEY, null);
    etsyWrite(ETSY_RESUME_KEY, null);
    etsyWriteOutcome(undefined, null);
    let removed = 0;
    if (code === 'etsy_revoked') {
        if (await isBrowserOnlyModeAsync()) {
            const before = state.sideGigLedger.length;
            state.sideGigLedger = state.sideGigLedger.filter(
                (e) => !isApiSyncedEtsyEntry(e),
            );
            removed = before - state.sideGigLedger.length;
            await saveState();
        } else if (typeof resyncStateFromServer === 'function') {
            await resyncStateFromServer({ force: true });
        }
        if (typeof refreshAllUI === 'function') refreshAllUI();
    }
    showSideGigToast(
        `${message}${removed ? ` Removed ${removed} Etsy-synced sale${removed === 1 ? '' : 's'}.` : ''}`,
        'error',
    );
    renderEtsyStatus();
}

async function syncEtsyViaServer() {
    const res = await fetch('/api/sync/etsy/sync', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && ETSY_DEAD_GRANT_CODES.has(data.code)) {
        await handleEtsyConnectionLost(data.code, data.error);
        return null;
    }
    if (!res.ok) throw new Error(data.error || 'Sync failed');
    if (data.added && typeof resyncStateFromServer === 'function')
        await resyncStateFromServer({ force: true });
    return data;
}

async function syncEtsyViaFunction() {
    if (state.etsySyncEnabled === false)
        throw new Error('Etsy sync is disabled. Enable it first.');
    const blob = etsyRead(ETSY_TOKEN_KEY);
    if (!blob) throw new Error('Etsy is not connected.');
    const last = Date.parse(etsyRead(ETSY_LAST_SYNC_KEY) || '');
    const since =
        etsyRead(ETSY_RESUME_KEY) ||
        (Number.isNaN(last)
            ? undefined
            : new Date(last - ETSY_RESYNC_LOOKBACK_MS).toISOString());
    let res;
    try {
        res = await fetch('/api/sync/etsy/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tokens: blob, since }),
        });
    } catch (err) {
        etsyWriteOutcome(undefined, {
            at: new Date().toISOString(),
            ok: false,
            errorCode: 'network_error',
        });
        throw err;
    }
    const data = await res.json().catch(() => ({}));
    if (data.tokens) etsyWrite(ETSY_TOKEN_KEY, data.tokens);
    if (res.status === 401 && ETSY_DEAD_GRANT_CODES.has(data.code)) {
        await handleEtsyConnectionLost(data.code, data.error);
        return null;
    }
    if (!res.ok) {
        etsyWriteOutcome(undefined, {
            at: new Date().toISOString(),
            ok: false,
            errorCode: data.code,
        });
        throw new Error(data.error || 'Sync failed');
    }
    const ids = new Set(state.sideGigLedger.map((e) => e.id));
    let added = 0;
    for (const entry of data.entries || []) {
        if (ids.has(entry.id)) continue;
        state.sideGigLedger.push(entry);
        ids.add(entry.id);
        added++;
    }
    if (added) await saveState();
    etsyWrite(ETSY_LAST_SYNC_KEY, data.syncedAt);
    etsyWriteOutcome(undefined, {
        at: data.syncedAt || new Date().toISOString(),
        ok: true,
        errorCode: null,
    });
    etsyWrite(ETSY_RESUME_KEY, data.truncated ? data.resumeFrom : null);
    return { ...data, added };
}

async function runEtsySyncNow({ silent = false, toastOnDone = false } = {}) {
    const buttons = document.querySelectorAll('[data-etsy-action="sync"]');
    buttons.forEach((b) => {
        b.disabled = true;
        b.dataset.label = b.dataset.label || b.textContent;
        b.textContent = 'Syncing…';
    });
    let note;
    try {
        const data = (await isBrowserOnlyModeAsync())
            ? await syncEtsyViaFunction()
            : await syncEtsyViaServer();
        if (!data) return;
        const msg = data.truncated
            ? `Etsy sync: ${data.added} new sale${data.added === 1 ? '' : 's'} of ${data.fetched} fetched. More orders remain — click Sync Now again to continue.`
            : `Etsy sync complete — ${data.added} new sale${data.added === 1 ? '' : 's'} of ${data.fetched} fetched.`;
        note = {
            text: `Status: Connected · ${msg}`,
            color: 'var(--color-success)',
        };
        if (!silent || toastOnDone) showSideGigToast(msg);
        if (typeof refreshAllUI === 'function') refreshAllUI();
    } catch (err) {
        note = {
            text: `Sync failed: ${err.message}`,
            color: 'var(--color-danger)',
        };
        if (!silent || toastOnDone)
            showSideGigToast(`Etsy sync failed: ${err.message}`, 'error');
    } finally {
        buttons.forEach((b) => {
            b.textContent = b.dataset.label;
        });
        await renderEtsyStatus(note);
    }
}

async function disconnectEtsy() {
    if (
        !confirm(
            'Disconnect Etsy? Sales already synced stay in your ledger; new orders stop syncing.',
        )
    )
        return;
    // Both deploys: the server drops its stored grant (Express) or clears
    // the HttpOnly grant cookie the page cannot touch (browser-only).
    try {
        const res = await fetch('/api/sync/etsy/disconnect', {
            method: 'POST',
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
        showSideGigToast(`Could not disconnect Etsy: ${err.message}`, 'error');
        return;
    }
    etsyWrite(ETSY_TOKEN_KEY, null);
    etsyWrite(ETSY_LAST_SYNC_KEY, null);
    etsyWrite(ETSY_RESUME_KEY, null);
    etsyWriteOutcome(undefined, null);
    showSideGigToast('Etsy disconnected.');
    renderEtsyStatus();
}

async function toggleEtsySync(enabled) {
    if (await isBrowserOnlyModeAsync()) {
        state.etsySyncEnabled = enabled;
        await saveState();
    } else {
        try {
            const res = await fetch('/api/sync/etsy/toggle', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enabled }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            state.etsySyncEnabled = enabled;
        } catch (err) {
            showSideGigToast(
                `Failed to update Etsy sync setting: ${err.message}`,
                'error',
            );
        }
    }
    renderEtsyStatus();
}

function initEtsySync() {
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-etsy-action]');
        if (!btn) return;
        const action = btn.dataset.etsyAction;
        if (action === 'connect') startEtsyConnect();
        else if (action === 'sync') runEtsySyncNow();
        else if (action === 'disconnect') disconnectEtsy();
    });
    document.addEventListener('change', (e) => {
        if (e.target.classList?.contains('etsy-sync-toggle'))
            toggleEtsySync(e.target.checked);
    });
    consumeEtsyOauthFragment().finally(() => renderEtsyStatus());
}

if (typeof module !== 'undefined' && module.exports)
    module.exports = {
        ETSY_LAST_OUTCOME_KEY,
        etsyBuildOutcome,
        etsyReadOutcome,
        etsyWriteOutcome,
        etsyFailedSyncText,
    };

export {
    ETSY_LAST_OUTCOME_KEY,
    etsyFailedSyncText,
    etsyBuildOutcome,
    etsyReadOutcome,
    etsyWriteOutcome,
    isApiSyncedEtsyEntry,
    renderEtsyStatus,
    initEtsySync,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    ETSY_LAST_OUTCOME_KEY,
    etsyFailedSyncText,
    etsyBuildOutcome,
    etsyReadOutcome,
    etsyWriteOutcome,
    isApiSyncedEtsyEntry,
    renderEtsyStatus,
    initEtsySync,
});
