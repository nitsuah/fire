// @ts-check
/* global state, renderDashboardTopPositionsTable, renderDiversificationSuggestions */
const { test, expect } = require('@playwright/test');

async function dismissPrivacyModal(page) {
    // Every test gets a fresh browser context (no localStorage consent), so
    // the modal always renders — wait for it rather than a single immediate
    // visibility check, which was racing the modal's own render/animation.
    const continueBtn = page.getByRole('button', {
        name: /I Understand.*Continue/i,
    });
    try {
        await continueBtn.waitFor({ state: 'visible', timeout: 5000 });
    } catch (err) {
        // Only swallow the expected "never became visible in time" case
        // (consent already persisted, so the modal legitimately never
        // renders) — an unrelated locator failure should still fail setup
        // loudly rather than let tests silently run against a blocked page.
        if (err.name === 'TimeoutError') return;
        throw err;
    }
    await continueBtn.click();
}

test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await dismissPrivacyModal(page);
});

async function seedCashAccount(page, name, value) {
    await page.locator('#btn-tab-financial').click();
    await page.locator('[data-ua-tab="account"]').click();
    await page.locator('#acc-name').fill(name);
    await page.locator('#acc-type').selectOption('Cash');
    await page.locator('#acc-val').fill(value);
    const saveResponse = page.waitForResponse((r) =>
        r.url().includes('/api/state'),
    );
    await page.locator('#form-custom-account button[type="submit"]').click();
    await saveResponse;
}

test.describe('Summary bar — narrow width collapses to a single bar', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('shows only the FIRE/net-worth bar; tooltip lists breakdown, income and spend', async ({
        page,
    }) => {
        await page.locator('#sidebar-collapse-btn').click();
        await seedCashAccount(page, 'E2E Compact Seed', '50000');
        await page.locator('#sidebar-collapse-btn').click();
        await page.locator('#btn-tab-dashboard').click();

        await expect(page.locator('#compact-fire-bar')).toBeVisible();
        await expect(page.locator('#compact-fire-bar')).toHaveAttribute(
            'aria-valuetext',
            /^\d+\.\d% of FIRE target$/,
        );
        await expect(page.locator('#cfb-pct')).toHaveText(/^\d+\.\d%$/);
        await expect(page.locator('#banner-networth')).toHaveCount(0);
        await expect(page.locator('#banner-gross-income')).toBeHidden();
        await expect(page.locator('#banner-spend')).toBeHidden();
        await expect(page.locator('#banner-target')).toBeHidden();
        await page.locator('#compact-fire-bar').click();
        const tip = page.locator('#alloc-tooltip');
        await expect(tip).toBeVisible();
        await expect(tip).toContainText('Cash');
        await expect(tip).toContainText('Net Worth');
        await expect(tip).toContainText('Income / yr');
        await expect(tip).toContainText('Spend / yr');
        await expect(tip).toContainText('FIRE-eligible assets');
        await expect(tip).toContainText('FIRE target');
        await expect(tip).toContainText('FIRE ETA');
    });
});

test.describe('Summary bar — desktop uses the compact bar with income and spend', () => {
    test('shows the compact bar and income/spend metrics with bottom padding', async ({
        page,
    }) => {
        await seedCashAccount(page, 'E2E Full Precision Seed', '50000');
        await page.locator('#btn-tab-dashboard').click();
        await expect(page.locator('#banner-networth')).toHaveCount(0);
        await expect(page.locator('#compact-fire-bar')).toBeVisible();
        await expect(page.locator('#banner-gross-income')).toBeVisible();
        await expect(page.locator('#banner-spend')).toBeVisible();
        const padBottom = await page
            .locator('.header-banner')
            .evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
        const padTop = await page
            .locator('.header-banner')
            .evaluate((el) => parseFloat(getComputedStyle(el).paddingTop));
        expect(padBottom).toBeGreaterThan(padTop);
    });
});

test.describe('Settings — card order and color-coded grouping', () => {
    test('cards are ordered Projection Defaults, Notifications, Plaid, CoinTracker, Marketplace Connections, Stripe, Privacy, Data Management, Google Drive, Danger Zone', async ({
        page,
    }) => {
        await page.locator('#btn-tab-settings').click();
        const titles = await page
            .locator('#tab-settings .card .card-title')
            .allTextContents();
        const normalized = titles.map((t) => t.trim());
        expect(normalized).toEqual([
            'Projection Defaults',
            'Notifications & Alerts',
            'Plaid Transaction Sync',
            'CoinTracker Wallets',
            'Marketplace Connections',
            'Stripe Connection',
            'Privacy & Terms',
            'Data Management',
            'Google Drive Backup',
            '⚠️ Danger Zone',
        ]);
    });

    test('Danger Zone, Privacy/Plaid, and Google Drive cards carry their color-coded accent classes', async ({
        page,
    }) => {
        await page.locator('#btn-tab-settings').click();
        await expect(
            page.locator('#tab-settings .settings-card--danger .card-title'),
        ).toContainText('Danger Zone');
        await expect(
            page.locator('#tab-settings .settings-card--privacy .card-title'),
        ).toContainText('Privacy & Terms');
        await expect(
            page.locator('#tab-settings .settings-card--plaid .card-title'),
        ).toContainText('Plaid Transaction Sync');
        await expect(
            page.locator('#tab-settings .settings-card--gdrive .card-title'),
        ).toContainText('Google Drive Backup');
    });
});

test.describe('Summary bar — top bar placement', () => {
    test.describe('portrait at hamburger width', () => {
        test.use({ viewport: { width: 390, height: 844 } });

        test('the compact bar and bell live in the top bar; the banner is gone', async ({
            page,
        }) => {
            // Wait for page to fully load
            await page.waitForLoadState('networkidle');
            await page.waitForTimeout(1000);

            await expect(
                page.locator('.sidebar #compact-fire-bar'),
            ).toBeVisible();
            await expect(
                page.locator('.sidebar .notif-bell-wrap'),
            ).toBeVisible();
            await expect(page.locator('.header-banner')).toBeHidden();

            // Rotate within the narrow breakpoint; placement must follow orientation.
            await page.setViewportSize({ width: 740, height: 360 });
            await expect(
                page.locator('.header-banner #compact-fire-bar'),
            ).toBeVisible();
            await expect(
                page.locator('.sidebar #compact-fire-bar'),
            ).toHaveCount(0);

            await page.setViewportSize({ width: 390, height: 844 });
            await expect(
                page.locator('.sidebar #compact-fire-bar'),
            ).toBeVisible();
        });
    });

    test.describe('landscape at the same width', () => {
        test.use({ viewport: { width: 740, height: 360 } });

        test('the compact bar stays in the banner', async ({ page }) => {
            await expect(
                page.locator('.header-banner #compact-fire-bar'),
            ).toBeVisible();
            await expect(
                page.locator('.sidebar #compact-fire-bar'),
            ).toHaveCount(0);
        });
    });
});

test.describe('Top Investment Positions — narrow widths', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('shows symbol, value and PnL with a + that expands the hidden fields', async ({
        page,
    }) => {
        await page.evaluate(() => {
            state.importedPositions = [
                {
                    account: 'E2E Brokerage',
                    symbol: 'ZZTEST',
                    description: 'E2E TEST FUND',
                    quantity: 10,
                    lastPrice: 12.5,
                    costBasis: 100,
                    value: 125,
                    pnlDollar: 25,
                    pnlPercent: 25,
                },
            ];
            renderDashboardTopPositionsTable();
        });
        const table = page.locator('#table-dashboard-positions');
        await expect(table.locator('th.pos-col-desc')).toBeHidden();
        await expect(table.locator('th.pos-col-price')).toBeHidden();
        await expect(table.locator('th.pos-col-cost')).toBeHidden();

        const detail = table.locator('.position-detail-row');
        await expect(detail).toBeHidden();
        await table.locator('.pos-expand-btn').click();
        await expect(detail).toBeVisible();
        await expect(detail).toContainText('E2E TEST FUND');
        await expect(detail).toContainText('Last Price');
        await expect(detail).toContainText('Cost Basis');
    });
});

test.describe('Portfolio Rebalancing location', () => {
    test('lives on Insights, not Financial Overview', async ({ page }) => {
        await page.locator('#btn-tab-financial').click();
        await expect(
            page.locator('#tab-financial #table-rebalancing'),
        ).toHaveCount(0);
        await page.locator('#btn-tab-insights').click();
        await expect(
            page.locator('#tab-insights').getByRole('heading', {
                name: 'Portfolio Rebalancing',
            }),
        ).toBeVisible();
    });
});

test.describe('Insights — additional watchers', () => {
    test('aggressive SWR and crypto concentration tiles appear when triggered', async ({
        page,
    }) => {
        await page.evaluate(() => {
            localStorage.removeItem('fire_dismissed_div_tips');
            state.customAccounts = [
                { id: 'e2e-c', name: 'Coins', type: 'Crypto', value: 30000 },
                { id: 'e2e-k', name: 'Cash', type: 'Cash', value: 70000 },
            ];
            state.projectionSettings.swr = 6;
            renderDiversificationSuggestions();
        });
        const block = page.locator('#divs-suggestion-block');
        await expect(block).toContainText('Aggressive Withdrawal Rate');
        await expect(block).toContainText('Crypto Share of Net Worth');
    });

    test('precious metals tile appears when metals exceed 10% of net worth', async ({
        page,
    }) => {
        await page.evaluate(() => {
            localStorage.removeItem('fire_dismissed_div_tips');
            state.customAccounts = [
                { id: 'e2e-m', name: 'Gold', type: 'Metal', value: 20000 },
                { id: 'e2e-k', name: 'Cash', type: 'Cash', value: 80000 },
            ];
            renderDiversificationSuggestions();
        });
        await expect(page.locator('#divs-suggestion-block')).toContainText(
            'Precious Metals Share',
        );
    });

    test('CD Maturity Concentration tile appears when >60% of CD value in 90-day window', async ({
        page,
    }) => {
        await page.evaluate(() => {
            const inDays = (n) =>
                new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
            localStorage.removeItem('fire_dismissed_div_tips');
            state.cds = [
                {
                    id: 'cd1',
                    bank: 'Bank A',
                    principal: 50000,
                    rate: 5,
                    maturity: inDays(60),
                    startDate: '2026-01-01',
                },
                {
                    id: 'cd2',
                    bank: 'Bank B',
                    principal: 30000,
                    rate: 4.5,
                    maturity: inDays(90),
                    startDate: '2026-01-01',
                },
                {
                    id: 'cd3',
                    bank: 'Bank C',
                    principal: 10000,
                    rate: 4,
                    maturity: inDays(120),
                    startDate: '2026-01-01',
                },
                {
                    id: 'cd4',
                    bank: 'Bank D',
                    principal: 5000,
                    rate: 4,
                    maturity: inDays(400),
                    startDate: '2026-01-01',
                },
            ];
            state.customAccounts = [
                { id: 'e2e-k', name: 'Cash', type: 'Cash', value: 100000 },
            ];
            renderDiversificationSuggestions();
        });
        await expect(page.locator('#divs-suggestion-block')).toContainText(
            'CD Maturity Concentration',
        );
        await expect(page.locator('#divs-suggestion-block')).toContainText(
            'reinvestment timing risk',
        );
    });

    test('CD Maturity Concentration tile hidden with fewer than 3 CDs or spread-out ladder', async ({
        page,
    }) => {
        await page.evaluate(() => {
            const inDays = (n) =>
                new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
            localStorage.removeItem('fire_dismissed_div_tips');
            state.cds = [
                {
                    id: 'cd1',
                    bank: 'Bank A',
                    principal: 50000,
                    rate: 5,
                    maturity: inDays(60),
                    startDate: '2026-01-01',
                },
                {
                    id: 'cd2',
                    bank: 'Bank B',
                    principal: 30000,
                    rate: 4.5,
                    maturity: inDays(500),
                    startDate: '2026-01-01',
                },
            ];
            state.customAccounts = [
                { id: 'e2e-k', name: 'Cash', type: 'Cash', value: 100000 },
            ];
            renderDiversificationSuggestions();
        });
        await expect(page.locator('#divs-suggestion-block')).not.toContainText(
            'CD Maturity Concentration',
        );
    });

    test('Early-Retirement Cash Buffer tile appears when FIRE reached and cash+CDs < 2x annual expenses', async ({
        page,
    }) => {
        await page.evaluate(() => {
            const inDays = (n) =>
                new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
            localStorage.removeItem('fire_dismissed_div_tips');
            state.projectionSettings = { swr: 4 };
            state.customAccounts = [
                { id: 'e2e-k', name: 'Cash', type: 'Cash', value: 50000 },
                {
                    id: 'e2e-b',
                    name: 'Brokerage',
                    type: 'Brokerage',
                    value: 1200000,
                },
                {
                    id: 'e2e-o',
                    name: 'Other Assets',
                    type: 'Other',
                    value: 700000,
                },
            ];
            state.cds = [
                {
                    id: 'cd1',
                    bank: 'Bank A',
                    principal: 50000,
                    rate: 5,
                    maturity: inDays(60),
                    startDate: '2026-01-01',
                },
            ];
            state.realEstate = [
                {
                    id: 're1',
                    propertyType: 'Primary Residence',
                    marketValue: 500000,
                    mortgageBalance: 200000,
                },
            ];
            state.expenses = {
                housing: 2500,
                utilities: 400,
                food: 800,
                transport: 600,
                healthcare: 300,
                discretionary: 400,
            };
            state.insurances = {
                car: { amt: 600, freq: '6month' },
                home: { amt: 200, freq: 'monthly' },
            };
            state.taxRate = 25;
            state.importedPositions = [];
            renderDiversificationSuggestions();
        });
        await expect(page.locator('#divs-suggestion-block')).toContainText(
            'Early-Retirement Cash Buffer',
        );
        await expect(page.locator('#divs-suggestion-block')).toContainText(
            'Sequence-of-returns risk',
        );
    });

    test('Early-Retirement Cash Buffer tile hidden when FIRE not reached', async ({
        page,
    }) => {
        await page.evaluate(() => {
            const inDays = (n) =>
                new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
            localStorage.removeItem('fire_dismissed_div_tips');
            state.projectionSettings = { swr: 4 };
            state.customAccounts = [
                { id: 'e2e-k', name: 'Cash', type: 'Cash', value: 50000 },
            ];
            state.cds = [
                {
                    id: 'cd1',
                    bank: 'Bank A',
                    principal: 50000,
                    rate: 5,
                    maturity: inDays(60),
                    startDate: '2026-01-01',
                },
            ];
            state.expenses = {
                monthly: 5000,
                categories: {
                    Housing: 30000,
                    Food: 10000,
                    Transport: 5000,
                    Other: 5000,
                },
            };
            renderDiversificationSuggestions();
        });
        await expect(page.locator('#divs-suggestion-block')).not.toContainText(
            'Early-Retirement Cash Buffer',
        );
    });
});

test.describe('Side Hustle Accelerators', () => {
    test('shows an idea with guide/video links; dismissing all shows a motivational message; restore brings them back', async ({
        page,
    }) => {
        await page.locator('#btn-tab-sidegig').click();
        const box = page.locator('#hustle-accelerator');
        await expect(box.locator('.hustle-item h4')).toBeVisible();
        await expect(box.locator('a.divs-tile-link').first()).toHaveAttribute(
            'href',
            /^https:\/\//,
        );

        await box.locator('[data-hustle-action="next"]').click();
        await expect(box).toContainText('2 / 7');

        for (let i = 0; i < 7; i++) {
            await box.locator('[data-hustle-action="dismiss"]').click();
        }
        await expect(box.locator('.hustle-mantra')).toBeVisible();

        await box.locator('[data-hustle-action="restore"]').click();
        await expect(box.locator('.hustle-item h4')).toBeVisible();
    });
});

test.describe('Projections — Growth Settings presets and milestones', () => {
    test('Milestone Predictions is its own card beside Scenario Comparison; growth presets drive the milestone preset', async ({
        page,
    }) => {
        await page.locator('#btn-tab-projections').click();
        await expect(
            page.locator(
                '[data-lm-id="projections:milestone-predictions"] #projection-milestones-container',
            ),
        ).toBeAttached();
        await expect(
            page.locator(
                '#proj-settings-card #projection-milestones-container',
            ),
        ).toHaveCount(0);

        const cases = [
            ['conservative', 'conservative'],
            ['aggressive', 'aggressive'],
            ['earlyRetiree', 'coast'],
            ['standard', 'standard'],
        ];
        for (const [preset, milestone] of cases) {
            await page
                .locator(`.proj-preset-btn[data-preset="${preset}"]`)
                .click();
            await expect(
                page.locator(
                    `.milestone-preset-btn[data-milestone="${milestone}"]`,
                ),
            ).toHaveClass(/active/);
        }
    });

    test('every SWR preset and the default select the matching SWR and persist it', async ({
        page,
    }) => {
        await page.locator('#btn-tab-projections').click();
        const select = page.locator('#proj-swr');
        // Default (4%) must show as selected, not blank.
        await expect(select).toHaveValue('4.0');

        const cases = [
            ['conservative', '3.5', 3.5],
            ['standard', '4.0', 4],
            ['aggressive', '4.0', 4],
            ['earlyRetiree', '3.25', 3.25],
        ];
        for (const [key, value, num] of cases) {
            await page
                .locator(`.proj-preset-btn[data-preset="${key}"]`)
                .click();
            await expect(select).toHaveValue(value);
            const swr = await page.evaluate(() => state.projectionSettings.swr);
            expect(swr).toBe(num);
        }
    });
});
