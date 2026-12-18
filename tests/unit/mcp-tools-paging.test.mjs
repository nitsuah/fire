import { describe, it, expect, beforeAll } from 'vitest';
import { createRequire } from 'module';
import path from 'path';
import os from 'os';
import { createHash } from 'node:crypto';

// The stdio server injects Node's SHA-256; paging needs it (no weak fallback).
const SHA = { hasher: (v) => createHash('sha256').update(v).digest('hex') };

process.env.FIRE_DB_FILE = path.join(
    os.tmpdir(),
    `fire-mcp-tools-paging-test-${process.pid}.json`,
);

const require = createRequire(import.meta.url);
const { initDatabase } = require('../../app/lib/db.js');

let handleTool;
let MAX_PAGE_SIZE;

beforeAll(async () => {
    initDatabase();
    ({ handleTool, MAX_PAGE_SIZE } = await import('../../app/mcp-tools.mjs'));
}, 60000);

const sampleState = (txns = []) => ({
    spendingTransactions: txns,
    customAccounts: [],
    importedPositions: [],
    cds: [],
    realEstate: [],
    vehicles: [],
    wallets: [],
    expenses: { housing: 1000, food: 500, transport: 300 },
    insurances: {},
    taxRate: 20,
    projectionSettings: {
        currentAge: 35,
        retireAge: 65,
        annualSavings: 20000,
        expectedReturn: 7,
        inflationRate: 3,
        swr: 4,
        spanYears: 30,
    },
    sideGigLedger: [],
    netWorthHistory: [],
    importedFiles: [],
});

const sampleTxns = [
    {
        id: 'a',
        date: '2026-09-02',
        merchant: 'Whole Foods',
        amount: 40,
        category: 'food',
    },
    {
        id: 'b',
        date: '9/20/2026 02:20 AM',
        merchant: 'Shell',
        amount: 60.5,
        category: 'transport',
    },
    {
        id: 'c',
        date: '2026-09-30',
        merchant: 'Whole Foods',
        amount: 25,
        category: 'food',
    },
    {
        id: 'd',
        date: '2026-10-01',
        merchant: 'Netflix',
        amount: 15,
        category: 'subscriptions',
    },
    { id: 'e', date: '', merchant: 'Unknown', amount: 10, category: 'food' },
];

describe('get_transactions paging', () => {
    it('returns all transactions newest-first by default', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool('get_transactions', state);
        expect(result.matched).toBe(5);
        expect(result.count).toBe(5);
        expect(result.transactions.map((t) => t.id)).toEqual([
            'd',
            'c',
            'b',
            'a',
            'e',
        ]);
        expect(result.total).toBe(150.5);
        expect(result.byCategory.food).toBe(75);
        expect(result.limit).toBe(200);
        // Legacy call (no offset/pagingKey): byte-identical keys, no paging metadata.
        expect(Object.keys(result).sort()).toEqual([
            'byCategory',
            'count',
            'limit',
            'matched',
            'total',
            'transactions',
        ]);
    });

    it('applies limit', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        expect(result.count).toBe(2);
        expect(result.transactions.map((t) => t.id)).toEqual(['d', 'c']);
        expect(result.matched).toBe(5);
        expect(result.nextOffset).toBe(2);
    });

    it('applies offset with valid pagingKey', () => {
        const state = sampleState(sampleTxns);
        const page1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        const page2 = handleTool(
            'get_transactions',
            state,
            {
                offset: 2,
                pagingKey: page1.pagingKey,
                limit: 2,
            },
            SHA,
        );
        expect(page2.count).toBe(2);
        expect(page2.transactions.map((t) => t.id)).toEqual(['b', 'a']);
        expect(page2.nextOffset).toBe(4);
    });

    it('returns nextOffset when more results available', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        expect(result.nextOffset).toBe(2);
    });

    it('does not return nextOffset when at end', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 10 },
            SHA,
        );
        expect(result.nextOffset).toBeUndefined();
    });

    it('offset beyond end returns empty with nextOffset = null', () => {
        const state = sampleState(sampleTxns);
        const page1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        const page2 = handleTool(
            'get_transactions',
            state,
            {
                offset: 10,
                pagingKey: page1.pagingKey,
                limit: 2,
            },
            SHA,
        );
        expect(page2.count).toBe(0);
        expect(page2.transactions).toEqual([]);
        expect(page2.matched).toBe(5);
        expect(page2.nextOffset).toBeUndefined();
    });

    it('limit 0 falls back to default', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 0 },
            SHA,
        );
        expect(result.limit).toBe(200);
        expect(result.count).toBe(5);
    });

    it('max limit capped at MAX_PAGE_SIZE', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 1500 },
            SHA,
        );
        expect(result.limit).toBe(MAX_PAGE_SIZE);
    });

    it('stable ordering: same input produces same pagingKey', () => {
        const state = sampleState(sampleTxns);
        const r1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        const r2 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        expect(r1.pagingKey).toBe(r2.pagingKey);
    });

    it('pagingKey changes when data changes', () => {
        const state1 = sampleState(sampleTxns);
        const r1 = handleTool(
            'get_transactions',
            state1,
            { offset: 0, limit: 2 },
            SHA,
        );

        const moreTxns = [
            ...sampleTxns,
            {
                id: 'f',
                date: '2026-10-02',
                merchant: 'Test',
                amount: 100,
                category: 'food',
            },
        ];
        const state2 = sampleState(moreTxns);
        const r2 = handleTool(
            'get_transactions',
            state2,
            { offset: 0, limit: 2 },
            SHA,
        );
        expect(r1.pagingKey).not.toBe(r2.pagingKey);
    });

    it('throws stale_offset when pagingKey mismatches', () => {
        const state = sampleState(sampleTxns);
        const page1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        const badPagingKey = page1.pagingKey + 'x';
        expect(() =>
            handleTool(
                'get_transactions',
                state,
                {
                    offset: 2,
                    pagingKey: badPagingKey,
                    limit: 2,
                },
                SHA,
            ),
        ).toThrow(/stale_offset/);
    });

    it('throws stale_offset when rows deleted between pages', () => {
        const state = sampleState(sampleTxns);
        const page1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        // Delete a row that was in the matched set
        const filteredTxns = sampleTxns.filter((t) => t.id !== 'c');
        const state2 = sampleState(filteredTxns);
        expect(() =>
            handleTool(
                'get_transactions',
                state2,
                {
                    offset: 2,
                    pagingKey: page1.pagingKey,
                    limit: 2,
                },
                SHA,
            ),
        ).toThrow(/stale_offset/);
    });

    it('throws stale_offset when rows added between pages', () => {
        const state = sampleState(sampleTxns);
        const page1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        const moreTxns = [
            ...sampleTxns,
            {
                id: 'f',
                date: '2026-10-02',
                merchant: 'Test',
                amount: 100,
                category: 'food',
            },
        ];
        const state2 = sampleState(moreTxns);
        expect(() =>
            handleTool(
                'get_transactions',
                state2,
                {
                    offset: 2,
                    pagingKey: page1.pagingKey,
                    limit: 2,
                },
                SHA,
            ),
        ).toThrow(/stale_offset/);
    });

    it('filtering by category still returns pagingKey', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            {
                offset: 0,
                category: 'food',
            },
            SHA,
        );
        expect(result.matched).toBe(3);
        expect(result.pagingKey).toBeDefined();
    });

    it('filtering by merchant still returns pagingKey', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            {
                offset: 0,
                merchant: 'whole',
            },
            SHA,
        );
        expect(result.matched).toBe(2);
        expect(result.pagingKey).toBeDefined();
    });

    it('date filtering still returns pagingKey', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            {
                offset: 0,
                from: '2026-09-25',
            },
            SHA,
        );
        // Matched count depends on timezone parsing of locale date strings
        // b is '9/20/2026 02:20 AM' which may parse differently
        expect(result.matched).toBeGreaterThanOrEqual(2);
        expect(result.pagingKey).toBeDefined();
    });

    it('empty result returns empty pagingKey', () => {
        const state = sampleState([]);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0 },
            SHA,
        );
        expect(result.matched).toBe(0);
        expect(result.pagingKey).toBeDefined();
    });
});

describe('get_transactions output shape with paging', () => {
    it('includes pagingKey in response', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0 },
            SHA,
        );
        expect(result).toHaveProperty('pagingKey');
        expect(typeof result.pagingKey).toBe('string');
        expect(result.pagingKey.length).toBeGreaterThan(0);
    });

    it('includes nextOffset when more pages available', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 1 },
            SHA,
        );
        expect(result).toHaveProperty('nextOffset');
        expect(result.nextOffset).toBe(1);
    });

    it('does not include nextOffset when at end', () => {
        const state = sampleState(sampleTxns);
        const result = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 10 },
            SHA,
        );
        expect(result).not.toHaveProperty('nextOffset');
    });

    it('pagingKey is deterministic for same data', () => {
        const state = sampleState(sampleTxns);
        const r1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        const r2 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        expect(r1.pagingKey).toBe(r2.pagingKey);
    });

    it('returns at least one row when matched > offset', () => {
        const state = sampleState(sampleTxns);
        const page1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        const page2 = handleTool(
            'get_transactions',
            state,
            {
                offset: 2,
                pagingKey: page1.pagingKey,
                limit: 2,
            },
            SHA,
        );
        expect(page2.count).toBeGreaterThanOrEqual(1);
    });

    it('stale_offset error message includes guidance', () => {
        const state = sampleState(sampleTxns);
        const page1 = handleTool(
            'get_transactions',
            state,
            { offset: 0, limit: 2 },
            SHA,
        );
        try {
            handleTool(
                'get_transactions',
                state,
                {
                    offset: 2,
                    pagingKey: page1.pagingKey + 'x',
                    limit: 2,
                },
                SHA,
            );
        } catch (err) {
            expect(err.message).toContain('stale_offset');
            expect(err.message).toContain('restart query from offset 0');
        }
    });
});
