/* ==========================================================================
   cointracker.js — Optional CoinTracker wallet sync (Settings card).

   Same flow on the self-hosted server and the Netlify deploy: the server
   side (/api/sync/cointracker/*) only brokers OAuth and reads CoinTracker's
   MCP server; the browser keeps the sealed token in its own localStorage key
   (so JSON backups of fire_tracker_state never carry it) and merges the
   wallets into state.customAccounts with FireCoinTrackerMerge, then saves
   the usual way. CoinTracker is read-only here: balances only, never P&L,
   cost basis or tax data, and never private keys.
   ========================================================================== */

const CT_TOKEN_KEY = 'fire_cointracker_token';
const CT_LAST_SYNC_KEY = 'fire_cointracker_last_sync';
const CT_LAST_RESULT_KEY = 'fire_cointracker_last_result';
const CT_CONNECT_PENDING_KEY = 'fire_cointracker_connect_pending';
// Stale balances are refreshed quietly on page load after this long.
const CT_AUTO_SYNC_MS = 6 * 60 * 60 * 1000;

function ctRead(key, storage = localStorage) {
    try {
        return storage.getItem(key);
    } catch {
        return null;
    }
}

function ctWrite(key, value, storage = localStorage) {
    try {
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
    } catch {
        /* storage unavailable — nothing to persist */
    }
}

function ctLastResult() {
    try {
        return JSON.parse(ctRead(CT_LAST_RESULT_KEY) || 'null');
    } catch {
        return null;
    }
}

function ctExcluded() {
    return Array.isArray(state.coinTrackerExcluded)
        ? state.coinTrackerExcluded.map(String)
        : [];
}

// Auth0 rotates refresh tokens, so two requests refreshing the same blob
// at once (an Exclude click during a sync, or auto-sync in a second tab)
// would burn the grant. Every call runs under one cross-tab Web Lock (or a
// per-tab queue where Web Locks are unavailable) and reads the token only
// once it holds the lock, so it always sends the newest blob.
let ctQueue = Promise.resolve();

// Last answer from GET /api/sync/cointracker/status; null until it loads.
let ctStatus = null;

// The card used to show whatever the last client call happened to write, so
// after a reload there was no authoritative "am I connected?". The server now
// answers it from the HttpOnly grant cookie. CT_TOKEN_KEY holds only the
// `cookie` marker; a sealed blob left from before the cookie move travels in
// the Authorization header once (never the URL — query strings land in access
// logs), and the server moves it into the cookie and returns the marker.
async function ctRefreshStatus() {
    try {
        const token = ctRead(CT_TOKEN_KEY);
        const res = await fetch('/api/sync/cointracker/status', {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        ctStatus = await res.json();
        // A grant the server cannot unseal can never work again.
        if (token && ctStatus.connected === false) ctWrite(CT_TOKEN_KEY, null);
        else if (typeof ctStatus.token === 'string' && ctStatus.token)
            ctWrite(CT_TOKEN_KEY, ctStatus.token);
        // Connected through the cookie alone (this key was cleared): restore the
        // marker so Sync and Disconnect send their requests.
        else if (ctStatus.connected === true && !token)
            ctWrite(CT_TOKEN_KEY, 'cookie');
    } catch {
        // Server unreachable (or not configured enough to be asked): fall back
        // to whether this browser still holds a blob.
        ctStatus = null;
    }
    // The wording depends on the deploy mode, so wait (bounded) for it.
    await globalThis.FireDeployMode?.whenKnown();
    renderCoinTrackerCard();
}

function ctLocked(fn) {
    if (navigator.locks?.request) {
        return navigator.locks.request('fire-cointracker', fn);
    }
    const run = ctQueue.then(fn, fn);
    ctQueue = run.catch(() => {});
    return run;
}

function ctPost(action, extra = {}) {
    return ctLocked(async () => {
        const token = ctRead(CT_TOKEN_KEY);
        if (!token) throw new Error('CoinTracker is not connected.');
        const res = await fetch(`/api/sync/cointracker/${action}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token, ...extra }),
        });
        const data = await res.json().catch(() => ({}));
        // A dead or unreadable grant can never work again: drop it so the
        // card offers Connect instead of failing on every sync.
        if (
            res.status === 401 &&
            /^cointracker_(revoked|token_invalid|no_access)$/.test(
                data.code || '',
            )
        ) {
            ctWrite(CT_TOKEN_KEY, null);
            const d = data.diagnostic;
            const detail = d
                ? ` (token: ${d.format}${d.aud ? `, aud ${[].concat(d.aud).join(' ')}` : ''}${d.scope ? `, scope ${d.scope}` : ''}${d.permissions ? `, permissions [${d.permissions.join(' ')}]` : d.format === 'jwt' ? ', no permissions claim' : ''})`
                : '';
            throw new Error(
                (data.error || 'CoinTracker connection expired. Reconnect.') +
                    detail,
            );
        }
        // Saved even on failure: a refresh before the error rotated it.
        if (data.token) ctWrite(CT_TOKEN_KEY, data.token);
        if (!res.ok)
            throw new Error(
                data.error ||
                    `CoinTracker request failed (HTTP ${res.status}).`,
            );
        return data;
    });
}

function ctSetStatus(text, color = 'var(--text-muted)') {
    const el = document.getElementById('cointracker-status');
    if (!el) return;
    el.textContent = text;
    el.style.color = color;
}

function ctFiniteNumber(value) {
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    if (typeof value === 'string' && !value.trim()) return null;
    const number = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(number) ? number : null;
}

// Persist only the normalized wallet fields needed for suggestions and explicit
// confirmation. Never keep the raw provider response or any token in this key.
function normalizeCoinTrackerWallets(wallets) {
    return (Array.isArray(wallets) ? wallets : [])
        .filter(
            (wallet) =>
                wallet &&
                (typeof wallet.providerId === 'string' ||
                    typeof wallet.providerId === 'number'),
        )
        .map((wallet) => ({
            providerId: String(wallet.providerId),
            name:
                typeof wallet.name === 'string' && wallet.name.trim()
                    ? wallet.name.trim()
                    : 'CoinTracker wallet',
            kind: typeof wallet.kind === 'string' ? wallet.kind : null,
            chains: Array.isArray(wallet.chains)
                ? wallet.chains.filter((value) => typeof value === 'string')
                : [],
            addresses: Array.isArray(wallet.addresses)
                ? wallet.addresses.filter((value) => typeof value === 'string')
                : [],
            holdings: Array.isArray(wallet.holdings)
                ? wallet.holdings
                      .filter(
                          (holding) => holding && typeof holding === 'object',
                      )
                      .map((holding) => ({
                          symbol:
                              typeof holding.symbol === 'string'
                                  ? holding.symbol
                                  : null,
                          quantity: ctFiniteNumber(holding.quantity),
                          usdValue: ctFiniteNumber(holding.usdValue),
                      }))
                : [],
            usdValue: ctFiniteNumber(wallet.usdValue),
        }));
}

async function runCoinTrackerSync({ silent = false } = {}) {
    const btn = document.getElementById('btn-cointracker-sync');
    if (btn) btn.disabled = true;
    if (!silent)
        ctSetStatus('Syncing CoinTracker wallets…', 'var(--color-warning)');
    try {
        const data = await ctPost('sync');
        const wallets = normalizeCoinTrackerWallets(data.wallets);
        const merged = FireCoinTrackerMerge.mergeCoinTrackerWallets(
            state.customAccounts || [],
            wallets,
            {
                syncedAt: data.syncedAt,
                partial: Boolean(data.partial),
                keep: data.skippedProviderIds || [],
                excluded: ctExcluded(),
            },
        );
        state.customAccounts = merged.accounts;
        const suggestions = FireCoinTrackerMerge.suggestCoinTrackerWallets(
            state.customAccounts,
            wallets,
            { syncedAt: data.syncedAt, dismissed: ctExcluded() },
        );
        await saveState();
        ctWrite(CT_LAST_SYNC_KEY, data.syncedAt);
        ctWrite(
            CT_LAST_RESULT_KEY,
            JSON.stringify({
                tool: data.tool,
                warnings: data.warnings || [],
                wallets,
                counts: {
                    added: merged.added,
                    updated: merged.updated,
                    adopted: merged.adopted,
                    removed: merged.removed,
                },
            }),
        );
        if (typeof refreshAllUI === 'function') refreshAllUI();
        renderCoinTrackerCard();
        renderCoinTrackerShape(data);
        return { ...merged, suggestions };
    } catch (err) {
        ctSetStatus(`Sync failed: ${err.message}`, 'var(--color-danger)');
        if (!silent) throw err;
        return null;
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function disconnectCoinTracker() {
    if (
        !confirm(
            'Disconnect CoinTracker? Wallets it added are removed, and manual crypto accounts it replaced are restored.',
        )
    )
        return;
    try {
        await ctPost('disconnect');
    } catch {
        /* revocation is best effort; the local token goes regardless */
    }
    ctWrite(CT_TOKEN_KEY, null);
    ctWrite(CT_LAST_SYNC_KEY, null);
    ctWrite(CT_LAST_RESULT_KEY, null);
    ctStatus = null;
    state.customAccounts = FireCoinTrackerMerge.removeCoinTrackerWallets(
        state.customAccounts,
    );
    await saveState();
    if (typeof refreshAllUI === 'function') refreshAllUI();
    renderCoinTrackerCard();
}

// When fire couldn't read CoinTracker's answer, show its structure (field
// names and types only; the server strips every value) so it can be shared
// to fix the parser.
function renderCoinTrackerShape(data) {
    const out = document.getElementById('cointracker-inspect');
    if (!out || !data?.payloadShape) return;
    out.innerHTML = `<details open><summary class="csp-text-12">What <code>${escHtml(data.tool || 'the balance tool')}</code> returned: structure only; values are replaced by their types, but field names are kept, so read it through before sharing</summary><pre class="csp-text-11">${escHtml(JSON.stringify(data.payloadShape, null, 2))}</pre></details>`;
}

async function inspectCoinTrackerTools() {
    const out = document.getElementById('cointracker-inspect');
    if (!out) return;
    out.textContent = 'Loading CoinTracker tool list…';
    try {
        const data = await ctPost('inspect');
        out.innerHTML = `<p class="csp-text-12">Balance tool in use: <strong>${escHtml(data.selected || 'none found')}</strong></p><ul class="csp-text-11">${(
            data.tools || []
        )
            .map(
                (t) =>
                    `<li><code>${escHtml(t.name)}</code>${t.arguments.length ? ` (${escHtml(t.arguments.join(', '))})` : ''} — ${escHtml(t.description)}</li>`,
            )
            .join('')}</ul>`;
    } catch (err) {
        out.textContent = `Could not list tools: ${err.message}`;
    }
}

async function toggleCoinTrackerWallet(providerId) {
    const id = String(providerId);
    const excluded = new Set(ctExcluded());
    const wasExcluded = excluded.has(id);
    if (wasExcluded) excluded.delete(id);
    else excluded.add(id);
    state.coinTrackerExcluded = [...excluded];
    // Persist first: the choice must stick even if the sync below fails.
    await saveState();

    if (wasExcluded) {
        // Restore only this previously confirmed wallet from the last result.
        // Do not auto-add other suggestions when the user clicks Include.
        const wallet = (ctLastResult()?.wallets || []).find(
            (candidate) => String(candidate.providerId) === id,
        );
        if (wallet) {
            state.customAccounts =
                FireCoinTrackerMerge.confirmCoinTrackerWallet(
                    state.customAccounts || [],
                    wallet,
                    {
                        syncedAt: ctRead(CT_LAST_SYNC_KEY),
                        excluded: ctExcluded(),
                    },
                );
            await saveState();
            if (typeof refreshAllUI === 'function') refreshAllUI();
            renderCoinTrackerCard();
            return;
        }
    }

    renderCoinTrackerCard();
    await runCoinTrackerSync({ silent: true });
}

async function addCoinTrackerSuggestion(providerId) {
    const id = String(providerId);
    if (ctExcluded().includes(id)) return;
    const wallet = (ctLastResult()?.wallets || []).find(
        (candidate) => String(candidate.providerId) === id,
    );
    if (!wallet) return;

    state.customAccounts = FireCoinTrackerMerge.confirmCoinTrackerWallet(
        state.customAccounts || [],
        wallet,
        {
            syncedAt: ctRead(CT_LAST_SYNC_KEY),
            excluded: ctExcluded(),
        },
    );
    await saveState();
    if (typeof refreshAllUI === 'function') refreshAllUI();
    renderCoinTrackerCard();
}

async function dismissCoinTrackerSuggestion(providerId) {
    const excluded = new Set(ctExcluded());
    excluded.add(String(providerId));
    state.coinTrackerExcluded = [...excluded];
    // Persist the dismissal without triggering another provider request.
    await saveState();
    renderCoinTrackerCard();
}

// The callback returns to /#cointracker-connected=<blob> or
// /#cointracker-error=<code>. Like eBay's flow, a result is only accepted
// by the tab that started the connect, so a crafted link can't attach
// someone else's CoinTracker account to this browser.
async function consumeCoinTrackerFragment() {
    const result = oauthTakeResult('cointracker', CT_CONNECT_PENDING_KEY);
    if (!result) return false;
    if (!result.ok) {
        console.warn(
            '[CoinTracker] Ignored an OAuth result this tab did not start.',
        );
        return false;
    }
    if (result.kind === 'error') {
        ctSetStatus(
            `CoinTracker connection failed (${result.value}).`,
            'var(--color-danger)',
        );
        return false;
    }
    ctWrite(CT_TOKEN_KEY, result.value);
    try {
        await runCoinTrackerSync();
    } catch {
        /* status line already shows the failure */
    }
    return true;
}

function initCoinTracker() {
    const card = document.getElementById('cointracker-card');
    if (!card) return;
    card.addEventListener('click', (e) => {
        const target = e.target.closest('button');
        if (!target) return;
        if (target.id === 'btn-cointracker-connect') {
            oauthStartFlow(
                CT_CONNECT_PENDING_KEY,
                '/api/sync/cointracker/authorize',
            );
        } else if (target.id === 'btn-cointracker-sync') {
            runCoinTrackerSync().catch(() => {});
        } else if (target.id === 'btn-cointracker-disconnect') {
            disconnectCoinTracker();
        } else if (target.id === 'btn-cointracker-inspect') {
            inspectCoinTrackerTools();
        } else if (target.dataset.ctToggle) {
            toggleCoinTrackerWallet(target.dataset.ctToggle);
        } else if (target.dataset.ctSuggestionAdd) {
            addCoinTrackerSuggestion(target.dataset.ctSuggestionAdd).catch(() =>
                ctSetStatus(
                    'Could not add the suggested CoinTracker wallet.',
                    'var(--color-danger)',
                ),
            );
        } else if (target.dataset.ctSuggestionDismiss) {
            dismissCoinTrackerSuggestion(
                target.dataset.ctSuggestionDismiss,
            ).catch(() =>
                ctSetStatus(
                    'Could not dismiss the suggested CoinTracker wallet.',
                    'var(--color-danger)',
                ),
            );
        }
    });
    renderCoinTrackerCard();
    consumeCoinTrackerFragment().then(async (handled) => {
        if (handled || !ctRead(CT_TOKEN_KEY)) {
            await ctRefreshStatus();
            return;
        }
        // The endpoint decides whether the stored blob still works, so ask
        // before deciding to auto-sync off it (#294).
        await ctRefreshStatus();
        if (!ctRead(CT_TOKEN_KEY)) return;
        const last = Date.parse(ctRead(CT_LAST_SYNC_KEY) || '');
        if (!Number.isFinite(last) || Date.now() - last > CT_AUTO_SYNC_MS) {
            const merged = await runCoinTrackerSync({ silent: true });
            if (merged) await ctRefreshStatus();
        }
    });
}

export {
    CT_TOKEN_KEY,
    CT_LAST_SYNC_KEY,
    ctRead,
    ctLastResult,
    ctExcluded,
    ctStatus,
    ctSetStatus,
    initCoinTracker,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    CT_TOKEN_KEY,
    CT_LAST_SYNC_KEY,
    ctRead,
    ctLastResult,
    ctExcluded,
    ctSetStatus,
    initCoinTracker,
});
Object.defineProperties(globalThis, {
    ctStatus: {
        configurable: true,
        get: () => ctStatus,
        set: (v) => {
            ctStatus = v;
        },
    },
});
