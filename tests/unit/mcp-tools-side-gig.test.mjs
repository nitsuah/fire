import { describe, expect, it } from 'vitest';
import {
    handleGetSideGigIncome,
    handleGetSideGigTaxSummary,
} from '../../app/lib/mcp-tools-side-gig.mjs';
import { summarizeSideGigTax } from '../../app/lib/side-gig-tax.mjs';

const sales = (count) =>
    Array.from({ length: count }, (_, id) => ({
        id,
        category: 'Rideshare',
        revenue: 10,
        net: 1.1,
    }));

describe('handleGetSideGigIncome', () => {
    it('groups by category, then platform, then Other', () => {
        const ledger = [
            { category: 'Rideshare', platform: 'Uber', revenue: 100, net: 50 },
            { category: 'Rideshare', platform: 'Lyft', revenue: 500, net: 150 },
            { platform: 'Airbnb', revenue: 300, net: 100 },
            { revenue: 20 },
        ];
        const result = handleGetSideGigIncome({ sideGigLedger: ledger });
        expect(result.byPlatform).toEqual({
            Rideshare: { count: 2, gross: 600, net: 200 },
            Airbnb: { count: 1, gross: 300, net: 100 },
            Other: { count: 1, gross: 20, net: 0 },
        });
        expect(result.entries).toEqual(ledger);
        expect(result.totalNet).toBe(300);
        expect(result.count).toBe(4);
        expect(result).not.toHaveProperty('truncated');
    });

    it('caps only the entries list; totals cover the whole ledger', () => {
        const ledger = sales(3);
        const result = handleGetSideGigIncome(
            { sideGigLedger: ledger },
            { limit: 1 },
        );
        expect(result.entries).toEqual([ledger[0]]);
        expect(result.truncated).toBe(true);
        expect(result.count).toBe(3);
        expect(result.totalNet).toBe(3.3);
        expect(result.byPlatform.Rideshare.gross).toBe(30);
    });

    it.each([
        [undefined, 200],
        [0, 200],
        [-5, 1],
        [2.9, 2],
        [5000, 1000],
    ])('limit %s returns %i entries', (limit, expected) => {
        const result = handleGetSideGigIncome(
            { sideGigLedger: sales(1001) },
            { limit },
        );
        expect(result.entries).toHaveLength(expected);
        expect(result.truncated).toBe(true);
    });

    it('returns zeroes when there is no ledger', () => {
        expect(handleGetSideGigIncome({})).toEqual({
            entries: [],
            byPlatform: {},
            totalNet: 0,
            count: 0,
        });
    });
});

describe('handleGetSideGigTaxSummary', () => {
    const state = { sideGigLedger: sales(2) };

    it('passes a whole-number year on and ignores anything else', () => {
        expect(handleGetSideGigTaxSummary(state, { year: 2025 })).toEqual(
            summarizeSideGigTax(state.sideGigLedger, { year: 2025 }),
        );
        expect(handleGetSideGigTaxSummary(state, { year: '2025' })).toEqual(
            summarizeSideGigTax(state.sideGigLedger, { year: undefined }),
        );
    });
});
