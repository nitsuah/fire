/* ==========================================================================
   tables/diversification-state.js — Diversification tip state and broad-market fund list
   ========================================================================== */

// Broad-market ETFs that shouldn't trigger single-stock concentration warnings
// Exposed as global for test access

const BROAD_MARKET_FUNDS = new Set([
    'VTI',
    'VOO',
    'VXUS',
    'SCHB',
    'ITOT',
    'IVV',
    'SPY',
    'VT',
    'SCHX',
    'SWTSX',
    'FSKAX',
    'FZROX',
]);

function getDismissedTips() {
    try {
        const stored = localStorage.getItem('fire_dismissed_div_tips');
        return stored ? JSON.parse(stored) : [];
    } catch {
        return [];
    }
}

function dismissTip(tipId) {
    const dismissed = getDismissedTips();
    if (!dismissed.includes(tipId)) {
        dismissed.push(tipId);
        localStorage.setItem(
            'fire_dismissed_div_tips',
            JSON.stringify(dismissed),
        );
    }
    renderDiversificationSuggestions();
}

function clearAllDismissedTips() {
    localStorage.removeItem('fire_dismissed_div_tips');
    renderDiversificationSuggestions();
}

export {
    BROAD_MARKET_FUNDS,
    getDismissedTips,
    dismissTip,
    clearAllDismissedTips,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    BROAD_MARKET_FUNDS,
    getDismissedTips,
    dismissTip,
    clearAllDismissedTips,
});
