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
        // Match whole script elements (open tag through close tag), so a
        // <template> carrying the same attributes cannot satisfy the check.
        const assetFormTag =
            /<\s*script\b[^>]*\btype="module"[^>]*\bsrc="lib\/managers\/asset-form\.js"[^>]*>\s*<\/\s*script\s*>/;
        const appTag =
            /<\s*script\b[^>]*\bdefer\b[^>]*\bsrc="app\.js"[^>]*>\s*<\/\s*script\s*>/;
        expect(html).toMatch(assetFormTag);
        expect(html).toMatch(appTag);
        expect(html.search(assetFormTag)).toBeLessThan(html.search(appTag));
    });
});
