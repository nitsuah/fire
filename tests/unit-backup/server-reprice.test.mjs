import { describe, it, expect } from 'vitest';
import { collectLiveQuotes } from '../../app/lib/server-reprice.js';

const NOW = new Date('2024-01-01T00:00:00.000Z');

describe('collectLiveQuotes', () => {
    it('empty state gives empty results', async () => {
        const result = await collectLiveQuotes(
            { importedPositions: [], customAccounts: [] },
            { now: NOW },
        );
        expect(result).toEqual({
            positions: [],
            metals: [],
            symbolsRequested: 0,
        });
    });

    it('quotes a single position and applies live quote', async () => {
        const result = await collectLiveQuotes(
            {
                importedPositions: [{ id: '1', symbol: 'AAPL', quantity: 10 }],
                customAccounts: [],
            },
            {
                now: NOW,
                quotes: async () => ({
                    AAPL: { price: 150.25, changePercent: 1.2 },
                }),
            },
        );
        expect(result).toEqual({
            positions: [
                {
                    id: '1',
                    lastPrice: 150.25,
                    dayChangePercent: 1.2,
                    priceUpdatedAt: '2024-01-01T00:00:00.000Z',
                },
            ],
            metals: [],
            symbolsRequested: 1,
        });
    });

    it('quote fetch failure returns empty positions but counts symbol', async () => {
        const result = await collectLiveQuotes(
            {
                importedPositions: [{ id: '2', symbol: 'MMM', quantity: 5 }],
                customAccounts: [],
            },
            {
                now: NOW,
                quotes: async () => {
                    throw new Error('network down');
                },
            },
        );
        expect(result).toEqual({
            positions: [],
            metals: [],
            symbolsRequested: 1,
        });
    });

    it('cash-like symbol (FCASH) is skipped, no symbols requested', async () => {
        const result = await collectLiveQuotes(
            {
                importedPositions: [
                    { id: '3', symbol: 'FCASH', quantity: 1000 },
                ],
                customAccounts: [],
            },
            {
                now: NOW,
                quotes: async () => ({
                    FCASH: { price: 1, changePercent: 0 },
                }),
            },
        );
        expect(result).toEqual({
            positions: [],
            metals: [],
            symbolsRequested: 0,
        });
    });

    it('metal account gets spot price and payout pct', async () => {
        const result = await collectLiveQuotes(
            {
                importedPositions: [],
                customAccounts: [
                    {
                        id: 'm1',
                        type: 'Metal',
                        metalType: 'Gold',
                        weightOz: 10,
                    },
                ],
            },
            {
                now: NOW,
                metalSpot: async () => ({
                    price: 2000,
                    payoutPct: 0.98,
                }),
            },
        );
        expect(result).toEqual({
            positions: [],
            metals: [
                {
                    id: 'm1',
                    spotPricePerOz: 2000,
                    payoutPct: 0.98,
                    valueLastRefreshed: '2024-01-01T00:00:00.000Z',
                },
            ],
            symbolsRequested: 0,
        });
    });

    it('metal spot failure returns empty metals', async () => {
        const result = await collectLiveQuotes(
            {
                importedPositions: [],
                customAccounts: [
                    {
                        id: 'm2',
                        type: 'Metal',
                        metalType: 'Silver',
                        weightOz: 100,
                    },
                ],
            },
            {
                now: NOW,
                metalSpot: async () => {
                    throw new Error('spot down');
                },
            },
        );
        expect(result).toEqual({
            positions: [],
            metals: [],
            symbolsRequested: 0,
        });
    });

    it('filters zero-weight metals and uses correct spot per metal type', async () => {
        const result = await collectLiveQuotes(
            {
                importedPositions: [],
                customAccounts: [
                    {
                        id: 'm3',
                        type: 'Metal',
                        metalType: 'Silver',
                        weightOz: 5,
                    },
                    {
                        id: 'm4',
                        type: 'Metal',
                        metalType: 'Gold',
                        weightOz: 0,
                    },
                ],
            },
            {
                now: NOW,
                metalSpot: async (m) => ({
                    price: m === 'silver' ? 900 : 2000,
                    payoutPct: m === 'silver' ? 0.88 : 0.95,
                }),
            },
        );
        expect(result).toEqual({
            positions: [],
            metals: [
                {
                    id: 'm3',
                    spotPricePerOz: 900,
                    payoutPct: 0.88,
                    valueLastRefreshed: '2024-01-01T00:00:00.000Z',
                },
            ],
            symbolsRequested: 0,
        });
    });
});
