import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(
    new URL('../../skills/README.md', import.meta.url),
    'utf8',
);
const spot = JSON.parse(
    readFileSync(
        new URL('../../promo/claude-skills/spot.json', import.meta.url),
        'utf8',
    ),
);

describe('Claude skills promo source', () => {
    it('uses the three shipped skill names and their documented purpose', () => {
        for (const name of [
            'fire-coach',
            'reseller-autopilot',
            'passive-income-lab',
        ])
            expect(readme).toContain(name);
        expect(readme).toContain('checks the user\'s runway first');
        expect(readme).toContain('drafts platform-specific listings');
    });

    it('keeps the promo duration and narration bounded', () => {
        expect(spot.duration).toBe(15);
        expect(spot.narration).toHaveLength(3);
    });
});
