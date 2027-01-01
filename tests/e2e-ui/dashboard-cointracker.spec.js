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

test('CoinTracker suggestions can be added without auto-import', async ({
    page,
}) => {
    const syncedAt = new Date().toISOString();
    const trackedAddress = '0x3333333333333333333333333333333333333333';
    const wallet = (providerId, name, kind, chain, address, usdValue) => ({
        providerId,
        name,
        kind,
        chains: [chain],
        addresses: [address],
        holdings: [],
        usdValue,
    });
    const wallets = [
        wallet(
            'w-add',
            'New Ethereum wallet',
            'wallet',
            'Ethereum',
            '0x1111111111111111111111111111111111111111',
            1250,
        ),
        wallet(
            'w-dismiss',
            'New Bitcoin account',
            'exchange',
            'Bitcoin',
            'bc1qdismisscandidate',
            2200,
        ),
        wallet(
            'w-tracked',
            'Already tracked wallet',
            'wallet',
            'Ethereum',
            trackedAddress,
            3300,
        ),
    ];

    await page.route('**/api/sync/cointracker/status', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ configured: true, connected: true }),
        }),
    );
    await page.route('**/api/sync/cointracker/sync', async (route) => {
        const request = route.request();
        expect(request.method()).toBe('POST');
        expect(request.postDataJSON().token).toBe('e2e-fake-token');
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                status: 'success',
                tool: 'balances',
                wallets,
                syncedAt,
                partial: false,
                skippedProviderIds: [],
                warnings: [],
            }),
        });
    });

    await page.evaluate(
        async ({ syncedAt, trackedAddress }) => {
            localStorage.setItem('fire_cointracker_token', 'e2e-fake-token');
            localStorage.setItem('fire_cointracker_last_sync', syncedAt);
            state.customAccounts = [
                {
                    id: 'manual-tracked',
                    type: 'Crypto',
                    name: 'Manual tracked wallet',
                    identifier: trackedAddress,
                    value: 600,
                    apy: 0,
                },
                {
                    id: 'manual-savings',
                    type: 'Savings',
                    name: 'Emergency Savings',
                    value: 9000,
                    apy: 4.5,
                },
            ];
            state.coinTrackerExcluded = [];
            await globalThis.saveState();
        },
        { syncedAt, trackedAddress },
    );

    // Reload only after the fake state and route mocks are installed.
    await page.reload();
    await dismissPrivacyModal(page);
    await page.locator('#btn-tab-settings').click();
    await expect(page.locator('#btn-cointracker-sync')).toBeVisible();

    const syncResponse = page.waitForResponse(
        (response) =>
            response.url().includes('/api/sync/cointracker/sync') &&
            response.request().method() === 'POST',
    );
    await page.locator('#btn-cointracker-sync').click();
    await syncResponse;

    const suggestions = page.locator('#cointracker-suggestions');
    await expect(suggestions).toBeVisible();
    await expect(suggestions).toContainText('Source: CoinTracker');
    await expect(suggestions).toContainText('Last synced:');
    await expect(
        page.locator('[data-ct-suggestion-add="w-add"]'),
    ).toBeVisible();
    await expect(
        page.locator('[data-ct-suggestion-add="w-dismiss"]'),
    ).toBeVisible();
    await expect(
        page.locator('[data-ct-suggestion-add="w-tracked"]'),
    ).toHaveCount(0);

    const before = await page.evaluate(() =>
        state.customAccounts.map((account) => ({
            id: account.id,
            name: account.name,
            type: account.type,
            identifier: account.identifier || null,
            value: account.value,
            source: account.source || null,
        })),
    );
    expect(before).toEqual([
        {
            id: 'manual-tracked',
            name: 'Manual tracked wallet',
            type: 'Crypto',
            identifier: trackedAddress,
            value: 600,
            source: null,
        },
        {
            id: 'manual-savings',
            name: 'Emergency Savings',
            type: 'Savings',
            identifier: null,
            value: 9000,
            source: null,
        },
    ]);

    await page.locator('[data-ct-suggestion-add="w-add"]').click();
    await expect
        .poll(() =>
            page.evaluate(() =>
                state.customAccounts.some(
                    (account) =>
                        account.source === 'cointracker' &&
                        String(account.cointracker?.providerId) === 'w-add',
                ),
            ),
        )
        .toBe(true);

    const after = await page.evaluate(() => ({
        ids: state.customAccounts
            .filter((account) => account.source === 'cointracker')
            .map((account) => String(account.cointracker?.providerId))
            .sort(),
        manual: state.customAccounts.find(
            (account) => account.id === 'manual-tracked',
        ),
        savings: state.customAccounts.find(
            (account) => account.id === 'manual-savings',
        ),
    }));
    expect(after.ids).toEqual(['w-add']);
    expect(after.manual).toMatchObject({
        id: 'manual-tracked',
        name: 'Manual tracked wallet',
        type: 'Crypto',
        identifier: trackedAddress,
        value: 600,
    });
    expect(after.savings).toMatchObject({
        id: 'manual-savings',
        name: 'Emergency Savings',
        type: 'Savings',
        value: 9000,
        apy: 4.5,
    });
    await expect(
        page.locator('[data-ct-suggestion-add="w-dismiss"]'),
    ).toBeVisible();
    await expect(
        page.locator('[data-ct-suggestion-add="w-tracked"]'),
    ).toHaveCount(0);
});

test('CoinTracker suggestions dismissal persists across sync and reload', async ({
    page,
}) => {
    const syncedAt = new Date().toISOString();
    const wallet = (providerId, name, address, usdValue) => ({
        providerId,
        name,
        kind: 'wallet',
        chains: ['Ethereum'],
        addresses: [address],
        holdings: [],
        usdValue,
    });
    const wallets = [
        wallet(
            'w-dismiss',
            'Dismissed Ethereum wallet',
            '0x1111111111111111111111111111111111111111',
            1200,
        ),
        wallet(
            'w-keep',
            'Unrelated Ethereum wallet',
            '0x2222222222222222222222222222222222222222',
            900,
        ),
    ];

    await page.route('**/api/sync/cointracker/status', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ configured: true, connected: true }),
        }),
    );
    await page.route('**/api/sync/cointracker/sync', async (route) => {
        const request = route.request();
        expect(request.method()).toBe('POST');
        expect(request.postDataJSON().token).toBe('e2e-fake-token');
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                status: 'success',
                tool: 'balances',
                wallets,
                syncedAt,
                partial: false,
                skippedProviderIds: [],
                warnings: [],
            }),
        });
    });

    await page.evaluate(
        async ({ syncedAt }) => {
            localStorage.setItem('fire_cointracker_token', 'e2e-fake-token');
            localStorage.setItem('fire_cointracker_last_sync', syncedAt);
            state.customAccounts = [];
            state.coinTrackerExcluded = [];
            await globalThis.saveState();
        },
        { syncedAt },
    );

    const sync = async () => {
        const response = page.waitForResponse(
            (res) =>
                res.url().includes('/api/sync/cointracker/sync') &&
                res.request().method() === 'POST',
        );
        await page.locator('#btn-cointracker-sync').click();
        await response;
    };

    await page.reload();
    await dismissPrivacyModal(page);
    await page.locator('#btn-tab-settings').click();
    await expect(page.locator('#btn-cointracker-sync')).toBeVisible();
    await sync();

    const dismissed = page.locator('[data-ct-suggestion-dismiss="w-dismiss"]');
    const unrelated = page.locator('[data-ct-suggestion-dismiss="w-keep"]');
    await expect(dismissed).toBeVisible();
    await expect(unrelated).toBeVisible();

    await dismissed.click();
    await expect
        .poll(() => page.evaluate(() => state.coinTrackerExcluded || []))
        .toContain('w-dismiss');
    await expect(dismissed).toHaveCount(0);
    await expect(unrelated).toBeVisible();

    // A later sync must not reintroduce the dismissed candidate.
    await sync();
    await expect(dismissed).toHaveCount(0);
    await expect(unrelated).toBeVisible();

    // The exclusion survives a browser reload and another mocked sync.
    await page.reload();
    await dismissPrivacyModal(page);
    await page.locator('#btn-tab-settings').click();
    await expect(page.locator('#btn-cointracker-sync')).toBeVisible();
    await expect
        .poll(() => page.evaluate(() => state.coinTrackerExcluded || []))
        .toContain('w-dismiss');
    await sync();
    await expect(dismissed).toHaveCount(0);
    await expect(unrelated).toBeVisible();
});

test('CoinTracker sync failure preserves existing accounts', async ({
    page,
}) => {
    const syncedAt = new Date().toISOString();
    const lastResult = JSON.stringify({
        tool: 'balances',
        warnings: ['previous warning'],
        wallets: [
            {
                providerId: 'ct-existing',
                name: 'Existing CoinTracker wallet',
                kind: 'wallet',
                chains: ['Ethereum'],
                addresses: ['0x1111111111111111111111111111111111111111'],
                holdings: [],
                usdValue: 1250,
            },
        ],
        counts: { added: 0, updated: 1, adopted: 0, removed: 0 },
    });
    let syncCalls = 0;

    await page.route('**/api/sync/cointracker/status', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ configured: true, connected: true }),
        }),
    );
    await page.route('**/api/sync/cointracker/sync', async (route) => {
        const request = route.request();
        expect(request.method()).toBe('POST');
        expect(request.postDataJSON().token).toBe('e2e-fake-token');
        syncCalls += 1;
        await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'provider unavailable' }),
        });
    });

    await page.evaluate(
        async ({ syncedAt, lastResult }) => {
            localStorage.setItem('fire_cointracker_token', 'e2e-fake-token');
            localStorage.setItem('fire_cointracker_last_sync', syncedAt);
            localStorage.setItem('fire_cointracker_last_result', lastResult);
            state.customAccounts = [
                {
                    id: 'cointracker-existing',
                    type: 'Crypto',
                    name: 'Existing CoinTracker wallet',
                    value: 1250,
                    apy: 0,
                    source: 'cointracker',
                    cointracker: {
                        providerId: 'ct-existing',
                        kind: 'wallet',
                        chains: ['Ethereum'],
                        addresses: [
                            '0x1111111111111111111111111111111111111111',
                        ],
                        holdings: [],
                        syncedAt,
                    },
                },
                {
                    id: 'manual-tracked',
                    type: 'Crypto',
                    name: 'Manual tracked wallet',
                    identifier: '0x2222222222222222222222222222222222222222',
                    value: 600,
                    apy: 0,
                },
                {
                    id: 'manual-savings',
                    type: 'Savings',
                    name: 'Emergency Savings',
                    value: 9000,
                    apy: 4.5,
                },
            ];
            state.coinTrackerExcluded = ['w-dismiss'];
            await globalThis.saveState();
        },
        { syncedAt, lastResult },
    );

    // Reload only after the fake state and route mocks are installed.
    await page.reload();
    await dismissPrivacyModal(page);
    await page.locator('#btn-tab-settings').click();
    await expect(page.locator('#btn-cointracker-sync')).toBeVisible();

    const snapshot = () =>
        page.evaluate(() => ({
            accounts: state.customAccounts,
            excluded: state.coinTrackerExcluded,
            lastSync: localStorage.getItem('fire_cointracker_last_sync'),
            lastResult: localStorage.getItem('fire_cointracker_last_result'),
        }));

    const before = await snapshot();
    expect(before.accounts).toEqual([
        {
            id: 'cointracker-existing',
            type: 'Crypto',
            name: 'Existing CoinTracker wallet',
            value: 1250,
            apy: 0,
            source: 'cointracker',
            cointracker: {
                providerId: 'ct-existing',
                kind: 'wallet',
                chains: ['Ethereum'],
                addresses: ['0x1111111111111111111111111111111111111111'],
                holdings: [],
                syncedAt,
            },
        },
        {
            id: 'manual-tracked',
            type: 'Crypto',
            name: 'Manual tracked wallet',
            identifier: '0x2222222222222222222222222222222222222222',
            value: 600,
            apy: 0,
        },
        {
            id: 'manual-savings',
            type: 'Savings',
            name: 'Emergency Savings',
            value: 9000,
            apy: 4.5,
        },
    ]);
    expect(before.excluded).toEqual(['w-dismiss']);
    expect(before.lastSync).toBe(syncedAt);
    expect(before.lastResult).toBe(lastResult);

    const syncResponse = page.waitForResponse(
        (response) =>
            response.url().includes('/api/sync/cointracker/sync') &&
            response.request().method() === 'POST',
    );
    await page.locator('#btn-cointracker-sync').click();
    const response = await syncResponse;
    expect(response.status()).toBe(503);
    await expect(page.locator('#cointracker-status')).toContainText(
        'Sync failed: provider unavailable',
    );
    await expect(page.locator('#btn-cointracker-sync')).toBeEnabled();
    expect(await snapshot()).toEqual(before);

    // A reload must preserve the same accounts, exclusions, and prior result.
    // The recent last-sync value prevents an automatic sync on page load. Wait
    // for the asynchronous status/auto-sync decision before checking the count.
    const finalStatusResponse = page.waitForResponse(
        (response) =>
            response.url().includes('/api/sync/cointracker/status') &&
            response.request().method() === 'GET',
    );
    await page.reload();
    await finalStatusResponse;
    await page.waitForLoadState('networkidle');
    await dismissPrivacyModal(page);
    await page.locator('#btn-tab-settings').click();
    await expect(page.locator('#btn-cointracker-sync')).toBeVisible();
    expect(await snapshot()).toEqual(before);
    expect(syncCalls).toBe(1);
});
