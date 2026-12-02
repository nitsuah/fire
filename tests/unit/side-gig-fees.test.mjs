import { describe, it, expect } from 'vitest';
import {
    calculateMercariFeesTotal,
    calculatePoshmarkFeesTotal,
    calculateEtsyFeesTotal,
    calculateFBFeesTotal,
} from '../../app/lib/side-gig-fees.mjs';

describe('calculateMercariFeesTotal', () => {
    it('returns 0 for zero or negative base', () => {
        expect(calculateMercariFeesTotal(0, false)).toBe(0);
        expect(calculateMercariFeesTotal(-10, false)).toBe(0);
    });

    it('calculates 10% of price plus buyer shipping when sellerPaysProcessing is false', () => {
        // base = 100 + 0 (no buyerShipping provided) = 100, selling = 10, no processing fee
        expect(calculateMercariFeesTotal(100, 0, false)).toBeCloseTo(10, 10);
        // with buyerShipping = 5
        expect(calculateMercariFeesTotal(100, 5, false)).toBeCloseTo(10.5, 10);
    });

    it('adds 2.9% + $0.50 when sellerPaysProcessing is true', () => {
        // base = 100, selling = 10, processing = 100 * 0.029 + 0.5 = 3.4, total = 13.4
        expect(calculateMercariFeesTotal(100, 0, true)).toBeCloseTo(13.4, 10);
    });

    it('handles falsy arguments', () => {
        expect(calculateMercariFeesTotal(null, 0, false)).toBe(0);
        expect(calculateMercariFeesTotal(undefined, 0, false)).toBe(0);
        expect(calculateMercariFeesTotal('', 0, false)).toBe(0);
    });
});

describe('calculatePoshmarkFeesTotal', () => {
    it('$2.95 flat under $15', () => {
        expect(calculatePoshmarkFeesTotal(10)).toBe(2.95);
    });

    it('20% from $15 up', () => {
        expect(calculatePoshmarkFeesTotal(15)).toBe(3.0);
        expect(calculatePoshmarkFeesTotal(20)).toBe(4.0);
    });

    it('0 for no price', () => {
        expect(calculatePoshmarkFeesTotal(0)).toBe(0);
        expect(calculatePoshmarkFeesTotal(null)).toBe(0);
    });

    it('handles falsy arguments', () => {
        expect(calculatePoshmarkFeesTotal(undefined)).toBe(0);
        expect(calculatePoshmarkFeesTotal('')).toBe(0);
    });
});

describe('calculateEtsyFeesTotal', () => {
    it('0.20 listing + 6.5% transaction + 3% + $0.25 payment + ads rate percent of price plus shipping', () => {
        // listing = 0.2, transaction = 105 * 0.065 = 6.825, payment = 105 * 0.03 + 0.25 = 3.4, ads = 105 * 0.0001 = 0.0105
        // total = 0.2 + 6.825 + 3.4 + 0.0105 = 10.4355
        expect(calculateEtsyFeesTotal(100, 5, 0.01)).toBeCloseTo(10.4355, 10);
    });

    it('handles falsy arguments', () => {
        // When price=0, shipping=0: listing=0.2, payment=0.25, total=0.45
        expect(calculateEtsyFeesTotal(0)).toBeCloseTo(0.45, 10);
        expect(calculateEtsyFeesTotal(null)).toBeCloseTo(0.45, 10);
        expect(calculateEtsyFeesTotal(undefined)).toBeCloseTo(0.45, 10);
    });
});

describe('calculateFBFeesTotal', () => {
    it('0 unless shipped', () => {
        expect(calculateFBFeesTotal(0, false)).toBe(0);
        expect(calculateFBFeesTotal(100, false)).toBe(0); // Not shipped
    });

    it('else max(5%, $0.40)', () => {
        expect(calculateFBFeesTotal(100, true)).toBe(5); // 5% of 100 = 5, which is > 0.40
        expect(calculateFBFeesTotal(50, true)).toBeCloseTo(2.5, 10); // 5% of 50 = 2.5, which is > 0.40
        expect(calculateFBFeesTotal(5, true)).toBeCloseTo(0.40, 10); // 5% of 5 = 0.25, which is < 0.40, so use 0.40
    });

    it('handles falsy arguments', () => {
        expect(calculateFBFeesTotal(null, false)).toBe(0);
        expect(calculateFBFeesTotal(undefined, false)).toBe(0);
    });
});