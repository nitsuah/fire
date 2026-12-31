/* ==========================================================================
   tables/dashboard.js — Dashboard banner, quick stats, cash flow, and
                         diversification suggestion renderers. The tip
                         catalogue is in tables/diversification-tips.js
   ========================================================================== */

function getBannerAllocSegments() {
    // Same buckets and colours as the Asset Allocation doughnut.
    const parts = getAllocationBuckets();
    const total = parts.reduce((sum, p) => sum + p.amt, 0);
    // Percentages are relative to the positive amounts actually drawn, so a
    // negative component can't push the visible segments past 100%.
    const shown = parts.filter((p) => p.amt > 0);
    const shownTotal = shown.reduce((sum, p) => sum + p.amt, 0);
    const segments = shown.map((p) => ({
        ...p,
        pct: (p.amt / shownTotal) * 100,
    }));
    return { segments, total };
}

// Where FIRE target stands: safe-withdrawal cover once reached, else
// years left. '' no target set. Used by compact bar's panel.
function fireEtaText(status, swr) {
    const { networth, annualExpenses, fireNumber, yearsToFire } = status;
    if (fireNumber <= 0) return '';
    if (networth >= fireNumber) {
        const income = networth * swr;
        const cover = annualExpenses > 0 ? income / annualExpenses : 0;
        return `Safe withdrawal ${formatCurrency(income)}/yr · ${cover.toFixed(1)}× spend`;
    }
    return yearsToFire === null
        ? 'Not on track at current savings/returns'
        : `~${yearsToFire} yr${yearsToFire === 1 ? '' : 's'} to FIRE`;
}

// gross = salary; interest = estimated yearly HYSA + CD interest + crypto
// staking yield; total is what the Annual Income banner shows. Side hustle
// stays a separate YTD sub-line since it's actuals-to-date, not an annual
// rate. None of these count toward net worth — they're income, not assets.
function getBannerIncome() {
    const gross =
        parseFloat(document.getElementById('tax-gross-income')?.value) || 0;
    const interest = getEstimatedAnnualInterest().total;
    return {
        gross,
        interest,
        total: gross + interest,
        side: getSideGigYTDNet(),
    };
}

// Sets the summary banner's Spend Rate / FIRE Progress text, plus the
// narrow-width single-bar variant of the same data.
function renderHeaderBannerMetrics() {
    const status = window.FireAggregates.fireStatus(state);
    const { annualExpenses, fireNumber, progressPercent } = status;
    const swr = state.projectionSettings.swr / 100;

    const spendEl = document.getElementById('banner-spend');
    if (spendEl) spendEl.textContent = formatCurrency(annualExpenses);

    const income = getBannerIncome();
    const grossIncomeEl = document.getElementById('banner-gross-income');
    if (grossIncomeEl) {
        grossIncomeEl.textContent = formatCurrency(income.total);
        grossIncomeEl.title = `Salary ${formatCurrency(income.gross)} + est. interest ${formatCurrency(income.interest)}/yr`;
    }
    const interestEl = document.getElementById('banner-interest-income');
    if (interestEl) {
        interestEl.textContent =
            income.interest > 0
                ? `incl. ${formatCurrency(income.interest)}/yr interest & yield`
                : '';
        interestEl.hidden = !(income.interest > 0);
    }
    const sideIncomeEl = document.getElementById('banner-side-income');
    if (sideIncomeEl)
        sideIncomeEl.textContent =
            income.side > 0
                ? `+ ${formatCurrency(income.side)} side hustle`
                : 'No side income';

    if (typeof renderCompactFireBar === 'function')
        renderCompactFireBar(progressPercent);
    renderDashboardSummary();
}

// Current net worth on the dashboard, and markers on the figures that are
// still the shipped examples (#679, #684).
function renderDashboardSummary() {
    const netWorthEl = document.getElementById('dash-net-worth');
    if (netWorthEl)
        netWorthEl.textContent = formatCurrency(getAggregateNetWorth());

    const groups = window.FireExampleFigures?.exampleFigures(state) ?? [];
    const show = (id, visible) => {
        const el = document.getElementById(id);
        if (el) el.hidden = !visible;
    };
    const income = groups.includes('income');
    const spending = groups.includes('spending');
    show('banner-income-example', income);
    show('banner-spend-example', spending);
    show('cf-net-example', income || spending);
    show('example-note', groups.length > 0);
    const text = document.getElementById('example-note-text');
    if (text)
        text.textContent = `Charts and totals still use example figures for ${new Intl.ListFormat('en-US').format(groups)}.`;
}

// A cached pre-split app.js calls these without checking. Stand-ins keep it
// starting when compact-fire-bar.js is absent; that file replaces them.
window.initCompactFireBar ??= () => {};
window.initCompactBarPlacement ??= () => {};

// Retirement Growth Path expander: full-width (wide screens) and taller.
function initGrowthSizeControls() {
    const card = document.getElementById('dash-card-growth');
    const btn = document.getElementById('growth-expand-btn');
    if (!card || !btn) return;
    const apply = (expanded) => {
        card.classList.toggle('growth-size-wide', expanded);
        btn.classList.toggle('active', expanded);
        btn.setAttribute('aria-pressed', expanded ? 'true' : 'false');
        // The layout board gives a wide card its own full-width row.
        window.LayoutManager?.refresh();
        try {
            localStorage.setItem('fire_growth_expanded', expanded ? '1' : '0');
        } catch {
            /* storage unavailable — just won't persist */
        }
    };
    let saved = false;
    try {
        saved = localStorage.getItem('fire_growth_expanded') === '1';
    } catch {
        /* ignore */
    }
    apply(saved);
    btn.addEventListener('click', () =>
        apply(!card.classList.contains('growth-size-wide')),
    );
}

// escHtml comes from lib/html-utils.mjs (loaded first in index.html).

// All annual income for savings-rate purposes: salary + estimated
// interest/yield (banner Annual Income) + side-hustle net annualized from
// YTD, the same way the cash-flow card averages it.
function getAnnualIncomeForSavingsRate() {
    const monthsElapsed = Math.max(new Date().getMonth() + 1, 1);
    return getBannerIncome().total + (getSideGigYTDNet() / monthsElapsed) * 12;
}

function renderDiversificationSuggestions(
    totalPortfolioValue = state.importedPositions.reduce(
        (sum, pos) => sum + (pos.value || 0),
        0,
    ),
) {
    const block = document.getElementById('divs-suggestion-block');
    if (!block) return;
    const nw = getAggregateNetWorth();
    if (!nw || nw === 0) {
        block.innerHTML = '';
        return;
    }
    const cashPct = (getAggregateCash() / nw) * 100;
    const eqPct =
        ((window.FireAggregates.getAllocationAmounts(state).equities -
            window.FireAggregates.getAggregateBonds(state.importedPositions)) /
            nw) *
        100;
    const cdsPct = (getAggregateCDs() / nw) * 100;
    const rePct = (getAggregateRealEstate() / nw) * 100;

    const annualExpenses = getAnnualExpensesTotal();
    const monthlyExpenses = annualExpenses / 12;
    const cryptoValue = (state.customAccounts || [])
        .filter((a) => a.type === 'Crypto')
        .reduce((sum, a) => sum + (a.value || 0), 0);
    const metalsValue = (state.customAccounts || [])
        .filter((a) => a.type === 'Metal')
        .reduce((sum, a) => sum + (a.value || 0), 0);
    const now = Date.now();
    const cdsSoon = (state.cds || []).filter((cd) => {
        const days = (new Date(cd.maturity).getTime() - now) / 86400000;
        return days >= 0 && days <= 60;
    });
    const ctx = {
        nw,
        positions: state.importedPositions,
        totalPortfolioValue,
        cashPct,
        eqPct,
        cdsPct,
        rePct,
        annualExpenses,
        monthlyExpenses,
        cashMonths:
            monthlyExpenses > 0 ? getAggregateCash() / monthlyExpenses : 0,
        grossIncome: getAnnualIncomeForSavingsRate(),
        fireReached:
            (state.projectionSettings?.swr || 0) > 0 &&
            nw >= annualExpenses / (state.projectionSettings.swr / 100),
        cdsSoon,
        cds: state.cds || [],
        swr: state.projectionSettings?.swr || 0,
        cryptoPct: (cryptoValue / nw) * 100,
        metalsPct: (metalsValue / nw) * 100,
    };
    const dismissed = getDismissedTips();
    // Absent only when diversification-tips.js could not be loaded.
    if (typeof DIVERSIFICATION_TIPS === 'undefined') return;
    const activeTips = DIVERSIFICATION_TIPS.filter((tip) => {
        if (dismissed.includes(tip.id)) return false;
        return tip.check(ctx);
    });

    if (activeTips.length === 0 && dismissed.length === 0) {
        block.innerHTML = `<div class="divs-empty">
            <svg viewBox="0 0 24 24" class="csp-icon-32-muted"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
            <div class="csp-font-500">All balanced! 🎉</div>
            <div class="csp-text-12 csp-muted csp-mt-4">Your portfolio diversification looks good.</div>
        </div>`;
        return;
    }

    let html = '<div class="divs-bar">';
    html += '<div class="divs-bar-title">💡 Portfolio Insights</div>';
    if (dismissed.length > 0) {
        html += `<button class="divs-clear-dismissed" data-csp-click-action="clearAllDismissedTips">Restore dismissed (${dismissed.length})</button>`;
    }
    html += '</div>';

    html += '<div class="divs-tiles">';
    activeTips.forEach((tip) => {
        const msg = tip.message(ctx);
        const severity =
            typeof tip.severity === 'function'
                ? tip.severity(ctx)
                : tip.severity;
        const severityClass = severity === 'warning' ? 'divs-tile-warning' : '';
        html += `
            <div class="divs-tile ${severityClass}" data-tip-id="${tip.id}">
                <div class="divs-tile-header">
                    <span class="divs-tile-icon">${tip.icon}</span>
                    <span class="divs-tile-title">${tip.title}</span>
                    <button class="divs-tile-dismiss" data-csp-click-action="dismissTip" data-csp-click-value="${escHtml(tip.id)}" aria-label="Dismiss">
                        <svg class="csp-icon-16" viewBox="0 0 24 24"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                    </button>
                </div>
                <div class="divs-tile-message">${msg}</div>
                <div class="divs-tile-links">
                    ${tip.links.map((link) => `<a href="${link.url}" target="_blank" rel="noopener" class="divs-tile-link">${link.label} ↗</a>`).join('')}
                </div>
            </div>
        `;
    });
    html += '</div>';

    block.innerHTML = html;
    block.querySelectorAll('[data-csp-width]').forEach((el) => {
        el.style.width = `${el.dataset.cspWidth}%`;
    });
    block.querySelectorAll('[data-csp-color]').forEach((el) => {
        el.style.backgroundColor = el.dataset.cspColor;
    });
}

// Income Sources / Monthly Expenses collapse toggle (mobile only — see
// .cf-toggle-btn / .cf-collapsed in components.css). Delegated so it keeps
// working regardless of how many times the surrounding cards re-render;
// the toggled elements themselves are never rebuilt by renderMonthlyCashFlow
// (which only mutates existing spans' textContent), so the expanded/
// collapsed state naturally survives data refreshes without extra
// bookkeeping.
function initCashFlowToggles() {
    // Collapsed-to-total only makes sense on phones; on wider screens the
    // cards start expanded so the line items are visible without a click.
    const startExpanded = !window.matchMedia('(max-width: 768px)').matches;
    document
        .querySelectorAll('.cf-toggle-btn[data-cf-toggle]')
        .forEach((btn) => {
            if (startExpanded) {
                document
                    .getElementById(btn.dataset.cfToggle)
                    ?.classList.remove('cf-collapsed');
                btn.setAttribute('aria-expanded', 'true');
            }
            btn.addEventListener('click', () => {
                const list = document.getElementById(btn.dataset.cfToggle);
                if (!list) return;
                const collapsed = list.classList.toggle('cf-collapsed');
                btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            });
        });
}

function renderMonthlyCashFlow() {
    const grossIncome =
        parseFloat(document.getElementById('tax-gross-income')?.value) || 0;
    const monthlyGross = grossIncome / 12;
    const sideGigMonthly =
        getSideGigYTDNet() / Math.max(new Date().getMonth() + 1, 1);
    const interest = getEstimatedAnnualInterest();
    const cdMonthly = interest.cds / 12;
    const savingsMonthly = interest.savings / 12;
    // Crypto staking/lending income — same pattern as CD interest, but only
    // counted when the account actually has a staking rate set (apy > 0).
    // Accounts with no rate provided contribute $0, exactly as if staking
    // weren't a modeled income source for them.
    const stakingMonthly = interest.staking / 12;

    const totalIncome =
        monthlyGross +
        sideGigMonthly +
        savingsMonthly +
        cdMonthly +
        stakingMonthly;

    const exp = state.expenses;
    const housing = exp.housing || 0;
    const utilities = exp.utilities || 0;
    const food = exp.food || 0;
    const transport = exp.transport || 0;
    const healthcare = exp.healthcare || 0;
    const discretionary = exp.discretionary || 0;
    const ins = state.insurances || {};
    const carIns = insuranceToMonthly(ins.car || {});
    const homeIns = insuranceToMonthly(ins.home || {});
    const totalExpenses =
        housing +
        utilities +
        food +
        transport +
        healthcare +
        discretionary +
        carIns +
        homeIns;

    const net = totalIncome - totalExpenses;
    const savingsRate =
        totalIncome > 0 ? Math.max(0, (net / totalIncome) * 100) : 0;

    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    set('cf-salary', formatCurrency(monthlyGross));
    set('cf-sidegig', formatCurrency(sideGigMonthly));
    set('cf-savings-interest', formatCurrency(savingsMonthly));
    set('cf-cd-interest', formatCurrency(cdMonthly));
    set('cf-crypto-staking', formatCurrency(stakingMonthly));
    set('cf-total-income', formatCurrency(totalIncome));
    set('cf-housing', formatCurrency(housing));
    set('cf-utilities', formatCurrency(utilities));
    set('cf-food', formatCurrency(food));
    set('cf-transport', formatCurrency(transport));
    set('cf-healthcare', formatCurrency(healthcare));
    set('cf-discretionary', formatCurrency(discretionary));
    set('cf-car-insurance', formatCurrency(carIns));
    set('cf-home-insurance', formatCurrency(homeIns));
    set('cf-total-expenses', formatCurrency(totalExpenses));

    const netEl = document.getElementById('cf-net-value');
    if (netEl) {
        netEl.textContent = (net >= 0 ? '+' : '') + formatCurrency(net);
        netEl.className = `cf-net-value ${net >= 0 ? 'text-emerald' : 'text-coral'}`;
    }
    const labelEl = document.getElementById('cf-net-label');
    if (labelEl) {
        if (totalIncome === 0) {
            labelEl.textContent =
                'Set your gross income in Expenses & Taxes to populate this section.';
        } else if (net >= 0) {
            labelEl.textContent = `You have ${formatCurrency(net)}/mo surplus to invest or save.`;
        } else {
            labelEl.textContent = `You are spending ${formatCurrency(Math.abs(net))}/mo more than you earn.`;
        }
    }

    set('cf-savings-rate', `${savingsRate.toFixed(1)}%`);
    set('cf-annual-surplus', (net >= 0 ? '+' : '') + formatCurrency(net * 12));

    const incomePct =
        totalIncome > 0 && totalExpenses > 0
            ? Math.min(100, (totalIncome / (totalIncome + totalExpenses)) * 100)
            : 50;
    const barIncome = document.getElementById('cf-bar-income');
    const barExpense = document.getElementById('cf-bar-expense');
    if (barIncome) barIncome.style.width = `${incomePct}%`;
    if (barExpense) barExpense.style.width = `${100 - incomePct}%`;
}

export {
    getBannerAllocSegments,
    fireEtaText,
    getBannerIncome,
    renderHeaderBannerMetrics,
    initGrowthSizeControls,
    getAnnualIncomeForSavingsRate,
    renderDiversificationSuggestions,
    initCashFlowToggles,
    renderMonthlyCashFlow,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    getBannerAllocSegments,
    fireEtaText,
    getBannerIncome,
    renderHeaderBannerMetrics,
    initGrowthSizeControls,
    getAnnualIncomeForSavingsRate,
    renderDiversificationSuggestions,
    initCashFlowToggles,
    renderMonthlyCashFlow,
});
