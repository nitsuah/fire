// The service worker is network-first with a cache fallback, so on the first
// load after a deploy one failed request can serve the cached pre-split file
// beside the new split files. The cached file declares the same top-level
// names, so it must run first: the browser then rejects the new files and the
// old, complete one keeps working (#788).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import { scriptsInPageOrder } from './load-classic-scripts.mjs';

const read = (rel) =>
    fs.readFileSync(new URL(`../../app/${rel}`, import.meta.url), 'utf8');

// Run the page's scripts with `original` answered from a stale cache. The
// stand-in for the cached file is every split file in one script, which
// declares what the pre-split file declared. Like a browser, a script that
// fails to load does not stop the ones after it.
function loadWithStale(pattern, original) {
    const scripts = scriptsInPageOrder(pattern);
    const stale = scripts.map(read).join('\n;\n');
    const context = vm.createContext({ window: {} });
    const failed = [];
    for (const src of scripts) {
        try {
            vm.runInContext(src === original ? stale : read(src), context);
        } catch (err) {
            failed.push([src, err.name]);
        }
    }
    return { context, failed, scripts };
}

describe('a stale cached pre-split script beside the new split files', () => {
    it.each([
        [/^lib\/side-gig[a-z-]*\.js$/, 'lib/side-gig.js', 'initSideGigManager'],
        [/^lib\/layout-[a-z-]*\.js$/, 'lib/layout-manager.js', 'LayoutManager'],
    ])('still runs %s', (pattern, original, name) => {
        const { context, failed, scripts } = loadWithStale(pattern, original);
        expect(failed.map(([src]) => src)).not.toContain(original);
        expect(vm.runInContext(`typeof ${name}`, context)).not.toBe(
            'undefined',
        );
        expect(scripts[0]).toBe(original);
    });
});
