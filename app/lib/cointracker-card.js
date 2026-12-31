/* CoinTracker card rendering.
   Split from cointracker.js; loaded as a classic script after it.
*/

function renderCoinTrackerCard() {
    // The status endpoint is the authority once it has answered; before that
    // (or when the server is unreachable) fall back to the local blob.
    const connected = ctStatus
        ? ctStatus.connected
        : Boolean(ctRead(CT_TOKEN_KEY));
    const configured = ctStatus ? ctStatus.configured !== false : true;
    const lastSync = ctRead(CT_LAST_SYNC_KEY);
    const result = ctLastResult();
    const toggle = (id, show) => {
        const el = document.getElementById(id);
        if (el) el.style.display = show ? '' : 'none';
    };
    toggle('btn-cointracker-connect', !connected && configured);
    toggle('btn-cointracker-sync', connected);
    toggle('btn-cointracker-inspect', connected);
    toggle('btn-cointracker-disconnect', connected);

    const rows = (state.customAccounts || []).filter((a) =>
        FireCoinTrackerMerge.isCoinTrackerRow(a),
    );
    const total = rows.reduce((s, a) => s + (Number(a.value) || 0), 0);
    if (!configured) {
        // Offering Connect here can only fail: SYNC_MASTER_KEY is missing.
        ctSetStatus(
            globalThis.FireDeployMode?.isHosted()
                ? 'CoinTracker is not available on the hosted site'
                : 'CoinTracker is not configured on this deployment (SYNC_MASTER_KEY)',
            'var(--color-warning, var(--color-danger))',
        );
    } else if (!connected) {
        ctSetStatus('Not connected');
    } else {
        const when = lastSync ? new Date(lastSync).toLocaleString() : 'never';
        const warn = result?.warnings?.length
            ? ` · ⚠ ${result.warnings.join(' ')}`
            : '';
        ctSetStatus(
            `Connected · ${rows.length} wallet${rows.length === 1 ? '' : 's'} · ${formatCurrency(total)} · Last sync: ${when}${warn}`,
            warn ? 'var(--color-warning)' : 'var(--color-success)',
        );
    }

    const listEl = document.getElementById('cointracker-wallets');
    if (listEl) {
        const excluded = new Set(ctExcluded());
        const known = new Map(
            rows.map((r) => [String(r.cointracker.providerId), r]),
        );
        const wallets = (result?.wallets || []).filter(Boolean);
        listEl.innerHTML =
            connected && wallets.length
                ? wallets
                      .map((w) => {
                          const pid = String(w.providerId);
                          const row = known.get(pid);
                          const isExcluded = excluded.has(pid);
                          const meta = row?.cointracker || {};
                          const chains = (meta.chains || []).join(', ');
                          const holdings = (meta.holdings || [])
                              .filter((h) => h.symbol)
                              .sort(
                                  (a, b) =>
                                      (b.usdValue || 0) - (a.usdValue || 0),
                              )
                              .slice(0, 5)
                              .map(
                                  (h) =>
                                      `${h.symbol}${h.usdValue != null ? ` ${formatCurrency(h.usdValue)}` : ''}`,
                              )
                              .join(' · ');
                          const adopted = row?.manualSnapshot
                              ? ' · replaces your manual entry'
                              : '';
                          return `<div class="chain-balance-row wallet-row">
                <span class="chain-name">
                    <strong>${escHtml(row?.name || w.name)}</strong>
                    ${chains ? `<span class="tag-badge csp-ml-6">${escHtml(chains)}</span>` : ''}
                    <span class="text-muted csp-block csp-text-10">${escHtml(holdings || 'no per-asset detail')}${escHtml(adopted)}</span>
                </span>
                <span class="chain-val wallet-row-actions">
                    <span>${isExcluded ? '<span class="text-muted">excluded</span>' : formatCurrency(w.usdValue)}</span>
                    <button type="button" class="action-btn" data-ct-toggle="${escHtml(pid)}">${isExcluded ? 'Include' : 'Exclude'}</button>
                </span>
            </div>`;
                      })
                      .join('')
                : '';
    }

    const suggestionsEl = document.getElementById('cointracker-suggestions');
    if (suggestionsEl) {
        const storedWallets = Array.isArray(result?.wallets)
            ? result.wallets
            : [];
        // Older local result records stored only name/value/providerId. Do not
        // suggest from them until a sync refreshes the address-aware snapshot.
        const hasNormalizedWallets = storedWallets.every(
            (wallet) =>
                Array.isArray(wallet?.addresses) &&
                Array.isArray(wallet?.chains) &&
                Array.isArray(wallet?.holdings),
        );
        const suggestions =
            connected && hasNormalizedWallets
                ? FireCoinTrackerMerge.suggestCoinTrackerWallets(
                      state.customAccounts || [],
                      storedWallets,
                      { syncedAt: lastSync, dismissed: ctExcluded() },
                  )
                : [];
        const freshness =
            lastSync && Number.isFinite(Date.parse(lastSync))
                ? new Date(lastSync).toLocaleString()
                : 'unknown';
        suggestionsEl.innerHTML = suggestions.length
            ? `<div class="mt-3">
                <p class="csp-text-12"><strong>Suggested wallets</strong> — review before adding.</p>
                ${suggestions
                    .map((wallet) => {
                        const providerId = String(wallet.providerId);
                        const chains = (wallet.chains || [])
                            .filter(Boolean)
                            .join(', ');
                        const value =
                            typeof wallet.usdValue === 'number' &&
                            Number.isFinite(wallet.usdValue)
                                ? formatCurrency(wallet.usdValue)
                                : 'Value unavailable';
                        return `<div class="chain-balance-row wallet-row">
                            <span class="chain-name">
                                <strong>${escHtml(wallet.name)}</strong>
                                ${chains ? `<span class="tag-badge csp-ml-6">${escHtml(chains)}</span>` : ''}
                                <span class="text-muted csp-block csp-text-10">Source: CoinTracker · Last synced: ${escHtml(freshness)}</span>
                            </span>
                            <span class="chain-val wallet-row-actions">
                                <span>${escHtml(value)}</span>
                                <span class="wallet-row-btns">
                                    <button type="button" class="action-btn" data-ct-suggestion-add="${escHtml(providerId)}">Add</button>
                                    <button type="button" class="backup-btn" data-ct-suggestion-dismiss="${escHtml(providerId)}">Dismiss</button>
                                </span>
                            </span>
                        </div>`;
                    })
                    .join('')}
            </div>`
            : '';
        toggle('cointracker-suggestions', connected && suggestions.length > 0);
    }

    const dupEl = document.getElementById('cointracker-duplicates');
    if (dupEl) {
        const dups = connected
            ? FireCoinTrackerMerge.possibleDuplicates(
                  state.customAccounts || [],
                  rows.map((r) => ({ holdings: r.cointracker.holdings || [] })),
              )
            : [];
        dupEl.innerHTML = dups.length
            ? `<p class="csp-text-12"><strong>Possible duplicates</strong>: these manual crypto accounts couldn't be matched to a CoinTracker wallet by address. If CoinTracker already tracks them, delete them in Accounts so they aren't counted twice.</p><ul class="csp-text-11">${dups
                  .map(
                      (d) =>
                          `<li>${escHtml(d.name)} — ${escHtml(d.reason)}</li>`,
                  )
                  .join('')}</ul>`
            : '';
    }
}

export { renderCoinTrackerCard };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, { renderCoinTrackerCard });
