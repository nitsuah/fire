import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(
    new URL('../../app/index.html', import.meta.url),
    'utf8',
);
const capture = readFileSync(
    new URL('../../promo/capture.js', import.meta.url),
    'utf8',
);
const spot = JSON.parse(
    readFileSync(
        new URL('../../promo/metric-tooltips/spot.json', import.meta.url),
        'utf8',
    ),
);

describe('metric tooltip promo source', () => {
    it('captures the shipped SWR, Coast FIRE, and Lean/Fat FIRE definitions', () => {
        expect(html).toContain(
            'data-tip="The percentage you can safely withdraw',
        );
        expect(html).toContain('data-tip="Coast FIRE: the amount where');
        expect(html).toContain(
            'data-tip="Lean FIRE: retire on a minimal budget',
        );
        expect(capture).toContain('metric-swr-tip.png');
        expect(capture).toContain('metric-coast-tip.png');
        expect(capture).toContain('metric-lean-fat-tip.png');
        expect(capture).toContain(
            '#tab-projections .milestone-header-actions .info-tip:nth-of-type(1)',
        );
        expect(capture).toContain(
            '#tab-projections .milestone-header-actions .info-tip:nth-of-type(2)',
        );
    });

    it('activates the Projections tab and settings before the first tooltip capture', () => {
        const helper = capture.indexOf('const captureMetricTip');
        const firstCall = capture.indexOf('await captureMetricTip(');
        expect(helper).toBeGreaterThan(-1);
        expect(firstCall).toBeGreaterThan(helper);
        // Last tab click and settings toggle before the helper is defined.
        const tab = capture.lastIndexOf(
            "page.click('#btn-tab-projections')",
            helper,
        );
        const toggle = capture.lastIndexOf('#proj-settings-toggle', helper);
        const ready = capture.indexOf("'#proj-swr'", toggle);
        expect(tab).toBeGreaterThan(-1);
        expect(toggle).toBeGreaterThan(tab);
        expect(ready).toBeGreaterThan(toggle);
        expect(ready).toBeLessThan(helper);
    });

    it('keeps the promo bounded and source-based', () => {
        expect(spot.duration).toBe(15);
        expect(spot.narration).toHaveLength(3);
    });
});
