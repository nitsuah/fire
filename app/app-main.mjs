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
    // quick-start-facts.mjs (loaded first) holds the one set of projection defaults.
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

document.addEventListener('DOMContentLoaded', async () => {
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

export {
    state,
    editingAccounts,
    editingCDs,
    editingRealEstate,
    editingVehicles,
    assetAllocationChart,
    projectionsChart,
    dashboardProjectionsChart,
    collapsedAccounts,
    allocDrillPath,
    tableSortColumn,
    tableSortDir,
    dashProjWindow,
    projWindow,
    projLineToggles,
    scenarioOffset,
    priceRefreshTimer,
    metalsRefreshTimer,
    refreshAllUI,
    confirmExampleFigures,
    editExpenseField,
    insuranceToMonthly,
    getInsuranceMonthly,
    getMonthlyExpensesBase,
    getAnnualExpensesTotal,
    isSettledCash,
    getAggregateCash,
    getAggregateCDs,
    getAggregateEquities,
    getAggregateOtherAssets,
    getEstimatedAnnualInterest,
    getSideGigYTDNet,
    getAggregateRealEstate,
    getAggregateVehicles,
    getAggregateNetWorth,
    sortPositions,
    updateCollapseAllButtonLabel,
    formatCurrency,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    refreshAllUI,
    confirmExampleFigures,
    editExpenseField,
    insuranceToMonthly,
    getInsuranceMonthly,
    getMonthlyExpensesBase,
    getAnnualExpensesTotal,
    isSettledCash,
    getAggregateCash,
    getAggregateCDs,
    getAggregateEquities,
    getAggregateOtherAssets,
    getEstimatedAnnualInterest,
    getSideGigYTDNet,
    getAggregateRealEstate,
    getAggregateVehicles,
    getAggregateNetWorth,
    sortPositions,
    updateCollapseAllButtonLabel,
    formatCurrency,
});
Object.defineProperties(globalThis, {
    state: {
        configurable: true,
        get: () => state,
        set: (v) => {
            state = v;
        },
    },
    editingAccounts: {
        configurable: true,
        get: () => editingAccounts,
        set: (v) => {
            editingAccounts = v;
        },
    },
    editingCDs: {
        configurable: true,
        get: () => editingCDs,
        set: (v) => {
            editingCDs = v;
        },
    },
    editingRealEstate: {
        configurable: true,
        get: () => editingRealEstate,
        set: (v) => {
            editingRealEstate = v;
        },
    },
    editingVehicles: {
        configurable: true,
        get: () => editingVehicles,
        set: (v) => {
            editingVehicles = v;
        },
    },
    assetAllocationChart: {
        configurable: true,
        get: () => assetAllocationChart,
        set: (v) => {
            assetAllocationChart = v;
        },
    },
    projectionsChart: {
        configurable: true,
        get: () => projectionsChart,
        set: (v) => {
            projectionsChart = v;
        },
    },
    dashboardProjectionsChart: {
        configurable: true,
        get: () => dashboardProjectionsChart,
        set: (v) => {
            dashboardProjectionsChart = v;
        },
    },
    collapsedAccounts: {
        configurable: true,
        get: () => collapsedAccounts,
        set: (v) => {
            collapsedAccounts = v;
        },
    },
    allocDrillPath: {
        configurable: true,
        get: () => allocDrillPath,
        set: (v) => {
            allocDrillPath = v;
        },
    },
    tableSortColumn: {
        configurable: true,
        get: () => tableSortColumn,
        set: (v) => {
            tableSortColumn = v;
        },
    },
    tableSortDir: {
        configurable: true,
        get: () => tableSortDir,
        set: (v) => {
            tableSortDir = v;
        },
    },
    dashProjWindow: {
        configurable: true,
        get: () => dashProjWindow,
        set: (v) => {
            dashProjWindow = v;
        },
    },
    projWindow: {
        configurable: true,
        get: () => projWindow,
        set: (v) => {
            projWindow = v;
        },
    },
    projLineToggles: {
        configurable: true,
        get: () => projLineToggles,
        set: (v) => {
            projLineToggles = v;
        },
    },
    scenarioOffset: {
        configurable: true,
        get: () => scenarioOffset,
        set: (v) => {
            scenarioOffset = v;
        },
    },
    priceRefreshTimer: {
        configurable: true,
        get: () => priceRefreshTimer,
        set: (v) => {
            priceRefreshTimer = v;
        },
    },
    metalsRefreshTimer: {
        configurable: true,
        get: () => metalsRefreshTimer,
        set: (v) => {
            metalsRefreshTimer = v;
        },
    },
});
