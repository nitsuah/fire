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
const compose = readFileSync(
    new URL('../../promo/claude-skills/compose.html', import.meta.url),
    'utf8',
);

describe('Claude skills promo source', () => {
    it('uses the three shipped skill names and their documented purpose', () => {
        for (const name of [
            'fire-coach',
            'reseller-autopilot',
            'passive-income-lab',
        ])
            expect(readme).toContain(name);
        expect(readme).toContain("checks the user's runway first");
        expect(readme).toContain('drafts platform-specific listings');
        for (const name of [
            'fire-coach',
            'reseller-autopilot',
            'passive-income-lab',
        ])
            expect(compose).toContain(name);
        expect(compose).toContain('FIRE playbook, live read-only numbers');
        expect(compose).toContain('Sold comps, platform-fee comparisons');
        expect(compose).toContain(
            'Runway-first ideas, realistic effort and capital',
        );
    });

    it('keeps the promo duration and narration bounded', () => {
        expect(spot.duration).toBe(15);
        expect(spot.narration).toHaveLength(3);
        const narration = spot.narration
            .map(({ say }) => say)
            .join(' ');
        expect(narration).toContain('Fire Coach explains your plan');
        expect(narration).toContain('prices and drafts listings');
        expect(narration).toContain('checks runway before planning');
    });
});
