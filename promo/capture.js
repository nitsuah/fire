// Runs the real FIRE app against a throwaway demo DB (promo/demo-seed.js)
// and captures the UI pieces the promo spots animate, plus the real MCP
// output. Runs inside the promo Docker image (see promo/build.sh).
//
// Writes to /out/capture/:
//   crops/*.png          2x element screenshots (dashboard, holdings rows, charts…)
//   proj-boxes.json      chart card + scenario button positions (for the cursor)
//   mcp-status.json      fire_status_summary output from the real MCP server
//   demo-db.json         the seeded DB (what the MCP server reads)
//   chaos.json           Chaos-mode events, chart points and button box (chaos-24s)
//   crops/card-*.png …   per-card shots for the tour spots (capture-tour.js)
/* global Chart, chaosMode, buildProjectionData, projectionsChart, FireChaos */
const { chromium } = require('/deps/node_modules/playwright');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const SEED = require('./demo-seed.js');
const { parseCaptureFeatures } = require('./capture-features.js');

// Validate the optional feature selection; capture filtering is handled by the
// promo capture steps that consume the parsed selection.
parseCaptureFeatures();

const OUT = '/out/capture';
const C = `${OUT}/crops`;
const PORT = 3011;
const BASE = `http://localhost:${PORT}`;
// Chaos-mode seed with a good mix of events for the demo portfolio,
// including a funeral → inherited house sequence.
const CHAOS_SEED = 23;
// The demo seed's "today" (its history ends then). The page clock starts
// there (and keeps running, or Chart.js animations never finish), so a later
// re-capture does not show matured CDs or a gap in
// the net-worth history.
const NOW = new Date('2026-09-27T16:00:00Z');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Prices/metals are mocked so captures never depend on Yahoo being up
// (promo/demo-mocks.js, shared with the nightly journeys).
const { mockPrices } = require('./demo-mocks.js');

(async () => {
    fs.mkdirSync(C, { recursive: true });
    // POST /api/state drops netWorthHistory (server-owned) but keeps what's
    // already on disk, so the seed's year of history goes into the file first.
    fs.writeFileSync(
        '/tmp/demo-db.json',
        JSON.stringify({ netWorthHistory: SEED.netWorthHistory }),
    );
    const server = spawn('node', ['app/server.js'], {
        cwd: '/repo',
        stdio: ['ignore', 'ignore', 'inherit'],
        env: {
            ...process.env,
            PORT: String(PORT),
            FIRE_DB_FILE: '/tmp/demo-db.json',
            // /repo is mounted read-only; keep backups etc. out of it.
            FIRE_DATA_DIR: '/tmp/fire-data',
            FIRE_AUTH_DISABLED: 'true',
        },
    });
    let up = false;
    for (let i = 0; i < 240 && !up; i++) {
        try {
            await fetch(`${BASE}/`);
            up = true;
        } catch {
            await sleep(250);
        }
    }
    if (!up) throw new Error('FIRE server did not start on :' + PORT);

    const r = await fetch(`${BASE}/api/state`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // Confirmed, so no card is marked "Example".
        body: JSON.stringify({ ...SEED, assumptionsConfirmed: true }),
    });
    if (!r.ok) throw new Error('seeding failed: ' + r.status);
    await sleep(500);
    fs.copyFileSync('/tmp/demo-db.json', `${OUT}/demo-db.json`);

    const browser = await chromium.launch();
    const ctx = await browser.newContext({
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();
    await mockPrices(page);
    await page.clock.install({ time: NOW });
    // The server stamps snapshots with the real date; show the seed's history.
    await page.route('**/api/state', async (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        const res = await route.fetch();
        await route.fulfill({
            response: res,
            json: {
                ...(await res.json()),
                netWorthHistory: SEED.netWorthHistory,
            },
        });
    });
    await page.goto(`${BASE}/`);
    const consent = page.getByRole('button', {
        name: /I Understand.*Continue/i,
    });
    try {
        await consent.waitFor({ state: 'visible', timeout: 4000 });
        await consent.click();
    } catch {
        // Consent already stored; the modal never renders.
    }
    await sleep(2500);

    // Quick Start Hub first, then dismiss it so it does not cover the rest.
    await page
        .locator('#quick-start-card')
        .screenshot({ path: `${C}/card-quick-start.png` });
    await page.locator('#quick-start-dismiss').click();
    await sleep(600);

    // Dashboard
    await page.screenshot({ path: `${C}/dash.png` });
    await page.screenshot({
        path: `${C}/header.png`,
        clip: { x: 260, y: 0, width: 1660, height: 152 },
    });

    // Financial: holdings rows + vehicle row
    await page.click('#btn-tab-financial');
    await sleep(1500);
    const holdings = page
        .locator('#tab-financial .card', {
            has: page.locator('h2, h3', { hasText: /^Holdings$/ }),
        })
        .first();
    await holdings.scrollIntoViewIfNeeded();
    await sleep(400);
    await holdings.screenshot({ path: `${C}/holdings-card.png` });
    const rows = holdings.locator('tr');
    for (let i = 0, n = await rows.count(); i < n; i++)
        await rows.nth(i).screenshot({ path: `${C}/hrow-${i}.png` });
    const veh = page
        .locator('#tab-financial .card', {
            has: page.locator('h2, h3', { hasText: /Vehicle/i }),
        })
        .first();
    await veh.scrollIntoViewIfNeeded();
    await sleep(400);
    await veh.screenshot({ path: `${C}/veh-card.png` });
    const vr = veh.locator('tr');
    for (let i = 0, n = await vr.count(); i < n; i++)
        await vr.nth(i).screenshot({ path: `${C}/vrow-${i}.png` });

    // Capture the real local depreciation estimate (no VIN/provider lookup).
    await page.locator('#veh-est-btn-car').click();
    const estimateOverlay = page.locator('#veh-est-overlay');
    await estimateOverlay
        .locator('.veh-est-row')
        .first()
        .waitFor({ state: 'visible' });
    await estimateOverlay.screenshot({ path: `${C}/vehicle-estimate.png` });
    await estimateOverlay.locator('.veh-est-close').click();

    // Projections chart in base / bear / bull
    await page.click('#btn-tab-projections');
    await sleep(1800);
    const chart = page
        .locator('#tab-projections .card', {
            has: page.locator('h2, h3', { hasText: 'Retirement Growth Path' }),
        })
        .first();
    await chart.screenshot({ path: `${C}/proj-base.png` });
    const btns = {};
    for (const [name, re] of [
        ['bear', /Bear/],
        ['base', /Base Rate/],
        ['bull', /Bull/],
    ])
        btns[name] = await chart
            .getByRole('button', { name: re })
            .boundingBox();
    const box = await chart.boundingBox();
    for (const [name, re] of [
        ['bear', /Bear/],
        ['bull', /Bull/],
    ]) {
        await chart.getByRole('button', { name: re }).click();
        await sleep(1600);
        await chart.screenshot({ path: `${C}/proj-${name}.png` });
    }
    fs.writeFileSync(`${OUT}/proj-boxes.json`, JSON.stringify({ box, btns }));
    const sc = page
        .locator('#tab-projections .card', {
            has: page.locator('h2, h3', { hasText: 'Scenario Comparison' }),
        })
        .first();
    await sc.scrollIntoViewIfNeeded();
    await sleep(500);
    await sc.screenshot({ path: `${C}/scenarios.png` });

    // Capture the shipped metric tooltips with their exact app copy.
    await page.click('#btn-tab-projections');
    await page.locator('#tab-projections').waitFor({ state: 'visible' });
    await page.locator('#proj-settings-toggle').click();
    await page.locator('#proj-swr').waitFor({ state: 'visible' });
    const captureMetricTip = async (selector, filename) => {
        const tip = page.locator(selector);
        await tip.scrollIntoViewIfNeeded();
        await tip.hover();
        await sleep(250);
        const box = await tip.boundingBox();
        if (!box) throw new Error(`Metric tooltip not found: ${selector}`);
        const vp = page.viewportSize() || { width: 1920, height: 1080 };
        const width = 520;
        const height = 260;
        const x = Math.max(
            0,
            Math.min(vp.width - width, box.x + box.width / 2 - width / 2),
        );
        // The milestone tips open below their label, the SWR one above.
        const below = selector.includes('milestone-header-actions');
        const y = Math.max(
            0,
            Math.min(vp.height - height, box.y - (below ? 20 : height - 20)),
        );
        await page.screenshot({
            path: `${C}/${filename}`,
            clip: { x, y, width, height },
        });
    };
    await captureMetricTip(
        'label[for="proj-swr"] .info-tip',
        'metric-swr-tip.png',
    );
    await captureMetricTip(
        '#tab-projections .milestone-header-actions .info-tip:nth-of-type(1)',
        'metric-coast-tip.png',
    );
    await captureMetricTip(
        '#tab-projections .milestone-header-actions .info-tip:nth-of-type(2)',
        'metric-lean-fat-tip.png',
    );

    // Milestone forecasts at 3%, 3.5% and 4% (swr-curves): only the
    // withdrawal rate changes between the three.
    await page.mouse.move(5, 5);
    const milestones = page
        .locator('#tab-projections .card', {
            has: page.locator('h2, h3', { hasText: 'Milestone Predictions' }),
        })
        .first();
    for (const swr of ['3.0', '3.5', '4.0']) {
        await page.locator('#proj-swr').selectOption(swr);
        await sleep(900);
        await milestones.screenshot({
            path: `${C}/swr-${swr.replace('.', '')}.png`,
        });
    }

    // Full-viewport tab shots (for the landing page / longer spots)
    for (const t of ['insights', 'sidegig', 'expenses']) {
        await page.click(`#btn-tab-${t}`);
        await sleep(1500);
        await ctx.pages()[0].screenshot({ path: `${C}/tab-${t}.png` });
    }

    // ── Chaos mode + layout customization (chaos-21s spot, landing page) ──
    // Back to the base rate so the calm/chaos pair differ only by chaos.
    await page.click('#btn-tab-projections');
    await sleep(1500);
    await chart.getByRole('button', { name: /Base Rate/ }).click();
    await page.evaluate(() =>
        document.querySelector('.scroll-container').scrollTo(0, 0),
    );
    await sleep(1400);
    await chart.screenshot({ path: `${C}/proj-calm.png` });
    const chaosBtn = chart.locator('.chaos-btn');
    // No chart animation: the marker geometry below must match the shot.
    await page.evaluate(() => (Chart.defaults.animation = false));
    // Fixed seed so every recapture shows the same, well-mixed life.
    await page.evaluate((seed) => {
        chaosMode.seed = seed;
        chaosMode.enabled = false;
    }, CHAOS_SEED);
    await chaosBtn.click();
    await sleep(1600);
    await chart.screenshot({ path: `${C}/proj-chaos.png` });
    const chaosData = await page.evaluate(() => {
        const d = buildProjectionData();
        const c = projectionsChart;
        const meta = c.getDatasetMeta(
            c.data.datasets.findIndex((s) => s.label === 'Projected Net Worth'),
        );
        return {
            events: d.chaos.events.map((ev) => ({
                icon: ev.icon,
                label: ev.label,
                outcome: ev.outcome.label,
                when: FireChaos.whenLabel(ev),
                idx: Math.round(ev.yearIndex + ev.month / 12),
                impact: FireChaos.describeImpact(ev, d.chaos.impacts[ev.id]),
                total: d.chaos.impacts[ev.id].total,
                category: ev.category,
            })),
            points: meta.data.map((p) => ({ x: p.x, y: p.y })),
            // Measured together so they share one scroll position.
            canvas: c.canvas.getBoundingClientRect().toJSON(),
            box: c.canvas.closest('.card').getBoundingClientRect().toJSON(),
            chaosBox: c.canvas
                .closest('.card')
                .querySelector('.chaos-btn')
                .getBoundingClientRect()
                .toJSON(),
            endNW: d.nwData[d.nwData.length - 1],
            endCalm: d.noChaosData[d.noChaosData.length - 1],
        };
    });
    // Hover the index with the most interesting event for the tooltip shot.
    const hoverIdx = (
        chaosData.events.find((e) => /Inherited a house/.test(e.label)) ||
        chaosData.events[0]
    ).idx;
    const hp = chaosData.points[hoverIdx];
    await page.mouse.move(chaosData.canvas.x + hp.x, chaosData.canvas.y + hp.y);
    await sleep(700);
    await chart.screenshot({ path: `${C}/proj-tooltip.png` });
    await page.mouse.move(5, 5);
    const chips = page.locator('#proj-chaos-timeline');
    await chips.scrollIntoViewIfNeeded();
    await sleep(400);
    await chips.screenshot({ path: `${C}/chaos-chips.png` });
    fs.writeFileSync(
        `${OUT}/chaos.json`,
        JSON.stringify({
            ...chaosData,
            hoverIdx,
        }),
    );

    // 🛡️ Mitigations panel (Insights) with a couple ticked
    await page.click('#btn-tab-insights');
    await sleep(1200);
    for (const id of ['pet-insurance', 'dental'])
        await page.locator(`[data-mitigation="${id}"]`).check();
    await sleep(800);
    const mit = page.locator('#chaos-mitigations');
    await mit.scrollIntoViewIfNeeded();
    await sleep(400);
    await mit.screenshot({ path: `${C}/mitigations.png` });
    // Untick through the UI so the saved list and the in-memory state
    // both reset before the next shots.
    for (const id of ['pet-insurance', 'dental'])
        await page.locator(`[data-mitigation="${id}"]`).uncheck();

    // Layout customization on the dashboard
    await page.click('#btn-tab-dashboard');
    await sleep(1500);
    await page.click('#tab-dashboard [data-lm-tool="edit"]');
    await sleep(900);
    await page.screenshot({ path: `${C}/dash-edit.png` });
    await page.click('#tab-dashboard [data-lm-tool="add"]');
    await sleep(500);
    await page.locator('.lm-picker').screenshot({ path: `${C}/picker.png` });
    for (const name of ['Milestone Predictions', 'CD Ladder'])
        await page
            .locator('.lm-picker-row', { hasText: name })
            .getByRole('button', { name: 'Add' })
            .click();
    await page.keyboard.press('Escape');
    await page.click('#tab-dashboard [data-lm-tool="edit"]');
    await page.locator('#dash-card-positions .card-title').click();
    await sleep(1200);
    await page.screenshot({ path: `${C}/dash-pinned.png` });
    await page.evaluate(() =>
        document.querySelector('.scroll-container').scrollTo(0, 99999),
    );
    await sleep(800);
    await page.screenshot({ path: `${C}/dash-pinned-bottom.png` });

    // Phone: Dashboard growth card with chaos on
    const phone = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
    });
    await phone.addInitScript((seed) => {
        localStorage.setItem(
            'fire_chaos_mode',
            JSON.stringify({ enabled: true, seed }),
        );
    }, CHAOS_SEED);
    await phone.addInitScript(() =>
        localStorage.setItem('fire_quick_start_dismissed', '1'),
    );
    const mp = await phone.newPage();
    await mockPrices(mp);
    await mp.clock.install({ time: NOW });
    await mp.goto(`${BASE}/`);
    const mConsent = mp.getByRole('button', {
        name: /I Understand.*Continue/i,
    });
    try {
        await mConsent.waitFor({ state: 'visible', timeout: 4000 });
        await mConsent.click();
    } catch {
        /* never rendered */
    }
    await sleep(2500);
    await mp.locator('#dash-card-growth').scrollIntoViewIfNeeded();
    await mp.evaluate(() => {
        const s = document.querySelector('.scroll-container');
        const card = document.getElementById('dash-card-growth');
        s.scrollTop += card.getBoundingClientRect().top - 70;
    });
    await sleep(900);
    await mp.screenshot({ path: `${C}/phone-dash.png` });
    await phone.close();

    // Cards and interactions for the narrated tour spots.
    await require('./capture-tour.js')(page, C);

    await browser.close();
    server.kill();

    // Real MCP output against the same demo DB
    const status = execFileSync(
        'node',
        ['/repo/promo/mcp.mjs', 'fire_status_summary'],
        {
            env: {
                ...process.env,
                FIRE_DB_FILE: `${OUT}/demo-db.json`,
                FIRE_DATA_DIR: '/tmp/fire-data',
            },
        },
    );
    fs.writeFileSync(`${OUT}/mcp-status.json`, status);
    // More real tool output for the tour spots' terminal scenes.
    for (const tool of [
        'get_side_gig_tax_summary',
        'get_emergency_runway',
        'get_concentration_risk',
    ])
        fs.writeFileSync(
            `${OUT}/mcp-${tool}.json`,
            execFileSync('node', ['/repo/promo/mcp.mjs', tool], {
                env: {
                    ...process.env,
                    FIRE_DB_FILE: `${OUT}/demo-db.json`,
                    FIRE_DATA_DIR: '/tmp/fire-data',
                },
            }),
        );
    console.log('capture: ok');
    process.exit(0);
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
