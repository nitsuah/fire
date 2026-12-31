/* ==========================================================================
   projections-controls.js — Chaos mode toggles and household profile, chart
   window and scenario buttons, and the growth settings form and presets
   Depends on globals: state, scenarioOffset, projLineToggles, dashProjWindow,
   projWindow, saveState, refreshAllUI, setActivePreset,
   renderDashboardProjectionsChart, and from projections.js: chaosMode,
   chaosMitigations, CHAOS_STORAGE_KEY, MITIGATION_STORAGE_KEY,
   readProjectionSettingsFromForm, renderProjSettingsSummary,
   calculateAndRenderProjections
   ========================================================================== */

window.toggleMitigation = function (id, on) {
    chaosMitigations = on
        ? [...new Set([...chaosMitigations, id])]
        : chaosMitigations.filter((m) => m !== id);
    try {
        localStorage.setItem(
            MITIGATION_STORAGE_KEY,
            JSON.stringify(chaosMitigations),
        );
    } catch {
        /* storage unavailable — choice just won't persist */
    }
    renderDashboardProjectionsChart();
    calculateAndRenderProjections();
};

function saveChaosMode() {
    try {
        localStorage.setItem(CHAOS_STORAGE_KEY, JSON.stringify(chaosMode));
    } catch {
        /* storage unavailable — chaos just won't persist */
    }
    globalThis.refreshQuickStart?.({ cached: true });
}

// Household profile for Chaos mode event filtering
// Only three explicit answers: pets, children, housing.
// Stored in state.chaosProfile and persisted via saveState().

function getChaosProfileSelectors() {
    return {
        pets: document.querySelector('[data-key="pets"]'),
        children: document.querySelector('[data-key="children"]'),
        housing: document.querySelector('[data-key="housing"]'),
    };
}

function rehydrateChaosProfile() {
    const profile = state.chaosProfile;
    if (!profile) return;
    const selectors = getChaosProfileSelectors();
    Object.entries(selectors).forEach(([key, select]) => {
        if (select && profile[key]) {
            select.value = profile[key];
        }
    });
}

function setChaosProfileVisibility(visible) {
    const panel = document.getElementById('chaos-profile-panel');
    const btn = document.querySelector('.chaos-profile-btn');
    if (!panel) return;
    panel.hidden = !visible;
    if (btn) {
        btn.hidden = !chaosMode.enabled;
        btn.setAttribute('aria-expanded', visible.toString());
    }
}

function syncChaosProfilePanel() {
    const panel = document.getElementById('chaos-profile-panel');
    if (!panel) return;

    // Chaos controls whether the profile toggle is available, not whether
    // the user wants the panel open. Preserve an explicit close across
    // enable/reroll; turning Chaos off always closes the panel.
    const visible = chaosMode.enabled && !panel.hidden;
    setChaosProfileVisibility(visible);
    if (visible) rehydrateChaosProfile();
}

window.saveChaosProfile = function (key, value) {
    // CSP delegation passes the native change event when no explicit value mapping is configured.
    if (key && typeof key === 'object' && key.target) {
        value = key.target.value;
        key = key.target.dataset.key;
    }
    if (!key) return;
    if (!state.chaosProfile) state.chaosProfile = {};
    if (!value || value === '') {
        delete state.chaosProfile[key];
        if (Object.keys(state.chaosProfile).length === 0) {
            state.chaosProfile = null;
        }
    } else {
        state.chaosProfile[key] = value;
    }
    pruneInapplicableMitigations();
    saveState();
    calculateAndRenderProjections();
};

window.clearChaosProfile = function () {
    state.chaosProfile = null;
    const selectors = getChaosProfileSelectors();
    Object.values(selectors).forEach((select) => {
        if (select) select.value = '';
    });
    pruneInapplicableMitigations();
    saveState();
    calculateAndRenderProjections();
};

window.toggleChaosProfile = function () {
    const panel = document.getElementById('chaos-profile-panel');
    const btn = document.querySelector('.chaos-profile-btn');
    if (!panel || !btn || !chaosMode.enabled) return;
    const visible = panel.hidden;
    panel.hidden = !visible;
    btn.setAttribute('aria-expanded', visible.toString());
    if (visible) {
        rehydrateChaosProfile();
    }
};

function syncChaosButtons() {
    document.querySelectorAll('.chaos-btn').forEach((btn) => {
        btn.classList.toggle('active', chaosMode.enabled);
        btn.setAttribute('aria-pressed', chaosMode.enabled ? 'true' : 'false');
    });
    document.querySelectorAll('.chaos-reroll-btn').forEach((btn) => {
        btn.hidden = !chaosMode.enabled;
    });
}

window.toggleChaos = function () {
    // Turning on needs the engine and the saved settings; off needs neither.
    const ready = window.FireChaos && window.loadChaosMode;
    if (!chaosMode.enabled && !ready) return;
    chaosMode.enabled = !chaosMode.enabled;
    if (chaosMode.enabled && !chaosMode.seed)
        chaosMode.seed = window.FireChaos.newSeed();
    saveChaosMode();
    syncChaosButtons();
    renderDashboardProjectionsChart();
    calculateAndRenderProjections();
};

window.rerollChaos = function () {
    if (!window.FireChaos || !window.loadChaosMode) return;
    chaosMode.seed = window.FireChaos.newSeed();
    chaosMode.enabled = true;
    saveChaosMode();
    syncChaosButtons();
    renderDashboardProjectionsChart();
    calculateAndRenderProjections();
};

// Wrap the final implementations, after their assignments, so profile
// visibility stays synchronized when Chaos is toggled or rerolled.
const originalToggleChaos = window.toggleChaos;
window.toggleChaos = function () {
    originalToggleChaos();
    syncChaosProfilePanel();
};

const originalRerollChaos = window.rerollChaos;
window.rerollChaos = function () {
    originalRerollChaos();
    syncChaosProfilePanel();
};

function setPeriodBtnActive(containerId, windowKey) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.querySelectorAll('.period-btn').forEach((btn) => {
        const match =
            btn.textContent.toLowerCase().replace(' ', '') === windowKey ||
            (windowKey === 'all' && btn.textContent === 'All');
        btn.classList.toggle('active', match);
    });
}

window.setDashProjWindow = function (windowKey) {
    dashProjWindow = windowKey;
    setPeriodBtnActive('dash-period-btns', windowKey);
    renderDashboardProjectionsChart();
};

window.setProjWindow = function (windowKey) {
    projWindow = windowKey;
    setPeriodBtnActive('proj-period-btns', windowKey);
    calculateAndRenderProjections();
};

window.toggleProjLine = function (key) {
    projLineToggles[key] = !projLineToggles[key];
    const btn = document.querySelector(`.chart-toggle-btn[data-line="${key}"]`);
    if (btn) btn.classList.toggle('active', projLineToggles[key]);
    calculateAndRenderProjections();
};

window.applyScenario = function (offset) {
    // offset: +2 for bull, -2 for bear, 0 for base. CSP-safe delegation
    // passes data-csp-click-value as a string; "8" + "0" would be an 80%
    // return, so coerce before it reaches the projection math.
    offset = Number(offset) || 0;
    scenarioOffset = offset;
    document.querySelectorAll('.scenario-btn').forEach((b) => {
        b.classList.toggle('active', parseInt(b.dataset.offset) === offset);
    });
    calculateAndRenderProjections();
};

// The SWR <select> only lists a few stock rates and compares option values
// as strings, so a numeric 4 (from state or a preset) never matched the
// "4.0" option and a preset's 3.25 matched nothing — leaving the select
// blank and silently falling back to 4.0. Match numerically and add a
// Custom option when the value isn't already listed.
function setSwrSelectValue(val) {
    const sel = document.getElementById('proj-swr');
    const n = parseFloat(val);
    if (!sel || !Number.isFinite(n)) return;
    let opt = [...sel.options].find((o) => parseFloat(o.value) === n);
    if (!opt) {
        opt = new Option(`${n}% SWR (Custom)`, String(n));
        const next = [...sel.options].find((o) => parseFloat(o.value) > n);
        sel.add(opt, next || null);
    }
    sel.value = opt.value;
}

function applyProjectionSettingsToForm() {
    document.getElementById('proj-savings').value =
        state.projectionSettings.annualSavings;
    document.getElementById('proj-return').value =
        state.projectionSettings.expectedReturn;
    document.getElementById('proj-inflation').value =
        state.projectionSettings.inflationRate;
    setSwrSelectValue(state.projectionSettings.swr);
    document.getElementById('proj-years').value =
        window.FireAggregates.normalizeSpanYears(
            state.projectionSettings.spanYears,
        );
    document.getElementById('proj-current-age').value =
        state.projectionSettings.currentAge || 30;
    document.getElementById('proj-retire-age').value =
        state.projectionSettings.retireAge || 60;
}

function toggleProjSettingsPanel() {
    const form = document.getElementById('form-projections-settings');
    const btn = document.getElementById('proj-settings-toggle');
    if (!form || !btn) return;
    const collapsed = form.classList.toggle('collapsed');
    btn.textContent = collapsed ? 'Customize ▾' : 'Customize ▴';
}

// Quick preset-scenario buttons — set common growth-settings configurations
// in one click. Distinct from MILESTONE_PRESETS (which only affects which
// milestone targets are shown); these actually change the projection inputs.
const PROJ_SETTINGS_PRESETS = {
    conservative: {
        label: 'Conservative',
        milestonePreset: 'conservative',
        values: { expectedReturn: 6.0, inflationRate: 3.0, swr: 3.5 },
    },
    standard: {
        label: 'Standard',
        milestonePreset: 'standard',
        values: { expectedReturn: 8.0, inflationRate: 2.5, swr: 4.0 },
    },
    aggressive: {
        label: 'Aggressive',
        milestonePreset: 'aggressive',
        values: { expectedReturn: 10.0, inflationRate: 2.5, swr: 4.0 },
    },
    earlyRetiree: {
        label: 'Early Retiree',
        milestonePreset: 'coast',
        values: {
            expectedReturn: 8.0,
            inflationRate: 2.5,
            swr: 3.25,
            retireAge: 50,
        },
    },
};

async function applyProjSettingsPreset(key) {
    const preset = PROJ_SETTINGS_PRESETS[key];
    if (!preset) return;
    Object.entries(preset.values).forEach(([field, val]) => {
        const idMap = {
            expectedReturn: 'proj-return',
            inflationRate: 'proj-inflation',
            swr: 'proj-swr',
            retireAge: 'proj-retire-age',
        };
        if (field === 'swr') {
            setSwrSelectValue(val);
            return;
        }
        const el = document.getElementById(idMap[field]);
        if (el) el.value = val;
    });
    // Keep the milestone preset selector in step with the growth preset.
    if (preset.milestonePreset && typeof setActivePreset === 'function')
        setActivePreset(preset.milestonePreset);
    document
        .querySelectorAll('.proj-preset-btn')
        .forEach((b) => b.classList.toggle('active', b.dataset.preset === key));
    state.projectionSettings = readProjectionSettingsFromForm();
    renderProjSettingsSummary();
    try {
        await saveState();
    } catch (err) {
        console.error('Failed to persist projection settings preset:', err);
    }
    refreshAllUI();
}

function renderProjSettingsPresets() {
    const container = document.getElementById('proj-settings-presets');
    if (!container) return;
    container.innerHTML = Object.entries(PROJ_SETTINGS_PRESETS)
        .map(
            ([key, p]) =>
                `<button type="button" class="proj-preset-btn" data-preset="${key}">${p.label}</button>`,
        )
        .join('');
    container.querySelectorAll('.proj-preset-btn').forEach((btn) => {
        btn.addEventListener('click', () =>
            applyProjSettingsPreset(btn.dataset.preset),
        );
    });
}

function initProjectionsManager() {
    const projInputIds = [
        'proj-savings',
        'proj-return',
        'proj-inflation',
        'proj-swr',
        'proj-years',
        'proj-current-age',
        'proj-retire-age',
    ];

    applyProjectionSettingsToForm();
    syncChaosButtons();
    syncChaosProfilePanel();
    renderProjSettingsSummary();
    renderProjSettingsPresets();

    const toggleBtn = document.getElementById('proj-settings-toggle');
    if (toggleBtn) toggleBtn.addEventListener('click', toggleProjSettingsPanel);

    projInputIds.forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', async () => {
            state.projectionSettings = readProjectionSettingsFromForm();
            renderProjSettingsSummary();
            await saveState();
            refreshAllUI();
        });
    });
}

export {
    rehydrateChaosProfile,
    syncChaosProfilePanel,
    syncChaosButtons,
    applyProjectionSettingsToForm,
    applyProjSettingsPreset,
    initProjectionsManager,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    rehydrateChaosProfile,
    syncChaosProfilePanel,
    syncChaosButtons,
    applyProjectionSettingsToForm,
    applyProjSettingsPreset,
    initProjectionsManager,
});
