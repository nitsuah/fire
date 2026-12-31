/* ==========================================================================
   layout-config.js — Storage keys, column layouts, default boards and loader
   Split from layout-manager.js. Load after it (see index.html).
   ========================================================================== */

const LAYOUT_STORAGE_KEY = 'fire_layout_v2';
const LEGACY_LAYOUT_KEY = 'fire_layout_v1';
const DASH_TAB = 'tab-dashboard';

// Column layouts a section can use: relative column widths.
const ROW_LAYOUTS = {
    1: { label: 'Full width', cols: [1] },
    2: { label: 'Two equal columns', cols: [1, 1] },
    '2-left': { label: 'Two columns, wide left', cols: [2, 1] },
    '2-right': { label: 'Two columns, wide right', cols: [1, 2] },
    3: { label: 'Three equal columns', cols: [1, 1, 1] },
    '3-center': { label: 'Three columns, wide center', cols: [1, 2, 1] },
    4: { label: 'Four equal columns', cols: [1, 1, 1, 1] },
};

// Default board per tab: [layout, [[card ids per cell]...]]. Any card not
// listed (e.g. one added to index.html later) lands in its own row.
const DEFAULT_BOARDS = {
    'tab-dashboard': [
        ['1', [['quick-start-card']]],
        ['3', [['dash-card-growth'], ['dash-card-alloc'], ['dash-card-cash']]],
        ['1', [['dash-card-positions']]],
        ['2', [['dash-card-other'], ['dash-card-nw-history']]],
    ],
    'tab-financial': [
        [
            '3',
            [
                ['financial:net-monthly-cash-flow'],
                ['financial:income-sources'],
                ['financial:monthly-expenses'],
            ],
        ],
        ['1', [['financial:add-accounts-assets']]],
        ['1', [['financial:holdings']]],
        ['1', [['financial:properties']]],
        ['1', [['financial:vehicles']]],
        ['1', [['cd-ladder-card']]],
    ],
    'tab-expenses': [
        [
            '2-left',
            [
                ['expenses:basic-budget-expenses'],
                ['expenses:tax-estimator-summary'],
            ],
        ],
        ['1', [['expenses:spending-upload']]],
    ],
    'tab-insights': [
        ['1', [['insights:portfolio-insights']]],
        ['1', [['insights:portfolio-rebalancing']]],
        ['1', [['insights:tax-loss-harvesting-alerts']]],
    ],
    'tab-sidegig': [
        [
            '2-left',
            [
                ['sidegig:platform-fee-calculator'],
                ['sidegig:side-hustle-accelerators'],
            ],
        ],
        ['1', [['sidegig:ebay-sales-sync']]],
        ['1', [['sidegig-etsy-card']]],
        ['1', [['sidegig:side-gig-ledger-manual-sales-income-hist']]],
    ],
    'tab-projections': [
        [
            '2-right',
            [['proj-settings-card'], ['projections:retirement-growth-path']],
        ],
        [
            '2',
            [
                ['projections:milestone-predictions'],
                ['projections:scenario-comparison'],
            ],
        ],
    ],
    'tab-settings': [
        [
            '3',
            [
                ['settings:projection-defaults'],
                ['settings:notifications-alerts'],
                [
                    'settings:plaid-transaction-sync',
                    'cointracker-card',
                    'settings-marketplaces-card',
                    'settings-stripe-card',
                ],
            ],
        ],
        [
            '3',
            [
                ['settings:privacy-terms'],
                ['settings:data-management'],
                ['settings:google-drive-backup'],
            ],
        ],
        ['1', [['settings:danger-zone']]],
    ],
};

let lmRowSeq = 0;
const newRow = (layout, cells) => ({
    id: `r${Date.now().toString(36)}${(lmRowSeq++).toString(36)}`,
    layout: ROW_LAYOUTS[layout] ? layout : '1',
    cells,
});
const isPh = (token) => typeof token === 'string' && token.startsWith('ph:');
const phId = (token) => token.slice(3);

function loadLayout() {
    const blank = { boards: {}, collapsed: {}, hidden: [], legacyBorrowed: [] };
    try {
        const saved = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY));
        const plainObject = (v) =>
            !!v && typeof v === 'object' && !Array.isArray(v);
        if (plainObject(saved) && plainObject(saved.boards))
            return {
                ...blank,
                boards: saved.boards,
                collapsed:
                    saved.collapsed && typeof saved.collapsed === 'object'
                        ? saved.collapsed
                        : {},
                hidden: Array.isArray(saved.hidden) ? saved.hidden : [],
            };
        // v1 (flat column order) → keep what still means something.
        const v1 = JSON.parse(localStorage.getItem(LEGACY_LAYOUT_KEY));
        if (v1 && typeof v1 === 'object')
            return {
                ...blank,
                collapsed:
                    v1.collapsed && typeof v1.collapsed === 'object'
                        ? v1.collapsed
                        : {},
                hidden: Array.isArray(v1.hidden) ? v1.hidden : [],
                legacyBorrowed: Object.keys(v1.borrowed || {}),
            };
    } catch {
        /* storage unavailable or corrupt — default layout */
    }
    return blank;
}

export {
    LAYOUT_STORAGE_KEY,
    LEGACY_LAYOUT_KEY,
    DASH_TAB,
    ROW_LAYOUTS,
    DEFAULT_BOARDS,
    newRow,
    isPh,
    phId,
    loadLayout,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    LAYOUT_STORAGE_KEY,
    LEGACY_LAYOUT_KEY,
    DASH_TAB,
    ROW_LAYOUTS,
    DEFAULT_BOARDS,
    newRow,
    isPh,
    phId,
    loadLayout,
});
