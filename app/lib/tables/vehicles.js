/* ==========================================================================
   tables/vehicles.js — Vehicle table and stats renderers
   ========================================================================== */

function renderVehiclesTable() {
    const tbody = document.querySelector('#table-vehicles tbody');
    if (!tbody) return;
    const list = state.vehicles || [];

    if (list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted">No vehicles added yet. Use the form to add your first vehicle.</td></tr>`;
        renderVehicleStats();
        return;
    }

    let html = '';
    list.forEach((v) => {
        const equity = (v.currentValue || 0) - (v.loanBalance || 0);
        const dep = (v.purchasePrice || 0) - (v.currentValue || 0);
        const depStyle =
            dep <= 0
                ? 'color:var(--color-success)'
                : 'color:var(--color-danger)';
        const depStr =
            dep <= 0
                ? `+${formatCurrency(Math.abs(dep))}`
                : `-${formatCurrency(dep)}`;
        const equityStyle =
            equity >= 0
                ? 'color:var(--color-success)'
                : 'color:var(--color-danger)';
        const displayName = escHtml(
            `${v.year} ${v.make} ${v.model}${v.trim ? ' ' + v.trim : ''}`,
        );
        const canEstimate = v.purchasePrice > 0 || v.vin;

        if (editingVehicles.includes(v.id)) {
            html += `
            <tr class="position-row">
                <td><input class="inline-edit-input csp-width-70" id="veh-edit-year-${escHtml(v.id)}" type="number" value="${escHtml(v.year)}" ></td>
                <td><input class="inline-edit-input" id="veh-edit-make-${escHtml(v.id)}" value="${escHtml(v.make || '')}"></td>
                <td>
                    <input class="inline-edit-input" id="veh-edit-model-${escHtml(v.id)}" value="${escHtml(v.model || '')}">
                    <input class="inline-edit-input csp-vin-input" id="veh-edit-vin-${escHtml(v.id)}" maxlength="17" placeholder="VIN (optional)"  value="${escHtml(v.vin || '')}">
                </td>
                <td><input class="inline-edit-input" id="veh-edit-mileage-${escHtml(v.id)}" type="number" value="${escHtml(v.mileage || 0)}"></td>
                <td>
                    <select class="inline-edit-input" id="veh-edit-condition-${escHtml(v.id)}">
                        ${['Excellent', 'Good', 'Fair', 'Poor'].map((c) => `<option${c === v.condition ? ' selected' : ''}>${c}</option>`).join('')}
                    </select>
                </td>
                <td class="text-right"><input class="inline-edit-input text-right" id="veh-edit-value-${escHtml(v.id)}" type="number" value="${escHtml(v.currentValue || 0)}" step="500"></td>
                <td class="text-right"><input class="inline-edit-input text-right" id="veh-edit-loan-${escHtml(v.id)}" type="number" value="${escHtml(v.loanBalance || 0)}" step="500"></td>
                <td class="text-right"><input class="inline-edit-input text-right" id="veh-edit-purchase-${escHtml(v.id)}" type="number" value="${escHtml(v.purchasePrice || 0)}" step="500"></td>
                <td class="text-right">
                    <button class="action-btn save-btn" data-csp-click-action="saveEditVehicle" data-csp-click-value="${escHtml(v.id)}">Save</button>
                    <button class="action-btn cancel-btn" data-csp-click-action="cancelEditVehicle" data-csp-click-value="${escHtml(v.id)}">Cancel</button>
                </td>
            </tr>`;
        } else {
            const lastRefreshed = v.valueLastRefreshed
                ? new Date(v.valueLastRefreshed).toLocaleDateString()
                : null;
            const estimateLabel = lastRefreshed
                ? `Est. (${lastRefreshed})`
                : 'Estimate';
            html += `
            <tr class="position-row">
                <td class="font-bold">${displayName}</td>
                <td><span class="tag-badge">${escHtml(v.condition)}</span></td>
                <td class="text-right text-muted">${escHtml((v.mileage || 0).toLocaleString())} mi</td>
                <td class="text-right font-bold">${formatCurrency(v.currentValue || 0)}</td>
                <td class="text-right csp-dynamic-color" data-csp-color="${escHtml(equityStyle.replace(/^color:\s*/, ''))}">${formatCurrency(equity)}</td>
                <td class="text-right text-muted">${(v.loanBalance || 0) > 0 ? formatCurrency(v.loanBalance) : 'Paid Off'}</td>
                <td class="text-right text-muted">${(v.purchasePrice || 0) > 0 ? formatCurrency(v.purchasePrice) : '—'}</td>
                <td class="text-right csp-dynamic-color" data-csp-color="${escHtml(depStyle.replace(/^color:\s*/, ''))}">${(v.purchasePrice || 0) > 0 ? depStr : '—'}</td>
                <td class="text-right">
                    ${canEstimate ? `<button class="action-btn" id="veh-est-btn-${escHtml(v.id)}" data-vehicle-action="fetch-estimate" data-vehicle-id="${escHtml(v.id)}">${escHtml(estimateLabel)}</button>` : ''}
                    <button class="action-btn edit-btn" data-csp-click-action="startEditVehicle" data-csp-click-value="${escHtml(v.id)}">Edit</button>
                    <button class="action-btn delete-btn" data-csp-click-action="deleteVehicle" data-csp-click-value="${escHtml(v.id)}">Delete</button>
                </td>
            </tr>`;
        }
    });
    tbody.innerHTML = html;
    tbody.querySelectorAll('[data-csp-color]').forEach((el) => {
        el.style.color = el.dataset.cspColor;
    });
    renderVehicleStats();
}

function renderVehicleStats() {
    const list = state.vehicles || [];
    const totalValue = list.reduce((s, v) => s + (v.currentValue || 0), 0);
    const totalLoan = list.reduce((s, v) => s + (v.loanBalance || 0), 0);
    const totalEquity = totalValue - totalLoan;
    const totalDep = list.reduce(
        (s, v) => s + ((v.purchasePrice || 0) - (v.currentValue || 0)),
        0,
    );

    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    set('veh-stat-value', formatCurrency(totalValue));
    set('veh-stat-equity', formatCurrency(totalEquity));
    set('veh-stat-loan', formatCurrency(totalLoan));
    set(
        'veh-stat-dep',
        (totalDep > 0 ? '-' : '+') + formatCurrency(Math.abs(totalDep)),
    );
    const depEl = document.getElementById('veh-stat-dep');
    if (depEl)
        depEl.style.color =
            totalDep > 0 ? 'var(--color-danger)' : 'var(--color-success)';
}

function getEstimateOverlay() {
    let el = document.getElementById('veh-est-overlay');
    if (!el) {
        el = document.createElement('div');
        el.id = 'veh-est-overlay';
        el.className = 'veh-estimate-tooltip';
        el.style.display = 'none';
        document.body.appendChild(el);
    }
    return el;
}

function positionEstimateOverlay(btn) {
    const overlay = getEstimateOverlay();
    const rect = btn.getBoundingClientRect();
    const vh = window.innerHeight;
    const overlayW = 340;
    let left = rect.right - overlayW;
    if (left < 8) left = 8;

    const spaceBelow = vh - rect.bottom - 4;
    const spaceAbove = rect.top - 4;
    const maxH = Math.min(420, Math.max(spaceBelow, spaceAbove) - 8);
    overlay.style.maxHeight = `${maxH}px`;
    overlay.style.overflowY = 'auto';
    overlay.style.left = `${left}px`;

    if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
        overlay.style.top = `${rect.bottom + 4}px`;
        overlay.style.bottom = '';
    } else {
        overlay.style.top = `${rect.top - Math.min(maxH, 400) - 4}px`;
        overlay.style.bottom = '';
    }
}

function estimateVehicleDepreciationInBrowser(vehicle) {
    const purchasePrice = Number(vehicle.purchasePrice);
    const parsedYear = parseInt(vehicle.year);
    if (!Number.isFinite(purchasePrice) || purchasePrice <= 0 || !parsedYear)
        return null;
    const age = Math.max(0, new Date().getFullYear() - parsedYear);
    let retention = 1;
    for (let y = 0; y < age; y++) {
        if (y === 0) retention *= 0.8;
        else if (y === 1) retention *= 0.85;
        else if (y < 5) retention *= 0.88;
        else if (y < 10) retention *= 0.92;
        else retention *= 0.95;
    }
    const expectedMiles = age * 12000;
    const excessMiles = (Number(vehicle.mileage) || 0) - expectedMiles;
    const mileageAdj = Math.max(
        -0.15,
        Math.min(0.15, (-excessMiles / 10000) * 0.01),
    );
    const conditionAdj =
        vehicle.condition === 'Excellent'
            ? 0.05
            : vehicle.condition === 'Fair'
              ? -0.05
              : vehicle.condition === 'Poor'
                ? -0.15
                : 0;
    const value = Math.round(
        purchasePrice * retention * (1 + mileageAdj + conditionAdj),
    );
    return {
        estimated: true,
        value,
        low: Math.round(value * 0.88),
        high: Math.round(value * 1.12),
        retentionPct: Math.round(retention * 100),
        age,
        source: 'depreciation-model',
        citation: 'Edmunds / iSeeCars average depreciation schedule',
        note: `Standard depreciation for a ${age}-year-old vehicle from ${purchasePrice.toLocaleString()} purchase price. Adjusted for mileage.`,
    };
}

window.fetchVehicleEstimate = async function (id) {
    const btn = document.getElementById(`veh-est-btn-${id}`);
    if (!btn) return;
    const overlay = getEstimateOverlay();

    btn.disabled = true;
    btn.textContent = 'Loading…';
    overlay.style.display = 'none';

    try {
        const vehicle = state.vehicles.find((v) => v.id === id);
        if (!vehicle) throw new Error('Vehicle not found.');
        let data;
        if (await isBrowserOnlyModeAsync()) {
            const depreciation = estimateVehicleDepreciationInBrowser(vehicle);
            if (!depreciation && !vehicle.vin) {
                throw new Error(
                    'Vehicle needs a purchase price or VIN to estimate value.',
                );
            }
            data = {
                depreciation,
                market: null,
                suggestedValue:
                    depreciation?.value || vehicle.currentValue || 0,
                range: depreciation
                    ? { low: depreciation.low, high: depreciation.high }
                    : null,
                vinInfo: null,
            };
        } else {
            const result = await fetchJson(
                `/api/vehicles/${encodeURIComponent(id)}/estimate`,
            );
            if (!result.ok)
                throw new Error(result.data.error || 'Estimate failed');
            data = result.data;
        }

        const rows = [];

        if (data.depreciation) {
            const d = data.depreciation;
            rows.push(`
                <div class="veh-est-row">
                    <div class="veh-est-label">
                        📉 Depreciation model
                        <span class="veh-est-badge">free</span>
                    </div>
                    <div class="veh-est-value">${formatCurrency(d.value)}</div>
                    <div class="veh-est-range">range ${formatCurrency(d.low)} – ${formatCurrency(d.high)}</div>
                    <div class="veh-est-note">${escHtml(d.note)}</div>
                    <div class="veh-est-cite">Source: ${escHtml(d.citation)}</div>
                    <button class="action-btn save-btn veh-est-accept" data-vehicle-action="accept-estimate" data-vehicle-id="${escHtml(id)}" data-vehicle-value="${escHtml(d.value)}" data-vehicle-source="depreciation-model">Accept ${formatCurrency(d.value)}</button>
                </div>`);
        }

        if (data.market) {
            const m = data.market;
            if (m.estimated) {
                rows.push(`
                <div class="veh-est-row">
                    <div class="veh-est-label">
                        🔍 Market data (${escHtml(m.source)})
                        <span class="veh-est-badge">live</span>
                    </div>
                    <div class="veh-est-value">${formatCurrency(m.value)}</div>
                    ${m.low != null ? `<div class="veh-est-range">range ${formatCurrency(m.low)} – ${formatCurrency(m.high)}</div>` : ''}
                    <div class="veh-est-note">${escHtml(m.note)}</div>
                    <div class="veh-est-cite">Source: ${escHtml(m.citation)}</div>
                    <button class="action-btn save-btn veh-est-accept" data-vehicle-action="accept-estimate" data-vehicle-id="${escHtml(id)}" data-vehicle-value="${escHtml(m.value)}" data-vehicle-source="${escHtml(m.source)}">Accept ${formatCurrency(m.value)}</button>
                </div>`);
            } else if (m.error) {
                rows.push(
                    `<div class="veh-est-row veh-est-error">Market lookup unavailable: ${escHtml(m.error)}</div>`,
                );
            }
        }

        if (data.suggestedValue && data.range) {
            rows.push(`
                <div class="veh-est-suggested">
                    Suggested: <strong>${formatCurrency(data.suggestedValue)}</strong>
                    &nbsp;(range ${formatCurrency(data.range.low)} – ${formatCurrency(data.range.high)})
                    <button class="action-btn save-btn veh-est-accept csp-ml-8" data-vehicle-action="accept-estimate" data-vehicle-id="${escHtml(id)}" data-vehicle-value="${escHtml(data.suggestedValue)}" data-vehicle-source="estimate">Accept</button>
                </div>`);
        }

        overlay.innerHTML = `<div class="veh-est-header">Value Estimates</div>${rows.join('')}<button class="action-btn cancel-btn veh-est-close" data-vehicle-action="close-estimate" data-vehicle-id="${escHtml(id)}">Close</button>`;
        positionEstimateOverlay(btn);
        overlay.style.display = 'block';
        btn.textContent = 'Est. shown ▲';
        btn.disabled = false;
    } catch (err) {
        btn.textContent = 'Estimate';
        btn.disabled = false;
        overlay.innerHTML = `<div class="veh-est-error">${escHtml(err.message)}</div><button class="action-btn cancel-btn veh-est-close" data-vehicle-action="close-estimate" data-vehicle-id="${escHtml(id)}">Close</button>`;
        positionEstimateOverlay(btn);
        overlay.style.display = 'block';
    }
};

window.acceptVehicleEstimate = async function (id, value, source) {
    try {
        const idx = state.vehicles.findIndex((v) => v.id === id);
        if (idx === -1) throw new Error('Vehicle not found.');
        if (await isBrowserOnlyModeAsync()) {
            state.vehicles[idx] = {
                ...state.vehicles[idx],
                currentValue: Number(value),
                valueLastRefreshed: new Date().toISOString(),
                valueSource: source || 'estimate',
            };
            await saveState();
            refreshAllUI();
            return;
        }
        const result = await fetchJson(
            `/api/vehicles/${encodeURIComponent(id)}/accept-estimate`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ value, source }),
            },
        );
        if (!result.ok) {
            alert(result.data.error || 'Failed to update value');
            return;
        }
        state.vehicles[idx] = { ...state.vehicles[idx], ...result.data };
        refreshAllUI();
    } catch (err) {
        alert(err.message);
    }
};

window.closeVehicleEstimate = function (id) {
    const overlay = document.getElementById('veh-est-overlay');
    const btn = document.getElementById(`veh-est-btn-${id}`);
    if (overlay) overlay.style.display = 'none';
    if (btn) btn.textContent = 'Estimate';
};

document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-vehicle-action]');
    if (!btn) return;
    const action = btn.dataset.vehicleAction;
    if (action === 'fetch-estimate') {
        fetchVehicleEstimate(btn.dataset.vehicleId);
    } else if (action === 'accept-estimate') {
        acceptVehicleEstimate(
            btn.dataset.vehicleId,
            Number(btn.dataset.vehicleValue),
            btn.dataset.vehicleSource,
        );
    } else if (action === 'close-estimate') {
        closeVehicleEstimate(btn.dataset.vehicleId);
    }
});

export { renderVehiclesTable };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, { renderVehiclesTable });
