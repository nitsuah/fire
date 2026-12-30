// Wiring for the files split out of tables/dashboard.js and projections.js
// (#788): the service worker precaches them, and each loads after the file it
// was split from, so a stale cached pre-split copy keeps working.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import { scriptsInPageOrder } from './load-classic-scripts.mjs';

const read = (rel) =>
    fs.readFileSync(new URL(`../../app/${rel}`, import.meta.url), 'utf8');

const SPLITS = [
    ['lib/tables/dashboard.js', 'lib/tables/diversification-tips.js'],
    ['lib/projections.js', 'lib/projections-controls.js'],
];

// Later splits of files that declare `const`s at the top level.
const LATER_SPLITS = [
    'lib/spending-parsing.js',
    'lib/projection-mitigations.js',
    'lib/charts/projection-annotations.js',
    'lib/side-gig-plaid-badge.js',
    'lib/chaos-simulate.js',
];

describe('dashboard and projections split wiring', () => {
    it.each(SPLITS)('loads %s directly before %s', (original, part) => {
        const scripts = scriptsInPageOrder(/^lib\//);
        expect(scripts.indexOf(part)).toBe(scripts.indexOf(original) + 1);
        expect(read('sw.js')).toContain(`'/${part}'`);
    });

    it.each(LATER_SPLITS)('loads and precaches %s', (part) => {
        expect(scriptsInPageOrder(/^lib\//)).toContain(part);
        expect(read('sw.js')).toContain(`'/${part}'`);
    });

    it.each(SPLITS)(
        'still runs a stale cached %s beside %s',
        (original, part) => {
            // The stand-in for the cached pre-split file declares everything
            // both files declare, as that file did.
            const stale = [original, part].map(read).join('\n;\n');
            const context = vm.createContext({
                window: {},
                localStorage: { getItem: () => null, setItem() {} },
            });
            vm.runInContext(stale, context, { filename: original });
            expect(() => vm.runInContext(read(part), context)).toThrow(
                /already been declared/,
            );
        },
    );

    it('keeps the tip catalogue free of inline handlers and styles', () => {
        const source = read('lib/tables/diversification-tips.js');
        expect(source).not.toMatch(/\bon(?:click|change)\s*=/i);
        expect(source).not.toMatch(/\bstyle\s*=/i);
    });
});
