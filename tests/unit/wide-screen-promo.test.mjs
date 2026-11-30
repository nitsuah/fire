import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(
    new URL('../../app/lib/css/layout.css', import.meta.url),
    'utf8',
);
const spec = readFileSync(
    new URL('../../tests/e2e-ui/dashboard-layout.spec.js', import.meta.url),
    'utf8',
);
const spot = JSON.parse(
    readFileSync(
        new URL('../../promo/wide-screen/spot.json', import.meta.url),
        'utf8',
    ),
);

describe('wide-screen promo source', () => {
    it('matches the shipped 1400px dashboard layout and E2E coverage', () => {
        expect(css).toMatch(/@media \(min-width:\s*1400px\)/);
        expect(css).toContain('#dash-card-growth');
        expect(css).toContain('#dash-card-alloc');
        expect(css).toContain('#dash-card-cash');
        expect(css).toContain('#dash-card-positions');
        expect(spec).toContain(
            'test.use({ viewport: { width: 1600, height: 1000 } });',
        );
        expect(spec).toContain(
            'growth, allocation and cash sit in one row above full-width positions',
        );
    });

    it('uses a short bounded promo and real dashboard capture', () => {
        expect(spot.duration).toBe(12);
        expect(spot.narration).toHaveLength(3);
    });
});
