// @ts-check
/* global saveState */
const { test, expect } = require('@playwright/test');

async function accept(page) {
    const button = page.getByRole('button', {
        name: /I Understand.*Continue/i,
    });
    await button.waitFor({ state: 'visible' });
    await button.click();
}

test('the hosted site stops calling /api/state once it knows', async ({
    page,
}) => {
    const calls = [];
    await page.route('**/api/state', (route) => {
        calls.push(route.request().method());
        return route.fulfill({
            status: 404,
            contentType: 'application/json',
            body: '{"error":"Not found"}',
        });
    });
    await page.goto('/');
    await accept(page);
    await expect.poll(() => calls.length).toBe(1);
    await page.evaluate(() => saveState());
    expect(calls).toEqual(['GET']);
});

test.describe('at phone width', () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test('menu, header and calculator controls are at least 44px', async ({
        page,
    }) => {
        await page.goto('/');
        await accept(page);
        // Polled: panels and the drawer scale in, so the first read can be short.
        const check = async (selector) => {
            const target = page.locator(selector).first();
            for (const side of ['height', 'width']) {
                await expect
                    .poll(async () => (await target.boundingBox())[side], {
                        message: `${selector} ${side}`,
                    })
                    .toBeGreaterThanOrEqual(44);
            }
        };
        await check('#sidebar-collapse-btn');
        await check('#notif-bell-btn');
        await check('.period-btn:visible');
        await page.locator('#sidebar-collapse-btn').click();
        await check('#btn-tab-sidegig');
        await page.locator('#btn-tab-sidegig').click();
        await check('.platform-tab-btn');
    });
});
