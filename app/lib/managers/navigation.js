/* ==========================================================================
   managers/navigation.js — Tab navigation controller
   ========================================================================== */

const SIDEBAR_COLLAPSE_KEY = 'fire_sidebar_collapsed';
// Matches the @media (max-width: 768px) breakpoint in layout.css where the
// sidebar switches from a persistent desktop rail to an off-canvas drawer.
const MOBILE_BREAKPOINT = 768;

function isMobileViewport() {
    return window.innerWidth <= MOBILE_BREAKPOINT;
}

// Below the mobile breakpoint the same button opens/closes an off-canvas
// nav drawer (.nav-drawer-open) instead of the desktop icon-rail collapse
// (.sidebar-collapsed) — two different affordances behind one control,
// matched to what's actually useful at each width, rather than a single
// class whose desktop-only CSS silently did nothing on a narrow viewport.
window.toggleSidebarCollapse = function () {
    const container = document.querySelector('.app-container');
    if (!container) return;

    if (isMobileViewport()) {
        const open = container.classList.toggle('nav-drawer-open');
        setToggleBtnState(open ? 'Close menu' : 'Open menu', open);
        return;
    }

    const collapsed = container.classList.toggle('sidebar-collapsed');
    try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
        /* localStorage unavailable — collapse state just won't persist */
    }
    setToggleBtnState(
        collapsed ? 'Expand sidebar' : 'Collapse sidebar',
        !collapsed,
    );
};

window.closeNavDrawer = function () {
    const container = document.querySelector('.app-container');
    if (!container) return;
    container.classList.remove('nav-drawer-open');
    setToggleBtnState('Open menu', false);
};

function setToggleBtnState(label, expanded) {
    const btn = document.getElementById('sidebar-collapse-btn');
    if (!btn) return;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
}

function initSidebarCollapseState() {
    let stored = null;
    try {
        stored = localStorage.getItem(SIDEBAR_COLLAPSE_KEY);
    } catch {
        /* ignore */
    }
    if (isMobileViewport()) {
        setToggleBtnState('Open menu', false);
    } else if (stored === '1') {
        document
            .querySelector('.app-container')
            ?.classList.add('sidebar-collapsed');
        setToggleBtnState('Expand sidebar', false);
    } else {
        setToggleBtnState('Collapse sidebar', true);
    }
}

// Mobile drawer copies of the sidebar-footer actions click the originals.
// The drawer button is focused first so a dialog can hand focus back.
function initDrawerActions() {
    document.querySelectorAll('[data-drawer-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
            closeNavDrawer();
            document.getElementById('sidebar-collapse-btn')?.focus();
            document.getElementById(btn.dataset.drawerAction)?.click();
        });
    });
}

function initNavigation() {
    initSidebarCollapseState();
    initDrawerActions();
    const navButtons = document.querySelectorAll('.nav-btn');
    const tabPanes = document.querySelectorAll('.tab-pane');

    navButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const targetTab = btn.getAttribute('data-tab');
            const switching = !btn.classList.contains('active');

            navButtons.forEach((b) => b.classList.remove('active'));
            tabPanes.forEach((pane) => pane.classList.remove('active'));

            btn.classList.add('active');
            const activePane = document.getElementById(`tab-${targetTab}`);
            if (activePane) activePane.classList.add('active');

            if (isMobileViewport()) closeNavDrawer();

            // Tabs share one scroll container, so without this a new tab
            // opened scrolled to wherever the previous one was left.
            if (switching) {
                const scroller = document.querySelector('.scroll-container');
                if (scroller) scroller.scrollTop = 0;
            }

            if (targetTab === 'dashboard') {
                renderAssetAllocationChart();
                renderDashboardProjectionsChart();
                if (typeof renderNetWorthHistoryChart === 'function')
                    renderNetWorthHistoryChart();
            } else if (targetTab === 'projections') {
                calculateAndRenderProjections();
            } else if (targetTab === 'insights') {
                if (typeof renderTaxHarvestTable === 'function')
                    renderTaxHarvestTable();
            } else if (targetTab === 'settings') {
                if (typeof window.loadSettingsTab === 'function')
                    window.loadSettingsTab();
            }
        });
    });
}

export { initNavigation };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, { initNavigation });
