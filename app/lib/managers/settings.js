/* global state:writable, saveState, refreshAllUI, sanitizeState, FireQuickStartFacts,
   loadEbaySettingsPanel, renderEtsyStatus, loadPlaidSettingsPanel, loadGDriveBackupPanel */
/* Settings tab: notification settings, data export/import, projection
   defaults and the danger zone. Split out of app.js, which it loads before. */

/* ==========================================================================
   Settings Page Functions
   ========================================================================== */

// Notification Settings
function saveNotificationSettings() {
    const settings = {
        enabled:
            document.getElementById('setting-notifications-enabled')?.checked ||
            false,
        cdAlerts:
            document.getElementById('setting-cd-alerts')?.checked || false,
        fireMilestones:
            document.getElementById('setting-fire-milestones')?.checked ||
            false,
        rebalanceAlerts:
            document.getElementById('setting-rebalance-alerts')?.checked ||
            false,
        taxHarvestAlerts:
            document.getElementById('setting-tax-harvest-alerts')?.checked ||
            false,
        priceMoveAlerts:
            document.getElementById('setting-price-move-alerts')?.checked ||
            false,
        priceMoveThreshold: Math.max(
            0.5,
            parseFloat(
                document.getElementById('setting-price-move-threshold')?.value,
            ) || 5,
        ),
    };
    state.notificationSettings = settings;
    saveState();
    // Also update the dashboard notification card if it exists
    updateNotificationStatusDisplay();
}

function loadNotificationSettings() {
    const settings = state.notificationSettings || {
        enabled: false,
        cdAlerts: true,
        fireMilestones: true,
        rebalanceAlerts: false,
        taxHarvestAlerts: false,
    };
    document.getElementById('setting-notifications-enabled').checked =
        settings.enabled;
    document.getElementById('setting-cd-alerts').checked = settings.cdAlerts;
    document.getElementById('setting-fire-milestones').checked =
        settings.fireMilestones;
    document.getElementById('setting-rebalance-alerts').checked =
        settings.rebalanceAlerts;
    document.getElementById('setting-tax-harvest-alerts').checked =
        settings.taxHarvestAlerts;
    const moveToggle = document.getElementById('setting-price-move-alerts');
    if (moveToggle) moveToggle.checked = settings.priceMoveAlerts !== false;
    const moveThreshold = document.getElementById(
        'setting-price-move-threshold',
    );
    if (moveThreshold) moveThreshold.value = settings.priceMoveThreshold || 5;
    updateNotificationStatusDisplay();
}

function updateNotificationStatusDisplay() {
    const statusEl = document.getElementById('notification-permission-status');
    if (!statusEl) return;
    if (!('Notification' in window)) {
        statusEl.textContent = '🚫 Notifications not supported in this browser';
        statusEl.style.color = 'var(--text-muted)';
        return;
    }
    const perm = Notification.permission;
    if (perm === 'granted') {
        statusEl.textContent = '✅ Notifications enabled';
        statusEl.style.color = 'var(--color-success)';
    } else if (perm === 'denied') {
        statusEl.textContent =
            '❌ Notifications blocked — enable in browser settings';
        statusEl.style.color = 'var(--color-danger)';
    } else {
        statusEl.textContent = '⏳ Notifications not requested yet';
        statusEl.style.color = 'var(--text-muted)';
    }
}

// Data Export/Import
function exportFullState() {
    const dataStr =
        'data:text/json;charset=utf-8,' +
        encodeURIComponent(JSON.stringify(state, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
        'download',
        `fire_tracker_backup_${new Date().toISOString().slice(0, 10)}.json`,
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    try {
        localStorage.setItem('fire_json_export_at', new Date().toISOString());
    } catch {
        /* storage unavailable: the backup step just stays open */
    }
    window.refreshQuickStart?.({ cached: true });
}

function exportCSV() {
    // Export holdings as CSV. Text fields are always quoted, so a comma, quote
    // or line break in a name stays inside its column.
    const q = (text) => `"${String(text ?? '').replace(/"/g, '""')}"`;
    let csv = 'Type,Name,Value,Cost Basis,P&L,Account\n';
    state.customAccounts.forEach((acc) => {
        csv += `${q(acc.type)},${q(acc.name || '')},${acc.value},${acc.costBasis || 0},${acc.value - (acc.costBasis || 0)},${q(acc.account || '')}\n`;
    });
    state.importedPositions.forEach((pos) => {
        csv += `Position,${q(pos.symbol)},${pos.value},${pos.costBasis || 0},${pos.pnlDollar || 0},${q(pos.account || '')}\n`;
    });
    state.cds.forEach((cd) => {
        csv += `CD,${q(cd.bank)},${cd.principal},${cd.principal},0,${q(cd.bank)}\n`;
    });
    state.realEstate.forEach((re) => {
        const equity = Math.max(
            0,
            (re.marketValue || 0) - (re.mortgageBalance || 0),
        );
        csv += `Real Estate,${q(re.address || re.type)},${re.marketValue},${re.purchasePrice || 0},${equity - (re.purchasePrice || 0)},${q(re.type)}\n`;
    });
    state.vehicles.forEach((v) => {
        const equity = Math.max(
            0,
            (v.currentValue || 0) - (v.loanBalance || 0),
        );
        csv += `Vehicle,${q(`${v.year} ${v.make} ${v.model}`)},${v.currentValue},${v.purchasePrice || 0},${equity - (v.purchasePrice || 0)},${q(v.type || '')}\n`;
    });

    const dataStr = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
        'download',
        `fire_tracker_holdings_${new Date().toISOString().slice(0, 10)}.csv`,
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
}

function importFullState(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const importedState = JSON.parse(e.target.result);
            if (importedState && typeof importedState === 'object') {
                state = sanitizeState(importedState);
                // A restore keeps the backup's own lastSavedAt: the data was
                // last edited then, not now.
                await saveState({ preserveSavedAt: true });
                refreshAllUI();
                alert('Full state imported successfully!');
            } else {
                alert('Invalid backup structure.');
            }
        } catch (err) {
            alert('Failed to parse JSON file: ' + err.message);
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

function importCSV(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const text = e.target.result;
            const rows = parseCSVText(text.trim(), {
                quoteAtFieldStartOnly: true,
            });
            if (rows.length < 2) {
                alert('CSV file appears empty or invalid.');
                return;
            }
            // Simple CSV import - assumes headers: Type,Name,Value,Cost Basis,P&L,Account
            let imported = 0;
            for (let i = 1; i < rows.length; i++) {
                const [type, name, value, costBasis] = rows[i];
                if (!type || !name) continue;
                const val = parseFloat(value) || 0;
                const cost = parseFloat(costBasis) || 0;
                if (type === 'Cash' || type === 'Savings') {
                    state.customAccounts.push({
                        type,
                        name,
                        value: val,
                        costBasis: cost,
                        apy: 0,
                    });
                    imported++;
                } else if (
                    type === 'Brokerage' ||
                    type === 'HSA' ||
                    type === 'Crypto'
                ) {
                    state.customAccounts.push({
                        type,
                        name,
                        value: val,
                        costBasis: cost,
                        apy: 0,
                    });
                    imported++;
                } else if (type === 'CD') {
                    state.cds.push({
                        bank: name,
                        principal: val,
                        rate: 0,
                        maturity: '',
                        startDate: '',
                    });
                    imported++;
                }
            }
            await saveState();
            refreshAllUI();
            alert(`Imported ${imported} records from CSV.`);
        } catch (err) {
            alert('Failed to import CSV: ' + err.message);
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

// Projection Defaults
// The Settings card calls the inflation rate `inflation`.
function defaultProjectionDefaults() {
    const { inflationRate, ...rest } = FireQuickStartFacts.DEFAULT_PROJECTION;
    return { ...rest, inflation: inflationRate };
}

function saveProjectionDefaults() {
    const base = defaultProjectionDefaults();
    // Only a blank or unreadable field falls back: 0 is a real entry.
    const read = (id, fallback, parse = parseFloat) => {
        const value = parse(document.getElementById(id)?.value, 10);
        return Number.isNaN(value) ? fallback : value;
    };
    const defaults = {
        currentAge: read('default-current-age', base.currentAge, parseInt),
        retireAge: read('default-retire-age', base.retireAge, parseInt),
        annualSavings: read('default-annual-savings', base.annualSavings),
        expectedReturn: read('default-expected-return', base.expectedReturn),
        inflation: read('default-inflation', base.inflation),
        swr: read('default-swr', base.swr),
        spanYears: read('default-span-years', base.spanYears, parseInt),
    };
    state.projectionDefaults = defaults;
    saveState();
}

function loadProjectionDefaults() {
    const defaults = state.projectionDefaults || defaultProjectionDefaults();
    document.getElementById('default-current-age').value = defaults.currentAge;
    document.getElementById('default-retire-age').value = defaults.retireAge;
    document.getElementById('default-annual-savings').value =
        defaults.annualSavings;
    document.getElementById('default-expected-return').value =
        defaults.expectedReturn;
    document.getElementById('default-inflation').value = defaults.inflation;
    document.getElementById('default-swr').value = defaults.swr;
    document.getElementById('default-span-years').value = defaults.spanYears;
}

// Danger Zone
function resetAllData() {
    if (
        !confirm(
            '⚠️ This will DELETE ALL your financial data permanently. This cannot be undone.\n\nAre you absolutely sure?',
        )
    ) {
        return;
    }
    const confirmText = prompt(
        '⚠️ FINAL WARNING: All accounts, CDs, real estate, vehicles, expenses, side income history, and settings will be wiped.\n\nType DELETE EVERYTHING to confirm:',
    );
    if (confirmText !== 'DELETE EVERYTHING') {
        return;
    }
    // Reset to initial state
    state = {
        importedPositions: [],
        customAccounts: [],
        cds: [],
        realEstate: [],
        vehicles: [],
        expenses: {
            housing: 1500,
            utilities: 250,
            food: 400,
            transport: 300,
            healthcare: 150,
            discretionary: 500,
        },
        insurances: {
            car: { amt: 0, freq: '6month' },
            home: { amt: 0, freq: 'monthly' },
        },
        taxRate: 20,
        taxGrossIncome: 100000,
        taxFilingState: 'NY',
        sideGigLedger: [],
        chaosProfile: null,
        projectionSettings: { ...FireQuickStartFacts.DEFAULT_PROJECTION },
        importedFiles: [],
        notificationSettings: {
            enabled: false,
            cdAlerts: true,
            fireMilestones: true,
            rebalanceAlerts: false,
            taxHarvestAlerts: false,
        },
        projectionDefaults: defaultProjectionDefaults(),
    };
    saveState();
    refreshAllUI();
    alert('All data has been reset to defaults.');
}

function clearSideGigLedger() {
    if (!confirm('This will clear all side income history. Continue?')) {
        return;
    }
    state.sideGigLedger = [];
    saveState();
    refreshAllUI();
    alert('Side income history cleared.');
}

// Also load settings when the settings tab is shown
window.loadSettingsTab = function () {
    loadNotificationSettings();
    loadProjectionDefaults();
    if (typeof loadEbaySettingsPanel === 'function') loadEbaySettingsPanel();
    if (typeof renderEtsyStatus === 'function') renderEtsyStatus();
    if (typeof loadPlaidSettingsPanel === 'function') loadPlaidSettingsPanel();
    if (typeof loadGDriveBackupPanel === 'function') loadGDriveBackupPanel();
};

export {
    saveNotificationSettings,
    exportFullState,
    exportCSV,
    importFullState,
    importCSV,
    saveProjectionDefaults,
    resetAllData,
    clearSideGigLedger,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    saveNotificationSettings,
    exportFullState,
    exportCSV,
    importFullState,
    importCSV,
    saveProjectionDefaults,
    resetAllData,
    clearSideGigLedger,
});
