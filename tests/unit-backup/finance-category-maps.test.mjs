import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const maps = require('../../app/lib/finance-category-maps.js');
const parsing = require('../../app/lib/finance-parsing.js');

describe('finance category maps (#849)', () => {
    it('keeps the category tables populated', () => {
        expect(Object.keys(maps.CHASE_CATEGORY_MAP).length).toBe(16);
        expect(
            Object.keys(maps.CAPITALONE_CATEGORY_MAP).length,
        ).toBeGreaterThan(5);
        expect(maps.FALLBACK_KEYWORD_MAP.length).toBe(5);
        expect(Object.keys(maps.PLAID_CATEGORY_MAP).length).toBeGreaterThan(20);
        expect(
            Object.keys(maps.PLAID_PRIMARY_CATEGORY_MAP).length,
        ).toBeGreaterThan(5);
    });

    it('re-exports the same table objects from finance-parsing', () => {
        expect(parsing.CHASE_CATEGORY_MAP).toBe(maps.CHASE_CATEGORY_MAP);
        expect(parsing.CAPITALONE_CATEGORY_MAP).toBe(
            maps.CAPITALONE_CATEGORY_MAP,
        );
        expect(parsing.PLAID_CATEGORY_MAP).toBe(maps.PLAID_CATEGORY_MAP);
        expect(parsing.PLAID_PRIMARY_CATEGORY_MAP).toBe(
            maps.PLAID_PRIMARY_CATEGORY_MAP,
        );
    });
});
