import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const seed = readFileSync(
    new URL('../../promo/demo-seed.js', import.meta.url),
    'utf8',
);
const capture = readFileSync(
    new URL('../../promo/capture.js', import.meta.url),
    'utf8',
);
const spot = JSON.parse(
    readFileSync(
        new URL('../../promo/vehicle-estimates/spot.json', import.meta.url),
        'utf8',
    ),
);

describe('vehicle estimate promo fixture', () => {
    it('uses a fictional purchase price without adding a VIN', () => {
        expect(seed).toMatch(/purchasePrice:\s*24000/);
        expect(seed).not.toMatch(/vin:\s*['"]?[A-HJ-NPR-Z0-9]{17}/i);
    });

    it('captures the real estimate overlay and has a bounded narrated spot', () => {
        expect(capture).toContain('#veh-est-btn-car');
        expect(capture).toContain('vehicle-estimate.png');
        expect(spot.duration).toBe(12);
        expect(spot.narration).toHaveLength(3);
    });
});
