// Behaviour of CoinTracker response normalization beyond the characterization
// snapshots: cases fixed during the review of the module split (#788).
import { describe, it, expect } from 'vitest';
import ct from '../../app/lib/cointracker-connector.js';

describe('non-USD base currency', () => {
    it('never stores a non-USD asset portfolio as USD', () => {
        const r = ct.normalizeWallets({
            context: { base_currency: 'EUR' },
            assets: [{ symbol: 'ETH', value: '100 EUR' }],
        });
        expect(r.wallets).toEqual([]);
        expect(r.partial).toBe(true);
        expect(r.skippedProviderIds).toEqual(['cointracker-portfolio']);
        expect(r.warnings.join(' ')).toMatch(/values in EUR/);
    });

    it('still reads a USD asset portfolio', () => {
        const r = ct.normalizeWallets({
            context: { base_currency: 'USD' },
            assets: [{ symbol: 'ETH', value: 100 }],
        });
        expect(r.wallets.map((w) => w.usdValue)).toEqual([100]);
        expect(r.partial).toBe(false);
    });
});

describe('truncated asset portfolio', () => {
    it('is partial, so rows it did not list are not removed', () => {
        for (const flags of [
            { truncated: true },
            { returned_count: 1, total_count: 3 },
        ]) {
            const r = ct.normalizeWallets({
                ...flags,
                assets: [{ symbol: 'ETH', value: 100 }],
            });
            expect(r.wallets).toHaveLength(1);
            expect(r.partial).toBe(true);
        }
    });
});

describe('truncation warning', () => {
    it('does not turn a null total_count into zero', () => {
        const r = ct.normalizeWallets({
            truncated: true,
            total_count: null,
            wallets: [{ id: 'w', name: 'W', balance: 1 }],
        });
        expect(r.partial).toBe(true);
        expect(r.warnings).toEqual([
            'CoinTracker truncated the account list; accounts not returned are kept as they were.',
        ]);
    });
});

describe('unreadable-payload outline', () => {
    it('masks keys that could identify an account', () => {
        const entry = { label: 'x' };
        const shape = ct.payloadShape({
            accounts: {
                'owner@example.com': entry,
                'My Ledger': entry,
                Cold: entry,
                ca_8f31: entry,
                '550e8400-e29b-41d4-a716-446655440000': entry,
                '+1 555 0100': entry,
                1234567: entry,
            },
        });
        expect(shape).toEqual({
            accounts: { '<key>': { label: 'string' } },
        });
    });

    it('keeps field names, so the parser can still be fixed', () => {
        expect(
            Object.keys(
                ct.payloadShape({
                    base_currency: 1,
                    byAddress: 1,
                    net_worth: 1,
                    '0x1234567890abcdef': 1,
                }),
            ),
        ).toEqual(['base_currency', 'byAddress', 'net_worth', '<address>']);
    });
});
