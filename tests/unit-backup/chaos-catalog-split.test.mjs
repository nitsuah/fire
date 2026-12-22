import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const catalog = require('../../app/lib/chaos-catalog.js');
const life = require('../../app/lib/chaos-catalog-life.js');

describe('chaos catalog split (#847)', () => {
    it('keeps all 37 events once, with the life file at the end', () => {
        expect(catalog).toHaveLength(37);
        expect(life.length).toBeGreaterThan(0);
        expect(catalog.slice(-life.length)).toEqual(life);
        expect(new Set(catalog.map((e) => e.id)).size).toBe(37);
    });

    it('resolves every chain follow-up to a catalog id', () => {
        const ids = new Set(catalog.map((e) => e.id));
        for (const event of catalog) {
            for (const link of event.chain || []) {
                expect(ids.has(link.id)).toBe(true);
            }
        }
    });
});
