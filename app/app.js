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
        discretionary: 500
    },
    insurances: {
        car: { amt: 0, freq: '6month' },
        home: { amt: 0, freq: 'monthly' }
    },
    taxRate: 20,
    taxGrossIncome: 100000,
    taxFilingState: 'NY',
    sideGigLedger: [],
    spendingTransactions: [],
    merchantCategoryOverrides: {},
    chaosProfile: null,
    // quick-start-facts.mjs (loaded first) holds the one set of projection defaults.
    projectionSettings: { ...globalThis.FireQuickStartFacts?.DEFAULT_PROJECTION },
    importedFiles: []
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
    nw: true, fire: true, lean: true, fat: true, coast: false, benchmark: false, scenarios: false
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
    'toggleSidebarCollapse', 'closeNavDrawer', 'toggleNotifDropdown',
    'requestNotificationPermission', 'checkNotifications', 'setDashProjWindow', 'collapseAllGroups',
    'setTableSort', 'allocDrillUp', 'setNwHistoryRange', 'renderRebalancingTool',
    'renderTaxHarvestTable', 'toggleEbaySyncSetting', 'setProjWindow',
    'toggleProjLine', 'applyScenario', 'saveProjectionDefaults',
    'saveNotificationSettings', 'togglePlaidSyncSetting', 'runPlaidTransactionsSyncNow',
    'openPrivacyModal', 'openTermsModal', 'exportFullState', 'exportCSV',
    'importFullState', 'importCSV', 'connectGoogleDrive', 'runGDriveBackupNow',
    'resetAllData', 'clearSideGigLedger', 'collapseAllGroups', 'toggleAccountGroup',
    'allocDrillInto', 'clearAllDismissedTips', 'dismissTip', 'saveEditVehicle',
    'cancelEditVehicle', 'saveEditRealEstate', 'cancelEditRealEstate',
    'saveEditAccount', 'cancelEditAccount', 'saveEditCD', 'cancelEditCD',
    'deleteSpendingTx', 'updateSpendingTxCategory', 'dismissNotifAlert',
    'startEditRealEstate', 'deleteRealEstate', 'startEditVehicle', 'deleteVehicle',
    'deleteImportedFile', 'refreshCryptoAccount', 'refreshMetalAccount', 'deleteCustomAccount',
    'startEditAccount', 'deleteAccount', 'startEditCD', 'deleteCD', 'saveEditVehicle',
    'cancelEditVehicle', 'saveEditRealEstate', 'cancelEditRealEstate', 'saveEditAccount',
    'cancelEditAccount', 'saveEditCD', 'cancelEditCD',
    'toggleChaos', 'rerollChaos', 'toggleChaosProfile',
    'saveChaosProfile', 'clearChaosProfile', 'confirmExampleFigures',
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
        if (el.dataset.cspClickValue !== undefined) fn(el.dataset.cspClickValue, el);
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
            const firstArg = configuredValue === 'event' ? event : configuredValue;
            fn(firstArg, event.target.value, event);
        }
        else fn(event);
    });
}

// A cached html-utils can predate this; keep the positions table rendering, uncoloured, until a reload online.
if (typeof window.pnlColorStyle !== 'function') {
    window.pnlColorStyle = () => 'color: var(--text-muted);';
}

// During an upgrade the offline cache can serve pre-split HTML beside the new
// scripts. That page has no tag for a file split out since, so fetch it here.
// [file, is it loaded, must run in list order (chaos-events needs simulate)]
const SPLIT_SCRIPTS = [
    ['html-utils.mjs', () => typeof window.escHtml === 'function'],
    ['deploy-mode.mjs', () => !!window.FireDeployMode],
    ['quick-start.mjs', () => !!window.FireQuickStart],
    ['quick-start-facts.mjs', () => !!window.FireQuickStartFacts],
    ['example-figures.mjs', () => !!window.FireExampleFigures],
    ['projections-controls.js', () => typeof window.toggleMitigation === 'function'],
    ['tables/diversification-tips.js', () => typeof DIVERSIFICATION_TIPS !== 'undefined'],
    ['managers/settings.js', () => typeof window.loadSettingsTab === 'function'],
    ['tables/compact-fire-bar.js', () => window.compactFireBarReady === true],
    ['chaos-simulate.js', () => !!(window.FireChaos || window.FireChaosSimulate), true],
    ['chaos-events.js', () => !!window.FireChaos, true],
    ['projection-mitigations.js', () => typeof window.pruneInapplicableMitigations === 'function'],
    ['charts/projection-annotations.js', () => typeof window.renderChaosTimeline === 'function'],
    ['spending-parsing.js', () => typeof window.parseSpendingTransactions === 'function'],
    ['cointracker-card.js', () => typeof window.renderCoinTrackerCard === 'function'],
    ['side-gig-plaid-badge.js', () => typeof window.plaidStatusBadge === 'function'],
].map(([file, loaded, ordered]) => ({ src: `lib/${file}`, loaded, ordered }));

// Startup and every redraw use these. If their file did not load, stand in
// until it does (a late script redeclares them) or a reload online.
function standInForMissingParts() {
    window.chaosMode ??= { enabled: false };
    window.chaosMitigations ??= [];
    const none = () => {};
    ['pruneInapplicableMitigations', 'renderMitigations', 'renderChaosTimeline', 'renderCoinTrackerCard']
        .forEach((name) => (window[name] ??= none));
    ['buildProjectionAnnotations', 'buildChaosAnnotations']
        .forEach((name) => (window[name] ??= () => ({})));
    window.chaosTooltipLines ??= () => [];
    window.noChaosDataset ??= () => ({ label: 'Without chaos', data: [] });
}

function startCompactFireBar() {
    window.initCompactFireBar();
    window.initCompactBarPlacement();
}

// A stalled request must not hold up startup.
const SPLIT_SCRIPT_TIMEOUT_MS = 5000;

// Resolves null once every script has loaded or failed. Past the deadline it
// resolves one promise per script instead, each settling when that one does.
async function loadMissingSplitScripts(missing) {
    const loads = missing.map(
        ({ src, ordered }) =>
            new Promise((resolve) => {
                const script = document.createElement('script');
                script.src = src;
                script.async = !ordered;
                if (src.endsWith('.mjs')) script.type = 'module';
                script.onload = resolve;
                script.onerror = () => {
                    console.error(`Could not load ${src}; reload when online.`);
                    resolve();
                };
                document.body.appendChild(script);
            }),
    );
    let timer;
    const inTime = await Promise.race([
        Promise.all(loads).then(() => true),
        new Promise((resolve) => {
            timer = setTimeout(resolve, SPLIT_SCRIPT_TIMEOUT_MS, false);
        }),
    ]);
    clearTimeout(timer);
    // Wrapped, so awaiting this does not wait for the loads.
    return inTime ? null : { loads };
}

document.addEventListener('DOMContentLoaded', async () => {
    const missing = SPLIT_SCRIPTS.filter((entry) => !entry.loaded());
    const late = missing.length ? await loadMissingSplitScripts(missing) : null;
    // Renderers need it to escape: wait past the deadline (it is listed first), never run without.
    if (typeof window.escHtml !== 'function') await late?.loads[0];
    if (typeof window.escHtml !== 'function') return alert('Part of the app did not load. Reload when online.');
    standInForMissingParts();
    Object.assign(state.projectionSettings, window.FireQuickStartFacts?.DEFAULT_PROJECTION);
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
    // False when this call reached the stand-in in projections.js.
    let controlsReady = typeof window.toggleMitigation === 'function';
    let settingsReady = typeof window.loadSettingsTab === 'function';
    initProjectionsManager();
    initCashFlowToggles();
    let barReady = window.compactFireBarReady === true;
    if (barReady) startCompactFireBar();
    initHustleAccelerators();
    initGrowthSizeControls();
    initStaleTabResync();
    initLayoutManager();

    // Initial Render
    refreshAllUI();
    if (missing.length) catchUpRecovered();
    // Kick off background price refresh (every 5 minutes)
    schedulePriceRefresh();
    scheduleMetalsRefresh();

    // Finish what each late split script missed, without waiting for the other.
    late?.loads.forEach((load) =>
        load.then(() => {
            // Settings may have been opened before its script arrived. Fill its
            // fields at once, even mid-edit: its save handlers are now live, and
            // a change made to unfilled controls would overwrite what is saved.
            if (!settingsReady && typeof window.loadSettingsTab === 'function') {
                settingsReady = true;
                const tab = document.getElementById('tab-settings');
                if (tab?.classList.contains('active')) window.loadSettingsTab();
            }
            if (!barReady && window.compactFireBarReady === true) {
                barReady = true;
                startCompactFireBar();
            }
            whenNotEditing(() => {
                // A late part may hold picks or a saved chaos mode that the
                // controls and the profile have not been applied to yet.
                pruneInapplicableMitigations();
                if (!controlsReady && typeof window.toggleMitigation === 'function') {
                    controlsReady = true;
                    initProjectionsManager();
                }
                window.syncChaosButtons?.();
                window.syncChaosProfilePanel?.();
                catchUpRecovered();
                refreshAllUI();
            });
        }),
    );
});

// Redraw what only draws once, and fill late defaults.
function catchUpRecovered() {
    const defaults = window.FireQuickStartFacts?.DEFAULT_PROJECTION;
    state.projectionSettings = { ...defaults, ...state.projectionSettings };
    window.applyProjectionSettingsToForm?.();
    window.renderCoinTrackerCard?.();
    window.checkPlaidConnection?.();
    window.refreshQuickStart?.({ cached: true });
}

// Late recovery rebuilds inputs, so it waits until nothing is being edited.
function whenNotEditing(run) {
    if (isEditInProgress()) setTimeout(whenNotEditing, 1000, run);
    else run();
}

/* UI Refresh & Computations */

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
    document.getElementById('summary-monthly-spend').textContent = formatCurrency(monthlyBase);
    document.getElementById('summary-annual-spend').textContent = formatCurrency(monthlyBase * 12);

    const annualTaxDrag = (monthlyBase * 12) * (state.taxRate / 100);
    document.getElementById('summary-annual-tax').textContent = formatCurrency(annualTaxDrag);
    document.getElementById('summary-total-annual-need').textContent = formatCurrency(getAnnualExpensesTotal());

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

/* Aggregate Helpers (global wrappers around state) */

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
    return fireAgg.getAnnualExpensesTotal(state.expenses, state.insurances, state.taxRate);
}

function isSettledCash(pos) {
    return fireAgg.isSettledCash(pos);
}

function getAggregateCash() {
    return fireAgg.getAggregateCash(state.importedPositions, state.customAccounts);
}

function getAggregateCDs() {
    return fireAgg.getAggregateCDs(state.cds);
}

function getAggregateEquities() {
    return fireAgg.getAggregateEquities(state.importedPositions, state.customAccounts);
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
/* Investment Positions Table (Collapsible Account Groups) */


function sortPositions(positions) {
    const col = tableSortColumn;
    const dir = tableSortDir === 'asc' ? 1 : -1;
    return [...positions].sort((a, b) => {
        let av, bv;
        switch (col) {
            case 'symbol':   av = (a.symbol || '').toLowerCase(); bv = (b.symbol || '').toLowerCase(); break;
            case 'desc':     av = (a.description || '').toLowerCase(); bv = (b.description || '').toLowerCase(); break;
            case 'qty':      av = a.quantity || 0; bv = b.quantity || 0; break;
            case 'price':    av = a.lastPrice || 0; bv = b.lastPrice || 0; break;
            case 'cost':     av = a.costBasis || 0; bv = b.costBasis || 0; break;
            case 'value':    av = a.value || 0; bv = b.value || 0; break;
            default:         av = a.pnlDollar || 0; bv = b.pnlDollar || 0;
        }
        if (av < bv) return -dir;
        if (av > bv) return dir;
        return 0;
    });
}

window.setTableSort = function(col) {
    if (tableSortColumn === col) {
        tableSortDir = tableSortDir === 'desc' ? 'asc' : 'desc';
    } else {
        tableSortColumn = col;
        tableSortDir = col === 'pnl' || col === 'value' ? 'desc' : 'asc';
    }
    renderDashboardTopPositionsTable();
};

window.collapseAllGroups = function() {
    const allCollapsed = state.importedPositions.every(pos => !!collapsedAccounts[pos.account || 'Brokerage']);
    const grouped = {};
    state.importedPositions.forEach(pos => { grouped[pos.account || 'Brokerage'] = true; });
    Object.keys(grouped).forEach(acc => { collapsedAccounts[acc] = !allCollapsed; });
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

window.toggleAccountGroup = function(accName) {
    collapsedAccounts[accName] = !collapsedAccounts[accName];
    renderDashboardTopPositionsTable();
};

/* Utility Functions */

function formatCurrency(val) {
    const num = Number(val);
    if (isNaN(num)) return '$0.00';
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2
    }).format(num);
}
