/* ==========================================================================
   app-charts.js — Chart management: creation, update, destroy
   ========================================================================== */

const AppCharts = (function () {
    'use strict';

    // Chart instance references (these will be reassigned by the modules)
    let assetAllocationChart = null;
    let projectionsChart = null;
    let dashboardProjectionsChart = null;

    // Chart creation helpers
    function createChart(ctx, config) {
        return new Chart(ctx, config);
    }

    function destroyChart(chart) {
        if (chart && typeof chart.destroy === 'function') {
            chart.destroy();
        }
        return null;
    }

    // Asset Allocation Chart
    function initAssetAllocationChart() {
        const ctx = document.getElementById('chart-asset-allocation');
        if (!ctx) return null;

        if (assetAllocationChart) {
            assetAllocationChart.destroy();
        }

        assetAllocationChart = new Chart(ctx.getContext('2d'), {
            type: 'doughnut',
            data: { labels: [], datasets: [{ data: [], backgroundColor: [] }] },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => {
                                const label = ctx.label || '';
                                const value = ctx.raw || 0;
                                const total =
                                    ctx.chart.data.datasets[0].data.reduce(
                                        (a, b) => a + b,
                                        0,
                                    );
                                const pct =
                                    total > 0
                                        ? ((value / total) * 100).toFixed(1)
                                        : '0.0';
                                return `${label}: $${formatCurrency(value)} (${pct}%)`;
                            },
                        },
                    },
                },
                cutout: '60%',
                onClick: (event, elements) => {
                    if (elements.length > 0) {
                        const index = elements[0].index;
                        handleAllocDrill(index);
                    }
                },
            },
        });
        return assetAllocationChart;
    }

    function updateAssetAllocationChart(data) {
        if (!assetAllocationChart) return;
        assetAllocationChart.data = data;
        assetAllocationChart.update();
    }

    function destroyAssetAllocationChart() {
        assetAllocationChart = destroyChart(assetAllocationChart);
    }

    // Projections Chart
    function initProjectionsChart() {
        const ctx = document.getElementById('chart-projections');
        if (!ctx) return null;

        if (projectionsChart) {
            projectionsChart.destroy();
        }

        projectionsChart = new Chart(ctx.getContext('2d'), {
            type: 'line',
            data: { labels: [], datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { display: true, position: 'top' },
                    annotation: { annotations: {} },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => {
                                return `${ctx.dataset.label}: ${formatCurrency(ctx.raw)}`;
                            },
                        },
                    },
                },
                scales: {
                    x: { title: { display: true, text: 'Year' } },
                    y: {
                        title: { display: true, text: 'Net Worth ($)' },
                        ticks: {
                            callback: (v) =>
                                '$' +
                                (v / 1e6 >= 1
                                    ? (v / 1e6).toFixed(1) + 'M'
                                    : v / 1e3 >= 1
                                      ? (v / 1e3).toFixed(0) + 'K'
                                      : v),
                        },
                    },
                },
            },
        });
        return projectionsChart;
    }

    function updateProjectionsChart(data) {
        if (!projectionsChart) return;
        projectionsChart.data = data;
        projectionsChart.update();
    }

    function destroyProjectionsChart() {
        projectionsChart = destroyChart(projectionsChart);
    }

    // Dashboard Projections Chart
    function initDashboardProjectionsChart() {
        const ctx = document.getElementById('chart-dashboard-projections');
        if (!ctx) return null;

        if (dashboardProjectionsChart) {
            dashboardProjectionsChart.destroy();
        }

        dashboardProjectionsChart = new Chart(ctx.getContext('2d'), {
            type: 'line',
            data: { labels: [], datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { display: true, position: 'top' },
                    annotation: { annotations: {} },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => {
                                return `${ctx.dataset.label}: ${formatCurrency(ctx.raw)}`;
                            },
                        },
                    },
                },
                scales: {
                    x: { title: { display: true, text: 'Year' } },
                    y: {
                        title: { display: true, text: 'Net Worth ($)' },
                        ticks: {
                            callback: (v) =>
                                '$' +
                                (v / 1e6 >= 1
                                    ? (v / 1e6).toFixed(1) + 'M'
                                    : v / 1e3 >= 1
                                      ? (v / 1e3).toFixed(0) + 'K'
                                      : v),
                        },
                    },
                },
            },
        });
        return dashboardProjectionsChart;
    }

    function updateDashboardProjectionsChart(data) {
        if (!dashboardProjectionsChart) return;
        dashboardProjectionsChart.data = data;
        dashboardProjectionsChart.update();
    }

    function destroyDashboardProjectionsChart() {
        dashboardProjectionsChart = destroyChart(dashboardProjectionsChart);
    }

    // Getters for chart instances
    function getAssetAllocationChart() {
        return assetAllocationChart;
    }
    function getProjectionsChart() {
        return projectionsChart;
    }
    function getDashboardProjectionsChart() {
        return dashboardProjectionsChart;
    }

    // Setters for chart instances (used by other modules)
    function setAssetAllocationChart(chart) {
        assetAllocationChart = chart;
    }
    function setProjectionsChart(chart) {
        projectionsChart = chart;
    }
    function setDashboardProjectionsChart(chart) {
        dashboardProjectionsChart = chart;
    }

    // Public API
    return {
        // Init functions
        initAssetAllocationChart,
        initProjectionsChart,
        initDashboardProjectionsChart,
        // Update functions
        updateAssetAllocationChart,
        updateProjectionsChart,
        updateDashboardProjectionsChart,
        // Destroy functions
        destroyAssetAllocationChart,
        destroyProjectionsChart,
        destroyDashboardProjectionsChart,
        // Getters
        getAssetAllocationChart,
        getProjectionsChart,
        getDashboardProjectionsChart,
        // Setters
        setAssetAllocationChart,
        setProjectionsChart,
        setDashboardProjectionsChart,
        // Helpers
        createChart,
        destroyChart,
    };
})();

// UMD export
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AppCharts = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    return AppCharts;
});
