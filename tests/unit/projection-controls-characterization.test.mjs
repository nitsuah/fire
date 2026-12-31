// Pins the projection controls (Chaos toggles and household profile, chart
// windows, settings form and presets), loaded as the page loads them. Expected
// values were recorded from the single-file projections.js (#788).
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import fs from 'node:fs';
import {
    scriptsInPageOrder,
    plain,
    asClassic,
} from './load-classic-scripts.mjs';

const require = createRequire(import.meta.url);
const FireAggregates = require('../../app/lib/aggregates.mjs');

const SCRIPTS = [
    'lib/html-utils.mjs',
    ...scriptsInPageOrder(/^lib\/(chaos-[a-z-]+|projections?(-[a-z-]+)?)\.js$/),
];

function element(extra = {}) {
    const classes = new Set();
    const listeners = {};
    const attributes = {};
    return {
        value: '',
        textContent: '',
        innerHTML: '',
        hidden: false,
        dataset: {},
        classes,
        attributes,
        listeners,
        classList: {
            contains: (c) => classes.has(c),
            toggle(c, force) {
                const on = force === undefined ? !classes.has(c) : !!force;
                if (on) classes.add(c);
                else classes.delete(c);
                return on;
            },
        },
        setAttribute: (k, v) => (attributes[k] = v),
        addEventListener: (type, fn) => (listeners[type] = fn),
        querySelectorAll: () => [],
        ...extra,
    };
}

function makeEnv(stored = {}) {
    const store = new Map(Object.entries(stored));
    const byId = new Map();
    const byId$ = (id) => {
        if (!byId.has(id)) byId.set(id, element());
        return byId.get(id);
    };
    const swr = byId$('proj-swr');
    swr.options = [3, 3.5, 4].map((n) => ({ value: n.toFixed(1) }));
    swr.add = (opt, before) =>
        swr.options.splice(
            before ? swr.options.indexOf(before) : swr.options.length,
            0,
            opt,
        );
    const selects = {
        pets: element({ dataset: { key: 'pets' } }),
        children: element({ dataset: { key: 'children' } }),
        housing: element({ dataset: { key: 'housing' } }),
    };
    const profileBtn = element();
    const chaosBtn = element();
    const rerollBtn = element();
    const makePeriodBtns = () =>
        ['1M', '5 Y', 'All'].map((textContent) => element({ textContent }));
    const dashBtns = makePeriodBtns();
    const projBtns = makePeriodBtns();
    byId$('dash-period-btns').querySelectorAll = () => dashBtns;
    byId$('proj-period-btns').querySelectorAll = () => projBtns;
    const scenarioBtns = ['-2', '0', '2'].map((offset) =>
        element({ dataset: { offset } }),
    );
    const presetBtns = ['standard', 'earlyRetiree'].map((preset) =>
        element({ dataset: { preset } }),
    );
    byId$('proj-settings-presets').querySelectorAll = () => presetBtns;
    const lineBtn = element();
    const document = {
        getElementById: byId$,
        querySelector(sel) {
            const key = /data-key="(\w+)"/.exec(sel);
            if (key) return selects[key[1]];
            if (sel === '.chaos-profile-btn') return profileBtn;
            if (sel.startsWith('.chart-toggle-btn')) return lineBtn;
            return null;
        },
        querySelectorAll(sel) {
            return (
                {
                    '.chaos-btn': [chaosBtn],
                    '.chaos-reroll-btn': [rerollBtn],
                    '.scenario-btn': scenarioBtns,
                    '.proj-preset-btn': presetBtns,
                }[sel] ?? []
            );
        },
    };
    const calls = [];
    const spy =
        (name) =>
        (...args) =>
            calls.push([name, ...args]);
    const context = vm.createContext({
        document,
        localStorage: {
            getItem: (k) => store.get(k) ?? null,
            setItem: (k, v) => store.set(k, v),
        },
        Option: function Option(text, value) {
            return { text, value };
        },
        console,
        state: {
            projectionSettings: {
                annualSavings: 20000,
                expectedReturn: 7,
                inflationRate: 2,
                swr: 4,
                spanYears: 10,
                currentAge: 35,
                retireAge: 40,
            },
            cds: [],
            taxGrossIncome: 90000,
            chaosProfile: null,
        },
        scenarioOffset: 0,
        dashProjWindow: 'all',
        projWindow: 'all',
        projLineToggles: { bull: false },
        getAggregateNetWorth: () => 100000,
        getAggregateCash: () => 10000,
        getAnnualExpensesTotal: () => 40000,
        getMonthlyExpensesBase: () => 3000,
        formatCurrency: (v) => `$${Number(v).toFixed(2)}`,
        saveState: vi.fn(async () => {}),
        refreshAllUI: spy('refreshAllUI'),
        setActivePreset: spy('setActivePreset'),
        refreshQuickStart: spy('refreshQuickStart'),
        renderDashboardProjectionsChart: spy('dashChart'),
        renderProjectionsChart: (data) =>
            calls.push(['projChart', data.labels.length]),
        renderMilestones: spy('milestones'),
        renderScenarioComparison: spy('scenarios'),
    });
    vm.runInContext('var window = globalThis;', context);
    for (const src of SCRIPTS)
        vm.runInContext(
            asClassic(
                fs.readFileSync(
                    new URL(`../../app/${src}`, import.meta.url),
                    'utf8',
                ),
            ),
            context,
            { filename: src },
        );
    context.FireAggregates = FireAggregates;
    context.FireChaos.newSeed = vi
        .fn()
        .mockReturnValueOnce(111)
        .mockReturnValue(222);
    const run = (code) => vm.runInContext(code, context);
    const names = () => calls.splice(0).map((c) => c.slice(0, 2).join(':'));
    return {
        context,
        run,
        store,
        calls,
        names,
        byId: byId$,
        selects,
        profileBtn,
        chaosBtn,
        rerollBtn,
        dashBtns,
        projBtns,
        scenarioBtns,
        presetBtns,
        lineBtn,
    };
}

const view = (env) => ({
    mode: plain(env.run('chaosMode')),
    stored: Object.fromEntries(env.store),
    panelHidden: env.byId('chaos-profile-panel').hidden,
    profileBtn: [env.profileBtn.hidden, env.profileBtn.attributes],
    chaosBtn: [env.chaosBtn.classes.has('active'), env.chaosBtn.attributes],
    rerollHidden: env.rerollBtn.hidden,
    calls: env.names(),
});

describe('chaos controls', () => {
    it('toggles, rerolls and keeps the profile panel in step', () => {
        const env = makeEnv();
        env.byId('chaos-profile-panel').hidden = true;
        env.run('toggleChaos()');
        expect(view(env)).toMatchSnapshot('on');
        env.run('toggleChaosProfile()');
        expect(view(env)).toMatchSnapshot('profile open');
        env.run('rerollChaos()');
        expect(view(env)).toMatchSnapshot('rerolled');
        env.run('toggleChaos()');
        expect(view(env)).toMatchSnapshot('off');
        env.run('toggleChaosProfile()');
        expect(env.byId('chaos-profile-panel').hidden).toBe(true);
    });

    it('saves and clears the household profile and mitigations', () => {
        const env = makeEnv({
            fire_chaos_mitigations: JSON.stringify(['pet-insurance', 'hsa', 7]),
        });
        expect(plain(env.run('chaosMitigations'))).toMatchInlineSnapshot(`
          [
            "pet-insurance",
            "hsa",
          ]
        `);
        env.run('toggleMitigation("umbrella", true)');
        env.run('toggleMitigation("hsa", false)');
        expect(env.store.get('fire_chaos_mitigations')).toMatchInlineSnapshot(
            `"["pet-insurance","umbrella"]"`,
        );
        env.run('saveChaosProfile("pets", "none")');
        env.run(
            'saveChaosProfile({ target: { value: "rent", dataset: { key: "housing" } } })',
        );
        env.run('saveChaosProfile("", "ignored")');
        expect(plain(env.context.state.chaosProfile)).toMatchInlineSnapshot(`
          {
            "housing": "rent",
            "pets": "none",
          }
        `);
        expect(env.store.get('fire_chaos_mitigations')).toMatchInlineSnapshot(
            `"["umbrella"]"`,
        );
        env.run('rehydrateChaosProfile()');
        expect(Object.values(env.selects).map((s) => s.value))
            .toMatchInlineSnapshot(`
              [
                "none",
                "",
                "rent",
              ]
            `);
        env.run('saveChaosProfile("pets", "")');
        env.run('saveChaosProfile("housing", "")');
        expect(env.context.state.chaosProfile).toBeNull();
        env.run('saveChaosProfile("children", "yes")');
        env.run('clearChaosProfile()');
        expect(env.context.state.chaosProfile).toBeNull();
        expect(Object.values(env.selects).map((s) => s.value)).toEqual([
            '',
            '',
            '',
        ]);
        expect(env.context.saveState).toHaveBeenCalledTimes(6);
        expect(env.names()).toMatchSnapshot();
    });
});

describe('chart window and scenario controls', () => {
    it('updates the shared window, line and scenario globals', () => {
        const env = makeEnv();
        const active = (list) => list.map((b) => b.classes.has('active'));
        env.run('setDashProjWindow("5y")');
        expect(env.context.dashProjWindow).toBe('5y');
        expect(active(env.dashBtns)).toEqual([false, true, false]);
        expect(active(env.projBtns)).toEqual([false, false, false]);
        env.run('setProjWindow("all")');
        expect(active(env.projBtns)).toEqual([false, false, true]);
        expect(active(env.dashBtns)).toEqual([false, true, false]);
        env.run('toggleProjLine("bull")');
        expect(env.context.projLineToggles.bull).toBe(true);
        expect(env.lineBtn.classes.has('active')).toBe(true);
        env.run('applyScenario("2")');
        expect(env.context.scenarioOffset).toBe(2);
        expect(active(env.scenarioBtns)).toEqual([false, false, true]);
        env.run('setProjWindow("5y")');
        expect(env.names()).toMatchSnapshot();
    });
});

describe('settings form and presets', () => {
    const form = (env) =>
        Object.fromEntries(
            [
                'savings',
                'return',
                'inflation',
                'swr',
                'years',
                'current-age',
                'retire-age',
            ].map((k) => [k, env.byId(`proj-${k}`).value]),
        );

    it('fills the form, wires inputs and applies a preset', async () => {
        const env = makeEnv();
        env.run('initProjectionsManager()');
        expect(form(env)).toMatchSnapshot('filled');
        expect(env.byId('proj-settings-presets').innerHTML).toMatchSnapshot();
        expect(env.byId('proj-settings-summary').innerHTML).toMatchSnapshot();

        env.byId('proj-settings-toggle').listeners.click();
        expect(
            env.byId('proj-settings-toggle').textContent,
        ).toMatchInlineSnapshot(`"Customize ▾"`);
        env.byId('proj-settings-toggle').listeners.click();
        expect(
            env.byId('proj-settings-toggle').textContent,
        ).toMatchInlineSnapshot(`"Customize ▴"`);

        env.byId('proj-savings').value = '1234';
        await env.byId('proj-savings').listeners.input();
        expect(env.context.state.projectionSettings.annualSavings).toBe(1234);

        await env.presetBtns[1].listeners.click();
        expect(form(env)).toMatchSnapshot('early retiree');
        expect(plain(env.context.state.projectionSettings)).toMatchSnapshot();
        expect(env.byId('proj-swr').options.map((o) => o.value)).toEqual([
            '3.0',
            '3.25',
            '3.5',
            '4.0',
        ]);
        expect(env.presetBtns.map((b) => b.classes.has('active'))).toEqual([
            false,
            true,
        ]);
        await env.run('applyProjSettingsPreset("nope")');
        expect(env.names()).toMatchSnapshot();
    });

    it('renders the whole projection pass with chaos on', () => {
        const env = makeEnv({
            fire_chaos_mode: JSON.stringify({ enabled: true, seed: 42 }),
        });
        env.run('calculateAndRenderProjections()');
        expect(env.calls).toMatchSnapshot();
        expect(env.byId('chaos-mitigations').innerHTML).toMatchSnapshot();
        expect(plain(env.run('buildProjectionData()'))).toMatchSnapshot();
    });
});
