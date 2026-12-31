/* global module */
'use strict';

// One eBay status vocabulary for the Financial Overview and Settings cards.
// Pure (no DOM, no fetch) so it runs in the browser and in Vitest. Same shape
// as plaidStatusBadge in side-gig-plaid.js (#293). Codes only, never tokens.
function ebayStatusBadge(data) {
    if (data.configured === false && data.hosted === true) {
        return {
            label: 'eBay is not available on the hosted site. Upload a sales report (CSV) in the Side Gig Ledger instead',
            color: 'var(--text-muted)',
            connectable: false,
        };
    }
    if (data.configured === false) {
        return {
            label: 'eBay is not configured on this deployment (EBAY_CLIENT_ID / EBAY_CLIENT_SECRET)',
            color: 'var(--color-warning, var(--color-danger))',
            connectable: false,
        };
    }
    const last = data.lastSyncOutcome;
    if (data.connected && last && last.ok === false) {
        return {
            label: `Last sync failed${last.errorCode ? ` (${last.errorCode})` : ''}`,
            color: 'var(--color-danger)',
            connectable: false,
        };
    }
    if (data.connected) {
        return {
            label: 'Connected',
            color: 'var(--color-success)',
            connectable: false,
        };
    }
    return {
        label: 'Disconnected',
        color: 'var(--text-muted)',
        connectable: data.configured !== false,
    };
}

const EBAY_LAST_OUTCOME_KEY = 'fire_tracker_ebay_last_sync_outcome';

function ebayBuildOutcome({ at, ok, errorCode } = {}) {
    let safeCode = null;
    if (
        typeof errorCode === 'string' &&
        /^[a-z0-9_-]{1,64}$/i.test(errorCode)
    ) {
        safeCode = errorCode.toLowerCase();
    }
    const success = ok === true;
    return {
        at: typeof at === 'string' ? at : null,
        ok: success,
        errorCode: success ? null : safeCode,
    };
}

function ebayReadOutcome(storage) {
    try {
        const target = storage || localStorage;
        const raw = target.getItem(EBAY_LAST_OUTCOME_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (
            !parsed ||
            typeof parsed !== 'object' ||
            Array.isArray(parsed) ||
            typeof parsed.ok !== 'boolean'
        ) {
            return null;
        }
        return ebayBuildOutcome(parsed);
    } catch {
        return null;
    }
}

function ebayWriteOutcome(storage, outcome) {
    try {
        const target = storage || localStorage;
        if (outcome === null) {
            target.removeItem(EBAY_LAST_OUTCOME_KEY);
            return;
        }
        target.setItem(
            EBAY_LAST_OUTCOME_KEY,
            JSON.stringify(ebayBuildOutcome(outcome)),
        );
    } catch {
        /* storage unavailable — sync and status must remain usable */
    }
}

// Connector-agnostic sync-health line: "Last success: <date> · Last attempt:
// <date>". `lastSync` is the last successful sync; `lastSyncOutcome.at` is the
// last attempt. The attempt is shown when it failed or is a different day than
// the last success. Returns '' when there is nothing to show. `fmt` is
// injectable so tests do not depend on the locale.
function syncHealthText(data, fmt = (d) => d.toLocaleDateString()) {
    const when = (value) => {
        if (!value) return null;
        const d = new Date(value);
        return Number.isNaN(d.getTime()) ? null : fmt(d);
    };
    const success = when(data && data.lastSync);
    const last = data && data.lastSyncOutcome;
    const attempt = last ? when(last.at) : null;
    const parts = [];
    if (success) parts.push(`Last success: ${success}`);
    if (attempt && (last.ok === false || attempt !== success)) {
        parts.push(`Last attempt: ${attempt}`);
    }
    return parts.join(' · ');
}

// Browser-only mode cannot see the deploy's eBay credentials (they live on the
// function), so ask the status endpoint. Unknown (offline, error, no boolean) is null.
async function fetchEbayConfigured(fetchFn) {
    try {
        const res = await fetchFn('/api/sync/ebay/status', {
            cache: 'no-store',
            signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return null;
        const body = await res.json();
        return typeof body.configured === 'boolean' ? body.configured : null;
    } catch {
        return null;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        EBAY_LAST_OUTCOME_KEY,
        ebayBuildOutcome,
        ebayReadOutcome,
        ebayWriteOutcome,
        ebayStatusBadge,
        syncHealthText,
        fetchEbayConfigured,
    };
}

export {
    ebayStatusBadge,
    ebayBuildOutcome,
    ebayReadOutcome,
    ebayWriteOutcome,
    syncHealthText,
    fetchEbayConfigured,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    ebayStatusBadge,
    ebayBuildOutcome,
    ebayReadOutcome,
    ebayWriteOutcome,
    syncHealthText,
    fetchEbayConfigured,
});
