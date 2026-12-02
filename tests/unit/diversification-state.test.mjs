import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';

const makeStorage = (values = new Map()) => ({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
});

const source = (name) =>
    fs.readFileSync(
        new URL('../../app/lib/tables/' + name, import.meta.url),
        'utf8',
    );

function hostedHarness() {
    const values = new Map();
    const renderSpy = vi.fn();
    const context = vm.createContext({
        localStorage: makeStorage(values),
        sessionStorage: makeStorage(),
        state: {
            importedPositions: [],
        },
        renderDiversificationSuggestions: renderSpy,
        getAggregateNetWorth: () => 1000,
        getBannerIncome: () => ({ total: 50000 }),
        getSideGigYTDNet: () => 0,
        document: {
            getElementById: () => null,
        },
        window: { location: { hash: '', pathname: '/', search: '' } },
        history: { replaceState: vi.fn() },
        alert: vi.fn(),
        console,
        Set: globalThis.Set,
    });
    context.crypto = globalThis.crypto;
    vm.runInContext(source('diversification-state.js'), context);
    // The script defines renderDiversificationSuggestions as a global function
    // We need to get a reference to it after it's defined
    const originalRender = context.renderDiversificationSuggestions;
    context.renderDiversificationSuggestions = vi.fn((...args) =>
        originalRender(...args),
    );
    return {
        context,
        values,
    };
}

describe('diversification-state', () => {
    describe('BROAD_MARKET_FUNDS', () => {
        it('contains exactly the 12 tickers', () => {
            const { context } = hostedHarness();
            // Access the BROAD_MARKET_FUNDS constant via vm.runInContext since const
            // declarations don't create global properties in vm contexts
            const funds = vm.runInContext('BROAD_MARKET_FUNDS', context);
            expect(funds).toBeInstanceOf(Set);
            expect(funds.size).toBe(12);
            expect(Array.from(funds)).toEqual([
                'VTI',
                'VOO',
                'VXUS',
                'SCHB',
                'ITOT',
                'IVV',
                'SPY',
                'VT',
                'SCHX',
                'SWTSX',
                'FSKAX',
                'FZROX',
            ]);
        });
    });

    describe('getDismissedTips', () => {
        it('returns [] when no key in storage', () => {
            const { context } = hostedHarness();
            expect(context.getDismissedTips()).toEqual([]);
        });

        it('returns [] for invalid JSON', () => {
            const { context, values } = hostedHarness();
            values.set('fire_dismissed_div_tips', 'not-json');
            expect(context.getDismissedTips()).toEqual([]);
        });

        it('returns [] when storage throws', () => {
            const { context } = hostedHarness();
            const broken = {
                getItem: () => {
                    throw new Error('denied');
                },
                setItem: () => {},
                removeItem: () => {},
            };
            context.localStorage = broken;
            expect(context.getDismissedTips()).toEqual([]);
        });
    });

    describe('dismissTip', () => {
        it('stores tip under fire_dismissed_div_tips', () => {
            const { context, values } = hostedHarness();
            context.dismissTip('x');
            expect(JSON.parse(values.get('fire_dismissed_div_tips'))).toEqual([
                'x',
            ]);
        });

        it('does not duplicate', () => {
            const { context, values } = hostedHarness();
            context.dismissTip('x');
            context.dismissTip('x');
            expect(JSON.parse(values.get('fire_dismissed_div_tips'))).toEqual([
                'x',
            ]);
        });

        it('calls renderDiversificationSuggestions once', () => {
            const { context } = hostedHarness();
            context.dismissTip('x');
            expect(
                context.renderDiversificationSuggestions,
            ).toHaveBeenCalledTimes(1);
        });
    });

    describe('clearAllDismissedTips', () => {
        it('removes the key and re-renders', () => {
            const { context, values } = hostedHarness();
            values.set('fire_dismissed_div_tips', JSON.stringify(['x', 'y']));
            context.clearAllDismissedTips();
            expect(values.has('fire_dismissed_div_tips')).toBe(false);
            expect(
                context.renderDiversificationSuggestions,
            ).toHaveBeenCalledTimes(1);
        });
    });
});
