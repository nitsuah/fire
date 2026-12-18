/* ==========================================================================
   app-state.js — Global application state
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

// Color constants
const COLOR_POSITIVE = 'var(--color-success)';
const COLOR_NEGATIVE = 'var(--color-danger)';
const COLOR_WARNING = 'var(--color-warning)';
const COLOR_INFO = 'var(--color-info)';
const COLOR_MUTED = 'var(--text-muted)';

// UMD export
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AppState = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    return {
        state: state,
        editingAccounts: editingAccounts,
        editingCDs: editingCDs,
        editingRealEstate: editingRealEstate,
        editingVehicles: editingVehicles,
        assetAllocationChart: assetAllocationChart,
        projectionsChart: projectionsChart,
        dashboardProjectionsChart: dashboardProjectionsChart,
        collapsedAccounts: collapsedAccounts,
        allocDrillPath: allocDrillPath,
        tableSortColumn: tableSortColumn,
        tableSortDir: tableSortDir,
        dashProjWindow: dashProjWindow,
        projWindow: projWindow,
        projLineToggles: projLineToggles,
        scenarioOffset: scenarioOffset,
        priceRefreshTimer: priceRefreshTimer,
        metalsRefreshTimer: metalsRefreshTimer,
        COLOR_POSITIVE: COLOR_POSITIVE,
        COLOR_NEGATIVE: COLOR_NEGATIVE,
        COLOR_WARNING: COLOR_WARNING,
        COLOR_INFO: COLOR_INFO,
        COLOR_MUTED: COLOR_MUTED,
    };
});
