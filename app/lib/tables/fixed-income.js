/* ==========================================================================
   tables/fixed-income.js — Imported files, custom accounts, CDs, and
                             unified holdings table renderers
   ========================================================================== */

// Type badge with a per-asset-class colour (see .badge-type variants in
// components.css); metals get an animated gold/silver sheen.
function accountTypeBadge(acc) {
    const byType = {
        Savings: 'badge-savings',
        Cash: 'badge-cash',
        Crypto: 'badge-crypto',
        Brokerage: '',
    };
    const cls =
        acc.type === 'Metal'
            ? `badge-metal-${acc.metalType === 'silver' ? 'silver' : 'gold'}`
            : (byType[acc.type] ?? 'badge-other');
    const synced =
        acc.source === 'cointracker'
            ? ` <span class="tag-badge" title="Balance from CoinTracker${acc.cointracker?.syncedAt ? `, synced ${escHtml(new Date(acc.cointracker.syncedAt).toLocaleString())}` : ''}">CoinTracker</span>`
            : '';
    return `<span class="badge-type ${cls}">${escHtml(acc.type)}</span>${synced}`;
}

// "Ethereum $432 · Base $13 · Optimism $0.22" for a multichain crypto
// account (chainBreakdown is written by the ⟳ Refresh of an ENS/0x row).
function cryptoBreakdownLabel(acc) {
    const rows = Array.isArray(acc.chainBreakdown) ? acc.chainBreakdown : [];
    if (!rows.length) return '';
    const parts = rows
        .filter((c) => c.usdValue >= 0.01)
        .slice(0, 4)
        .map((c) => `${c.name} ${formatCurrency(c.usdValue)}`);
    const more = rows.filter((c) => c.usdValue >= 0.01).length - parts.length;
    return `${parts.join(' · ')}${more > 0 ? ` · +${more} more` : ''}${acc.valuePartial ? ' · ⚠ some chains unavailable' : ''}`;
}

function renderImportedFilesTable() {
    const tbody = document.querySelector('#table-imported-files tbody');
    if (!tbody) return;

    if (state.importedFiles.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="text-center text-muted">No files imported yet.</td></tr>`;
        return;
    }

    let html = '';
    state.importedFiles.forEach((file, index) => {
        html += `
            <tr>
                <td class="font-bold" title="${escHtml(file.date)}">${escHtml(file.name)}</td>
                <td><span class="text-purple">${escHtml(file.source)}</span></td>
                <td>${escHtml(file.records)}</td>
                <td class="text-right">
                    <button class="delete-btn" data-csp-click-action="deleteImportedFile" data-csp-click-value="${index}">Remove</button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
    tbody.querySelectorAll('[data-csp-color]').forEach((el) => {
        el.style.color = el.dataset.cspColor;
    });
    tbody.querySelectorAll('[data-csp-color]').forEach((el) => {
        el.style.color = el.dataset.cspColor;
    });
}

function renderCustomAccountsTable() {
    const tbody = document.querySelector('#table-custom-accounts tbody');
    if (!tbody) return;

    if (state.customAccounts.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">No manual accounts entered.</td></tr>`;
        return;
    }

    let html = '';
    state.customAccounts.forEach((acc) => {
        if (!acc || acc.value === undefined || acc.value === null) return;
        const isEditing = editingAccounts.includes(acc.id);

        if (isEditing) {
            const isCrypto = acc.type === 'Crypto';
            const isMetal = acc.type === 'Metal';
            const hasYieldEdit =
                acc.type === 'Savings' || acc.type === 'Cash' || isCrypto;
            html += `
                <tr>
                    <td><input type="text" class="inline-edit-input" id="edit-acc-name-${escHtml(acc.id)}" value="${escHtml(acc.name)}"></td>
                    <td><span class="text-muted">${escHtml(acc.type)}</span></td>
                    <td class="text-right">
                        <input type="number" class="inline-edit-input text-right csp-width-80" id="edit-acc-apy-${escHtml(acc.id)}" step="0.01" value="${Number(acc.apy || 0).toFixed(2)}" ${hasYieldEdit ? '' : 'disabled'}>
                    </td>
                    <td class="text-right">
                        <input type="number" class="inline-edit-input text-right csp-width-120" id="edit-acc-val-${escHtml(acc.id)}" step="0.01" value="${Number(acc.value).toFixed(2)}">
                        ${isCrypto ? `<br><input type="text" class="inline-edit-input csp-width-120 csp-text-11" id="edit-acc-identifier-${escHtml(acc.id)}" placeholder="ETH, 0x…, you.eth" value="${escHtml(acc.identifier || '')}"><br><input type="number" class="inline-edit-input text-right csp-width-80 csp-text-11" id="edit-acc-quantity-${escHtml(acc.id)}" placeholder="Qty" step="any" value="${acc.quantity != null ? escHtml(acc.quantity) : ''}">` : ''}
                        ${isMetal ? `<br><select class="inline-edit-input csp-width-90 csp-text-11" id="edit-acc-metaltype-${escHtml(acc.id)}"><option value="gold" ${acc.metalType === 'gold' ? 'selected' : ''}>Gold</option><option value="silver" ${acc.metalType === 'silver' ? 'selected' : ''}>Silver</option></select><br><input type="number" class="inline-edit-input text-right csp-width-80 csp-text-11" id="edit-acc-weightoz-${escHtml(acc.id)}" placeholder="Weight (oz)" step="any" min="0" value="${acc.weightOz != null ? escHtml(acc.weightOz) : ''}">` : ''}
                    </td>
                    <td class="text-right">
                        <button class="save-btn" data-csp-click-action="saveEditAccount" data-csp-click-value="${escHtml(acc.id)}">Save</button>
                        <button class="cancel-btn" data-csp-click-action="cancelEditAccount" data-csp-click-value="${escHtml(acc.id)}">Cancel</button>
                    </td>
                </tr>
            `;
        } else {
            const hasYield =
                acc.type === 'Savings' ||
                acc.type === 'Cash' ||
                acc.type === 'Crypto';
            const isCrypto = acc.type === 'Crypto';
            const isMetal = acc.type === 'Metal';
            const metalLabel =
                isMetal && acc.metalType
                    ? `${acc.metalType === 'gold' ? '🥇 Gold' : '🥈 Silver'}${acc.weightOz != null ? ` · ${acc.weightOz}oz` : ''}`
                    : '';
            html += `
                <tr>
                    <td class="font-bold">${escHtml(acc.name)}${isCrypto && acc.identifier ? `<br><span class="text-muted csp-text-11">${escHtml(acc.identifier)}${acc.quantity != null ? ` × ${escHtml(acc.quantity)}` : ''}</span>` : ''}${isCrypto && cryptoBreakdownLabel(acc) ? `<br><span class="text-muted csp-text-10">${escHtml(cryptoBreakdownLabel(acc))}</span>` : ''}${metalLabel ? `<br><span class="text-muted csp-text-11">${escHtml(metalLabel)}</span>` : ''}</td>
                    <td>${accountTypeBadge(acc)}</td>
                    <td class="text-right text-amber font-bold">${hasYield && (!isCrypto || acc.apy) ? `${Number(acc.apy).toFixed(2)}%` : '—'}</td>
                    <td class="text-right font-bold text-emerald">${formatCurrency(acc.value)}</td>
                    <td class="text-right">
                        ${isCrypto && acc.identifier ? `<button class="edit-btn" data-crypto-refresh-id="${escHtml(acc.id)}" data-csp-click-action="refreshCryptoAccount" data-csp-click-value="${escHtml(acc.id)}">⟳ Refresh</button>` : ''}
                        ${isMetal && acc.metalType && acc.weightOz ? `<button class="edit-btn" data-metal-refresh-id="${escHtml(acc.id)}" data-csp-click-action="refreshMetalAccount" data-csp-click-value="${escHtml(acc.id)}">⟳ Refresh</button>` : ''}
                        <button class="edit-btn" data-csp-click-action="startEditAccount" data-csp-click-value="${escHtml(acc.id)}">Edit</button>
                        <button class="delete-btn" data-csp-click-action="deleteCustomAccount" data-csp-click-value="${escHtml(acc.id)}">Delete</button>
                    </td>
                </tr>
            `;
        }
    });
    tbody.innerHTML = html;
    tbody.querySelectorAll('[data-csp-color]').forEach((el) => {
        el.style.color = el.dataset.cspColor;
    });
}

function renderCDTable() {
    const tbody = document.querySelector('#table-cd-list tbody');
    if (!tbody) return;

    let totalCDPrincipal = 0;
    let totalAnnualFixedYield = 0;
    let totalFixedAssets = 0;

    state.cds.forEach((cd) => {
        if (!cd || cd.principal === undefined) return;
        totalCDPrincipal += cd.principal || 0;
        totalAnnualFixedYield += (cd.principal || 0) * ((cd.rate || 0) / 100);
    });
    totalFixedAssets += totalCDPrincipal;

    state.customAccounts.forEach((acc) => {
        if ((acc.type === 'Savings' || acc.type === 'Cash') && acc.apy > 0) {
            totalAnnualFixedYield += (acc.value || 0) * ((acc.apy || 0) / 100);
            totalFixedAssets += acc.value || 0;
        }
    });

    const weightedApy =
        totalFixedAssets > 0
            ? (totalAnnualFixedYield / totalFixedAssets) * 100
            : 0;
    document.getElementById('cd-total-principal').textContent =
        formatCurrency(totalCDPrincipal);
    document.getElementById('cd-total-interest').textContent =
        `${formatCurrency(totalAnnualFixedYield)} (Annual)`;
    document.getElementById('cd-weighted-apy').textContent =
        `${weightedApy.toFixed(2)}%`;

    if (state.cds.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted">No CDs logged. Enter your CD details in the form.</td></tr>`;
        return;
    }

    let html = '';
    state.cds.forEach((cd) => {
        if (!cd || cd.principal === undefined) return;
        const isEditing = editingCDs.includes(cd.id);

        if (isEditing) {
            html += `
                <tr>
                    <td><input type="text" class="inline-edit-input" id="edit-cd-bank-${escHtml(cd.id)}" value="${escHtml(cd.bank)}"></td>
                    <td class="text-right">
                        <input type="number" class="inline-edit-input text-right csp-width-100" id="edit-cd-principal-${escHtml(cd.id)}" step="0.01" value="${Number(cd.principal).toFixed(2)}">
                    </td>
                    <td class="text-right">
                        <input type="number" class="inline-edit-input text-right csp-width-70" id="edit-cd-rate-${escHtml(cd.id)}" step="0.01" value="${Number(cd.rate).toFixed(2)}">
                    </td>
                    <td><input type="date" class="inline-edit-input" id="edit-cd-start-${escHtml(cd.id)}" value="${escHtml(cd.startDate || '')}"></td>
                    <td><input type="date" class="inline-edit-input" id="edit-cd-maturity-${escHtml(cd.id)}" value="${escHtml(cd.maturity)}"></td>
                    <td class="text-right">—</td>
                    <td class="text-right">—</td>
                    <td class="text-right">
                        <button class="save-btn" data-csp-click-action="saveEditCD" data-csp-click-value="${escHtml(cd.id)}">Save</button>
                        <button class="cancel-btn" data-csp-click-action="cancelEditCD" data-csp-click-value="${escHtml(cd.id)}">Cancel</button>
                    </td>
                </tr>
            `;
        } else {
            const interest = (cd.principal || 0) * ((cd.rate || 0) / 100);
            const isMatured = new Date(cd.maturity) < new Date();

            html += `
                <tr>
                    <td class="font-bold">${escHtml(cd.bank)}</td>
                    <td class="text-right font-bold">${formatCurrency(cd.principal)}</td>
                    <td class="text-right text-amber font-bold">${Number(cd.rate).toFixed(2)}%</td>
                    <td>${escHtml(cd.startDate || '—')}</td>
                    <td>${escHtml(cd.maturity)}</td>
                    <td class="text-right text-emerald">${formatCurrency(interest)} (Annual)</td>
                    <td class="text-right">
                        <span class="csp-dynamic-color" data-csp-color="${isMatured ? 'var(--color-danger)' : 'var(--color-success)'}">
                            ${isMatured ? 'Matured' : 'Active'}
                        </span>
                    </td>
                    <td class="text-right">
                        <button class="edit-btn" data-csp-click-action="startEditCD" data-csp-click-value="${escHtml(cd.id)}">Edit</button>
                        <button class="delete-btn" data-csp-click-action="deleteCD" data-csp-click-value="${escHtml(cd.id)}">Delete</button>
                    </td>
                </tr>
            `;
        }
    });
    tbody.innerHTML = html;
    tbody.querySelectorAll('[data-csp-color]').forEach((el) => {
        el.style.color = el.dataset.cspColor;
    });
}

function renderUnifiedHoldingsTable() {
    const tbody = document.querySelector('#table-unified-holdings tbody');
    if (!tbody) return;

    const total = state.customAccounts.length + state.cds.length;
    if (total === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted">No accounts or CDs added yet.</td></tr>`;
        return;
    }

    let html = '';

    state.customAccounts.forEach((acc) => {
        if (!acc || acc.value === undefined) return;
        const isEditing = editingAccounts.includes(acc.id);
        const isCrypto = acc.type === 'Crypto';
        const isMetal = acc.type === 'Metal';
        const hasYield =
            acc.type === 'Savings' || acc.type === 'Cash' || isCrypto;
        const metalLabel =
            isMetal && acc.metalType
                ? `${acc.metalType === 'gold' ? '🥇 Gold' : '🥈 Silver'}${acc.weightOz != null ? ` · ${acc.weightOz}oz` : ''}`
                : '';
        if (isEditing) {
            html += `<tr>
                <td><input type="text" class="inline-edit-input" id="edit-acc-name-${escHtml(acc.id)}" value="${escHtml(acc.name)}"></td>
                <td><span class="text-muted">${escHtml(acc.type)}</span></td>
                <td class="text-right"><input type="number" class="inline-edit-input text-right csp-width-110" id="edit-acc-val-${escHtml(acc.id)}" step="0.01" value="${Number(acc.value).toFixed(2)}">
                    ${isCrypto ? `<br><input type="text" class="inline-edit-input csp-width-110 csp-text-11" id="edit-acc-identifier-${escHtml(acc.id)}" placeholder="ETH, 0x…, you.eth" value="${escHtml(acc.identifier || '')}">` : ''}
                    ${isMetal ? `<br><select class="inline-edit-input csp-width-90 csp-text-11" id="edit-acc-metaltype-${escHtml(acc.id)}"><option value="gold" ${acc.metalType === 'gold' ? 'selected' : ''}>Gold</option><option value="silver" ${acc.metalType === 'silver' ? 'selected' : ''}>Silver</option></select>` : ''}
                </td>
                <td class="text-right"><input type="number" class="inline-edit-input text-right csp-width-70"  id="edit-acc-apy-${escHtml(acc.id)}" step="0.01" value="${Number(acc.apy || 0).toFixed(2)}" ${hasYield ? '' : 'disabled'}>
                    ${isCrypto ? `<br><input type="number" class="inline-edit-input text-right csp-width-70 csp-text-11" id="edit-acc-quantity-${escHtml(acc.id)}" placeholder="Qty" step="any" value="${acc.quantity != null ? escHtml(acc.quantity) : ''}">` : ''}
                    ${isMetal ? `<br><input type="number" class="inline-edit-input text-right csp-width-70 csp-text-11" id="edit-acc-weightoz-${escHtml(acc.id)}" placeholder="oz" step="any" min="0" value="${acc.weightOz != null ? escHtml(acc.weightOz) : ''}">` : ''}
                </td>
                <td>—</td>
                <td class="text-right">
                    <button class="save-btn" data-csp-click-action="saveEditAccount" data-csp-click-value="${escHtml(acc.id)}">Save</button>
                    <button class="cancel-btn" data-csp-click-action="cancelEditAccount" data-csp-click-value="${escHtml(acc.id)}">Cancel</button>
                </td>
            </tr>`;
        } else {
            html += `<tr>
                <td class="font-bold">${escHtml(acc.name)}${isCrypto && acc.identifier ? `<br><span class="text-muted csp-text-11">${escHtml(acc.identifier)}${acc.quantity != null ? ` × ${escHtml(acc.quantity)}` : ''}</span>` : ''}${isCrypto && cryptoBreakdownLabel(acc) ? `<br><span class="text-muted csp-text-10">${escHtml(cryptoBreakdownLabel(acc))}</span>` : ''}${metalLabel ? `<br><span class="text-muted csp-text-11">${escHtml(metalLabel)}</span>` : ''}</td>
                <td>${accountTypeBadge(acc)}</td>
                <td class="text-right font-bold text-emerald">${formatCurrency(acc.value)}</td>
                <td class="text-right text-amber">${hasYield && (!isCrypto || acc.apy) ? `${Number(acc.apy).toFixed(2)}%` : '—'}</td>
                <td class="text-muted">${isCrypto && acc.identifier ? `<span title="${escHtml(acc.identifier)}">${escHtml(acc.identifier.length > 16 ? acc.identifier.slice(0, 8) + '…' + acc.identifier.slice(-6) : acc.identifier)}</span>` : metalLabel ? escHtml(metalLabel) : '—'}</td>
                <td class="text-right">
                    ${isCrypto && acc.identifier ? `<button class="edit-btn" data-crypto-refresh-id="${escHtml(acc.id)}" aria-label="Refresh crypto balance" data-csp-click-action="refreshCryptoAccount" data-csp-click-value="${escHtml(acc.id)}">⟳</button>` : ''}
                    ${isMetal && acc.metalType && acc.weightOz ? `<button class="edit-btn" data-metal-refresh-id="${escHtml(acc.id)}" aria-label="Refresh metal value" data-csp-click-action="refreshMetalAccount" data-csp-click-value="${escHtml(acc.id)}">⟳</button>` : ''}
                    <button class="edit-btn" data-csp-click-action="startEditAccount" data-csp-click-value="${escHtml(acc.id)}">Edit</button>
                    <button class="delete-btn" data-csp-click-action="deleteCustomAccount" data-csp-click-value="${escHtml(acc.id)}">Delete</button>
                </td>
            </tr>`;
        }
    });

    state.cds.forEach((cd) => {
        if (!cd || cd.principal === undefined) return;
        const isEditing = editingCDs.includes(cd.id);
        const isMatured = new Date(cd.maturity) < new Date();
        const interest = (cd.principal || 0) * ((cd.rate || 0) / 100);
        if (isEditing) {
            html += `<tr>
                <td><input type="text" class="inline-edit-input" id="edit-cd-bank-${escHtml(cd.id)}" value="${escHtml(cd.bank)}"></td>
                <td><span class="badge-type badge-cd">CD</span></td>
                <td class="text-right"><input type="number" class="inline-edit-input text-right csp-width-110" id="edit-cd-principal-${escHtml(cd.id)}" step="0.01" value="${Number(cd.principal).toFixed(2)}"></td>
                <td class="text-right"><input type="number" class="inline-edit-input text-right csp-width-70"  id="edit-cd-rate-${escHtml(cd.id)}" step="0.01" value="${Number(cd.rate).toFixed(2)}"></td>
                <td><input type="date" class="inline-edit-input" id="edit-cd-maturity-${escHtml(cd.id)}" value="${escHtml(cd.maturity)}"><input type="date" class="inline-edit-input csp-display-none" id="edit-cd-start-${escHtml(cd.id)}" value="${escHtml(cd.startDate || '')}" ></td>
                <td class="text-right">
                    <button class="save-btn" data-csp-click-action="saveEditCD" data-csp-click-value="${escHtml(cd.id)}">Save</button>
                    <button class="cancel-btn" data-csp-click-action="cancelEditCD" data-csp-click-value="${escHtml(cd.id)}">Cancel</button>
                </td>
            </tr>`;
        } else {
            html += `<tr>
                <td class="font-bold">${escHtml(cd.bank)} <span class="text-muted csp-text-10">+${formatCurrency(interest)}/yr</span></td>
                <td><span class="badge-type badge-cd">CD</span></td>
                <td class="text-right font-bold">${formatCurrency(cd.principal)}</td>
                <td class="text-right text-amber">${Number(cd.rate).toFixed(2)}%</td>
                <td class="csp-dynamic-color" data-csp-color="${isMatured ? 'var(--color-danger)' : 'rgba(255,255,255,0.6)'}">${escHtml(cd.maturity)}${isMatured ? ' ⚠' : ''}</td>
                <td class="text-right">
                    <button class="edit-btn" data-csp-click-action="startEditCD" data-csp-click-value="${escHtml(cd.id)}">Edit</button>
                    <button class="delete-btn" data-csp-click-action="deleteCD" data-csp-click-value="${escHtml(cd.id)}">Delete</button>
                </td>
            </tr>`;
        }
    });

    tbody.innerHTML = html;
    tbody.querySelectorAll('[data-csp-color]').forEach((el) => {
        el.style.color = el.dataset.cspColor;
    });
}

export {
    renderImportedFilesTable,
    renderCustomAccountsTable,
    renderCDTable,
    renderUnifiedHoldingsTable,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    renderImportedFilesTable,
    renderCustomAccountsTable,
    renderCDTable,
    renderUnifiedHoldingsTable,
});
