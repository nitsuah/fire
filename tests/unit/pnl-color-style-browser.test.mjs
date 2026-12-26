import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, it, expect } from 'vitest';
import { pnlColorStyle } from '../../app/lib/finance-core.js';

// html-utils.js is a classic browser script, so load it into a bare context.
const context = vm.createContext({});
vm.runInContext(
    readFileSync(
        new URL('../../app/lib/html-utils.js', import.meta.url),
        'utf8',
    ),
    context,
);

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

    it('is no longer declared in app.js', () => {
        const app = readFileSync(
            new URL('../../app/app.js', import.meta.url),
            'utf8',
        );
        expect(app).not.toContain('function pnlColorStyle');
    });
});
