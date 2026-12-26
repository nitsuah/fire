import { describe, it, expect, vi, afterEach } from 'vitest';
import { handleGetSideGigIncome } from '../../app/lib/mcp-tools-side-gig.mjs';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.VINAUDIT_API_KEY;
    delete process.env.VEHICLE_VALUE_API_KEY;
    delete process.env.VEHICLE_VALUE_PROVIDER;
});

describe('handleGetSideGigIncome', () => {
    test('returns full list when limit is 200', () => {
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
        expect(result.entries).toHaveLength(5);
        expect(result.entries).toEqual(ledger);
        expect(result.byPlatform).toEqual({
            Rideshare: { count: 2, gross: 600, net: 200 },
            Delivery: { count: 1, gross: 200, net: 0 },
            Airbnb: { count: 1, gross: 300, net: 100 },
            OtherService: { count: 1, gross: 400, net: 200 },
        });
        expect(result.totalNet).toBe(500);
        expect(result.count).toBe(5);
        expect(result.truncated).toBe(false);
    });

    test('caps entries at limit 1', () => {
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
            { limit: 1 },
        );
        expect(result.entries).toHaveLength(1);
        expect(result.entries[0]).toEqual(ledger[0]);
        expect(result.truncated).toBe(true);
    });

    test('returns full list when limit is 1000', () => {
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
            { limit: 1000 },
        );
        expect(result.entries).toHaveLength(5);
        expect(result.entries).toEqual(ledger);
        expect(result.truncated).toBe(false);
    });

    test('returns empty list when ledger is empty', () => {
        const result = handleGetSideGigIncome(
            { sideGigLedger: [] },
            { limit: 200 },
        );
        expect(result.entries).toHaveLength(0);
        expect(result.byPlatform).toEqual({});
        expect(result.totalNet).toBe(0);
        expect(result.count).toBe(0);
        expect(result.truncated).toBe(false);
    });

    test('applies limit and year filter', () => {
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
        const result = handleGetSideGigIncome(
            { sideGigLedger: ledger },
            { limit: 1000, year: '2023' },
        );
        expect(result.entries).toHaveLength(4);
        expect(result.truncated).toBe(false);
    });

    test('applies limit 0 and returns only first entry', () => {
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
            { limit: 0 },
        );
        expect(result.entries).toHaveLength(1);
        expect(result.entries[0]).toEqual(ledger[0]);
        expect(result.truncated).toBe(true);
    });
});
