// @ts-check
const { test, expect } = require('@playwright/test');

const SPLIT = [
    'lib/projections-controls.js',
    'lib/tables/diversification-tips.js',
];

// The offline cache can answer a navigation with pre-split HTML while the new
// scripts arrive from the network. That HTML has no tag for the split-out files.
test('pre-split HTML with the new scripts still starts', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let stripped = 0;
    await page.route(
        (url) => url.pathname === '/',
        async (route) => {
            const response = await route.fetch();
            let body = await response.text();
            for (const src of SPLIT) {
                const tag = new RegExp(`<script defer src="${src}"></script>`);
                if (tag.test(body)) stripped += 1;
                body = body.replace(tag, '');
            }
            await route.fulfill({ response, body });
        },
    );
    await page.goto('/');
    expect(stripped).toBe(SPLIT.length);
    for (const src of SPLIT) {
        await expect(page.locator(`script[src="${src}"]`)).toHaveCount(1);
    }
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    typeof initProjectionsManager === 'function' &&
                    typeof DIVERSIFICATION_TIPS !== 'undefined',
            ),
        )
        .toBe(true);
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
});
