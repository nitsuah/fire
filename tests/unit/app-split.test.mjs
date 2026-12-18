// Verifies that all five split modules load and export the expected APIs.
// Modeled after tests/unit/load-classic-scripts.mjs.
import fs from 'node:fs';
import vm from 'node:vm';
import { describe, it, expect, beforeAll } from 'vitest';

const read = (rel) =>
    fs.readFileSync(new URL(`../../app/${rel}`, import.meta.url), 'utf8');

function loadScript(src, context) {
    vm.runInContext(read(src), context, { filename: src });
}

function createContext() {
    // Minimal browser-like globals needed by the modules
    const globals = {
        window: {},
        document: {
            addEventListener: () => {},
            getElementById: () => null,
            querySelector: () => null,
            querySelectorAll: () => [],
            createElement: () => ({
                setAttribute: () => {},
                appendChild: () => {},
                click: () => {},
                remove: () => {},
            }),
            body: { appendChild: () => {} },
            location: {
                hash: '',
                pathname: '/',
                search: '',
                assign: () => {},
                replaceState: () => {},
            },
            history: { replaceState: () => {} },
        },
        Chart: class Chart {
            constructor(ctx, config) {
                this.ctx = ctx;
                this.config = config;
                this.data = config.data;
            }
            update() {}
            destroy() {}
        },
        Intl: {
            NumberFormat: () => ({ format: (v) => '$' + v.toFixed(2) }),
        },
        localStorage: {
            setItem: () => {},
            getItem: () => null,
            removeItem: () => {},
        },
        sessionStorage: {
            setItem: () => {},
            getItem: () => null,
            removeItem: () => {},
        },
        crypto: {
            getRandomValues: (arr) => {
                for (let i = 0; i < arr.length; i++)
                    arr[i] = Math.floor(Math.random() * 256);
            },
        },
        Notification: {
            permission: 'default',
            requestPermission: async () => 'granted',
        },
        setTimeout: (fn) => fn(),
        clearTimeout: () => {},
        alert: () => {},
        confirm: () => true,
        prompt: () => 'DELETE EVERYTHING',
        console: { log: () => {}, warn: () => {}, error: () => {} },
        FireQuickStartFacts: {
            DEFAULT_PROJECTION: {
                inflationRate: 3,
                currentAge: 30,
                retireAge: 65,
                annualSavings: 20000,
                expectedReturn: 7,
                swr: 4,
                spanYears: 30,
            },
        },
        FireAggregates: {
            fireStatus: () => ({
                networth: 100000,
                annualExpenses: 40000,
                fireNumber: 1000000,
                progressPercent: 10,
                yearsToFire: 20,
            }),
            getAggregateNetWorth: () => 100000,
            getMonthlyExpensesBase: () => 3100,
            getAnnualExpensesTotal: () => 46500,
            insuranceToMonthly: () => 0,
            getInsuranceMonthly: () => 0,
            isSettledCash: () => false,
            getAggregateCash: () => 10000,
            getAggregateCDs: () => 5000,
            getAggregateEquities: () => 50000,
            getAggregateOtherAssets: () => 0,
            getEstimatedAnnualInterest: () => ({
                savings: 100,
                cds: 200,
                staking: 0,
                total: 300,
            }),
            getSideGigYTDNet: () => 0,
            getAggregateRealEstate: () => 200000,
            getAggregateVehicles: () => 15000,
        },
    };
    globals.window = globals; // circular for window.window
    return vm.createContext(globals);
}

describe('app split modules', () => {
    let context;

    beforeAll(() => {
        context = createContext();
        // Load modules in dependency order
        loadScript('lib/app-state.js', context);
        loadScript('lib/app-charts.js', context);
        loadScript('lib/app-events.js', context);
        loadScript('lib/app-render.js', context);
        loadScript('lib/app-ui.js', context);
    });

    it('app-state.js exports expected state and constants', () => {
        const AppState = context.window.AppState;
        expect(AppState).toBeDefined();
        expect(AppState.state).toBeDefined();
        expect(AppState.state.importedPositions).toEqual([]);
        expect(AppState.state.expenses.housing).toBe(1500);
        expect(AppState.editingAccounts).toEqual([]);
        expect(AppState.assetAllocationChart).toBeNull();
        expect(AppState.collapsedAccounts).toEqual({});
        expect(AppState.allocDrillPath).toEqual([]);
        expect(AppState.tableSortColumn).toBe('pnl');
        expect(AppState.tableSortDir).toBe('desc');
        expect(AppState.dashProjWindow).toBe('all');
        expect(AppState.projWindow).toBe('all');
        expect(AppState.projLineToggles.nw).toBe(true);
        expect(AppState.scenarioOffset).toBe(0);
        expect(AppState.COLOR_POSITIVE).toBe('var(--color-success)');
        expect(AppState.COLOR_NEGATIVE).toBe('var(--color-danger)');
    });

    it('app-charts.js exports chart management API', () => {
        const AppCharts = context.window.AppCharts;
        expect(AppCharts).toBeDefined();
        expect(typeof AppCharts.initAssetAllocationChart).toBe('function');
        expect(typeof AppCharts.initProjectionsChart).toBe('function');
        expect(typeof AppCharts.initDashboardProjectionsChart).toBe('function');
        expect(typeof AppCharts.updateAssetAllocationChart).toBe('function');
        expect(typeof AppCharts.updateProjectionsChart).toBe('function');
        expect(typeof AppCharts.updateDashboardProjectionsChart).toBe(
            'function',
        );
        expect(typeof AppCharts.destroyAssetAllocationChart).toBe('function');
        expect(typeof AppCharts.destroyProjectionsChart).toBe('function');
        expect(typeof AppCharts.destroyDashboardProjectionsChart).toBe(
            'function',
        );
        expect(typeof AppCharts.getAssetAllocationChart).toBe('function');
        expect(typeof AppCharts.getProjectionsChart).toBe('function');
        expect(typeof AppCharts.getDashboardProjectionsChart).toBe('function');
        expect(typeof AppCharts.setAssetAllocationChart).toBe('function');
        expect(typeof AppCharts.setProjectionsChart).toBe('function');
        expect(typeof AppCharts.setDashboardProjectionsChart).toBe('function');
        expect(typeof AppCharts.createChart).toBe('function');
        expect(typeof AppCharts.destroyChart).toBe('function');
    });

    it('app-events.js exports event handling API', () => {
        const AppEvents = context.window.AppEvents;
        expect(AppEvents).toBeDefined();
        // Set crosses vm realms, check duck-type instead
        expect(typeof AppEvents.CSP_ACTIONS.has).toBe('function');
        expect(AppEvents.CSP_ACTIONS.has('toggleSidebarCollapse')).toBe(true);
        expect(AppEvents.CSP_ACTIONS.has('saveProjectionDefaults')).toBe(true);
        expect(typeof AppEvents.initCspEventDelegation).toBe('function');
        expect(typeof AppEvents.handleAction).toBe('function');
        expect(typeof AppEvents.whenNotEditing).toBe('function');
        expect(typeof AppEvents.isEditInProgress).toBe('function');
        expect(typeof AppEvents.initEventListeners).toBe('function');
    });

    it('app-render.js exports rendering API', () => {
        const AppRender = context.window.AppRender;
        expect(AppRender).toBeDefined();
        expect(typeof AppRender.refreshAllUI).toBe('function');
        expect(typeof AppRender.formatCurrency).toBe('function');
        expect(typeof AppRender.initCompactFireBar).toBe('function');
        expect(typeof AppRender.initCompactBarPlacement).toBe('function');
        expect(typeof AppRender.buildCompactBarTooltipHtml).toBe('function');
        expect(typeof AppRender.renderCompactFireBar).toBe('function');
        expect(typeof AppRender.renderDashboardSummary).toBe('function');
        expect(typeof AppRender.sortPositions).toBe('function');
        expect(typeof AppRender.pnlColorStyle).toBe('function');
        expect(typeof AppRender.updateCollapseAllButtonLabel).toBe('function');
        expect(typeof AppRender.editExpenseField).toBe('function');
        expect(typeof AppRender.confirmExampleFigures).toBe('function');
        expect(typeof AppRender.saveNotificationSettings).toBe('function');
        expect(typeof AppRender.loadNotificationSettings).toBe('function');
        expect(typeof AppRender.updateNotificationStatusDisplay).toBe(
            'function',
        );
        expect(typeof AppRender.requestNotificationPermission).toBe('function');
        expect(typeof AppRender.exportFullState).toBe('function');
        expect(typeof AppRender.exportCSV).toBe('function');
        expect(typeof AppRender.importFullState).toBe('function');
        expect(typeof AppRender.importCSV).toBe('function');
        expect(typeof AppRender.defaultProjectionDefaults).toBe('function');
        expect(typeof AppRender.saveProjectionDefaults).toBe('function');
        expect(typeof AppRender.loadProjectionDefaults).toBe('function');
        expect(typeof AppRender.resetAllData).toBe('function');
        expect(typeof AppRender.clearSideGigLedger).toBe('function');
        expect(typeof AppRender.loadSettingsTab).toBe('function');
    });

    it('app-ui.js exports UI utilities API', () => {
        const AppUI = context.window.AppUI;
        expect(AppUI).toBeDefined();
        expect(typeof AppUI.show).toBe('function');
        expect(typeof AppUI.hide).toBe('function');
        expect(typeof AppUI.toggle).toBe('function');
        expect(typeof AppUI.showToast).toBe('function');
        expect(typeof AppUI.hideAllToasts).toBe('function');
        expect(typeof AppUI.setText).toBe('function');
        expect(typeof AppUI.setHtml).toBe('function');
        expect(typeof AppUI.addClass).toBe('function');
        expect(typeof AppUI.removeClass).toBe('function');
        expect(typeof AppUI.toggleClass).toBe('function');
        expect(typeof AppUI.hasClass).toBe('function');
        expect(typeof AppUI.setAttr).toBe('function');
        expect(typeof AppUI.getAttr).toBe('function');
    });

    it('app.js re-exports all module APIs to window', () => {
        // Load app.js last (it depends on the modules)
        loadScript('app.js', context);

        const w = context.window;

        // State globals
        expect(w.state).toBeDefined();
        expect(w.editingAccounts).toEqual([]);
        expect(w.assetAllocationChart).toBeNull();
        expect(w.collapsedAccounts).toEqual({});
        expect(w.allocDrillPath).toEqual([]);
        expect(w.tableSortColumn).toBe('pnl');
        expect(w.tableSortDir).toBe('desc');
        expect(w.dashProjWindow).toBe('all');
        expect(w.projWindow).toBe('all');
        expect(w.projLineToggles.nw).toBe(true);
        expect(w.scenarioOffset).toBe(0);

        // Chart functions
        expect(typeof w.initAssetAllocationChart).toBe('function');
        expect(typeof w.initProjectionsChart).toBe('function');
        expect(typeof w.initDashboardProjectionsChart).toBe('function');
        expect(typeof w.updateAssetAllocationChart).toBe('function');
        expect(typeof w.updateProjectionsChart).toBe('function');
        expect(typeof w.updateDashboardProjectionsChart).toBe('function');
        expect(typeof w.destroyAssetAllocationChart).toBe('function');
        expect(typeof w.destroyProjectionsChart).toBe('function');
        expect(typeof w.destroyDashboardProjectionsChart).toBe('function');

        // Event functions
        // Set crosses vm realms, check duck-type instead
        expect(typeof w.CSP_ACTIONS.has).toBe('function');
        expect(typeof w.initCspEventDelegation).toBe('function');
        expect(typeof w.handleAction).toBe('function');
        expect(typeof w.whenNotEditing).toBe('function');
        expect(typeof w.isEditInProgress).toBe('function');
        expect(typeof w.initEventListeners).toBe('function');

        // Render functions
        expect(typeof w.refreshAllUI).toBe('function');
        expect(typeof w.formatCurrency).toBe('function');
        expect(typeof w.initCompactFireBar).toBe('function');
        expect(typeof w.initCompactBarPlacement).toBe('function');
        expect(typeof w.buildCompactBarTooltipHtml).toBe('function');
        expect(typeof w.renderCompactFireBar).toBe('function');
        expect(typeof w.renderDashboardSummary).toBe('function');
        expect(typeof w.sortPositions).toBe('function');
        expect(typeof w.pnlColorStyle).toBe('function');
        expect(typeof w.updateCollapseAllButtonLabel).toBe('function');
        expect(typeof w.editExpenseField).toBe('function');
        expect(typeof w.confirmExampleFigures).toBe('function');
        expect(typeof w.saveNotificationSettings).toBe('function');
        expect(typeof w.loadNotificationSettings).toBe('function');
        expect(typeof w.updateNotificationStatusDisplay).toBe('function');
        expect(typeof w.requestNotificationPermission).toBe('function');
        expect(typeof w.exportFullState).toBe('function');
        expect(typeof w.exportCSV).toBe('function');
        expect(typeof w.importFullState).toBe('function');
        expect(typeof w.importCSV).toBe('function');
        expect(typeof w.defaultProjectionDefaults).toBe('function');
        expect(typeof w.saveProjectionDefaults).toBe('function');
        expect(typeof w.loadProjectionDefaults).toBe('function');
        expect(typeof w.resetAllData).toBe('function');
        expect(typeof w.clearSideGigLedger).toBe('function');
        expect(typeof w.loadSettingsTab).toBe('function');

        // UI utilities
        expect(typeof w.show).toBe('function');
        expect(typeof w.hide).toBe('function');
        expect(typeof w.toggle).toBe('function');
        expect(typeof w.hideAllToasts).toBe('function');
        expect(typeof w.setText).toBe('function');
        expect(typeof w.setHtml).toBe('function');
        expect(typeof w.addClass).toBe('function');
        expect(typeof w.removeClass).toBe('function');
        expect(typeof w.toggleClass).toBe('function');
        expect(typeof w.hasClass).toBe('function');
        expect(typeof w.setAttr).toBe('function');
        expect(typeof w.getAttr).toBe('function');

        // Module references
        expect(w.AppState).toBeDefined();
        expect(w.AppCharts).toBeDefined();
        expect(w.AppEvents).toBeDefined();
        expect(w.AppRender).toBeDefined();
        expect(w.AppUI).toBeDefined();
    });
});
