/* ==========================================================================
   side-gig-plaid.js — Plaid link, status and sync (hosted and self-hosted)
   Split from side-gig.js. Classic script: functions are page globals.
   Depends on globals: state, saveState, refreshAllUI, FireDeployMode
   ========================================================================== */

// Holds only the `cookie` marker: the sealed hosted Plaid token lives in an
// HttpOnly cookie (netlify/functions/plaid.mjs, app/lib/grant-cookie.js).
const PLAID_HOSTED_TOKEN_KEY = 'fire_plaid_hosted_token';
const PLAID_HOSTED_SYNC_KEY = 'fire_plaid_hosted_sync_enabled';
const PLAID_HOSTED_ACCESS_KEY = 'fire_plaid_hosted_access_key';

// Hosted means "no server behind this deploy", the same answer every other
// provider card uses (deploy-mode.mjs, from the /api/state probe). The
// hostname list only covers the moment before that probe has answered.
function isHostedPlaid() {
    if (typeof FireDeployMode !== 'undefined' && !FireDeployMode.isUnknown())
        return FireDeployMode.isHosted();
    return (
        window.location.hostname === 'fire.nitsuah.io' ||
        window.location.hostname === 'lifefire.netlify.app' ||
        window.location.hostname.endsWith('.netlify.app') ||
        window.location.hostname.endsWith('.pages.dev')
    );
}

function getHostedPlaidToken() {
    return localStorage.getItem(PLAID_HOSTED_TOKEN_KEY) || '';
}

function setHostedPlaidToken(token) {
    if (token) localStorage.setItem(PLAID_HOSTED_TOKEN_KEY, token);
    else localStorage.removeItem(PLAID_HOSTED_TOKEN_KEY);
}

async function plaidRequest(path, options = {}, retried = false) {
    const { deferHostedTokenPersistence = false, ...fetchOptions } = options;
    const headers = new Headers(fetchOptions.headers || {});
    if (isHostedPlaid()) {
        const token = getHostedPlaidToken();
        if (token) headers.set('x-fire-plaid-token', token);
        const accessKey = localStorage.getItem(PLAID_HOSTED_ACCESS_KEY);
        if (accessKey) headers.set('x-fire-plaid-access', accessKey);
    }
    let body = fetchOptions.body;
    if (body && typeof body !== 'string') {
        headers.set('Content-Type', 'application/json');
        body = JSON.stringify(body);
    }
    const res = await fetch(path, { ...fetchOptions, body, headers });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
        throw new Error(
            `Server returned a non-JSON response (HTTP ${res.status}).`,
        );
    }
    let data;
    try {
        data = await res.json();
    } catch {
        throw new Error(`Server returned malformed JSON (HTTP ${res.status}).`);
    }
    if (isHostedPlaid() && res.status === 401) {
        if (data.code === 'ACCESS_KEY_REQUIRED' && !retried) {
            const key = window.prompt(
                'Enter the hosted Plaid access key for this site:',
            );
            if (key?.trim()) {
                localStorage.setItem(PLAID_HOSTED_ACCESS_KEY, key.trim());
                return plaidRequest(path, options, true);
            }
        }
        // A dead token can never become valid again; drop it so the user
        // can link afresh instead of being stuck on the same 401.
        if (data.code === 'INVALID_TOKEN') setHostedPlaidToken('');
    }
    if (isHostedPlaid() && data.plaidToken && !deferHostedTokenPersistence) {
        setHostedPlaidToken(data.plaidToken);
    }
    return { res, data };
}

// Plaid rows without a plaidItemId predate item-aware sync. Replace them by
// id, or all of them when the sync was complete (no partial warning).
function applyHostedPlaidAccounts(
    accounts,
    syncedItemIds = [],
    partial = false,
) {
    const synced = new Set(syncedItemIds);
    const incomingIds = new Set(accounts.map((account) => account.id));
    const retained = (state.customAccounts || []).filter((account) =>
        account.source !== 'plaid'
            ? true
            : !incomingIds.has(account.id) &&
              (account.plaidItemId
                  ? !synced.has(account.plaidItemId)
                  : partial),
    );
    state.customAccounts = [...retained, ...accounts];
}

function applyHostedPlaidPositions(
    positions,
    syncedItemIds = [],
    partial = false,
) {
    const synced = new Set(syncedItemIds);
    const retained = (state.importedPositions || []).filter((position) =>
        position.source !== 'plaid'
            ? true
            : position.plaidItemId
              ? !synced.has(position.plaidItemId)
              : partial,
    );
    state.importedPositions = [...retained, ...positions];
}

function applyHostedPlaidTransactions(data) {
    const parsedAdded = data.transactions?.added || [];
    const parsedModified = data.transactions?.modified || [];
    const removedIds = new Set(data.transactions?.removedIds || []);
    if (!state.spendingTransactions) state.spendingTransactions = [];

    state.spendingTransactions = state.spendingTransactions.filter(
        (txn) => !removedIds.has(txn.id),
    );
    for (const txn of parsedAdded) {
        if (
            !state.spendingTransactions.some(
                (existing) => existing.id === txn.id,
            )
        ) {
            state.spendingTransactions.push(txn);
        }
    }
    for (const txn of parsedModified) {
        const index = state.spendingTransactions.findIndex(
            (existing) => existing.id === txn.id,
        );
        if (index === -1) state.spendingTransactions.push(txn);
        else state.spendingTransactions[index] = txn;
    }
}

// One status vocabulary for both Plaid cards (Financial Overview + Settings).
// Without it a deploy with no credentials, a dead grant and an unlinked
// account all read "Not Linked", and a failed sync leaves a stale
// "Connected" with no hint that anything went wrong (#293).
function plaidStatusBadge(data) {
    const accounts = `${data.itemCount} account${data.itemCount === 1 ? '' : 's'}`;
    if (data.configured === false && data.hosted === true) {
        return {
            label: 'Plaid is not available on the hosted site. Import a CSV instead',
            color: 'var(--text-muted)',
            linkable: false,
        };
    }
    if (data.configured === false) {
        return {
            label: 'Plaid is not configured on this deployment (PLAID_CLIENT_ID / PLAID_SECRET)',
            color: 'var(--color-warning, var(--color-danger))',
            linkable: false,
        };
    }
    if (data.reauthRequired) {
        return {
            label: `Re-link required (${accounts}) — Plaid needs you to sign in at the institution again`,
            color: 'var(--color-warning, var(--color-danger))',
            linkable: true,
        };
    }
    const last = data.lastSync;
    if (data.connected && last && last.ok === false) {
        return {
            label: `Linked (${accounts}) · Last sync failed${last.errorCode ? ` (${last.errorCode})` : ''}`,
            color: 'var(--color-danger)',
            linkable: true,
        };
    }
    if (data.connected) {
        return {
            label: `Linked (${accounts})`,
            color: 'var(--color-success)',
            linkable: true,
        };
    }
    return {
        label: 'Not Linked',
        color: 'var(--text-muted)',
        linkable: true,
    };
}

// The Link button names the step the user is on: first link, re-link a
// dead grant, or add another institution.
function plaidLinkLabel(data) {
    if (data.reauthRequired) return 'Re-link Investment Account via Plaid';
    if (data.connected) return 'Link Another Account via Plaid';
    return 'Link Investment Account via Plaid';
}

// The Item to repair when the button reads "Re-link" (from the last status).
let plaidRelinkItemId = null;

async function checkPlaidConnection() {
    const statusEl = document.getElementById('plaid-sync-status');
    if (!statusEl) return;
    // Paint from the right backend: wait (bounded) for the deploy mode.
    if (typeof FireDeployMode !== 'undefined') await FireDeployMode.whenKnown();
    try {
        const { res, data } = await plaidRequest('/api/sync/plaid/status');
        if (!res.ok)
            throw new Error(data.error || 'Unable to check Plaid status.');
        const badge = plaidStatusBadge({ ...data, hosted: isHostedPlaid() });
        plaidRelinkItemId =
            (data.reauthRequired &&
                Array.isArray(data.reauthItemIds) &&
                data.reauthItemIds[0]) ||
            null;
        statusEl.textContent = `Status: ${badge.label}`;
        statusEl.style.color = badge.color;
        // No credentials means Link can only fail — don't offer it (#275).
        const linkBtn = document.getElementById('btn-plaid-link');
        if (linkBtn) {
            linkBtn.hidden = !badge.linkable;
            const label = linkBtn.querySelector('span');
            if (label) label.textContent = plaidLinkLabel(data);
        }
        if (typeof setFidelityImportDisabled === 'function') {
            const syncEnabled = isHostedPlaid()
                ? localStorage.getItem(PLAID_HOSTED_SYNC_KEY) !== 'false'
                : data.syncEnabled !== false;
            setFidelityImportDisabled(data.connected && syncEnabled);
        }
    } catch (err) {
        statusEl.textContent = `Status: Error - ${err.message}`;
        statusEl.style.color = 'var(--color-danger)';
    }
}

let plaidLinkHandler = null;

function initPlaidLink() {
    const linkBtn = document.getElementById('btn-plaid-link');
    if (!linkBtn) return;

    linkBtn.addEventListener('click', async () => {
        const statusEl = document.getElementById('plaid-sync-status');
        statusEl.textContent = 'Status: Opening Plaid Link...';
        statusEl.style.color = 'var(--color-warning)';

        try {
            // Re-link opens Link in update mode for the broken Item, so it
            // keeps its id and history instead of becoming a second Item.
            const relinkItemId = plaidRelinkItemId;
            const { res, data } = await plaidRequest(
                '/api/sync/plaid/create-link-token',
                {
                    method: 'POST',
                    ...(relinkItemId ? { body: { itemId: relinkItemId } } : {}),
                },
            );
            if (!res.ok || !data.linkToken) {
                throw new Error(data.error || 'Failed to create link token');
            }

            if (plaidLinkHandler) plaidLinkHandler.destroy();

            plaidLinkHandler = Plaid.create({
                token: data.linkToken,
                onSuccess: async (public_token) => {
                    statusEl.textContent = data.update
                        ? 'Status: Checking the connection...'
                        : 'Status: Exchanging token...';
                    statusEl.style.color = 'var(--color-warning)';

                    try {
                        // Update mode: nothing to exchange; confirm the grant
                        // works again, then refresh like a new link.
                        const { res: exchangeRes, data: exchangeData } =
                            data.update
                                ? await plaidRequest('/api/sync/plaid/repair', {
                                      method: 'POST',
                                      body: { itemId: relinkItemId },
                                  })
                                : await plaidRequest(
                                      '/api/sync/plaid/exchange',
                                      {
                                          method: 'POST',
                                          body: {
                                              public_token,
                                              ...(isHostedPlaid()
                                                  ? {
                                                        plaidToken:
                                                            getHostedPlaidToken(),
                                                    }
                                                  : {}),
                                          },
                                      },
                                  );

                        if (
                            !exchangeRes.ok ||
                            exchangeData.status !== 'success'
                        ) {
                            throw new Error(
                                exchangeData.error || 'Token exchange failed',
                            );
                        }

                        if (isHostedPlaid() && exchangeData.plaidToken) {
                            setHostedPlaidToken(exchangeData.plaidToken);
                        }

                        const accountsResult = await plaidRequest(
                            '/api/sync/plaid/accounts',
                            { method: 'POST' },
                        );
                        if (!accountsResult.res.ok)
                            throw new Error(
                                accountsResult.data.error ||
                                    'Account sync failed',
                            );
                        if (isHostedPlaid()) {
                            applyHostedPlaidAccounts(
                                accountsResult.data.accounts || [],
                                accountsResult.data.syncedItemIds || [],
                                Boolean(accountsResult.data.warning),
                            );
                            await saveState();
                        }

                        const positionsResult = await plaidRequest(
                            '/api/sync/plaid/positions',
                            { method: 'POST' },
                        );
                        if (!positionsResult.res.ok)
                            throw new Error(
                                positionsResult.data.error ||
                                    'Position sync failed',
                            );
                        if (isHostedPlaid()) {
                            applyHostedPlaidPositions(
                                positionsResult.data.positions || [],
                                positionsResult.data.syncedItemIds || [],
                                Boolean(positionsResult.data.warning),
                            );
                            await saveState();
                        }

                        await checkPlaidConnection();
                        refreshAllUI();
                        const warnings = [
                            exchangeData.warning,
                            accountsResult.data.warning,
                            positionsResult.data.warning,
                        ].filter(Boolean);
                        if (warnings.length) {
                            statusEl.textContent = `Status: Linked with warnings - ${warnings.join(' ')}`;
                            statusEl.style.color = 'var(--color-warning)';
                        }
                    } catch (err) {
                        statusEl.textContent = `Status: Error - ${err.message}`;
                        statusEl.style.color = 'var(--color-danger)';
                    }
                },
                onExit: (err) => {
                    if (err) {
                        statusEl.textContent = `Status: ${err.error_message || 'Cancelled'}`;
                        statusEl.style.color = 'var(--color-danger)';
                    } else {
                        statusEl.textContent = 'Status: Not Linked';
                        statusEl.style.color = 'var(--text-muted)';
                    }
                },
                onEvent: (eventName, metadata) => {
                    console.log('[Plaid Link Event]', eventName, metadata);
                },
            });

            plaidLinkHandler.open();
        } catch (err) {
            statusEl.textContent = `Status: Error - ${err.message}`;
            statusEl.style.color = 'var(--color-danger)';
        }
    });
}

// `note` ({ text, color }) is the outcome of a sync that just ran; it is
// appended to the linked status so the refresh doesn't wipe it.
async function loadPlaidSettingsPanel(note = null) {
    const toggle = document.getElementById('setting-plaid-sync-enabled');
    const statusEl = document.getElementById('settings-plaid-status');
    const syncBtn = document.getElementById('btn-plaid-sync-now');
    if (!toggle || !statusEl) return;
    // Paint from the right backend: wait (bounded) for the deploy mode.
    if (typeof FireDeployMode !== 'undefined') await FireDeployMode.whenKnown();
    try {
        const { res, data } = await plaidRequest('/api/sync/plaid/status');
        if (!res.ok)
            throw new Error(data.error || 'Unable to check Plaid status.');
        const syncEnabled = isHostedPlaid()
            ? localStorage.getItem(PLAID_HOSTED_SYNC_KEY) !== 'false'
            : data.syncEnabled !== false;
        toggle.checked = syncEnabled;
        const badge = plaidStatusBadge({ ...data, hosted: isHostedPlaid() });
        // The timestamp only means something while the last sync succeeded.
        const detail = !data.connected
            ? ' — use the Plaid Investments card in Financial Overview to link an account first.'
            : badge.color === 'var(--color-success)'
              ? ` · Last sync: ${
                    data.lastTransactionsSync
                        ? new Date(data.lastTransactionsSync).toLocaleString()
                        : 'never'
                }`
              : '';
        statusEl.textContent = [badge.label + detail, note?.text]
            .filter(Boolean)
            .join(' · ');
        statusEl.style.color = note?.color || badge.color;
        if (syncBtn) syncBtn.disabled = !data.connected || !toggle.checked;
        if (typeof setFidelityImportDisabled === 'function') {
            setFidelityImportDisabled(data.connected && syncEnabled);
        }
    } catch (err) {
        statusEl.textContent = 'Unable to check Plaid sync status.';
        statusEl.style.color = 'var(--color-danger)';
    }
}

async function togglePlaidSyncSetting() {
    const toggle = document.getElementById('setting-plaid-sync-enabled');
    if (!toggle) return;
    const enabled = toggle.checked;
    try {
        if (isHostedPlaid()) {
            localStorage.setItem(PLAID_HOSTED_SYNC_KEY, String(enabled));
        } else {
            const { res, data } = await plaidRequest('/api/sync/plaid/toggle', {
                method: 'POST',
                body: { enabled },
            });
            if (!res.ok)
                throw new Error(
                    data.error || 'Failed to update Plaid sync setting.',
                );
        }
    } catch (err) {
        alert(err.message);
        toggle.checked = !enabled;
        return;
    }
    loadPlaidSettingsPanel();
}

async function runPlaidTransactionsSyncNow() {
    const btn = document.getElementById('btn-plaid-sync-now');
    const statusEl = document.getElementById('settings-plaid-status');
    if (!btn) return;
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = 'Syncing…';
    let note = null;
    try {
        const { res, data } = await plaidRequest(
            '/api/sync/plaid/transactions',
            { method: 'POST', deferHostedTokenPersistence: true },
        );
        // A failed sync still re-seals the token with why it failed; keep it
        // or the next status reads the previous success (#293).
        if (isHostedPlaid() && data.plaidToken)
            setHostedPlaidToken(data.plaidToken);
        if (!res.ok) throw new Error(data.error || 'Sync failed');
        if (isHostedPlaid()) {
            applyHostedPlaidTransactions(data);
            await saveState();
            if (data.plaidToken) setHostedPlaidToken(data.plaidToken);
        }
        const summary = `Synced ${data.added} new transaction${data.added === 1 ? '' : 's'} of ${data.fetched} fetched.`;
        note = data.warning
            ? {
                  text: `${summary} ${data.warning}`,
                  color: 'var(--color-warning)',
              }
            : { text: summary, color: 'var(--color-success)' };
        if (statusEl) {
            statusEl.textContent = note.text;
            statusEl.style.color = note.color;
        }
        if (typeof refreshAllUI === 'function') refreshAllUI();
    } catch (err) {
        note = {
            text: `Sync failed: ${err.message}`,
            color: 'var(--color-danger)',
        };
        if (statusEl) {
            statusEl.textContent = note.text;
            statusEl.style.color = note.color;
        }
    } finally {
        btn.textContent = original;
        loadPlaidSettingsPanel(note);
    }
}
