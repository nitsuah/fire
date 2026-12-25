import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('ENS lookup native module wiring', () => {
    it('imports fetchJson instead of relying on the window bridge', () => {
        const source = readFileSync(
            new URL('../../app/lib/managers/ens-lookup.js', import.meta.url),
            'utf8',
        );
        expect(
            source.startsWith("import { fetchJson } from '../fetch-utils.js';"),
        ).toBe(true);
        expect(source).toContain('await fetchJson(');
    });

    it('loads after fetch-utils.js as a native module', () => {
        const html = readFileSync(
            new URL('../../app/index.html', import.meta.url),
            'utf8',
        );
        // Match whole script elements (open tag through close tag), so a
        // <template> carrying the same attributes cannot satisfy the check.
        const fetchTag =
            /<\s*script\b[^>]*\btype="module"[^>]*\bsrc="lib\/fetch-utils\.js"[^>]*>\s*<\/\s*script\s*>/;
        const ensTag =
            /<\s*script\b[^>]*\btype="module"[^>]*\bsrc="lib\/managers\/ens-lookup\.js"[^>]*>\s*<\/\s*script\s*>/;
        expect(html).toMatch(fetchTag);
        expect(html).toMatch(ensTag);
        expect(html.search(fetchTag)).toBeLessThan(html.search(ensTag));
    });
});
