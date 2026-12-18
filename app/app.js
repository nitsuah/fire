/* ==========================================================================
   app.js — Main Application Controller (thin re-export of split modules)
   ========================================================================== */

// This file re-exports all functionality from the split modules.
// The actual implementations are in:
//   app/lib/app-state.js     - Global state and constants
//   app/lib/app-charts.js    - Chart management
//   app/lib/app-events.js    - Event handlers and initialization
//   app/lib/app-render.js    - Rendering and UI helpers
//   app/lib/app-ui.js        - UI utilities (show, hide, escHtml, toast)

// Ensure all modules are loaded and their globals are available
// The modules are loaded via script tags in index.html before this file.
// They attach their APIs to window.AppState, window.AppCharts, etc.

// Re-export state globals to window for backward compatibility
(function () {
    if (window.AppState) {
        // State object
        window.state = window.AppState.state;

        // Editing track states
        window.editingAccounts = window.AppState.editingAccounts;
        window.editingCDs = window.AppState.editingCDs;
        window.editingRealEstate = window.AppState.editingRealEstate;
        window.editingVehicles = window.AppState.editingVehicles;

        // Chart instance trackers
        window.assetAllocationChart = window.AppState.assetAllocationChart;
        window.projectionsChart = window.AppState.projectionsChart;
        window.dashboardProjectionsChart =
            window.AppState.dashboardProjectionsChart;

        // Collapsible state
        window.collapsedAccounts = window.AppState.collapsedAccounts;

        // Allocation drill path
        window.allocDrillPath = window.AppState.allocDrillPath;

        // Table sort state
        window.tableSortColumn = window.AppState.tableSortColumn;
        window.tableSortDir = window.AppState.tableSortDir;

        // Chart window state
        window.dashProjWindow = window.AppState.dashProjWindow;
        window.projWindow = window.AppState.projWindow;

        // Projection line toggles
        window.projLineToggles = window.AppState.projLineToggles;

        // Scenario offset
        window.scenarioOffset = window.AppState.scenarioOffset;

        // Price refresh timers
        window.priceRefreshTimer = window.AppState.priceRefreshTimer;
        window.metalsRefreshTimer = window.AppState.metalsRefreshTimer;

        // Color constants
        window.COLOR_POSITIVE = window.AppState.COLOR_POSITIVE;
        window.COLOR_NEGATIVE = window.AppState.COLOR_NEGATIVE;
        window.COLOR_WARNING = window.AppState.COLOR_WARNING;
        window.COLOR_INFO = window.AppState.COLOR_INFO;
        window.COLOR_MUTED = window.AppState.COLOR_MUTED;
    }
})();

// Re-export chart management to window
(function () {
    if (window.AppCharts) {
        window.assetAllocationChart =
            window.AppCharts.getAssetAllocationChart();
        window.projectionsChart = window.AppCharts.getProjectionsChart();
        window.dashboardProjectionsChart =
            window.AppCharts.getDashboardProjectionsChart();

        window.initAssetAllocationChart =
            window.AppCharts.initAssetAllocationChart;
        window.initProjectionsChart = window.AppCharts.initProjectionsChart;
        window.initDashboardProjectionsChart =
            window.AppCharts.initDashboardProjectionsChart;
        window.updateAssetAllocationChart =
            window.AppCharts.updateAssetAllocationChart;
        window.updateProjectionsChart = window.AppCharts.updateProjectionsChart;
        window.updateDashboardProjectionsChart =
            window.AppCharts.updateDashboardProjectionsChart;
        window.destroyAssetAllocationChart =
            window.AppCharts.destroyAssetAllocationChart;
        window.destroyProjectionsChart =
            window.AppCharts.destroyProjectionsChart;
        window.destroyDashboardProjectionsChart =
            window.AppCharts.destroyDashboardProjectionsChart;
    }
})();

// Re-export event handlers to window
(function () {
    if (window.AppEvents) {
        window.CSP_ACTIONS = window.AppEvents.CSP_ACTIONS;
        window.initCspEventDelegation = window.AppEvents.initCspEventDelegation;
        window.handleAction = window.AppEvents.handleAction;
        window.whenNotEditing = window.AppEvents.whenNotEditing;
        window.isEditInProgress = window.AppEvents.isEditInProgress;
        window.initEventListeners = window.AppEvents.initEventListeners;
    }
})();

// Re-export render functions to window
(function () {
    if (window.AppRender) {
        window.refreshAllUI = window.AppRender.refreshAllUI;
        window.formatCurrency = window.AppRender.formatCurrency;
        window.initCompactFireBar = window.AppRender.initCompactFireBar;
        window.initCompactBarPlacement =
            window.AppRender.initCompactBarPlacement;
        window.buildCompactBarTooltipHtml =
            window.AppRender.buildCompactBarTooltipHtml;
        window.renderCompactFireBar = window.AppRender.renderCompactFireBar;
        window.renderDashboardSummary = window.AppRender.renderDashboardSummary;
        window.sortPositions = window.AppRender.sortPositions;
        window.pnlColorStyle = window.AppRender.pnlColorStyle;
        window.updateCollapseAllButtonLabel =
            window.AppRender.updateCollapseAllButtonLabel;
        window.editExpenseField = window.AppRender.editExpenseField;
        window.confirmExampleFigures = window.AppRender.confirmExampleFigures;
        window.saveNotificationSettings =
            window.AppRender.saveNotificationSettings;
        window.loadNotificationSettings =
            window.AppRender.loadNotificationSettings;
        window.updateNotificationStatusDisplay =
            window.AppRender.updateNotificationStatusDisplay;
        window.requestNotificationPermission =
            window.AppRender.requestNotificationPermission;
        window.exportFullState = window.AppRender.exportFullState;
        window.exportCSV = window.AppRender.exportCSV;
        window.importFullState = window.AppRender.importFullState;
        window.importCSV = window.AppRender.importCSV;
        window.defaultProjectionDefaults =
            window.AppRender.defaultProjectionDefaults;
        window.saveProjectionDefaults = window.AppRender.saveProjectionDefaults;
        window.loadProjectionDefaults = window.AppRender.loadProjectionDefaults;
        window.resetAllData = window.AppRender.resetAllData;
        window.clearSideGigLedger = window.AppRender.clearSideGigLedger;
        window.loadSettingsTab = window.AppRender.loadSettingsTab;
    }
})();

// Re-export UI utilities to window
(function () {
    if (window.AppUI) {
        window.show = window.AppUI.show;
        window.hide = window.AppUI.hide;
        window.toggle = window.AppUI.toggle;
        window.escHtml = window.AppUI.escHtml;
        window.showToast = window.AppUI.showToast;
        window.hideAllToasts = window.AppUI.hideAllToasts;
        window.setText = window.AppUI.setText;
        window.setHtml = window.AppUI.setHtml;
        window.addClass = window.AppUI.addClass;
        window.removeClass = window.AppUI.removeClass;
        window.toggleClass = window.AppUI.toggleClass;
        window.hasClass = window.AppUI.hasClass;
        window.setAttr = window.AppUI.setAttr;
        window.getAttr = window.AppUI.getAttr;
    }
})();

// Initialize the application on DOM load
document.addEventListener('DOMContentLoaded', async () => {
    if (window.initEventListeners) {
        await window.initEventListeners();
    }
});

// Also expose the main modules for direct access
window.AppState = window.AppState || {};
window.AppCharts = window.AppCharts || {};
window.AppEvents = window.AppEvents || {};
window.AppRender = window.AppRender || {};
window.AppUI = window.AppUI || {};
