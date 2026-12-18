/* ==========================================================================
   app-events.js — Event handlers and action dispatch
   ========================================================================== */

const AppEvents = (function () {
    'use strict';

    // CSP Actions whitelist
    const CSP_ACTIONS = new Set([
        'toggleSidebarCollapse',
        'closeNavDrawer',
        'toggleNotifDropdown',
        'requestNotificationPermission',
        'checkNotifications',
        'setDashProjWindow',
        'collapseAllGroups',
        'setTableSort',
        'allocDrillUp',
        'setNwHistoryRange',
        'renderRebalancingTool',
        'renderTaxHarvestTable',
        'toggleEbaySyncSetting',
        'setProjWindow',
        'toggleProjLine',
        'applyScenario',
        'saveProjectionDefaults',
        'saveNotificationSettings',
        'togglePlaidSyncSetting',
        'runPlaidTransactionsSyncNow',
        'openPrivacyModal',
        'openTermsModal',
        'exportFullState',
        'exportCSV',
        'importFullState',
        'importCSV',
        'connectGoogleDrive',
        'runGDriveBackupNow',
        'resetAllData',
        'clearSideGigLedger',
        'collapseAllGroups',
        'toggleAccountGroup',
        'allocDrillInto',
        'clearAllDismissedTips',
        'dismissTip',
        'saveEditVehicle',
        'cancelEditVehicle',
        'saveEditRealEstate',
        'cancelEditRealEstate',
        'saveEditAccount',
        'cancelEditAccount',
        'saveEditCD',
        'cancelEditCD',
        'deleteSpendingTx',
        'updateSpendingTxCategory',
        'dismissNotifAlert',
        'startEditRealEstate',
        'deleteRealEstate',
        'startEditVehicle',
        'deleteVehicle',
        'deleteImportedFile',
        'refreshCryptoAccount',
        'refreshMetalAccount',
        'deleteCustomAccount',
        'startEditAccount',
        'deleteAccount',
        'startEditCD',
        'deleteCD',
        'saveEditVehicle',
        'cancelEditVehicle',
        'saveEditRealEstate',
        'cancelEditRealEstate',
        'saveEditAccount',
        'cancelEditAccount',
        'saveEditCD',
        'cancelEditCD',
        'toggleChaos',
        'rerollChaos',
        'toggleChaosProfile',
        'saveChaosProfile',
        'clearChaosProfile',
        'confirmExampleFigures',
        'editExpenseField',
    ]);

    // Split scripts that may need late loading
    const SPLIT_SCRIPTS = [
        {
            src: 'lib/projections-controls.js',
            loaded: () => typeof window.toggleMitigation === 'function',
        },
        {
            src: 'lib/tables/diversification-tips.js',
            loaded: () => typeof DIVERSIFICATION_TIPS !== 'undefined',
        },
    ];

    const SPLIT_SCRIPT_TIMEOUT_MS = 5000;

    async function loadMissingSplitScripts(missing) {
        const loads = missing.map(
            ({ src }) =>
                new Promise((resolve) => {
                    const script = document.createElement('script');
                    script.src = src;
                    script.onload = resolve;
                    script.onerror = () => {
                        console.error(
                            `Could not load ${src}; reload when online.`,
                        );
                        resolve();
                    };
                    document.body.appendChild(script);
                }),
        );
        let timer;
        const inTime = await Promise.race([
            Promise.all(loads).then(() => true),
            new Promise((resolve) => {
                timer = setTimeout(resolve, SPLIT_SCRIPT_TIMEOUT_MS, false);
            }),
        ]);
        clearTimeout(timer);
        return inTime ? null : { loads };
    }

    function initCspEventDelegation() {
        document.addEventListener('click', (event) => {
            const target = event.target.closest('[data-csp-target-click]');
            if (target) {
                document.getElementById(target.dataset.cspTargetClick)?.click();
                return;
            }
            const el = event.target.closest('[data-csp-click-action]');
            if (!el) return;
            const action = el.dataset.cspClickAction;
            if (!CSP_ACTIONS.has(action)) return;
            const fn = window[action];
            if (typeof fn !== 'function') return;
            if (el.dataset.cspClickValue !== undefined)
                fn(el.dataset.cspClickValue, el);
            else fn();
        });

        document.addEventListener('change', (event) => {
            const el = event.target.closest('[data-csp-change-action]');
            if (!el) return;
            const action = el.dataset.cspChangeAction;
            if (!CSP_ACTIONS.has(action)) return;
            const fn = window[action];
            if (typeof fn !== 'function') return;
            if (el.dataset.cspChangeValue !== undefined) {
                const configuredValue = el.dataset.cspChangeValue;
                const firstArg =
                    configuredValue === 'event' ? event : configuredValue;
                fn(firstArg, event.target.value, event);
            } else fn(event);
        });
    }

    // Handle action dispatch from CSP data attributes
    function handleAction(action, ...args) {
        const fn = window[action];
        if (typeof fn === 'function') {
            return fn(...args);
        }
        console.warn(`Action handler not found: ${action}`);
    }

    // Wait for no editing in progress
    function whenNotEditing(run) {
        if (isEditInProgress()) setTimeout(whenNotEditing, 1000, run);
        else run();
    }

    function isEditInProgress() {
        return (
            window.editingAccounts?.length > 0 ||
            window.editingCDs?.length > 0 ||
            window.editingRealEstate?.length > 0 ||
            window.editingVehicles?.length > 0
        );
    }

    // Main initialization function
    async function initEventListeners() {
        // Load missing split scripts first
        const missing = SPLIT_SCRIPTS.filter((entry) => !entry.loaded());
        const late = missing.length
            ? await loadMissingSplitScripts(missing)
            : null;

        await loadStateFromServer();
        pruneInapplicableMitigations();
        initCspEventDelegation();
        initNavigation();
        initCSVImport();
        initAccountsManager();
        initCDManager();
        initUnifiedAssetForm();
        initRealEstateManager();
        initVehiclesManager();
        initExpenseManager();
        initSideGigManager();
        if (typeof initCoinTracker === 'function') initCoinTracker();
        initPlatformCalculators();
        if (typeof initEtsySync === 'function') initEtsySync();
        if (typeof initGDriveBackup === 'function') initGDriveBackup();

        let controlsReady = typeof window.toggleMitigation === 'function';
        initProjectionsManager();
        initCashFlowToggles();
        initCompactFireBar();
        initCompactBarPlacement();
        initHustleAccelerators();
        initGrowthSizeControls();
        initStaleTabResync();
        initLayoutManager();

        // Initial Render
        refreshAllUI();

        // Kick off background price refresh (every 5 minutes)
        schedulePriceRefresh();
        scheduleMetalsRefresh();

        // Finish what each late split script missed, without waiting for the other.
        late?.loads.forEach((load) =>
            load.then(() =>
                whenNotEditing(() => {
                    if (
                        !controlsReady &&
                        typeof window.toggleMitigation === 'function'
                    ) {
                        controlsReady = true;
                        initProjectionsManager();
                    }
                    refreshAllUI();
                }),
            ),
        );
    }

    // Public API
    return {
        CSP_ACTIONS,
        SPLIT_SCRIPTS,
        SPLIT_SCRIPT_TIMEOUT_MS,
        loadMissingSplitScripts,
        initCspEventDelegation,
        handleAction,
        whenNotEditing,
        isEditInProgress,
        initEventListeners,
    };
})();

// UMD export
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AppEvents = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    return AppEvents;
});
