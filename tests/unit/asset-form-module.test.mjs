import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('Unified asset form native module wiring', () => {
    it('exposes initUnifiedAssetForm on window', () => {
        const source = readFileSync(
            new URL('../../app/lib/managers/asset-form.js', import.meta.url),
            'utf8',
        );
        expect(source).toContain(
            'window.initUnifiedAssetForm = initUnifiedAssetForm;',
        );
    });

    it('loads as a native module before app.js', () => {
        const html = readFileSync(
            new URL('../../app/index.html', import.meta.url),
            'utf8',
        );
        const assetFormTag =
            '<script type="module" src="lib/managers/asset-form.js"></script>';
        const appTag =
            '<script defer src="app.js"></script>';
        expect(html).toContain(assetFormTag);
        expect(html).toContain(appTag);
        expect(html.indexOf(assetFormTag)).toBeLessThan(html.indexOf(appTag));
    });
});