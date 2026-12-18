import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const mitigations = require('../../app/lib/chaos-mitigations.js');
const FC = require('../../app/lib/chaos-events.js');

describe('chaos mitigations split (#851)', () => {
    it('exposes the same mitigation list through chaos-events', () => {
        expect(FC.MITIGATIONS).toBe(mitigations);
        expect(mitigations.length).toBeGreaterThan(0);
        const ids = mitigations.map((m) => m.id);
        expect(new Set(ids).size).toBe(ids.length);
    });
});
