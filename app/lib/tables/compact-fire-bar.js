/* ==========================================================================
   FIRE Dashboard — narrow-width summary bar
   ========================================================================== */

/* global state, escHtml, formatCurrency, getAnnualExpensesTotal, getBannerAllocSegments, getBannerIncome, fireEtaText */

// Narrow-width single bar: the filled portion is FIRE progress, split into
// net-worth allocation segments. Hidden by CSS on wide screens.
function renderCompactFireBar(progressPercent) {
    const fill = document.getElementById('cfb-fill');
    const pct = document.getElementById('cfb-pct');
    if (!fill || !pct) return;
    const { segments } = getBannerAllocSegments();
    const shown = Math.min(progressPercent, 100);
    fill.style.width = `${shown}%`;
    fill.innerHTML = segments
        .map(
            (s) =>
                `<span class="cfb-seg csp-dynamic-bg" data-csp-width="${s.pct.toFixed(2)}" data-csp-color="${escHtml(s.color)}"></span>`,
        )
        .join('');
    fill.querySelectorAll('[data-csp-width]').forEach((node) => {
        node.style.width = `${node.dataset.cspWidth}%`;
    });
    fill.querySelectorAll('[data-csp-color]').forEach((node) => {
        node.style.backgroundColor = node.dataset.cspColor;
    });
    pct.textContent = `${progressPercent.toFixed(1)}%`;
    const bar = document.getElementById('compact-fire-bar');
    if (bar) {
        bar.setAttribute('aria-valuenow', progressPercent.toFixed(1));
        bar.setAttribute(
            'aria-valuetext',
            `${progressPercent.toFixed(1)}% of FIRE target`,
        );
    }
}

function buildCompactBarTooltipHtml() {
    const { segments, total } = getBannerAllocSegments();
    const annualExpenses = getAnnualExpensesTotal();
    const income = getBannerIncome();
    const rows = segments
        .map(
            (s) =>
                `<div class="at-row"><span class="at-dot csp-dynamic-bg" data-csp-color="${escHtml(s.color)}"></span><span class="at-label">${escHtml(s.label)}</span><span class="at-val">${formatCurrency(s.amt)}</span><span class="at-pct">${s.pct.toFixed(1)}%</span></div>`,
        )
        .join('');
    const totalRow = `<div class="at-total"><span class="at-label">Net Worth</span><span class="at-val">${formatCurrency(total)}</span></div>`;
    // FIRE details that used to sit in the removed banner block (#482):
    // the assets the progress % is measured on, the target, and the ETA.
    const status = window.FireAggregates.fireStatus(state);
    const swr = (state.projectionSettings?.swr || 0) / 100;
    const eta = fireEtaText(status, swr);
    const fireRows =
        `<div class="at-row"><span class="at-label">FIRE-eligible assets</span><span class="at-val">${formatCurrency(status.networth)}</span></div>` +
        (status.fireNumber > 0
            ? `<div class="at-row"><span class="at-label">FIRE target</span><span class="at-val">${formatCurrency(status.fireNumber)}</span></div>`
            : '') +
        (eta
            ? `<div class="at-row"><span class="at-label">FIRE ETA</span><span class="at-val">${escHtml(eta)}</span></div>`
            : '');
    const flowRows = `<div class="at-row"><span class="at-label">Income / yr</span><span class="at-val">${formatCurrency(income.total)}</span></div><div class="at-row"><span class="at-label">Interest &amp; yield / yr (est.)</span><span class="at-val">${formatCurrency(income.interest)}</span></div><div class="at-row"><span class="at-label">Side income YTD</span><span class="at-val">${formatCurrency(income.side)}</span></div><div class="at-row"><span class="at-label">Spend / yr</span><span class="at-val">${formatCurrency(annualExpenses)}</span></div>`;
    return rows + totalRow + fireRows + flowRows;
}

function initCompactFireBar() {
    const bar = document.getElementById('compact-fire-bar');
    const tip = document.getElementById('alloc-tooltip');
    if (!bar || !tip) return;
    const show = () => {
        tip.innerHTML = buildCompactBarTooltipHtml();
        tip.style.display = 'block';
        const r = bar.getBoundingClientRect();
        const tw = tip.offsetWidth || 240;
        tip.style.left =
            Math.max(8, Math.min(r.left, window.innerWidth - tw - 8)) + 'px';
        tip.style.top = r.bottom + 8 + 'px';
    };
    const hide = () => {
        tip.style.display = 'none';
    };
    bar.addEventListener('mouseenter', show);
    bar.addEventListener('mouseleave', hide);
    bar.addEventListener('focus', show);
    bar.addEventListener('blur', hide);
    // Mouse users get hover; touch has no hover, so a tap toggles instead.
    let lastPointerType = 'mouse';
    bar.addEventListener('pointerdown', (e) => {
        lastPointerType = e.pointerType;
    });
    bar.addEventListener('click', (e) => {
        e.stopPropagation();
        if (lastPointerType !== 'touch') return;
        if (tip.style.display === 'block') hide();
        else show();
    });
    document.addEventListener('click', hide);
}

// In portrait at hamburger widths the summary bar (and the alerts bell) live
// in the fixed top bar next to the menu button instead of a banner below it.
// Landscape keeps the banner, since a top bar there would eat scarce height.
function initCompactBarPlacement() {
    const bar = document.getElementById('compact-fire-bar');
    const bell = document.querySelector('.notif-bell-wrap');
    const banner = document.querySelector('.header-banner');
    const sidebar = document.querySelector('.sidebar');
    const container = document.querySelector('.app-container');
    if (!bar || !bell || !banner || !sidebar || !container) {
        return;
    }
    const bellHome = bell.parentElement;
    // Re-evaluate on width and orientation changes. The width query alone
    // does not fire for rotations that remain within the narrow breakpoint.
    const mq = window.matchMedia('(max-width: 768px)');
    const place = () => {
        const isPortraitNow = window.innerWidth < window.innerHeight;
        const narrow = window.innerWidth <= 768;
        if (narrow && isPortraitNow) {
            sidebar.append(bar, bell);
            container.classList.add('topbar-summary');
        } else {
            banner.appendChild(bar);
            bellHome.appendChild(bell);
            container.classList.remove('topbar-summary');
        }
    };
    mq.addEventListener('change', place);
    window
        .matchMedia('(orientation: portrait)')
        .addEventListener('change', place);
    place();
}

// Expose initCompactBarPlacement globally so app.js can call it
window.initCompactBarPlacement = initCompactBarPlacement;

// app.js checks these before starting the bar.
window.renderCompactFireBar = renderCompactFireBar;
window.initCompactFireBar = initCompactFireBar;
// dashboard.js has stand-ins of the same names, so app.js checks this instead.
window.compactFireBarReady = true;

export { renderCompactFireBar, initCompactFireBar, initCompactBarPlacement };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    renderCompactFireBar,
    initCompactFireBar,
    initCompactBarPlacement,
});
