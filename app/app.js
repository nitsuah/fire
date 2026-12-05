/* ==========================================================================
   FIRE Calculator & Tracker - Application Controller
   ========================================================================== */

// Global State
var state = {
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
    spendingTransactions: [],
    merchantCategoryOverrides: {},
    chaosProfile: null,
    // quick-start-facts.js (loaded first) holds the one set of projection defaults.
    projectionSettings: { ...FireQuickStartFacts.DEFAULT_PROJECTION },
    importedFiles: [],
};

// Editing track states
var editingAccounts = [];
var editingCDs = [];
var editingRealEstate = [];
var editingVehicles = [];

// Chart.js instance trackers
var assetAllocationChart = null;
var projectionsChart = null;
var dashboardProjectionsChart = null;

// Collapsible state per account name
var collapsedAccounts = {};

// Asset Allocation drill-down path: [] = top-level overview,
// [categoryKey] = viewing that category's individual items
let allocDrillPath = [];

// Investment table sort state (default: P&L descending within each account group)
var tableSortColumn = 'pnl';
var tableSortDir = 'desc';

// Chart time-window state ('1m'|'1y'|'5y'|'10y'|'15y'|'all')
var dashProjWindow = 'all';
var projWindow = 'all';

// Projection chart line toggle state (which datasets are visible)
var projLineToggles = {
    nw: true,
    fire: true,
    lean: true,
    fat: true,
    coast: false,
    benchmark: false,
    scenarios: false,
};

// Base return rate before scenario offset is applied (null = use projectionSettings)
var scenarioOffset = 0; // +2 = bull, -2 = bear, 0 = base

// Price refresh timers (stocks, gold/silver)
var priceRefreshTimer = null;
var metalsRefreshTimer = null;

// Initialize App on DOM Load
// CSP-safe event delegation for controls that were previously inline onclick/onchange handlers.
// Keeping this as addEventListener-based wiring lets script-src omit 'unsafe-inline'.
const CSP_ACTIONS = new Set([
    'toggleSidebarCollapse',
    'closeNavDrawer',
    'toggleNotifDropdown',
    'requestNotificationPermission',
    'checkNotifications',
    'setDashProjWindow',
    'collapseAllGroups',
    'setTableSort',
    'allocDrillUp',
    'setNwHistoryRange',
    'renderRebalancingTool',
    'renderTaxHarvestTable',
    'toggleEbaySyncSetting',
    'setProjWindow',
    'toggleProjLine',
    'applyScenario',
    'saveProjectionDefaults',
    'saveNotificationSettings',
    'togglePlaidSyncSetting',
    'runPlaidTransactionsSyncNow',
    'openPrivacyModal',
    'openTermsModal',
    'exportFullState',
    'exportCSV',
    'importFullState',
    'importCSV',
    'connectGoogleDrive',
    'runGDriveBackupNow',
    'resetAllData',
    'clearSideGigLedger',
    'collapseAllGroups',
    'toggleAccountGroup',
    'allocDrillInto',
    'clearAllDismissedTips',
    'dismissTip',
    'saveEditVehicle',
    'cancelEditVehicle',
    'saveEditRealEstate',
    'cancelEditRealEstate',
    'saveEditAccount',
    'cancelEditAccount',
    'saveEditCD',
    'cancelEditCD',
    'deleteSpendingTx',
    'updateSpendingTxCategory',
    'dismissNotifAlert',
    'startEditRealEstate',
    'deleteRealEstate',
    'startEditVehicle',
    'deleteVehicle',
    'deleteImportedFile',
    'refreshCryptoAccount',
    'refreshMetalAccount',
    'deleteCustomAccount',
    'startEditAccount',
    'deleteAccount',
    'startEditCD',
    'deleteCD',
    'saveEditVehicle',
    'cancelEditVehicle',
    'saveEditRealEstate',
    'cancelEditRealEstate',
    'saveEditAccount',
    'cancelEditAccount',
    'saveEditCD',
    'cancelEditCD',
    'toggleChaos',
    'rerollChaos',
    'toggleChaosProfile',
    'saveChaosProfile',
    'clearChaosProfile',
    'confirmExampleFigures',
    'editExpenseField',
]);

function initCspEventDelegation() {
    document.addEventListener('click', (event) => {
        const target = event.target.closest('[data-csp-target-click]');
        if (target) {
            document.getElementById(target.dataset.cspTargetClick)?.click();
            return;
        }
        const el = event.target.closest('[data-csp-click-action]');
        if (!el) return;
        const action = el.dataset.cspClickAction;
        if (!CSP_ACTIONS.has(action)) return;
        const fn = window[action];
        if (typeof fn !== 'function') return;
        if (el.dataset.cspClickValue !== undefined)
            fn(el.dataset.cspClickValue, el);
        else fn();
    });

    document.addEventListener('change', (event) => {
        const el = event.target.closest('[data-csp-change-action]');
        if (!el) return;
        const action = el.dataset.cspChangeAction;
        if (!CSP_ACTIONS.has(action)) return;
        const fn = window[action];
        if (typeof fn !== 'function') return;
        if (el.dataset.cspChangeValue !== undefined) {
            const configuredValue = el.dataset.cspChangeValue;
            const firstArg =
                configuredValue === 'event' ? event : configuredValue;
            fn(firstArg, event.target.value, event);
        } else fn(event);
    });
}

// During an upgrade the offline cache can serve pre-split HTML beside the new
// scripts. That page has no tag for a file split out since, so fetch it here.
const SPLIT_SCRIPTS = [
    {
        src: 'lib/projections-controls.js',
        loaded: () => typeof window.toggleMitigation === 'function',
    },
    {
        src: 'lib/tables/diversification-tips.js',
        loaded: () => typeof DIVERSIFICATION_TIPS !== 'undefined',
    },
];

function loadMissingSplitScripts(missing) {
    return Promise.all(
        missing.map(
            ({ src }) =>
                new Promise((resolve) => {
                    const script = document.createElement('script');
                    script.src = src;
                    script.onload = resolve;
                    script.onerror = () => {
                        console.error(
                            `Could not load ${src}; reload when online.`,
                        );
                        resolve();
                    };
                    document.body.appendChild(script);
                }),
        ),
    );
}

document.addEventListener('DOMContentLoaded', async () => {
    const missing = SPLIT_SCRIPTS.filter((entry) => !entry.loaded());
    if (missing.length) await loadMissingSplitScripts(missing);
    await loadStateFromServer();
    // Reconcile persisted mitigation picks against the fully restored household profile.
    pruneInapplicableMitigations();
    initCspEventDelegation();
    initNavigation();
    initCSVImport();
    initAccountsManager();
    initCDManager();
    initUnifiedAssetForm();
    initRealEstateManager();
    initVehiclesManager();
    initExpenseManager();
    initSideGigManager();
    if (typeof initCoinTracker === 'function') initCoinTracker();
    initPlatformCalculators();
    if (typeof initEtsySync === 'function') initEtsySync();
    if (typeof initGDriveBackup === 'function') initGDriveBackup();
    initProjectionsManager();
    initCashFlowToggles();
    initCompactFireBar();
    initCompactBarPlacement();
    initHustleAccelerators();
    initGrowthSizeControls();
    initStaleTabResync();
    initLayoutManager();

    // Initial Render
    refreshAllUI();

    // Kick off background price refresh (every 5 minutes)
    schedulePriceRefresh();
    scheduleMetalsRefresh();
});

/* ==========================================================================
   UI Refresh & Computations
   ========================================================================== */

function refreshAllUI() {
    calculateEbayProfit();

    renderHeaderBannerMetrics();

    renderDashboardTopPositionsTable();
    renderDashboardLiquidPanel();
    renderDashboardOtherAssetsPanel();
    renderAssetAllocationChart();
    renderNetWorthHistoryChart();
    renderDashboardProjectionsChart();

    renderImportedFilesTable();
    renderCustomAccountsTable();
    renderCDTable();
    renderCDLadderChart();
    renderUnifiedHoldingsTable();
    renderRealEstateTable();
    renderVehiclesTable();

    const monthlyBase = getMonthlyExpensesBase();
    document.getElementById('summary-monthly-spend').textContent =
        formatCurrency(monthlyBase);
    document.getElementById('summary-annual-spend').textContent =
        formatCurrency(monthlyBase * 12);

    const annualTaxDrag = monthlyBase * 12 * (state.taxRate / 100);
    document.getElementById('summary-annual-tax').textContent =
        formatCurrency(annualTaxDrag);
    document.getElementById('summary-total-annual-need').textContent =
        formatCurrency(getAnnualExpensesTotal());

    renderSideGigLedgerTable();
    if (typeof renderSpendingTransactionsTable === 'function')
        renderSpendingTransactionsTable();
    if (typeof renderMerchantMapEditor === 'function')
        renderMerchantMapEditor();
    renderMonthlyCashFlow();
    calculateAndRenderProjections();
    if (typeof window.updateNotifUI === 'function') window.updateNotifUI();
}

async function confirmExampleFigures() {
    const previous = state.assumptionsConfirmed;
    state.assumptionsConfirmed = true;
    try {
        await saveState();
    } catch (err) {
        state.assumptionsConfirmed = previous;
        window.refreshQuickStart?.({ cached: true });
        console.error('Failed to save the confirmed figures:', err);
        alert('Could not save your confirmation. Please try again.');
    }
    refreshAllUI();
}

// Financial Overview's read-only rows: open Expenses at the matching input.
function editExpenseField(inputId) {
    document.getElementById('btn-tab-expenses')?.click();
    setTimeout(() => window.revealControl?.(inputId), 0);
}

/* ==========================================================================
   Aggregate Helpers (global wrappers around state)
   ========================================================================== */

// Thin wrappers binding the shared aggregates (lib/aggregates.js — the same
// code the server, MCP server and tests use) to the global `state`, so
// the math lives in exactly one place.
const fireAgg = window.FireAggregates;

function insuranceToMonthly(ins) {
    return fireAgg.insuranceToMonthly(ins);
}

function getInsuranceMonthly() {
    return fireAgg.getInsuranceMonthly(state.insurances);
}

function getMonthlyExpensesBase() {
    return fireAgg.getMonthlyExpensesBase(state.expenses, state.insurances);
}

function getAnnualExpensesTotal() {
    return fireAgg.getAnnualExpensesTotal(
        state.expenses,
        state.insurances,
        state.taxRate,
    );
}

function isSettledCash(pos) {
    return fireAgg.isSettledCash(pos);
}

function getAggregateCash() {
    return fireAgg.getAggregateCash(
        state.importedPositions,
        state.customAccounts,
    );
}

function getAggregateCDs() {
    return fireAgg.getAggregateCDs(state.cds);
}

function getAggregateEquities() {
    return fireAgg.getAggregateEquities(
        state.importedPositions,
        state.customAccounts,
    );
}

function getAggregateOtherAssets() {
    return fireAgg.getAggregateOtherAssets(state.customAccounts);
}

// { savings, cds, staking, total } — HYSA/cash APY, active CDs, crypto staking.
function getEstimatedAnnualInterest() {
    return fireAgg.getEstimatedAnnualInterest(state.customAccounts, state.cds);
}

function getSideGigYTDNet() {
    return fireAgg.getSideGigYTDNet(state.sideGigLedger);
}

function getAggregateRealEstate() {
    return fireAgg.getAggregateRealEstate(state.realEstate);
}

function getAggregateVehicles() {
    return fireAgg.getAggregateVehicles(state.vehicles);
}

function getAggregateNetWorth() {
    return fireAgg.getAggregateNetWorth(state);
}

/* ==========================================================================
   Investment Positions Table (Collapsible Account Groups)
   ========================================================================== */

// Returns an inline color style on a continuous red→neutral→green scale.
function pnlColorStyle(pnlPct, maxAbsPct) {
    if (maxAbsPct < 0.01 || pnlPct === 0) return 'color: var(--text-muted);';
    const norm = Math.max(-1, Math.min(1, pnlPct / maxAbsPct));
    if (norm > 0) {
        const l = Math.round(65 - norm * 18);
        const s = Math.round(50 + norm * 21);
        return `color: hsl(142,${s}%,${l}%);`;
    }
    const absN = -norm;
    const l = Math.round(65 - absN * 18);
    const s = Math.round(50 + absN * 21);
    return `color: hsl(0,${s}%,${l}%);`;
}

function sortPositions(positions) {
    const col = tableSortColumn;
    const dir = tableSortDir === 'asc' ? 1 : -1;
    return [...positions].sort((a, b) => {
        let av, bv;
        switch (col) {
            case 'symbol':
                av = (a.symbol || '').toLowerCase();
                bv = (b.symbol || '').toLowerCase();
                break;
            case 'desc':
                av = (a.description || '').toLowerCase();
                bv = (b.description || '').toLowerCase();
                break;
            case 'qty':
                av = a.quantity || 0;
                bv = b.quantity || 0;
                break;
            case 'price':
                av = a.lastPrice || 0;
                bv = b.lastPrice || 0;
                break;
            case 'cost':
                av = a.costBasis || 0;
                bv = b.costBasis || 0;
                break;
            case 'value':
                av = a.value || 0;
                bv = b.value || 0;
                break;
            default:
                av = a.pnlDollar || 0;
                bv = b.pnlDollar || 0;
        }
        if (av < bv) return -dir;
        if (av > bv) return dir;
        return 0;
    });
}

window.setTableSort = function (col) {
    if (tableSortColumn === col) {
        tableSortDir = tableSortDir === 'desc' ? 'asc' : 'desc';
    } else {
        tableSortColumn = col;
        tableSortDir = col === 'pnl' || col === 'value' ? 'desc' : 'asc';
    }
    renderDashboardTopPositionsTable();
};

window.collapseAllGroups = function () {
    const allCollapsed = state.importedPositions.every(
        (pos) => !!collapsedAccounts[pos.account || 'Brokerage'],
    );
    const grouped = {};
    state.importedPositions.forEach((pos) => {
        grouped[pos.account || 'Brokerage'] = true;
    });
    Object.keys(grouped).forEach((acc) => {
        collapsedAccounts[acc] = !allCollapsed;
    });
    renderDashboardTopPositionsTable();
};

// Keeps the "Collapse All" / "Expand All" button label in sync with actual
// group-collapsed state (accounts can also be toggled individually via
// toggleAccountGroup, so the label can't just flip on every click).
function updateCollapseAllButtonLabel() {
    const btn = document.querySelector('.collapse-all-btn');
    if (!btn) return;
    if (state.importedPositions.length === 0) {
        btn.textContent = 'Collapse All';
        return;
    }
    const allCollapsed = state.importedPositions.every(
        (pos) => !!collapsedAccounts[pos.account || 'Brokerage'],
    );
    btn.textContent = allCollapsed ? 'Expand All' : 'Collapse All';
}

window.toggleAccountGroup = function (accName) {
    collapsedAccounts[accName] = !collapsedAccounts[accName];
    renderDashboardTopPositionsTable();
};

/* ==========================================================================
   Utility Functions
   ========================================================================== */

function formatCurrency(val) {
    const num = Number(val);
    if (isNaN(num)) return '$0.00';
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
    }).format(num);
}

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

async function requestNotificationPermission() {
    if (!('Notification' in window)) {
        alert('This browser does not support notifications.');
        return;
    }
    const perm = await Notification.requestPermission();
    updateNotificationStatusDisplay();
    if (perm === 'granted') {
        new Notification('fire', {
            body: "Notifications enabled! You'll receive alerts for FIRE milestones and CD maturities.",
            icon: '/icon.svg',
        });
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
    // Export holdings as CSV
    let csv = 'Type,Name,Value,Cost Basis,P&L,Account\n';
    state.customAccounts.forEach((acc) => {
        csv += `${acc.type},${acc.name || ''},${acc.value},${acc.costBasis || 0},${acc.value - (acc.costBasis || 0)},${acc.account || ''}\n`;
    });
    state.importedPositions.forEach((pos) => {
        csv += `Position,${pos.symbol},${pos.value},${pos.costBasis || 0},${pos.pnlDollar || 0},${pos.account || ''}\n`;
    });
    state.cds.forEach((cd) => {
        csv += `CD,${cd.bank},${cd.principal},${cd.principal},0,${cd.bank}\n`;
    });
    state.realEstate.forEach((re) => {
        const equity = Math.max(
            0,
            (re.marketValue || 0) - (re.mortgageBalance || 0),
        );
        csv += `Real Estate,${re.address || re.type},${re.marketValue},${re.purchasePrice || 0},${equity - (re.purchasePrice || 0)},${re.type}\n`;
    });
    state.vehicles.forEach((v) => {
        const equity = Math.max(
            0,
            (v.currentValue || 0) - (v.loanBalance || 0),
        );
        csv += `Vehicle,${v.year} ${v.make} ${v.model},${v.currentValue},${v.purchasePrice || 0},${equity - (v.purchasePrice || 0)},${v.type || ''}\n`;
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
            const lines = text.trim().split('\n');
            if (lines.length < 2) {
                alert('CSV file appears empty or invalid.');
                return;
            }
            // Simple CSV import - assumes headers: Type,Name,Value,Cost Basis,P&L,Account
            let imported = 0;
            for (let i = 1; i < lines.length; i++) {
                const [type, name, value, costBasis, pnl, account] =
                    lines[i].split(',');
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

// Initialize settings on DOM load
document.addEventListener('DOMContentLoaded', () => {
    // Settings functions are initialized via their own calls
});

// Also load settings when the settings tab is shown
window.loadSettingsTab = function () {
    loadNotificationSettings();
    loadProjectionDefaults();
    if (typeof loadEbaySettingsPanel === 'function') loadEbaySettingsPanel();
    if (typeof renderEtsyStatus === 'function') renderEtsyStatus();
    if (typeof loadPlaidSettingsPanel === 'function') loadPlaidSettingsPanel();
    if (typeof loadGDriveBackupPanel === 'function') loadGDriveBackupPanel();
};
