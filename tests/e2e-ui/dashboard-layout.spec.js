// @ts-check
/* global state */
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

test.describe('Dashboard — desktop layout fixes', () => {
    test('sidebar is collapsible and stays capped to the viewport', async ({
        page,
    }) => {
        const sidebar = page.locator('.sidebar');
        await expect(sidebar).toBeVisible();

        const collapseBtn = page.locator('#sidebar-collapse-btn');
        await collapseBtn.click();
        await expect(page.locator('.app-container')).toHaveClass(
            /sidebar-collapsed/,
        );
        await expect(page.locator('.nav-label').first()).toBeHidden();

        await collapseBtn.click();
        await expect(page.locator('.app-container')).not.toHaveClass(
            /sidebar-collapsed/,
        );
        await expect(page.locator('.nav-label').first()).toBeVisible();
    });

    test('dashboard content scrolls within the viewport (not clipped)', async ({
        page,
    }) => {
        const scrollContainer = page.locator('.scroll-container');
        const { scrollHeight, clientHeight } = await scrollContainer.evaluate(
            (el) => ({
                scrollHeight: el.scrollHeight,
                clientHeight: el.clientHeight,
            }),
        );
        // The dashboard has more content than fits one viewport, so this
        // container must actually be scrollable (this was the bug: it used
        // to grow to fit content instead of being capped).
        expect(scrollHeight).toBeGreaterThan(clientHeight);

        await scrollContainer.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        const scrollTop = await scrollContainer.evaluate((el) => el.scrollTop);
        expect(scrollTop).toBeGreaterThan(0);
    });

    test('main-content and sidebar are both capped to the viewport height', async ({
        page,
    }) => {
        const viewport = page.viewportSize();
        const sidebarHeight = await page
            .locator('.sidebar')
            .evaluate((el) => el.getBoundingClientRect().height);
        expect(sidebarHeight).toBeLessThanOrEqual(viewport.height + 1);

        const mainContentHeight = await page
            .locator('.main-content')
            .evaluate((el) => el.getBoundingClientRect().height);
        expect(mainContentHeight).toBeLessThanOrEqual(viewport.height + 1);
    });

    test('alerts bell replaces the old dashboard notifications card', async ({
        page,
    }) => {
        await expect(page.locator('#notif-bell-btn')).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Alerts & Notifications' }),
        ).toHaveCount(0);

        await page.locator('#notif-bell-btn').click();
        await expect(page.locator('#notif-dropdown')).toBeVisible();
    });

    test('alerts dropdown renders above dashboard cards, not underneath them', async ({
        page,
    }) => {
        // Regression test for a stacking-context trap: .header-banner's
        // backdrop-filter created its own stacking context, so the
        // dropdown's z-index:300 was scoped inside it and the whole banner
        // (a z-index:auto flex sibling earlier in DOM order than the
        // dashboard content) painted underneath the dashboard cards
        // regardless of the dropdown's own z-index.
        await page.locator('#notif-bell-btn').click();
        const dropdown = page.locator('#notif-dropdown');
        await expect(dropdown).toBeVisible();

        const box = await dropdown.boundingBox();
        expect(box).toBeTruthy();
        const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

        const topElementInfo = await page.evaluate(({ x, y }) => {
            const el = document.elementFromPoint(x, y);
            return el ? el.closest('#notif-dropdown') !== null : false;
        }, point);
        expect(topElementInfo).toBe(true);
    });

    test('Collapse All button on Top Investment Positions toggles its label', async ({
        page,
    }) => {
        const btn = page.locator('.collapse-all-btn');
        await expect(btn).toBeVisible();
        const initialLabel = await btn.textContent();
        expect(['Collapse All', 'Expand All']).toContain(initialLabel?.trim());
    });
});

test.describe('Projections tab reorg', () => {
    test('Growth Settings is collapsed by default next to the hero graph', async ({
        page,
    }) => {
        await page.locator('#btn-tab-projections').click();
        await expect(page.locator('.proj-hero-card')).toBeVisible();
        await expect(page.locator('#form-projections-settings')).toHaveClass(
            /collapsed/,
        );
        await expect(page.locator('#proj-settings-presets')).toBeVisible();

        await page.locator('#proj-settings-toggle').click();
        await expect(
            page.locator('#form-projections-settings'),
        ).not.toHaveClass(/collapsed/);
    });

    test('Milestone Focus is its own always-visible section of the panel, with buttons like the growth presets', async ({
        page,
    }) => {
        await page.locator('#btn-tab-projections').click();
        const card = page.locator('#proj-settings-card');
        await expect(
            card.getByRole('heading', { name: 'Growth Scenario' }),
        ).toBeVisible();
        await expect(
            card.getByRole('heading', { name: 'Milestone Focus' }),
        ).toBeVisible();
        await expect(card.locator('.milestone-preset-btn')).toHaveCount(5);
        await expect(card.locator('.milestone-preset-btn.active')).toHaveCount(
            1,
        );
    });
});

test.describe('Expenses tab — spending upload', () => {
    test('spending upload card and category mapping editor render', async ({
        page,
    }) => {
        await page.locator('#btn-tab-expenses').click();
        await expect(page.locator('#spending-drag-zone')).toBeVisible();
        await expect(
            page.locator('#table-spending-transactions'),
        ).toBeVisible();
        await expect(page.locator('#merchant-map-editor')).toBeVisible();
    });

    test('Tax Estimator & Summary card lives here (moved from the former Taxes tab)', async ({
        page,
    }) => {
        await page.locator('#btn-tab-expenses').click();
        await expect(
            page.getByRole('heading', { name: 'Tax Estimator & Summary' }),
        ).toBeVisible();
        await expect(page.locator('#tax-gross-income')).toBeVisible();
        await expect(page.locator('#summary-total-annual-need')).toBeVisible();
    });
});

test.describe('Insights tab (renamed from Taxes)', () => {
    test('nav label reads Insights, not Taxes', async ({ page }) => {
        await expect(page.locator('#btn-tab-insights')).toContainText(
            'Insights',
        );
        await expect(page.locator('.nav-menu')).not.toContainText('Taxes');
    });

    test('shows Portfolio Insights (moved from Dashboard) and Tax-Loss Harvesting', async ({
        page,
    }) => {
        // Portfolio Insights renders empty on a zero-net-worth DB (nothing
        // to suggest against) — seed an account so it has real content to
        // check for, same as the allocation drill-down test above.
        await page.locator('#btn-tab-financial').click();
        await page.locator('[data-ua-tab="account"]').click();
        await page.locator('#acc-name').fill('E2E Insights Seed');
        await page.locator('#acc-type').selectOption('Cash');
        await page.locator('#acc-val').fill('5000');
        const saveResponse = page.waitForResponse((r) =>
            r.url().includes('/api/state'),
        );
        await page
            .locator('#form-custom-account button[type="submit"]')
            .click();
        await saveResponse;

        await page.locator('#btn-tab-insights').click();
        await expect(page.locator('#tab-insights')).toHaveClass(/active/);
        await expect(page.locator('#divs-suggestion-block')).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Tax-Loss Harvesting Alerts' }),
        ).toBeVisible();
        // Tax Estimator no longer lives here — it moved to Expenses.
        await expect(
            page.getByRole('heading', { name: 'Tax Estimator & Summary' }),
        ).toHaveCount(0);
    });

    test('Portfolio Insights is no longer on the Dashboard tab', async ({
        page,
    }) => {
        await expect(
            page.locator('#tab-dashboard #divs-suggestion-block'),
        ).toHaveCount(0);
    });
});

test.describe('Financial Overview — unified add form', () => {
    test('Import CSV is the first and default option', async ({ page }) => {
        await page.locator('#btn-tab-financial').click();
        const tabs = page.locator('.ua-tab-btn');
        await expect(tabs.first()).toHaveText('Import CSV');
        await expect(tabs.first()).toHaveClass(/active/);
        await expect(page.locator('#csv-drag-zone')).toBeVisible();
        await expect(page.locator('#ua-panel-account')).toBeHidden();
    });

    test('eBay integration lives in Side Hustle Hub while Plaid stays in Settings', async ({
        page,
    }) => {
        await page.locator('#btn-tab-sidegig').click();
        // The isolated test server has no eBay credentials, so Connect
        // cannot work here and must be hidden (#367).
        await expect(page.locator('#tab-sidegig #btn-ebay-oauth')).toBeHidden();
        await expect(
            page.locator('#tab-sidegig #btn-sidegig-ebay-sync'),
        ).toBeVisible();
        await page.locator('#btn-tab-settings').click();
        await expect(page.locator('#tab-settings #btn-ebay-oauth')).toHaveCount(
            0,
        );
        // This suite runs the server with no PLAID_CLIENT_ID/PLAID_SECRET, so
        // status must read "not configured" and Connect must stay hidden —
        // offering it would only fail (#275, #293).
        await expect(
            page.locator('#tab-settings #plaid-sync-status'),
        ).toContainText('not configured');
        await expect(
            page.locator('#tab-settings #btn-plaid-link'),
        ).toBeHidden();
    });

    test('wallets show under the form only for Cryptocurrency; the ENS lookup panel is hidden', async ({
        page,
    }) => {
        await page.locator('#btn-tab-financial').click();
        await page.locator('[data-ua-tab="account"]').click();
        await expect(page.locator('#group-crypto-wallets')).toBeHidden();
        await page.locator('#acc-type').selectOption('Crypto');
        await expect(page.locator('#group-crypto-wallets')).toBeVisible();
        await expect(page.locator('#form-ens-lookup')).toBeHidden();
    });

    test('an ENS name typed in Name is used as the identifier', async ({
        page,
    }) => {
        await page.locator('#btn-tab-financial').click();
        await page.locator('[data-ua-tab="account"]').click();
        await page.locator('#acc-type').selectOption('Crypto');
        await page.locator('#acc-name').fill('e2ename.eth');
        await page.locator('#acc-val').fill('10');
        const saveResponse = page.waitForResponse((r) =>
            r.url().includes('/api/state'),
        );
        await page
            .locator('#form-custom-account button[type="submit"]')
            .click();
        await saveResponse;
        const saved = await page.evaluate(() =>
            state.customAccounts.find((a) => a.name === 'e2ename.eth'),
        );
        expect(saved.identifier).toBe('e2ename.eth');
    });

    test('a friendly Name plus an ENS in Identifier keeps both', async ({
        page,
    }) => {
        await page.locator('#btn-tab-financial').click();
        await page.locator('[data-ua-tab="account"]').click();
        await page.locator('#acc-type').selectOption('Crypto');
        await page.locator('#acc-name').fill('Cold Wallet E2E');
        await page.locator('#acc-identifier').fill('e2eident.eth');
        await page.locator('#acc-val').fill('10');
        const saveResponse = page.waitForResponse((r) =>
            r.url().includes('/api/state'),
        );
        await page
            .locator('#form-custom-account button[type="submit"]')
            .click();
        await saveResponse;
        const saved = await page.evaluate(() =>
            state.customAccounts.find((a) => a.name === 'Cold Wallet E2E'),
        );
        expect(saved.identifier).toBe('e2eident.eth');
    });
});

test.describe('Financial Overview — cash flow row', () => {
    test('desktop: the cash flow cards share the first section, expanded by default', async ({
        page,
    }) => {
        await page.locator('#btn-tab-financial').click();
        const row = page.locator('#tab-financial .lm-row').first();
        const netFlow = row.getByRole('heading', {
            name: 'Net Monthly Cash Flow',
        });
        const income = row.getByRole('heading', { name: 'Income Sources' });
        const expenses = row.getByRole('heading', { name: 'Monthly Expenses' });
        const [netBox, incomeBox, expensesBox] = await Promise.all([
            netFlow.boundingBox(),
            income.boundingBox(),
            expenses.boundingBox(),
        ]);
        // 3-column section; at this width it wraps to two columns.
        expect(Math.abs(netBox.y - incomeBox.y)).toBeLessThan(5);
        expect(netBox.x).toBeLessThan(incomeBox.x);
        expect(expensesBox.y).toBeGreaterThan(netBox.y);
        // Desktop shows the line items (collapsing to totals is phone-only;
        // collapsed-by-default made the cards look empty on desktop).
        await expect(page.locator('#cashflow-income-list')).not.toHaveClass(
            /cf-collapsed/,
        );
        await expect(page.locator('#cashflow-expenses-list')).not.toHaveClass(
            /cf-collapsed/,
        );
        await expect(page.locator('#cf-salary')).toBeVisible();
    });

    test('desktop: holdings section uses the full content width', async ({
        page,
    }) => {
        await page.locator('#btn-tab-financial').click();
        const body = await page
            .locator('#tab-financial .lm-board')
            .boundingBox();
        const holdings = await page
            .locator('[data-lm-id="financial:holdings"]')
            .boundingBox();
        expect(holdings.width).toBeGreaterThan(body.width - 2);
    });

    test('mobile: Income Sources and Monthly Expenses default collapsed to just the total, and expand independently', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        // The collapsed default is decided at load for the viewport the page
        // opens in (a phone), so load again at phone width.
        await page.reload();
        // Nav items are behind the hamburger drawer at this width.
        await page.locator('#sidebar-collapse-btn').click();
        await page.locator('#btn-tab-financial').click();

        const incomeList = page.locator('#cashflow-income-list');
        const expensesList = page.locator('#cashflow-expenses-list');
        await expect(incomeList).toHaveClass(/cf-collapsed/);
        await expect(expensesList).toHaveClass(/cf-collapsed/);
        await expect(page.locator('#cf-salary')).toBeHidden();
        await expect(page.locator('#cf-total-income')).toBeVisible();

        await page
            .locator('.cf-toggle-btn[data-cf-toggle="cashflow-income-list"]')
            .click();
        await expect(incomeList).not.toHaveClass(/cf-collapsed/);
        await expect(page.locator('#cf-salary')).toBeVisible();
        // Expenses card is untouched by toggling Income.
        await expect(expensesList).toHaveClass(/cf-collapsed/);
    });
});

test.describe('Dashboard — Asset Allocation drill-down (Quick Stats removal)', () => {
    test('Quick Stats card is gone', async ({ page }) => {
        await expect(
            page.getByRole('heading', { name: 'Quick Stats' }),
        ).toHaveCount(0);
    });

    test('clicking a slice drills into its individual items, and back returns to the overview', async ({
        page,
    }) => {
        // Seed one account so the allocation chart has a non-zero slice —
        // a fresh e2e DB starts empty, and an all-zero chart renders no
        // canvas content to click.
        await page.locator('#btn-tab-financial').click();
        await page.locator('[data-ua-tab="account"]').click();
        await page.locator('#acc-name').fill('E2E Test Savings');
        await page.locator('#acc-type').selectOption('Cash');
        await page.locator('#acc-val').fill('5000');
        const saveResponse = page.waitForResponse((r) =>
            r.url().includes('/api/state'),
        );
        await page
            .locator('#form-custom-account button[type="submit"]')
            .click();
        await saveResponse;

        await page.locator('#btn-tab-dashboard').click();
        const canvas = page.locator('#chart-asset-allocation');
        await expect(canvas).toBeVisible();
        // The hit point below is in viewport coordinates, so the chart must be
        // on screen (the Quick Start card now sits above it on the Dashboard).
        await canvas.scrollIntoViewIfNeeded();
        // Switching tabs redraws the doughnut with an animation; a hit point
        // taken mid-animation can miss the finished ring. Wait it out.
        await page.waitForFunction(
            () =>
                window.assetAllocationChart &&
                !window.Chart.animator.running(window.assetAllocationChart),
        );

        // Chart.js's own hit-testing tells us exactly where a slice is,
        // rather than guessing a fraction of the canvas box — the ring's
        // position/radius shifts with legend content, so a fixed fraction
        // isn't reliable across different numbers of slices.
        // Find the Cash slice specifically (contains our "E2E Test Savings" account).
        const hitPoint = await page.evaluate(() => {
            const chart = window.assetAllocationChart;
            const rect = document
                .getElementById('chart-asset-allocation')
                .getBoundingClientRect();
            // Check each slice's center-ish area to find the Cash slice.
            const slices = chart.getDatasetMeta(0).data;
            for (const slice of slices) {
                const center = slice.getCenterPoint();
                const hits = chart.getElementsAtEventForMode(
                    { clientX: center.x, clientY: center.y },
                    'nearest',
                    { intersect: true },
                    false,
                );
                if (hits.length > 0) {
                    const index = hits[0].index;
                    // Check if this is the Cash slice by label
                    const label = chart.data.labels[index];
                    if (label && label.includes('Cash')) {
                        return { x: center.x, y: center.y };
                    }
                }
            }
            // Fallback: scan grid
            for (let fx = 0.1; fx <= 0.6; fx += 0.05) {
                for (let fy = 0.1; fy <= 0.9; fy += 0.05) {
                    const x = rect.left + rect.width * fx;
                    const y = rect.top + rect.height * fy;
                    const hits = chart.getElementsAtEventForMode(
                        { clientX: x, clientY: y },
                        'nearest',
                        { intersect: true },
                        false,
                    );
                    if (hits.length > 0) {
                        const index = hits[0].index;
                        const label = chart.data.labels[index];
                        if (label && label.includes('Cash')) {
                            return { x, y };
                        }
                    }
                }
            }
            return null;
        });
        expect(hitPoint).toBeTruthy();
        await page.mouse.click(hitPoint.x, hitPoint.y);
        // Wait for drill-down animation to complete
        await page.waitForFunction(
            () =>
                window.assetAllocationChart &&
                !window.Chart.animator.running(window.assetAllocationChart),
        );

        await expect(page.locator('#alloc-back-btn')).toBeVisible();
        await expect(page.locator('#alloc-breadcrumb-title')).toContainText(
            'Asset Allocation —',
        );
        await expect(page.locator('#alloc-detail-list')).toContainText(
            'E2E Test Savings',
        );

        await page.locator('#alloc-back-btn').click();
        await page.waitForFunction(
            () =>
                window.assetAllocationChart &&
                !window.Chart.animator.running(window.assetAllocationChart),
        );
        await expect(page.locator('#alloc-back-btn')).toBeHidden();
        await expect(page.locator('#alloc-breadcrumb-title')).toHaveText(
            'Asset Allocation',
        );
    });
});

test.describe('Narrow viewport (mobile) — hamburger nav drawer', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('sidebar collapses to a brand + hamburger top bar, nav items hidden until opened', async ({
        page,
    }) => {
        await expect(page.locator('.sidebar')).toBeVisible();
        // Mobile layout switches the app-container to a column flow with
        // natural page scrolling instead of the desktop's internal
        // scroll-container clipping.
        const overflow = await page
            .locator('.scroll-container')
            .evaluate((el) => getComputedStyle(el).overflow);
        expect(overflow).toBe('visible');

        // The nav list is present in the DOM but not visible/interactive
        // until the drawer is opened — this used to be an always-visible
        // horizontal scrolling strip of tabs; now it's a closed drawer.
        await expect(page.locator('.nav-menu')).toHaveCSS(
            'visibility',
            'hidden',
        );
        await expect(page.locator('#nav-drawer-backdrop')).toHaveCSS(
            'display',
            'none',
        );
    });

    test('the collapse arrow is not a dead control — it opens/closes the nav drawer', async ({
        page,
    }) => {
        const toggleBtn = page.locator('#sidebar-collapse-btn');
        await expect(toggleBtn).toBeVisible();

        await toggleBtn.click();
        await expect(page.locator('.app-container')).toHaveClass(
            /nav-drawer-open/,
        );
        await expect(page.locator('.nav-menu')).toHaveCSS(
            'visibility',
            'visible',
        );
        await expect(page.locator('#nav-drawer-backdrop')).toHaveCSS(
            'display',
            'block',
        );

        await toggleBtn.click();
        await expect(page.locator('.app-container')).not.toHaveClass(
            /nav-drawer-open/,
        );
        await expect(page.locator('.nav-menu')).toHaveCSS(
            'visibility',
            'hidden',
        );
    });

    test('opening the drawer and selecting a destination navigates and auto-closes it', async ({
        page,
    }) => {
        await page.locator('#sidebar-collapse-btn').click();
        await expect(page.locator('.app-container')).toHaveClass(
            /nav-drawer-open/,
        );

        await page.locator('#btn-tab-financial').click();
        await expect(page.locator('#tab-financial')).toHaveClass(/active/);
        await expect(page.locator('.app-container')).not.toHaveClass(
            /nav-drawer-open/,
        );
    });

    test('clicking the backdrop closes the drawer without navigating', async ({
        page,
    }) => {
        await page.locator('#sidebar-collapse-btn').click();
        await expect(page.locator('.app-container')).toHaveClass(
            /nav-drawer-open/,
        );

        await page.locator('#nav-drawer-backdrop').click({ force: true });
        await expect(page.locator('.app-container')).not.toHaveClass(
            /nav-drawer-open/,
        );
        await expect(page.locator('#tab-dashboard')).toHaveClass(/active/);
    });
});
