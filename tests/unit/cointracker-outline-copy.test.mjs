// CoinTracker outline copy updated to reflect that field names are kept
import { readFileSync } from 'fs';
import { describe, it, expect } from 'vitest';

describe('cointracker outline copy', () => {
    it('contains updated summary text', () => {
        const content = readFileSync('app/lib/cointracker.js', 'utf8');
        expect(content).toContain('values are replaced by their types');
        expect(content).toContain('field names are kept');
        expect(content).toContain('read it through before sharing');
        expect(content).not.toContain('names or addresses');
    });
});
