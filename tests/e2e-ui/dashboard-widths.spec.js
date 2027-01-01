// @ts-check
/* global state, renderDashboardTopPositionsTable, refreshAllUI, renderVehiclesTable, buildProjectionData, buildMilestonesList */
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

test.describe('Alerts bell and narrow positions table', () => {
    test('the bell stays pinned to the right end of the banner', async ({
        page,
    }) => {
        const banner = await page.locator('.header-banner').boundingBox();
        const bell = await page.locator('.notif-bell-wrap').boundingBox();
        expect(banner.x + banner.width - (bell.x + bell.width)).toBeLessThan(
            40,
        );
    });

    test.describe('at phone width', () => {
        test.use({ viewport: { width: 390, height: 844 } });

        test('the positions table does not scroll sideways', async ({
            page,
        }) => {
            await page.evaluate(() => {
                state.importedPositions = [
                    {
                        account: 'E2E Long Account Name Brokerage',
                        symbol: 'ZZTEST',
                        description: 'E2E TEST FUND',
                        quantity: 10,
                        lastPrice: 12.5,
                        costBasis: 100,
                        value: 220683.48,
                        pnlDollar: 105950,
                        pnlPercent: 132.2,
                    },
                ];
                renderDashboardTopPositionsTable();
            });
            const overflow = await page
                .locator('#table-dashboard-positions')
                .evaluate((t) => {
                    const c = t.closest('.table-container');
                    return c.scrollWidth - c.clientWidth;
                });
            expect(overflow).toBeLessThanOrEqual(1);
        });
    });
});

test.describe('Expenses — insurance fields at narrow widths', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('car and home insurance stack instead of overlapping', async ({
        page,
    }) => {
        await page.locator('#sidebar-collapse-btn').click();
        await page.locator('#btn-tab-expenses').click();
        const car = await page.locator('#ins-car-freq').boundingBox();
        const home = await page.locator('#ins-home-amt').boundingBox();
        expect(home.y).toBeGreaterThan(car.y + car.height - 1);
    });
});

test.describe('Summary banner keeps its content inside its box once data loads', () => {
    test.use({ viewport: { width: 1900, height: 600 } });

    test('no metric spills below the banner', async ({ page }) => {
        await page.evaluate(() => {
            state.customAccounts = [
                { id: 'e2e-a', name: 'Cash', type: 'Cash', value: 250000 },
                { id: 'e2e-b', name: 'Coins', type: 'Crypto', value: 90000 },
            ];
            refreshAllUI();
        });
        const { contentEdge, metricsBottom } = await page.evaluate(() => {
            const hb = document.querySelector('.header-banner');
            const padBottom = parseFloat(getComputedStyle(hb).paddingBottom);
            return {
                contentEdge: hb.getBoundingClientRect().bottom - padBottom,
                metricsBottom: Math.max(
                    ...[...hb.querySelectorAll('.header-metric')].map(
                        (m) => m.getBoundingClientRect().bottom,
                    ),
                ),
            };
        });
        // Content must end inside the banner's padding box, above its bottom
        // padding — if the banner shrinks under load the metrics spill past it.
        expect(metricsBottom).toBeLessThanOrEqual(contentEdge + 1);
    });
});

test.describe('Dashboard — wide layout and growth chart sizes', () => {
    test.use({ viewport: { width: 1600, height: 1000 } });

    test('growth, allocation and cash sit in one row above full-width positions', async ({
        page,
    }) => {
        const [g, a, c, p] = await Promise.all(
            [
                '#dash-card-growth',
                '#dash-card-alloc',
                '#dash-card-cash',
                '#dash-card-positions',
            ].map((s) => page.locator(s).boundingBox()),
        );
        expect(Math.abs(g.y - a.y)).toBeLessThan(2);
        expect(Math.abs(a.y - c.y)).toBeLessThan(2);
        expect(g.x).toBeLessThan(a.x);
        expect(a.x).toBeLessThan(c.x);
        expect(p.y).toBeGreaterThan(g.y + g.height - 1);
        expect(p.width).toBeGreaterThan(g.width * 2.5);
    });

    test('the expander widens and lengthens the growth chart, is remembered, and there are no S/M/L buttons', async ({
        page,
    }) => {
        await expect(page.locator('#growth-size-btns')).toHaveCount(0);
        const chart = page.locator('#dash-card-growth .dash-growth-chart');
        const before = (await chart.boundingBox()).height;
        await page.locator('#growth-expand-btn').click();
        const card = await page.locator('#dash-card-growth').boundingBox();
        const body = await page
            .locator('#tab-dashboard .lm-board')
            .boundingBox();
        expect(card.width).toBeGreaterThan(body.width - 2);
        expect((await chart.boundingBox()).height).toBeGreaterThan(
            before + 100,
        );

        await page.reload();
        await expect(page.locator('#dash-card-growth')).toHaveClass(
            /growth-size-wide/,
        );
        await page.locator('#growth-expand-btn').click();
        await expect(page.locator('#dash-card-growth')).not.toHaveClass(
            /growth-size-wide/,
        );
    });
});

test.describe('Financial Overview — wide top row and vehicle actions', () => {
    test.describe('wide screens', () => {
        test.use({ viewport: { width: 1600, height: 1000 } });

        test('cash flow cards share one row', async ({ page }) => {
            await page.locator('#btn-tab-financial').click();
            const row = page.locator('#tab-financial .lm-row').first();
            const boxes = await Promise.all(
                [
                    'Net Monthly Cash Flow',
                    'Income Sources',
                    'Monthly Expenses',
                ].map((name) =>
                    row.getByRole('heading', { name }).boundingBox(),
                ),
            );
            expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(5);
            expect(Math.abs(boxes[1].y - boxes[2].y)).toBeLessThan(5);
            expect(boxes[0].x).toBeLessThan(boxes[1].x);
            expect(boxes[1].x).toBeLessThan(boxes[2].x);
        });
    });

    test('vehicle Estimate button lives in Actions; no Value Estimate column', async ({
        page,
    }) => {
        await page.evaluate(() => {
            state.vehicles = [
                {
                    id: 'e2e-v',
                    year: 2019,
                    make: 'Test',
                    model: 'Car',
                    condition: 'Good',
                    mileage: 1000,
                    currentValue: 10000,
                    purchasePrice: 12000,
                    loanBalance: 0,
                },
            ];
            renderVehiclesTable();
        });
        await page.locator('#btn-tab-financial').click();
        await expect(
            page.getByRole('columnheader', { name: 'Value Estimate' }),
        ).toHaveCount(0);
        const row = page.locator('#table-vehicles tbody tr').first();
        await expect(
            row.locator('td:last-child #veh-est-btn-e2e-v'),
        ).toBeVisible();
    });
});

test.describe('Expenses — budget field labels', () => {
    test('every budget label is two lines of the same height (bold category)', async ({
        page,
    }) => {
        await page.locator('#btn-tab-expenses').click();
        const ids = [
            'housing',
            'utilities',
            'food',
            'transport',
            'healthcare',
            'discretionary',
        ];
        const heights = [];
        for (const id of ids) {
            const label = page.locator(`label[for="exp-${id}"]`);
            await expect(label.locator('strong')).toBeVisible();
            await expect(label.locator('.expense-label-hint')).toBeVisible();
            heights.push((await label.boundingBox()).height);
        }
        // Consistent cells: every label is the same height.
        expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
    });

    test('hints and tax summary rows do not collide or overflow at desktop/mobile widths', async ({
        page,
    }) => {
        await page.locator('#btn-tab-expenses').click();
        for (const viewport of [
            { width: 1440, height: 900 },
            { width: 390, height: 844 },
        ]) {
            await page.setViewportSize(viewport);
            const label = page.locator('label[for="exp-transport"]');
            const categoryLocator = label.locator('strong');
            const hintLocator = label.locator('.expense-label-hint');
            await expect(categoryLocator).toBeVisible();
            await expect(hintLocator).toBeVisible();
            // Measure all three boxes in one frame: separate boundingBox()
            // calls can straddle a scroll/reflow and compare stale positions.
            const { category, hint, group } = await label.evaluate((el) => {
                const box = (node) => {
                    const r = node.getBoundingClientRect();
                    return { x: r.x, y: r.y, width: r.width, height: r.height };
                };
                const rect = el.parentElement.getBoundingClientRect();
                return {
                    category: box(el.querySelector('strong')),
                    hint: box(el.querySelector('.expense-label-hint')),
                    group: { left: rect.left, right: rect.right },
                };
            });
            expect(hint.y).toBeGreaterThan(category.y + category.height);
            expect(hint.x).toBeGreaterThanOrEqual(group.left - 1);
            expect(hint.x + hint.width).toBeLessThanOrEqual(group.right + 1);

            const row = page.locator('.tax-summary .stat-item').first();
            await expect(row).toBeVisible();
            const { name, value } = await row.evaluate((el) => {
                const box = (node) => {
                    const r = node.getBoundingClientRect();
                    return { x: r.x, y: r.y, width: r.width, height: r.height };
                };
                return {
                    name: box(el.querySelector('.stat-name')),
                    value: box(el.querySelector('.stat-val')),
                };
            });
            const horizontalGap = Math.max(
                value.x - (name.x + name.width),
                name.x - (value.x + value.width),
            );
            const verticalGap = Math.max(
                value.y - (name.y + name.height),
                name.y - (value.y + value.height),
            );
            expect(Math.max(horizontalGap, verticalGap)).toBeGreaterThanOrEqual(
                4,
            );

            const scrollWidth = await page.evaluate(
                () => document.documentElement.scrollWidth,
            );
            expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
        }
    });
});

test.describe('Projection math per growth preset', () => {
    test('each preset yields a sane, distinct projection; Early Retiree retires early; emergency fund scales off expenses', async ({
        page,
    }) => {
        await page.evaluate(() => {
            state.customAccounts = [
                { id: 'pm-a', name: 'Cash', type: 'Cash', value: 100000 },
                {
                    id: 'pm-b',
                    name: 'Brokerage',
                    type: 'Brokerage',
                    value: 400000,
                },
            ];
            refreshAllUI();
        });
        await page.locator('#btn-tab-projections').click();
        const results = {};
        for (const key of [
            'conservative',
            'standard',
            'aggressive',
            'earlyRetiree',
        ]) {
            await page
                .locator(`.proj-preset-btn[data-preset="${key}"]`)
                .click();
            results[key] = await page.evaluate(() => {
                const d = buildProjectionData();
                const ms = buildMilestonesList(d, d.depletionAge);
                const ef = ms.find((m) => m.name.startsWith('Emergency Fund'));
                return {
                    finite: d.nwData.every((v) => Number.isFinite(v) && v >= 0),
                    end: d.nwData[d.nwData.length - 1],
                    retireAge: state.projectionSettings.retireAge,
                    swr: state.projectionSettings.swr,
                    efTarget: ef ? ef.target : null,
                    monthsCovered: ef
                        ? ef.target / (d.annualExpenses / 12)
                        : null,
                };
            });
            expect(results[key].finite).toBe(true);
        }
        // More return => more wealth at the end of the same span.
        expect(results.standard.end).toBeGreaterThan(results.conservative.end);
        expect(results.aggressive.end).toBeGreaterThan(results.standard.end);
        expect(results.earlyRetiree.retireAge).toBe(50);
        expect(results.earlyRetiree.swr).toBe(3.25);
        // "6 months of expenses" really is ~6 months (was FIRE number × 0.5).
        expect(results.standard.monthsCovered).toBeCloseTo(6, 1);
    });
});

test.describe('Side Gig Ledger — eBay report upload', () => {
    test.beforeEach(async ({ page }) => {
        await page.evaluate(async () => {
            state.sideGigLedger = [];
            await globalThis.saveState();
            refreshAllUI();
        });
    });

    const header =
        'Listing title,eBay item ID,Quantity sold,Total sales (Includes taxes),Item sales,Taxes and government fees paid by buyer to you,Taxes and government fees paid by buyer to eBay,Shipping and handling paid by buyer to you,Total selling costs,Insertion fees,Optional listing upgrade fees,Final value fees,Promoted Listings - General fees,Promoted Listings - Priority fees,Ads Express fees,Promoted Offsite - Fees,International fees,Other eBay fees,Deposit processing fees,Fee credits,Shipping labels cost (Amount you paid to buy shipping labels on eBay),Net sales (Net of taxes and selling costs),Average Selling price,Quantity sold via promoted listing,';
    const csv = [
        'Disclaimers',
        '"Report for Jan 1, 2026 to Sep 18, 2026"',
        header,
        'E2E Test Cartridge,999000111222,1,$27.02,$20.78,$0.00,$0.00,$6.24,$10.31,$0,$0,$4.07,$0,$0,$0,$0,$0,$0,$0,$0,$6.24,$16.71,$13.51,0',
    ].join('\n');

    test('uploads once, and a re-upload is skipped as a duplicate', async ({
        page,
    }) => {
        await page.locator('#btn-tab-sidegig').click();
        const messages = [];
        page.on('dialog', async (d) => {
            messages.push(d.message());
            await d.accept();
        });
        const upload = async () => {
            await page.locator('#ebay-report-input').setInputFiles({
                name: 'report.csv',
                mimeType: 'text/csv',
                buffer: Buffer.from(csv),
            });
            await expect.poll(() => messages.length).toBeGreaterThan(0);
        };
        await upload();
        const cell = page
            .locator('#table-sidegig-history')
            .getByText('E2E Test Cartridge');
        await expect(cell).toHaveCount(1);
        expect(messages.at(-1)).toContain('1 added');

        const seen = messages.length;
        await page.locator('#ebay-report-input').setInputFiles({
            name: 'report.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(csv),
        });
        await expect.poll(() => messages.length).toBeGreaterThan(seen);
        await expect(cell).toHaveCount(1);
        expect(messages.at(-1)).toContain('already imported');
    });
});
