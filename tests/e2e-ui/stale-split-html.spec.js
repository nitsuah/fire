// @ts-check
const { test, expect } = require('@playwright/test');
/* global state, refreshAllUI, getAggregateNetWorth, chaosMode, chaosMitigations:writable, pruneInapplicableMitigations, calculateAndRenderProjections */

const SPLIT = [
    'lib/projections-controls.js',
    'lib/tables/diversification-tips.js',
    'lib/managers/settings.js',
    'lib/tables/compact-fire-bar.js',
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
    // With the controls loaded the checkboxes stay usable.
    const usable = await page.evaluate(() => {
        calculateAndRenderProjections();
        return [...document.querySelectorAll('[data-mitigation]')].map(
            (box) => !box.disabled,
        );
    });
    expect(usable.length).toBeGreaterThan(0);
    expect(usable).not.toContain(false);
    // notifications.js owns this handler; a late split script must not take it.
    expect(
        await page.evaluate(() => String(window.requestNotificationPermission)),
    ).toContain('_updateNotifUI');
    expect(errors).toEqual([]);
});

// Neither of these can run the split-out files: the app must still start.
for (const [name, oldApp] of [
    ['pre-split HTML and a cached app.js without the fallback', true],
    ['the split-out files failing to load', false],
]) {
    test(`startup survives ${name}`, async ({ page }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.route(
            (url) => SPLIT.includes(url.pathname.slice(1)),
            (route) => route.abort(),
        );
        if (oldApp) {
            await page.route(
                (url) => url.pathname === '/',
                async (route) => {
                    const response = await route.fetch();
                    let body = await response.text();
                    for (const src of SPLIT) {
                        body = body.replace(
                            `<script defer src="${src}"></script>`,
                            '',
                        );
                    }
                    await route.fulfill({ response, body });
                },
            );
            await page.route(
                (url) => url.pathname === '/app.js',
                async (route) => {
                    const response = await route.fetch();
                    const body = await response.text();
                    const call =
                        /const late = missing\.length\s*\?\s*await loadMissingSplitScripts\(missing\)\s*:\s*null;/;
                    expect(body).toMatch(call);
                    // That app.js also started the bar with no check.
                    const start = 'if (barReady) startCompactFireBar();';
                    expect(body).toContain(start);
                    await route.fulfill({
                        response,
                        body: body
                            .replace(call, 'const late = null;')
                            .replace(
                                start,
                                'initCompactFireBar(); initCompactBarPlacement();',
                            ),
                    });
                },
            );
        }
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        // Navigation is wired only once startup is past the projections calls.
        await page.locator('#btn-tab-projections').dispatchEvent('click');
        await expect(page.locator('#tab-projections')).toHaveClass(/active/);
        expect(await page.evaluate(() => typeof window.toggleMitigation)).toBe(
            'undefined',
        );
        // With money on the books the tips renderer runs past its empty-state exit.
        const netWorth = await page.evaluate(() => {
            state.customAccounts = [
                { name: 'Savings', type: 'Cash', value: 50000 },
            ];
            refreshAllUI();
            return getAggregateNetWorth();
        });
        expect(netWorth).toBeGreaterThan(0);
        // Picks the household profile rules out must still be dropped.
        const picks = await page.evaluate(() => {
            state.chaosProfile = { pets: 'none' };
            chaosMitigations = ['pet-insurance'];
            pruneInapplicableMitigations();
            return chaosMitigations;
        });
        expect(picks).toEqual([]);
        // Without their handler the mitigation checkboxes must not be usable.
        const boxes = await page.evaluate(() => {
            calculateAndRenderProjections();
            return [...document.querySelectorAll('[data-mitigation]')].map(
                (box) => box.disabled,
            );
        });
        expect(boxes.length).toBeGreaterThan(0);
        expect(boxes).not.toContain(false);
        // A change event on an inert box must not reach the missing handler.
        await page.locator('[data-mitigation]').first().dispatchEvent('change');
        expect(errors).toEqual([]);
    });
}

// Both requests stall past the deadline; then one arrives and the other never
// does. Each must be finished off on its own.
for (const arrives of SPLIT) {
    test(`stalled scripts: startup continues, then ${arrives} lands alone`, async ({
        page,
    }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        let release;
        const released = new Promise((resolve) => {
            release = resolve;
        });
        await page.route(
            (url) => url.pathname === '/',
            async (route) => {
                const response = await route.fetch();
                let body = await response.text();
                for (const src of SPLIT) {
                    body = body.replace(
                        `<script defer src="${src}"></script>`,
                        '',
                    );
                }
                await route.fulfill({ response, body });
            },
        );
        await page.route(
            (url) => SPLIT.includes(url.pathname.slice(1)),
            async (route) => {
                if (!route.request().url().endsWith(arrives)) return;
                await released;
                await route.continue();
            },
        );
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await expect(async () => {
            await page.locator('#btn-tab-projections').dispatchEvent('click');
            await expect(page.locator('#tab-projections')).toHaveClass(
                /active/,
                { timeout: 500 },
            );
        }).toPass({ timeout: 15000 });
        const presets = page.locator('#proj-settings-presets button');
        await expect(presets).toHaveCount(0);
        await page.evaluate(() => {
            const original = window.refreshAllUI;
            window.__refreshes = 0;
            window.refreshAllUI = (...args) => {
                window.__refreshes += 1;
                return original(...args);
            };
        });

        // Opened before settings.js lands, so its fields are still unfilled.
        const age = page.locator('#default-current-age');
        if (arrives.endsWith('settings.js')) {
            await age.evaluate((input) => (input.value = ''));
            await page.locator('#btn-tab-settings').dispatchEvent('click');
            await expect(age).toHaveValue('');
        }

        release();
        await expect
            .poll(() => page.evaluate(() => window.__refreshes))
            .toBeGreaterThan(0);
        if (arrives.endsWith('projections-controls.js')) {
            await expect(presets.first()).toBeAttached();
            await expect(
                page.locator('[data-mitigation]:not([disabled])').first(),
            ).toBeAttached();
        } else {
            const loaded = arrives.endsWith('settings.js')
                ? () => typeof window.loadSettingsTab === 'function'
                : arrives.endsWith('compact-fire-bar.js')
                  ? () => window.compactFireBarReady === true
                  : () => typeof DIVERSIFICATION_TIPS === 'object';
            expect(await page.evaluate(loaded)).toBe(true);
            if (arrives.endsWith('settings.js')) {
                await expect(age).not.toHaveValue('');
            }
            await expect(presets).toHaveCount(0);
        }
        expect(errors).toEqual([]);
    });
}

test('late recovery waits for an edit in progress to end', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let release;
    const released = new Promise((resolve) => {
        release = resolve;
    });
    await page.route(
        (url) => url.pathname === '/',
        async (route) => {
            const response = await route.fetch();
            let body = await response.text();
            for (const src of SPLIT) {
                body = body.replace(`<script defer src="${src}"></script>`, '');
            }
            await route.fulfill({ response, body });
        },
    );
    await page.route(
        (url) => SPLIT.includes(url.pathname.slice(1)),
        async (route) => {
            await released;
            await route.continue();
        },
    );
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(async () => {
        await page.locator('#btn-tab-projections').dispatchEvent('click');
        await expect(page.locator('#tab-projections')).toHaveClass(/active/, {
            timeout: 500,
        });
    }).toPass({ timeout: 15000 });
    await page.evaluate(() => {
        const input = document.createElement('input');
        input.id = 'edit-in-progress';
        document.body.appendChild(input);
        input.focus();
        const original = window.refreshAllUI;
        window.__refreshes = 0;
        window.refreshAllUI = (...args) => {
            window.__refreshes += 1;
            return original(...args);
        };
    });

    release();
    await page.waitForFunction(
        () =>
            typeof DIVERSIFICATION_TIPS === 'object' &&
            typeof window.loadSettingsTab === 'function',
    );
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => window.__refreshes)).toBe(0);
    await expect(page.locator('#proj-settings-presets button')).toHaveCount(0);

    await page.evaluate(() =>
        document.getElementById('edit-in-progress').blur(),
    );
    await expect
        .poll(() => page.evaluate(() => window.__refreshes))
        .toBeGreaterThan(0);
    await expect(
        page.locator('#proj-settings-presets button').first(),
    ).toBeAttached();
    expect(errors).toEqual([]);
});

test('late settings fields are filled during an edit', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let release;
    const released = new Promise((resolve) => {
        release = resolve;
    });
    await page.route(
        (url) => url.pathname === '/',
        async (route) => {
            const response = await route.fetch();
            let body = await response.text();
            for (const src of SPLIT) {
                body = body.replace(`<script defer src="${src}"></script>`, '');
            }
            await route.fulfill({ response, body });
        },
    );
    await page.route(
        (url) => SPLIT.includes(url.pathname.slice(1)),
        async (route) => {
            await released;
            await route.continue();
        },
    );
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const age = page.locator('#default-current-age');
    await expect(async () => {
        await page.locator('#btn-tab-settings').dispatchEvent('click');
        await expect(page.locator('#tab-settings')).toHaveClass(/active/, {
            timeout: 500,
        });
    }).toPass({ timeout: 15000 });
    await age.evaluate((input) => (input.value = ''));
    // An edit in progress holds the rest of the late recovery back.
    await page.evaluate(() => {
        const input = document.createElement('input');
        input.id = 'edit-in-progress';
        document.body.appendChild(input);
        input.focus();
    });

    release();
    await expect(age).not.toHaveValue('');
    await expect(page.locator('#edit-in-progress')).toBeFocused();
    expect(errors).toEqual([]);
});

// Parts split out later (#788). chaos-events.js keeps its old tag, so it runs
// without chaos-simulate.js, fails, and has to be loaded again after it.
const LATER = [
    'lib/chaos-simulate.js',
    'lib/projection-mitigations.js',
    'lib/charts/projection-annotations.js',
    'lib/spending-parsing.js',
    'lib/cointracker-card.js',
    'lib/side-gig-plaid-badge.js',
];

// [case, what happens to the files, does chaos mode end up available]
for (const [name, broken, how, chaos] of [
    ['are recovered', [], 'load', true],
    [
        'without the chart annotations leave the app usable',
        ['lib/charts/projection-annotations.js'],
        'abort',
        true,
    ],
    ['failing to load leave the app usable', LATER, 'abort', false],
    [
        'without chaos-simulate.js leave the app usable',
        LATER.slice(0, 1),
        'abort',
        false,
    ],
    [
        'with chaos-simulate.js stalled leave the app usable',
        LATER.slice(0, 1),
        'stall',
        false,
    ],
]) {
    test(`pre-split HTML: the later parts ${name}`, async ({ page }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        let stripped = 0;
        await page.route(
            (url) => url.pathname === '/',
            async (route) => {
                const response = await route.fetch();
                let body = await response.text();
                for (const src of LATER) {
                    const tag = `<script defer src="${src}"></script>`;
                    if (body.includes(tag)) stripped += 1;
                    body = body.replace(tag, '');
                }
                await route.fulfill({ response, body });
            },
        );
        await page.route(
            (url) => broken.includes(url.pathname.slice(1)),
            (route) => (how === 'abort' ? route.abort() : undefined),
        );
        // Chaos mode saved as on: startup must cope with that too.
        await page.addInitScript(() =>
            localStorage.setItem(
                'fire_chaos_mode',
                JSON.stringify({ enabled: true, seed: 7 }),
            ),
        );
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        if (how !== 'stall') await page.waitForLoadState('networkidle');
        expect(stripped).toBe(LATER.length);
        // Navigation is wired only once startup is past the projections calls.
        await expect(async () => {
            await page.locator('#btn-tab-projections').dispatchEvent('click');
            await expect(page.locator('#tab-projections')).toHaveClass(
                /active/,
                { timeout: 500 },
            );
        }).toPass({ timeout: 15000 });
        if (!chaos) {
            // Without the engine the chaos button must do nothing, not throw.
            await page.locator('.chaos-btn').first().dispatchEvent('click');
        }
        const result = await page.evaluate(() => {
            chaosMode.enabled = !!window.FireChaos;
            refreshAllUI();
            return {
                chaos: !!window.FireChaos,
                boxes: document.querySelectorAll('[data-mitigation]').length,
            };
        });
        expect(result.chaos).toBe(chaos);
        // The mitigation boxes are built from the engine's catalog.
        expect(result.boxes > 0).toBe(chaos);
        // The only expected error is chaos-events.js at its old tag.
        expect(
            errors.filter((e) => !/EXCESS_GROWTH|FireChaosSimulate/.test(e)),
        ).toEqual([]);
    });
}

test('pre-split HTML: a late mitigation script is reconciled', async ({
    page,
}) => {
    await page.route(
        (url) => url.pathname === '/',
        async (route) => {
            const response = await route.fetch();
            let body = await response.text();
            for (const src of LATER)
                body = body.replace(`<script defer src="${src}"></script>`, '');
            await route.fulfill({ response, body });
        },
    );
    let release;
    const released = new Promise((resolve) => (release = resolve));
    await page.route('**/lib/projection-mitigations.js', async (route) => {
        await released;
        await route.continue();
    });
    await page.addInitScript(() => {
        localStorage.setItem(
            'fire_chaos_mode',
            JSON.stringify({ enabled: true, seed: 7 }),
        );
        localStorage.setItem(
            'fire_chaos_mitigations',
            JSON.stringify(['pet-insurance']),
        );
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(async () => {
        await page.locator('#btn-tab-projections').dispatchEvent('click');
        await expect(page.locator('#tab-projections')).toHaveClass(/active/, {
            timeout: 500,
        });
    }).toPass({ timeout: 15000 });
    await page.evaluate(() => (state.chaosProfile = { pets: 'none' }));

    release();
    await expect(page.locator('.chaos-btn').first()).toHaveAttribute(
        'aria-pressed',
        'true',
    );
    await expect
        .poll(() => page.evaluate(() => chaosMitigations))
        .not.toContain('pet-insurance');
});

// A page cached from before the helpers became modules (#568) asks for their
// old .js names, which no longer exist.
test('pre-module HTML: the renamed helpers are recovered', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const names = [
        'html-utils',
        'deploy-mode',
        'quick-start',
        'quick-start-facts',
        'example-figures',
    ];
    let renamed = 0;
    await page.route(
        (url) => url.pathname === '/',
        async (route) => {
            const response = await route.fetch();
            let body = await response.text();
            for (const name of names) {
                const tag = `<script type="module" src="lib/${name}.mjs"></script>`;
                if (body.includes(tag)) renamed += 1;
                body = body.replace(
                    tag,
                    `<script defer src="lib/${name}.js"></script>`,
                );
            }
            await route.fulfill({ response, body });
        },
    );
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(renamed).toBe(names.length);
    await page.locator('#btn-tab-projections').dispatchEvent('click');
    await expect(page.locator('#tab-projections')).toHaveClass(/active/);
    const loaded = await page.evaluate(() => [
        typeof window.escHtml,
        typeof window.FireDeployMode,
        typeof window.FireQuickStart,
        typeof window.FireQuickStartFacts,
        typeof window.FireExampleFigures,
    ]);
    expect(loaded).toEqual([
        'function',
        'object',
        'object',
        'object',
        'object',
    ]);
    expect(errors).toEqual([]);
});

test('pre-module HTML: late projection defaults are filled in', async ({
    page,
}) => {
    await page.route(
        (url) => url.pathname === '/',
        async (route) => {
            const response = await route.fetch();
            // As an old page: the new modules arrive only through recovery.
            const body = (await response.text()).replace(
                /<script type="module" src="lib\/(html-utils|deploy-mode|quick-start|quick-start-facts|example-figures)\.mjs"><\/script>/g,
                '<script defer src="lib/$1.js"></script>',
            );
            await route.fulfill({ response, body });
        },
    );
    let release;
    const released = new Promise((resolve) => (release = resolve));
    await page.route('**/lib/quick-start-facts.mjs', async (route) => {
        await released;
        await route.continue();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(async () => {
        await page.locator('#btn-tab-projections').dispatchEvent('click');
        await expect(page.locator('#tab-projections')).toHaveClass(/active/, {
            timeout: 500,
        });
    }).toPass({ timeout: 15000 });
    release();
    await expect
        .poll(() =>
            page.evaluate(() => Object.keys(state.projectionSettings).length),
        )
        .toBeGreaterThan(0);
});

test('chaos mode can be turned off without its engine', async ({ page }) => {
    await page.addInitScript(() =>
        localStorage.setItem(
            'fire_chaos_mode',
            JSON.stringify({ enabled: true, seed: 7 }),
        ),
    );
    await page.route('**/lib/chaos-simulate.js', (route) => route.abort());
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.locator('.chaos-btn').first().dispatchEvent('click');
    await expect(page.locator('.chaos-btn').first()).toHaveAttribute(
        'aria-pressed',
        'false',
    );
});

// As an old page: the converted helpers arrive only through recovery.
const servePreModulePage = (page) =>
    page.route(
        (url) => url.pathname === '/',
        async (route) => {
            const response = await route.fetch();
            const body = (await response.text()).replace(
                /<script type="module" src="lib\/(html-utils|deploy-mode|quick-start|quick-start-facts|example-figures)\.mjs"><\/script>/g,
                '<script defer src="lib/$1.js"></script>',
            );
            await route.fulfill({ response, body });
        },
    );

test('pre-module HTML: startup waits for a slow html-utils', async ({
    page,
}) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await servePreModulePage(page);
    await page.route('**/lib/html-utils.mjs', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 6500));
        await route.continue();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(async () => {
        await page.locator('#btn-tab-projections').dispatchEvent('click');
        await expect(page.locator('#tab-projections')).toHaveClass(/active/, {
            timeout: 500,
        });
    }).toPass({ timeout: 20000 });
    expect(errors).toEqual([]);
});

test('pre-module HTML: a failed html-utils asks for a reload', async ({
    page,
}) => {
    await servePreModulePage(page);
    await page.route('**/lib/html-utils.mjs', (route) => route.abort());
    const dialog = page.waitForEvent('dialog');
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const shown = await dialog;
    expect(shown.message()).toContain('Reload');
    await shown.dismiss();
});
