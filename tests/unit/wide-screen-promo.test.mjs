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
const capture = readFileSync(
    new URL('../../promo/capture.js', import.meta.url),
    'utf8',
);
const pipeline = readFileSync(
    new URL('../../promo/pipeline.sh', import.meta.url),
    'utf8',
);
const compose = readFileSync(
    new URL('../../promo/wide-screen/compose.html', import.meta.url),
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
        const wideScreenLayout = css.match(
            /@media \\(min-width:\\s*1400px\\) \\{([\\s\\S]*?)\\n\\}/,
        )?.[1];
        expect(wideScreenLayout).toBeDefined();
        expect(wideScreenLayout).toMatch(
            /\\.dashboard-body\\s*\\{[^}]*grid-template-columns:\\s*repeat\\(3,\\s*minmax\\(0,\\s*1fr\\)\\)/,
        );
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

    it('connects the real capture, composition, and bounded scene timeline', () => {
        expect(capture).toContain('$' + '{C}/dash.png');
        expect(compose).toContain('src="crops/dash.png"');
        expect(pipeline).toContain('cp -r /out/capture/crops "$W/crops"');
        expect(spot.duration).toBe(12);
        expect(spot.scenes).toHaveLength(3);
        expect(spot.scenes.at(-1)).toEqual(['s3', 9, 12]);
        expect(spot.narration).toHaveLength(3);
    });
});
