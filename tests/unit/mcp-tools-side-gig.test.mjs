import { describe, expect } from './test-utils.js';
import { handleGetSideGigIncome } from '../../app/lib/mcp-tools-side-gig.mjs';

describe('handleGetSideGigIncome', () => {
    test('returns full ledger when limit exceeds entries', () => {
        const ledger = [
            { category: 'Rideshare', platform: 'Uber', net: 50, revenue: 100 },
            {
                category: 'Delivery',
                platform: 'DoorDash',
                net: 0,
                revenue: 200,
            },
            { platform: 'Airbnb', net: 100, revenue: 300 },
            { category: 'OtherService', net: 200, revenue: 400 },
            { category: 'Rideshare', platform: 'Lyft', net: 150, revenue: 500 },
        ];
        const result = handleGetSideGigIncome(
            { sideGigLedger: ledger },
            { limit: 200 },
        );
        expect(result.entries).toEqual(ledger);
        expect(result.truncated).toBe(false);
        expect(result.totalNet).toBe(500);
        expect(result.count).toBe(5);
        expect(result.byPlatform).toEqual({
            Rideshare: { count: 2, gross: 600, net: 200 },
            Delivery: { count: 1, gross: 200, net: 0 },
            Airbnb: { count: 1, gross: 300, net: 100 },
            OtherService: { count: 1, gross: 400, net: 200 },
        });
    });

    test('applies limit and truncates entries', () => {
        const ledger = [
            { category: 'Rideshare', platform: 'Uber', net: 50, revenue: 100 },
            {
                category: 'Delivery',
                platform: 'DoorDash',
                net: 0,
                revenue: 200,
            },
            { platform: 'Airbnb', net: 100, revenue: 300 },
            { category: 'OtherService', net: 200, revenue: 400 },
            { category: 'Rideshare', platform: 'Lyft', net: 150, revenue: 500 },
        ];
        const result = handleGetSideGigIncome(ledger, { limit: 1 });
        expect(result.entries).toEqual([
            { category: 'Rideshare', platform: 'Uber', net: 50, revenue: 100 },
        ]);
        expect(result.truncated).toBe(true);
        expect(result.totalNet).toBe(500);
        expect(result.count).toBe(5);
        expect(result.byPlatform).toEqual({
            Rideshare: { count: 2, gross: 600, net: 200 },
            Delivery: { count: 1, gross: 200, net: 0 },
            Airbnb: { count: 1, gross: 300, net: 100 },
            OtherService: { count: 1, gross: 400, net: 200 },
        });
    });

    test('applies limit and truncates entries with limit 0', () => {
        const ledger = [
            { category: 'Rideshare', platform: 'Uber', net: 50, revenue: 100 },
            {
                category: 'Delivery',
                platform: 'DoorDash',
                net: 0,
                revenue: 200,
            },
            { platform: 'Airbnb', net: 100, revenue: 300 },
            { category: 'OtherService', net: 200, revenue: 400 },
            { category: 'Rideshare', platform: 'Lyft', net: 150, revenue: 500 },
        ];
        const result = handleGetSideGigIncome(ledger, { limit: 0 });
        expect(result.entries).toEqual([
            { category: 'Rideshare', platform: 'Uber', net: 50, revenue: 100 },
        ]);
        expect(result.truncated).toBe(true);
        expect(result.totalNet).toBe(500);
        expect(result.count).toBe(5);
        expect(result.byPlatform).toEqual({
            Rideshare: { count: 2, gross: 600, net: 200 },
            Delivery: { count: 1, gross: 200, net: 0 },
            Airbnb: { count: 1, gross: 300, net: 100 },
            OtherService: { count: 1, gross: 400, net: 200 },
        });
    });

    test('returns empty result for empty ledger', () => {
        const ledger = [];
        const result = handleGetSideGigIncome(ledger, { limit: 200 });
        expect(result.entries).toEqual([]);
        expect(result.truncated).toBe(false);
        expect(result.totalNet).toBe(0);
        expect(result.count).toBe(0);
        expect(result.byPlatform).toEqual({});
    });

    test('applies year filter and limit', () => {
        const ledger = [
            {
                category: 'Rideshare',
                platform: 'Uber',
                net: 50,
                revenue: 100,
                year: 2023,
            },
            {
                category: 'Delivery',
                platform: 'DoorDash',
                net: 0,
                revenue: 200,
                year: 2023,
            },
            { platform: 'Airbnb', net: 100, revenue: 300, year: 2022 },
            { category: 'OtherService', net: 200, revenue: 400, year: 2023 },
            {
                category: 'Rideshare',
                platform: 'Lyft',
                net: 150,
                revenue: 500,
                year: 2023,
            },
        ];
        const result = handleGetSideGigIncome(ledger, {
            limit: 1000,
            year: '2023',
        });
        expect(result.entries).toEqual(ledger.filter((e) => e.year === 2023));
        expect(result.truncated).toBe(false);
        expect(result.totalNet).toBe(500);
        expect(result.count).toBe(4);
        expect(result.byPlatform).toEqual({
            Rideshare: { count: 2, gross: 600, net: 200 },
            Delivery: { count: 1, gross: 200, net: 0 },
            Airbnb: { count: 0, gross: 0, net: 0 },
            OtherService: { count: 1, gross: 400, net: 200 },
        });
    });
});
