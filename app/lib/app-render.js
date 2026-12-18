/* ==========================================================================
   app-render.js — Rendering functions and UI helpers
   ========================================================================== */

const AppRender = (function () {
    'use strict';

    // ==========================================================================
    // Main UI Refresh
    // ==========================================================================

    function refreshAllUI() {
        calculateEbayProfit();

        renderHeaderBannerMetrics();

        renderDashboardTopPositionsTable();
        renderDashboardLiquidPanel();
        renderDashboardOtherAssetsPanel();
        renderAssetAllocationChart();
        renderNetWorthHistoryChart();
        renderDashboardProjectionsChart();

        renderImportedFilesTable();
        renderCustomAccountsTable();
        renderCDTable();
        renderCDLadderChart();
        renderUnifiedHoldingsTable();
        renderRealEstateTable();
        renderVehiclesTable();

        const monthlyBase = getMonthlyExpensesBase();
        document.getElementById('summary-monthly-spend').textContent =
            formatCurrency(monthlyBase);
        document.getElementById('summary-annual-spend').textContent =
            formatCurrency(monthlyBase * 12);

        const annualTaxDrag =
            monthlyBase * 12 * (window.state?.taxRate / 100 || 0);
        document.getElementById('summary-annual-tax').textContent =
            formatCurrency(annualTaxDrag);
        document.getElementById('summary-total-annual-need').textContent =
            formatCurrency(getAnnualExpensesTotal());

        renderSideGigLedgerTable();
        if (typeof renderSpendingTransactionsTable === 'function')
            renderSpendingTransactionsTable();
        if (typeof renderMerchantMapEditor === 'function')
            renderMerchantMapEditor();
        renderMonthlyCashFlow();
        calculateAndRenderProjections();
        if (typeof window.updateNotifUI === 'function') window.updateNotifUI();
    }

    // ==========================================================================
    // Formatting Utilities
    // ==========================================================================

    function formatCurrency(val) {
        const num = Number(val);
        if (isNaN(num)) return '$0.00';
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 2,
        }).format(num);
    }

    // ==========================================================================
    // Compact FIRE Bar
    // ==========================================================================

    function initCompactFireBar() {
        // Compact bar initialization - placeholder for actual implementation
        // The actual rendering is done in dashboard.js / tables/dashboard.js
    }

    function initCompactBarPlacement() {
        // Placement logic for compact fire bar
    }

    function buildCompactBarTooltipHtml() {
        // Build tooltip HTML for compact fire bar
        return '';
    }

    function renderCompactFireBar() {
        // Render the compact FIRE progress bar
        const cfbFill = document.getElementById('cfb-fill');
        const cfbPct = document.getElementById('cfb-pct');
        const compactBar = document.getElementById('compact-fire-bar');
        if (!cfbFill || !cfbPct || !compactBar) return;

        const status = window.FireAggregates?.fireStatus?.(window.state);
        if (!status) return;

        const pct = Math.round(status.progressPercent);
        cfbFill.style.width = `${pct}%`;
        cfbPct.textContent = `${pct}%`;
        compactBar.setAttribute('aria-valuenow', pct);
    }

    function renderDashboardSummary() {
        // Render dashboard summary metrics
        const dashNetWorth = document.getElementById('dash-net-worth');
        if (dashNetWorth && window.FireAggregates) {
            const netWorth = window.FireAggregates.getAggregateNetWorth(
                window.state,
            );
            dashNetWorth.textContent = formatCurrency(netWorth);
        }
    }

    // ==========================================================================
    // Table Sorting (delegated from app-state)
    // ==========================================================================

    function sortPositions(positions) {
        const col = window.tableSortColumn || 'pnl';
        const dir = window.tableSortDir === 'asc' ? 1 : -1;
        return [...positions].sort((a, b) => {
            let av, bv;
            switch (col) {
                case 'symbol':
                    av = (a.symbol || '').toLowerCase();
                    bv = (b.symbol || '').toLowerCase();
                    break;
                case 'desc':
                    av = (a.description || '').toLowerCase();
                    bv = (b.description || '').toLowerCase();
                    break;
                case 'qty':
                    av = a.quantity || 0;
                    bv = b.quantity || 0;
                    break;
                case 'price':
                    av = a.lastPrice || 0;
                    bv = b.lastPrice || 0;
                    break;
                case 'cost':
                    av = a.costBasis || 0;
                    bv = b.costBasis || 0;
                    break;
                case 'value':
                    av = a.value || 0;
                    bv = b.value || 0;
                    break;
                default:
                    av = a.pnlDollar || 0;
                    bv = b.pnlDollar || 0;
            }
            if (av < bv) return -dir;
            if (av > bv) return dir;
            return 0;
        });
    }

    // P&L color style
    function pnlColorStyle(pnlPct, maxAbsPct) {
        if (maxAbsPct < 0.01 || pnlPct === 0)
            return 'color: var(--text-muted);';
        const norm = Math.max(-1, Math.min(1, pnlPct / maxAbsPct));
        if (norm > 0) {
            const l = Math.round(65 - norm * 18);
            const s = Math.round(50 + norm * 21);
            return `color: hsl(142,${s}%,${l}%);`;
        }
        const absN = -norm;
        const l = Math.round(65 - absN * 18);
        const s = Math.round(50 + absN * 21);
        return `color: hsl(0,${s}%,${l}%);`;
    }

    // ==========================================================================
    // Collapsible Account Groups
    // ==========================================================================

    function updateCollapseAllButtonLabel() {
        const btn = document.querySelector('.collapse-all-btn');
        if (!btn) return;
        if (!window.state?.importedPositions?.length) {
            btn.textContent = 'Collapse All';
            return;
        }
        const allCollapsed = window.state.importedPositions.every(
            (pos) => !!window.collapsedAccounts[pos.account || 'Brokerage'],
        );
        btn.textContent = allCollapsed ? 'Expand All' : 'Collapse All';
    }

    // ==========================================================================
    // Edit Expense Field
    // ==========================================================================

    function editExpenseField(inputId) {
        document.getElementById('btn-tab-expenses')?.click();
        setTimeout(() => window.revealControl?.(inputId), 0);
    }

    // ==========================================================================
    // Confirm Example Figures
    // ==========================================================================

    async function confirmExampleFigures() {
        const previous = window.state?.assumptionsConfirmed;
        if (window.state) window.state.assumptionsConfirmed = true;
        try {
            await saveState();
        } catch (err) {
            if (window.state) window.state.assumptionsConfirmed = previous;
            window.refreshQuickStart?.({ cached: true });
            console.error('Failed to save the confirmed figures:', err);
            alert('Could not save your confirmation. Please try again.');
        }
        refreshAllUI();
    }

    // ==========================================================================
    // Settings Functions
    // ==========================================================================

    function saveNotificationSettings() {
        const settings = {
            enabled:
                document.getElementById('setting-notifications-enabled')
                    ?.checked || false,
            cdAlerts:
                document.getElementById('setting-cd-alerts')?.checked || false,
            fireMilestones:
                document.getElementById('setting-fire-milestones')?.checked ||
                false,
            rebalanceAlerts:
                document.getElementById('setting-rebalance-alerts')?.checked ||
                false,
            taxHarvestAlerts:
                document.getElementById('setting-tax-harvest-alerts')
                    ?.checked || false,
            priceMoveAlerts:
                document.getElementById('setting-price-move-alerts')?.checked ||
                false,
            priceMoveThreshold: Math.max(
                0.5,
                parseFloat(
                    document.getElementById('setting-price-move-threshold')
                        ?.value,
                ) || 5,
            ),
        };
        if (window.state) window.state.notificationSettings = settings;
        saveState();
        updateNotificationStatusDisplay();
    }

    function loadNotificationSettings() {
        const settings = window.state?.notificationSettings || {
            enabled: false,
            cdAlerts: true,
            fireMilestones: true,
            rebalanceAlerts: false,
            taxHarvestAlerts: false,
        };
        document.getElementById('setting-notifications-enabled').checked =
            settings.enabled;
        document.getElementById('setting-cd-alerts').checked =
            settings.cdAlerts;
        document.getElementById('setting-fire-milestones').checked =
            settings.fireMilestones;
        document.getElementById('setting-rebalance-alerts').checked =
            settings.rebalanceAlerts;
        document.getElementById('setting-tax-harvest-alerts').checked =
            settings.taxHarvestAlerts;
        const moveToggle = document.getElementById('setting-price-move-alerts');
        if (moveToggle) moveToggle.checked = settings.priceMoveAlerts !== false;
        const moveThreshold = document.getElementById(
            'setting-price-move-threshold',
        );
        if (moveThreshold)
            moveThreshold.value = settings.priceMoveThreshold || 5;
        updateNotificationStatusDisplay();
    }

    function updateNotificationStatusDisplay() {
        const statusEl = document.getElementById(
            'notification-permission-status',
        );
        if (!statusEl) return;
        if (!('Notification' in window)) {
            statusEl.textContent =
                '🚫 Notifications not supported in this browser';
            statusEl.style.color = 'var(--text-muted)';
            return;
        }
        const perm = Notification.permission;
        if (perm === 'granted') {
            statusEl.textContent = '✅ Notifications enabled';
            statusEl.style.color = 'var(--color-success)';
        } else if (perm === 'denied') {
            statusEl.textContent =
                '❌ Notifications blocked — enable in browser settings';
            statusEl.style.color = 'var(--color-danger)';
        } else {
            statusEl.textContent = '⏳ Notifications not requested yet';
            statusEl.style.color = 'var(--text-muted)';
        }
    }

    async function requestNotificationPermission() {
        if (!('Notification' in window)) {
            alert('This browser does not support notifications.');
            return;
        }
        const perm = await Notification.requestPermission();
        updateNotificationStatusDisplay();
        if (perm === 'granted') {
            new Notification('fire', {
                body: "Notifications enabled! You'll receive alerts for FIRE milestones and CD maturities.",
                icon: '/icon.svg',
            });
        }
    }

    // ==========================================================================
    // Export/Import
    // ==========================================================================

    function exportFullState() {
        const dataStr =
            'data:text/json;charset=utf-8,' +
            encodeURIComponent(JSON.stringify(window.state, null, 2));
        const downloadAnchor = document.createElement('a');
        downloadAnchor.setAttribute('href', dataStr);
        downloadAnchor.setAttribute(
            'download',
            `fire_tracker_backup_${new Date().toISOString().slice(0, 10)}.json`,
        );
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();
        try {
            localStorage.setItem(
                'fire_json_export_at',
                new Date().toISOString(),
            );
        } catch {
            /* storage unavailable: the backup step just stays open */
        }
        window.refreshQuickStart?.({ cached: true });
    }

    function exportCSV() {
        let csv = 'Type,Name,Value,Cost Basis,P&L,Account\n';
        window.state?.customAccounts?.forEach((acc) => {
            csv += `${acc.type},${acc.name || ''},${acc.value},${acc.costBasis || 0},${acc.value - (acc.costBasis || 0)},${acc.account || ''}\n`;
        });
        window.state?.importedPositions?.forEach((pos) => {
            csv += `Position,${pos.symbol},${pos.value},${pos.costBasis || 0},${pos.pnlDollar || 0},${pos.account || ''}\n`;
        });
        window.state?.cds?.forEach((cd) => {
            csv += `CD,${cd.bank},${cd.principal},${cd.principal},0,${cd.bank}\n`;
        });
        window.state?.realEstate?.forEach((re) => {
            const equity = Math.max(
                0,
                (re.marketValue || 0) - (re.mortgageBalance || 0),
            );
            csv += `Real Estate,${re.address || re.type},${re.marketValue},${re.purchasePrice || 0},${equity - (re.purchasePrice || 0)},${re.type}\n`;
        });
        window.state?.vehicles?.forEach((v) => {
            const equity = Math.max(
                0,
                (v.currentValue || 0) - (v.loanBalance || 0),
            );
            csv += `Vehicle,${v.year} ${v.make} ${v.model},${v.currentValue},${v.purchasePrice || 0},${equity - (v.purchasePrice || 0)},${v.type || ''}\n`;
        });

        const dataStr =
            'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
        const downloadAnchor = document.createElement('a');
        downloadAnchor.setAttribute('href', dataStr);
        downloadAnchor.setAttribute(
            'download',
            `fire_tracker_holdings_${new Date().toISOString().slice(0, 10)}.csv`,
        );
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();
    }

    function importFullState(event) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const importedState = JSON.parse(e.target.result);
                if (importedState && typeof importedState === 'object') {
                    window.state = sanitizeState(importedState);
                    await saveState({ preserveSavedAt: true });
                    refreshAllUI();
                    alert('Full state imported successfully!');
                } else {
                    alert('Invalid backup structure.');
                }
            } catch (err) {
                alert('Failed to parse JSON file: ' + err.message);
            }
        };
        reader.readAsText(file);
        event.target.value = '';
    }

    function importCSV(event) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const text = e.target.result;
                const lines = text.trim().split('\n');
                if (lines.length < 2) {
                    alert('CSV file appears empty or invalid.');
                    return;
                }
                let imported = 0;
                for (let i = 1; i < lines.length; i++) {
                    const [type, name, value, costBasis, pnl, account] =
                        lines[i].split(',');
                    if (!type || !name) continue;
                    const val = parseFloat(value) || 0;
                    const cost = parseFloat(costBasis) || 0;
                    if (type === 'Cash' || type === 'Savings') {
                        window.state?.customAccounts?.push({
                            type,
                            name,
                            value: val,
                            costBasis: cost,
                            apy: 0,
                        });
                        imported++;
                    } else if (
                        type === 'Brokerage' ||
                        type === 'HSA' ||
                        type === 'Crypto'
                    ) {
                        window.state?.customAccounts?.push({
                            type,
                            name,
                            value: val,
                            costBasis: cost,
                            apy: 0,
                        });
                        imported++;
                    } else if (type === 'CD') {
                        window.state?.cds?.push({
                            bank: name,
                            principal: val,
                            rate: 0,
                            maturity: '',
                            startDate: '',
                        });
                        imported++;
                    }
                }
                await saveState();
                refreshAllUI();
                alert(`Imported ${imported} records from CSV.`);
            } catch (err) {
                alert('Failed to import CSV: ' + err.message);
            }
        };
        reader.readAsText(file);
        event.target.value = '';
    }

    // ==========================================================================
    // Projection Defaults
    // ==========================================================================

    function defaultProjectionDefaults() {
        const { inflationRate, ...rest } =
            FireQuickStartFacts.DEFAULT_PROJECTION;
        return { ...rest, inflation: inflationRate };
    }

    function saveProjectionDefaults() {
        const base = defaultProjectionDefaults();
        const read = (id, fallback, parse = parseFloat) => {
            const value = parse(document.getElementById(id)?.value, 10);
            return Number.isNaN(value) ? fallback : value;
        };
        const defaults = {
            currentAge: read('default-current-age', base.currentAge, parseInt),
            retireAge: read('default-retire-age', base.retireAge, parseInt),
            annualSavings: read('default-annual-savings', base.annualSavings),
            expectedReturn: read(
                'default-expected-return',
                base.expectedReturn,
            ),
            inflation: read('default-inflation', base.inflation),
            swr: read('default-swr', base.swr),
            spanYears: read('default-span-years', base.spanYears, parseInt),
        };
        if (window.state) window.state.projectionDefaults = defaults;
        saveState();
    }

    function loadProjectionDefaults() {
        const defaults =
            window.state?.projectionDefaults || defaultProjectionDefaults();
        document.getElementById('default-current-age').value =
            defaults.currentAge;
        document.getElementById('default-retire-age').value =
            defaults.retireAge;
        document.getElementById('default-annual-savings').value =
            defaults.annualSavings;
        document.getElementById('default-expected-return').value =
            defaults.expectedReturn;
        document.getElementById('default-inflation').value = defaults.inflation;
        document.getElementById('default-swr').value = defaults.swr;
        document.getElementById('default-span-years').value =
            defaults.spanYears;
    }

    // ==========================================================================
    // Danger Zone
    // ==========================================================================

    function resetAllData() {
        if (
            !confirm(
                '⚠️ This will DELETE ALL your financial data permanently. This cannot be undone.\n\nAre you absolutely sure?',
            )
        ) {
            return;
        }
        const confirmText = prompt(
            '⚠️ FINAL WARNING: All accounts, CDs, real estate, vehicles, expenses, side income history, and settings will be wiped.\n\nType DELETE EVERYTHING to confirm:',
        );
        if (confirmText !== 'DELETE EVERYTHING') {
            return;
        }
        // Reset to initial state
        window.state = {
            importedPositions: [],
            customAccounts: [],
            cds: [],
            realEstate: [],
            vehicles: [],
            expenses: {
                housing: 1500,
                utilities: 250,
                food: 400,
                transport: 300,
                healthcare: 150,
                discretionary: 500,
            },
            insurances: {
                car: { amt: 0, freq: '6month' },
                home: { amt: 0, freq: 'monthly' },
            },
            taxRate: 20,
            taxGrossIncome: 100000,
            taxFilingState: 'NY',
            sideGigLedger: [],
            chaosProfile: null,
            projectionSettings: { ...FireQuickStartFacts.DEFAULT_PROJECTION },
            importedFiles: [],
            notificationSettings: {
                enabled: false,
                cdAlerts: true,
                fireMilestones: true,
                rebalanceAlerts: false,
                taxHarvestAlerts: false,
            },
            projectionDefaults: defaultProjectionDefaults(),
        };
        saveState();
        refreshAllUI();
        alert('All data has been reset to defaults.');
    }

    function clearSideGigLedger() {
        if (!confirm('This will clear all side income history. Continue?')) {
            return;
        }
        if (window.state) window.state.sideGigLedger = [];
        saveState();
        refreshAllUI();
        alert('Side income history cleared.');
    }

    // Load settings tab
    function loadSettingsTab() {
        loadNotificationSettings();
        loadProjectionDefaults();
        if (typeof loadEbaySettingsPanel === 'function')
            loadEbaySettingsPanel();
        if (typeof renderEtsyStatus === 'function') renderEtsyStatus();
        if (typeof loadPlaidSettingsPanel === 'function')
            loadPlaidSettingsPanel();
        if (typeof loadGDriveBackupPanel === 'function')
            loadGDriveBackupPanel();
    }

    // Public API
    return {
        refreshAllUI,
        formatCurrency,
        initCompactFireBar,
        initCompactBarPlacement,
        buildCompactBarTooltipHtml,
        renderCompactFireBar,
        renderDashboardSummary,
        sortPositions,
        pnlColorStyle,
        updateCollapseAllButtonLabel,
        editExpenseField,
        confirmExampleFigures,
        saveNotificationSettings,
        loadNotificationSettings,
        updateNotificationStatusDisplay,
        requestNotificationPermission,
        exportFullState,
        exportCSV,
        importFullState,
        importCSV,
        defaultProjectionDefaults,
        saveProjectionDefaults,
        loadProjectionDefaults,
        resetAllData,
        clearSideGigLedger,
        loadSettingsTab,
    };
})();

// UMD export
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AppRender = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    return AppRender;
});
