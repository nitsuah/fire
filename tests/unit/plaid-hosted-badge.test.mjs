import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = { window: {}, document: { addEventListener() {} } };
vm.runInNewContext(
    readFileSync(
        new URL('../../app/lib/side-gig-plaid-badge.js', import.meta.url),
        'utf8',
    ),
    context,
);

const unconfigured = { configured: false, connected: false, itemCount: 0 };

describe('plaidStatusBadge without Plaid credentials', () => {
    it('hosted: unavailable, no server settings, Link hidden', () => {
        const badge = context.plaidStatusBadge({
            ...unconfigured,
            hosted: true,
        });
        expect(badge.label).toBe(
            'Plaid is not available on the hosted site. Import a CSV instead',
        );
        // checkPlaidConnection reads `linkable` to hide the Link button.
        expect(badge.linkable).toBe(false);
    });

    it('self-hosted: keeps the configuration message, Link hidden', () => {
        const badge = context.plaidStatusBadge(unconfigured);
        expect(badge.label).toContain('PLAID_CLIENT_ID');
        expect(badge.linkable).toBe(false);
    });
});
