import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, it, expect } from 'vitest';
import { pnlColorStyle } from '../../app/lib/finance-core.js';

const read = (rel) =>
    readFileSync(new URL(`../../app/${rel}`, import.meta.url), 'utf8');

// html-utils.js is a classic browser script, so load it into a bare context.
const context = vm.createContext({});
vm.runInContext(read('lib/html-utils.js'), context);

describe('browser pnlColorStyle (html-utils.js)', () => {
    it('is a global of the shared script', () => {
        expect(typeof context.pnlColorStyle).toBe('function');
    });

    it('matches the Node copy across the scale', () => {
        const cases = [
            [0, 50],
            [5, 0.001],
            [20, 50],
            [-20, 50],
            [1000, 50],
            [-1000, 50],
        ];
        for (const [pct, max] of cases) {
            expect(context.pnlColorStyle(pct, max)).toBe(
                pnlColorStyle(pct, max),
            );
        }
    });

    // The service worker falls back to its cache one file at a time, so a new
    // app.js can run beside an html-utils.js from before the move.
    it.each([
        ['a cached html-utils.js without it', '', 'color: var(--text-muted);'],
        [
            'the current html-utils.js',
            read('lib/html-utils.js'),
            context.pnlColorStyle(20, 50),
        ],
    ])('app.js runs beside %s', (_, htmlUtils, expected) => {
        const page = vm.createContext({
            document: { addEventListener() {} },
            FireQuickStartFacts: {},
        });
        page.window = page;
        vm.runInContext(htmlUtils, page);
        vm.runInContext(read('app.js'), page);
        expect(page.pnlColorStyle(20, 50)).toBe(expected);
    });

    it('is no longer declared in app.js', () => {
        const app = read('app.js');
        expect(app).not.toContain('function pnlColorStyle');
    });
});
