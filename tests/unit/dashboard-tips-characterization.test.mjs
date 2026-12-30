// Pins the diversification tips and the suggestion block they render, loaded as
// the page loads them. Expected values were recorded from the single-file
// tables/dashboard.js (#788); the source digest was re-recorded after shared
// calculations were pulled into helpers, with every other value unchanged.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import {
    scriptsInPageOrder,
    loadClassicScripts,
    plain,
} from './load-classic-scripts.mjs';

const require = createRequire(import.meta.url);
const FireAggregates = require('../../app/lib/aggregates.mjs');

const SCRIPTS = [
    'lib/html-utils.mjs',
    ...scriptsInPageOrder(
        /^lib\/tables\/(dashboard|diversification-[a-z]+)\.js$/,
    ),
];
const digest = (value) =>
    createHash('sha256').update(JSON.stringify(value)).digest('hex');

const NOW = new Date('2027-01-15T12:00:00').getTime();
class FixedDate extends Date {
    constructor(...args) {
        super(...(args.length ? args : [NOW]));
    }
    static now() {
        return NOW;
    }
    // The CD rule formats dates in the default locale; pin it.
    toLocaleDateString(locale, options) {
        return super.toLocaleDateString(locale ?? 'en-US', options);
    }
}

const cd = (maturity, principal) => ({ maturity, principal });
const CONCENTRATED_CDS = [
    cd('2027-02-01T12:00:00', 50000),
    cd('2027-03-01T12:00:00', 40000),
    cd('2028-06-01T12:00:00', 10000),
];
const SPREAD_CDS = [
    cd('2027-02-01T12:00:00', 10000),
    cd('2027-09-01T12:00:00', 10000),
    cd('2028-06-01T12:00:00', 10000),
];

const base = {
    nw: 200000,
    totalPortfolioValue: 100000,
    cashPct: 10,
    eqPct: 50,
    cdsPct: 10,
    rePct: 10,
    annualExpenses: 40000,
    monthlyExpenses: 40000 / 12,
    cashMonths: 12,
    grossIncome: 100000,
    fireReached: false,
    cdsSoon: [],
    cds: [],
    swr: 4,
    cryptoPct: 0,
    metalsPct: 0,
};
const CONTEXTS = {
    calm: base,
    everythingHigh: {
        ...base,
        cashPct: 45,
        eqPct: 85,
        cdsPct: 55,
        rePct: 0,
        cashMonths: 2,
        grossIncome: 30000,
        cdsSoon: [CONCENTRATED_CDS[0]],
        cds: CONCENTRATED_CDS,
        swr: 5.5,
        cryptoPct: 22,
        metalsPct: 13,
    },
    retired: {
        ...base,
        eqPct: 12,
        cashPct: 2,
        cdsPct: 3,
        fireReached: true,
        cashMonths: 4,
        cdsSoon: CONCENTRATED_CDS.slice(0, 2),
        cds: SPREAD_CDS,
    },
};

const position = (symbol, value, description = '') => ({
    symbol,
    value,
    description,
});

function makeEnv({ positions = [], dismissed, state = {}, aggregates = {} }) {
    const store = new Map();
    if (dismissed)
        store.set('fire_dismissed_div_tips', JSON.stringify(dismissed));
    const block = { innerHTML: 'untouched', querySelectorAll: () => [] };
    const context = loadClassicScripts(SCRIPTS, {
        Date: FixedDate,
        window: { FireAggregates },
        state: { importedPositions: positions, ...state },
        localStorage: {
            getItem: (k) => store.get(k) ?? null,
            setItem: (k, v) => store.set(k, v),
            removeItem: (k) => store.delete(k),
        },
        document: {
            getElementById: (id) =>
                id === 'divs-suggestion-block'
                    ? block
                    : id === 'tax-gross-income'
                      ? { value: '30000' }
                      : null,
        },
        formatCurrency: (v) => `$${Number(v).toFixed(2)}`,
        getEstimatedAnnualInterest: () => ({ total: 1200 }),
        getSideGigYTDNet: () => 600,
        isSettledCash: (pos) => pos.symbol === 'SPAXX',
        getAnnualExpensesTotal: () => 40000,
        getAggregateNetWorth: () => 200000,
        getAggregateCash: () => 90000,
        getAggregateCDs: () => 60000,
        getAggregateRealEstate: () => 0,
        ...aggregates,
    });
    return { context, block, run: (code) => vm.runInContext(code, context) };
}

function evaluate(env, ctx) {
    env.context.__ctx = ctx;
    return plain(
        env.run(`DIVERSIFICATION_TIPS.map((tip) => {
            const ctx = { positions: state.importedPositions, ...__ctx };
            const fired = tip.check(ctx);
            return {
                id: tip.id,
                fired,
                severity: typeof tip.severity === 'function'
                    ? tip.severity(ctx) : tip.severity,
                message: fired ? tip.message(ctx) : null,
            };
        })`),
    );
}

describe('diversification tips', () => {
    it('keeps the recorded tip catalogue and links', () => {
        const env = makeEnv({});
        const catalogue = plain(
            env.run(
                'DIVERSIFICATION_TIPS.map(({ id, title, icon, links }) => ({ id, title, icon, links }))',
            ),
        );
        expect(catalogue.map((t) => t.id)).toMatchInlineSnapshot(`
          [
            "high-cash",
            "high-equity",
            "low-equity",
            "high-cds",
            "no-real-estate",
            "single-stock",
            "no-international",
            "emergency-fund",
            "savings-rate",
            "cd-maturing-soon",
            "cd-maturity-concentration",
            "early-retirement-cash-buffer",
            "aggressive-swr",
            "crypto-share",
            "metals-share",
          ]
        `);
        expect(digest(catalogue)).toMatchInlineSnapshot(
            `"698d840ffaf7476827fc80338e7a30f171d2c39e71d312154e6b38d71ca466b9"`,
        );
        expect(
            digest(
                env.run(
                    'DIVERSIFICATION_TIPS.map((t) => [String(t.check), String(t.message), String(t.severity)].join("|").replace(/\\s+/g, " "))',
                ),
            ),
        ).toMatchInlineSnapshot(
            `"86187dbeb3752b44ff2920eb9e65e921f4097041b3366584809263b5924008a4"`,
        );
    });

    it.each(Object.keys(CONTEXTS))('evaluates the %s context', (name) => {
        const env = makeEnv({
            positions:
                name === 'calm'
                    ? [position('VXUS', 100000, 'Total International')]
                    : [
                          position('ACME', 60000, 'Acme Corp'),
                          position('ZZZ', 30000, 'Zed Inc'),
                          position('VTI', 10000, 'Total Market'),
                      ],
        });
        expect(evaluate(env, CONTEXTS[name])).toMatchSnapshot();
    });
});

describe('renderDiversificationSuggestions with the page scripts', () => {
    const state = {
        cds: CONCENTRATED_CDS,
        projectionSettings: { swr: 5 },
        customAccounts: [
            { type: 'Crypto', value: 30000 },
            { type: 'Metal', value: 25000 },
        ],
    };
    const positions = [position('ACME', 60000), position('VTI', 40000)];

    it('renders the recorded tiles', () => {
        const env = makeEnv({ positions, state, dismissed: ['high-cash'] });
        env.run('renderDiversificationSuggestions()');
        expect(env.block.innerHTML).toMatchSnapshot();
        expect(
            env.run('getAnnualIncomeForSavingsRate()'),
        ).toMatchInlineSnapshot(`38400`);
    });

    it('renders the all-balanced state and clears it without net worth', () => {
        const calm = makeEnv({
            positions: [position('VXUS', 100000)],
            aggregates: {
                getAggregateCash: () => 40000,
                getAggregateCDs: () => 0,
                getAggregateRealEstate: () => 40000,
                getAnnualExpensesTotal: () => 8000,
            },
            state: {
                projectionSettings: { swr: 3 },
                taxRate: 0,
            },
        });
        calm.run('renderDiversificationSuggestions()');
        expect(calm.block.innerHTML).toMatchSnapshot();
        const empty = makeEnv({
            aggregates: { getAggregateNetWorth: () => 0 },
        });
        empty.run('renderDiversificationSuggestions()');
        expect(empty.block.innerHTML).toBe('');
    });
});
