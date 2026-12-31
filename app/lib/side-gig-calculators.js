/* ==========================================================================
   side-gig-calculators.js — Platform fee calculators and their validators
   Split from side-gig.js. Classic script: functions are page globals.
   Pure fee rules live in side-gig-fees.mjs.
   Depends on globals: state, saveState, refreshAllUI, formatCurrency,
   showSideGigToast, initEbayReportUpload
   ========================================================================== */

// Shared by every fee calculator: money and rate inputs must be zero or greater
// (and within `max` when given). Empty inputs stay allowed. While anything is
// invalid, an in-page message shows and the panel's Log Sale button is disabled.
function validateCalcInputs(prefix, fields, extraInvalid = []) {
    const invalid = [];
    for (const [id, label, max] of fields) {
        const input = document.getElementById(id);
        const raw = input.value.trim();
        const value = Number(raw);
        // A half-typed number ("1e") reads as '' but is not a blank field.
        const bad =
            input.validity.badInput ||
            (raw !== '' &&
                (!Number.isFinite(value) ||
                    value < 0 ||
                    (max !== undefined && value > max)));
        const range =
            max === undefined ? 'zero or greater' : `between 0 and ${max}`;
        input.setCustomValidity(bad ? `${label} must be ${range}.` : '');
        input.setAttribute('aria-invalid', String(bad));
        if (bad) invalid.push(label);
    }
    invalid.push(...extraInvalid);

    let message = document.getElementById(`${prefix}-validation-message`);
    if (!message) {
        message = document.createElement('p');
        message.id = `${prefix}-validation-message`;
        message.className = 'text-coral mt-2';
        message.setAttribute('role', 'alert');
        message.setAttribute('aria-live', 'polite');
        document
            .querySelector(`#calc-panel-${prefix} .grid-2-col`)
            ?.after(message);
    }
    message.hidden = invalid.length === 0;
    message.textContent = invalid.length
        ? `Correct these values before logging a sale: ${invalid.join(', ')}.`
        : '';
    const saveButton = document.getElementById(`btn-save-${prefix}-sale`);
    if (saveButton) saveButton.disabled = invalid.length > 0;
    return invalid.length === 0;
}

function blankCalcResults(prefix) {
    for (const name of ['gross', 'fees', 'profit', 'roi']) {
        document.getElementById(`${prefix}-res-${name}`).textContent = '—';
    }
}

function validateEbayInputs() {
    const category = document.getElementById('ebay-category-rate');
    const categoryValid = Array.from(category.options).some(
        (option) => option.value === category.value,
    );
    category.setCustomValidity(
        categoryValid ? '' : 'Choose a valid eBay category.',
    );
    category.setAttribute('aria-invalid', String(!categoryValid));
    return validateCalcInputs(
        'ebay',
        [
            ['ebay-price', 'Item price'],
            ['ebay-cost', 'Item cost'],
            ['ebay-shipping-charged', 'Shipping charged'],
            ['ebay-shipping-actual', 'Actual shipping cost'],
            ['ebay-ad-rate', 'Promoted listing rate', 100],
        ],
        categoryValid ? [] : ['eBay category'],
    );
}

function calculateEbayFeesTotal() {
    const price = parseFloat(document.getElementById('ebay-price').value) || 0;
    const shippingCharged =
        parseFloat(document.getElementById('ebay-shipping-charged').value) || 0;
    // The select's value is a fee-rule id (EBAY_FEE_RULES), not a percentage.
    const ruleId = document.getElementById('ebay-category-rate').value;
    const adRate =
        parseFloat(document.getElementById('ebay-ad-rate').value) || 0;

    return globalThis.FireFinancePlatforms.calculateEbayFeesByRule(
        ruleId,
        price,
        shippingCharged,
        adRate,
    );
}

function calculateEbayProfit() {
    if (!validateEbayInputs()) {
        blankCalcResults('ebay');
        return;
    }
    const price = parseFloat(document.getElementById('ebay-price').value) || 0;
    const cost = parseFloat(document.getElementById('ebay-cost').value) || 0;
    const shippingCharged =
        parseFloat(document.getElementById('ebay-shipping-charged').value) || 0;
    const shippingActual =
        parseFloat(document.getElementById('ebay-shipping-actual').value) || 0;

    const gross = price + shippingCharged;
    const fees = calculateEbayFeesTotal();
    const netProfit = gross - fees - shippingActual - cost;
    const roi = cost > 0 ? (netProfit / cost) * 100 : 0;

    document.getElementById('ebay-res-gross').textContent =
        formatCurrency(gross);
    document.getElementById('ebay-res-fees').textContent = formatCurrency(fees);
    document.getElementById('ebay-res-profit').textContent =
        formatCurrency(netProfit);
    document.getElementById('ebay-res-roi').textContent = `${roi.toFixed(1)}%`;

    const profitBox = document.getElementById('ebay-res-profit');
    if (netProfit < 0) {
        profitBox.className = 'result-value text-coral';
    } else {
        profitBox.className = 'result-value text-emerald';
    }
}

function initPlatformCalculators() {
    initEbayReportUpload();
    // Tab switching
    document.querySelectorAll('.platform-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            document
                .querySelectorAll('.platform-tab-btn')
                .forEach((b) => b.classList.remove('active'));
            document
                .querySelectorAll('.platform-calc-panel')
                .forEach((p) => (p.style.display = 'none'));
            btn.classList.add('active');
            const panel = document.getElementById(
                `calc-panel-${btn.dataset.platform}`,
            );
            // 'block', not '': the non-eBay panels start hidden by a CSS
            // class (csp-i-001), which an empty inline style can't override.
            if (panel) panel.style.display = 'block';
        });
    });

    // Etsy live calculation
    [
        'etsy-price',
        'etsy-shipping-charged',
        'etsy-shipping-actual',
        'etsy-cost',
        'etsy-ads-rate',
    ].forEach((id) => {
        document
            .getElementById(id)
            ?.addEventListener('input', calculateEtsyProfit);
    });

    // FB live calculation
    ['fb-price', 'fb-shipping-actual', 'fb-cost', 'fb-is-shipped'].forEach(
        (id) => {
            document
                .getElementById(id)
                ?.addEventListener('input', calculateFBProfit);
            document
                .getElementById(id)
                ?.addEventListener('change', calculateFBProfit);
        },
    );

    // Log buttons
    document
        .getElementById('btn-save-etsy-sale')
        ?.addEventListener('click', async () => {
            if (!validateEtsyInputs()) return;
            const price =
                parseFloat(document.getElementById('etsy-price').value) || 0;
            const shipping =
                parseFloat(
                    document.getElementById('etsy-shipping-charged').value,
                ) || 0;
            const shippingActual =
                parseFloat(
                    document.getElementById('etsy-shipping-actual').value,
                ) || 0;
            const cost =
                parseFloat(document.getElementById('etsy-cost').value) || 0;
            const adsRate =
                parseFloat(document.getElementById('etsy-ads-rate').value) || 0;
            const fees = calculateEtsyFeesTotal(price, shipping, adsRate);
            const net = price + shipping - fees - shippingActual - cost;
            state.sideGigLedger.push({
                id: Date.now().toString(),
                desc: `Etsy Sale: $${price} Item`,
                category: 'Etsy',
                revenue: price + shipping,
                expenses: fees + shippingActual + cost,
                net,
            });
            await saveState();
            refreshAllUI();
            alert('Etsy sale logged to Side Income history!');
        });

    document
        .getElementById('btn-save-fb-sale')
        ?.addEventListener('click', async () => {
            if (!validateFBInputs()) return;
            const price =
                parseFloat(document.getElementById('fb-price').value) || 0;
            const shippingActual =
                parseFloat(
                    document.getElementById('fb-shipping-actual').value,
                ) || 0;
            const cost =
                parseFloat(document.getElementById('fb-cost').value) || 0;
            const isShipped = document.getElementById('fb-is-shipped')?.checked;
            const fees = calculateFBFeesTotal(price, isShipped);
            const net = price - fees - shippingActual - cost;
            state.sideGigLedger.push({
                id: Date.now().toString(),
                desc: `FB Marketplace Sale: $${price} Item`,
                category: 'FB Marketplace',
                revenue: price,
                expenses: fees + shippingActual + cost,
                net,
            });
            await saveState();
            refreshAllUI();
            alert('FB Marketplace sale logged to Side Income history!');
        });

    // Mercari / Poshmark live calculation
    [
        'mercari-price',
        'mercari-cost',
        'mercari-shipping-buyer',
        'mercari-shipping-actual',
        'mercari-processing',
    ].forEach((id) => {
        const el = document.getElementById(id);
        el?.addEventListener('input', calculateMercariProfit);
        el?.addEventListener('change', calculateMercariProfit);
    });
    ['poshmark-price', 'poshmark-cost', 'poshmark-shipping-discount'].forEach(
        (id) => {
            document
                .getElementById(id)
                ?.addEventListener('input', calculatePoshmarkProfit);
        },
    );
    document
        .getElementById('btn-save-mercari-sale')
        ?.addEventListener('click', () => {
            if (!validateMercariInputs()) return;
            logCalculatorSale('Mercari', readMercariInputs());
        });
    document
        .getElementById('btn-save-poshmark-sale')
        ?.addEventListener('click', () => {
            if (!validatePoshmarkInputs()) return;
            logCalculatorSale('Poshmark', readPoshmarkInputs());
        });

    calculateEtsyProfit();
    calculateFBProfit();
    calculateMercariProfit();
    calculatePoshmarkProfit();
}

const calcNum = (id) => parseFloat(document.getElementById(id)?.value) || 0;

// Calculator rows keep the item cost in costBasis (not expenses), so the
// tax summary and the "missing cost" totals treat them like synced sales.
async function logCalculatorSale(platform, r) {
    const sale = {
        id: Date.now().toString(),
        date: localIsoDate(),
        desc: `${platform} Sale: $${r.price} Item`,
        category: platform,
        revenue: Math.round(r.gross * 100) / 100,
        expenses: Math.round((r.fees + r.shipping) * 100) / 100,
        costBasis: r.cost,
        net: Math.round(r.net * 100) / 100,
    };
    state.sideGigLedger = [...state.sideGigLedger, sale];
    try {
        await saveState();
    } catch (err) {
        // Remove only this sale: another one may have been logged while
        // this save was in flight.
        state.sideGigLedger = state.sideGigLedger.filter((e) => e !== sale);
        console.error('Failed to save %s sale:', platform, err);
        showSideGigToast(`Could not save the ${platform} sale.`, 'error');
        return;
    }
    refreshAllUI();
    showSideGigToast(`${platform} sale logged to the Side Gig Ledger.`);
}

function readMercariInputs() {
    const price = calcNum('mercari-price');
    const buyerShipping = calcNum('mercari-shipping-buyer');
    const shipping = calcNum('mercari-shipping-actual');
    const cost = calcNum('mercari-cost');
    const processing = Boolean(
        document.getElementById('mercari-processing')?.checked,
    );
    const gross = price + buyerShipping;
    const fees = window.calculateMercariFeesTotal(
        price,
        buyerShipping,
        processing,
    );
    return {
        price,
        gross,
        fees,
        shipping,
        cost,
        net: gross - fees - shipping - cost,
    };
}

function readPoshmarkInputs() {
    const price = calcNum('poshmark-price');
    const shipping = calcNum('poshmark-shipping-discount');
    const cost = calcNum('poshmark-cost');
    const fees = window.calculatePoshmarkFeesTotal(price);
    return {
        price,
        gross: price,
        fees,
        shipping,
        cost,
        net: price - fees - shipping - cost,
    };
}

function renderCalcResults(prefix, r) {
    const roi = r.cost > 0 ? (r.net / r.cost) * 100 : 0;
    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    set(`${prefix}-res-gross`, formatCurrency(r.gross));
    set(`${prefix}-res-fees`, formatCurrency(r.fees));
    set(`${prefix}-res-profit`, formatCurrency(r.net));
    set(`${prefix}-res-roi`, `${roi.toFixed(1)}%`);
    const profitEl = document.getElementById(`${prefix}-res-profit`);
    if (profitEl)
        profitEl.className = `result-value ${r.net < 0 ? 'text-coral' : 'text-emerald'}`;
}

function validateMercariInputs() {
    return validateCalcInputs('mercari', [
        ['mercari-price', 'Item price'],
        ['mercari-cost', 'Item cost'],
        ['mercari-shipping-buyer', 'Shipping paid by buyer'],
        ['mercari-shipping-actual', 'Shipping you pay'],
    ]);
}

function calculateMercariProfit() {
    if (!validateMercariInputs()) {
        blankCalcResults('mercari');
        return;
    }
    renderCalcResults('mercari', readMercariInputs());
}

function validatePoshmarkInputs() {
    return validateCalcInputs('poshmark', [
        ['poshmark-price', 'Sale price'],
        ['poshmark-cost', 'Item cost'],
        ['poshmark-shipping-discount', 'Seller shipping discount'],
    ]);
}

function calculatePoshmarkProfit() {
    if (!validatePoshmarkInputs()) {
        blankCalcResults('poshmark');
        return;
    }
    renderCalcResults('poshmark', readPoshmarkInputs());
}

function validateEtsyInputs() {
    return validateCalcInputs('etsy', [
        ['etsy-price', 'Item price'],
        ['etsy-cost', 'Item cost'],
        ['etsy-shipping-charged', 'Shipping charged'],
        ['etsy-shipping-actual', 'Actual shipping cost'],
        ['etsy-ads-rate', 'Etsy Ads rate', 25],
    ]);
}

function calculateEtsyProfit() {
    if (!validateEtsyInputs()) {
        blankCalcResults('etsy');
        return;
    }
    const price = parseFloat(document.getElementById('etsy-price')?.value) || 0;
    const shipping =
        parseFloat(document.getElementById('etsy-shipping-charged')?.value) ||
        0;
    const shippingActual =
        parseFloat(document.getElementById('etsy-shipping-actual')?.value) || 0;
    const cost = parseFloat(document.getElementById('etsy-cost')?.value) || 0;
    const adsRate =
        parseFloat(document.getElementById('etsy-ads-rate')?.value) || 0;

    const gross = price + shipping;
    const fees = window.calculateEtsyFeesTotal(price, shipping, adsRate);
    const net = gross - fees - shippingActual - cost;
    const roi = cost > 0 ? (net / cost) * 100 : 0;

    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    set('etsy-res-gross', formatCurrency(gross));
    set('etsy-res-fees', formatCurrency(fees));
    set('etsy-res-profit', formatCurrency(net));
    set('etsy-res-roi', `${roi.toFixed(1)}%`);
    const profitEl = document.getElementById('etsy-res-profit');
    if (profitEl)
        profitEl.className = `result-value ${net < 0 ? 'text-coral' : 'text-emerald'}`;
}

function validateFBInputs() {
    return validateCalcInputs('fb', [
        ['fb-price', 'Listing price'],
        ['fb-cost', 'Item cost'],
        ['fb-shipping-actual', 'Actual shipping cost'],
    ]);
}

function calculateFBProfit() {
    if (!validateFBInputs()) {
        blankCalcResults('fb');
        return;
    }
    const price = parseFloat(document.getElementById('fb-price')?.value) || 0;
    const shippingActual =
        parseFloat(document.getElementById('fb-shipping-actual')?.value) || 0;
    const cost = parseFloat(document.getElementById('fb-cost')?.value) || 0;
    const isShipped =
        document.getElementById('fb-is-shipped')?.checked || false;

    const fees = window.calculateFBFeesTotal(price, isShipped);
    const net = price - fees - shippingActual - cost;
    const roi = cost > 0 ? (net / cost) * 100 : 0;

    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    set('fb-res-gross', formatCurrency(price));
    set('fb-res-fees', formatCurrency(fees));
    set('fb-res-profit', formatCurrency(net));
    set('fb-res-roi', `${roi.toFixed(1)}%`);
    const profitEl = document.getElementById('fb-res-profit');
    if (profitEl)
        profitEl.className = `result-value ${net < 0 ? 'text-coral' : 'text-emerald'}`;

    const feeNote = document.getElementById('fb-fee-note');
    if (feeNote)
        feeNote.textContent = isShipped
            ? 'FB checkout fee: 5% (min $0.40)'
            : 'Local pickup — no selling fee';
}

export {
    validateCalcInputs,
    blankCalcResults,
    validateEbayInputs,
    calculateEbayFeesTotal,
    calculateEbayProfit,
    initPlatformCalculators,
    logCalculatorSale,
    readMercariInputs,
    readPoshmarkInputs,
    renderCalcResults,
    validateMercariInputs,
    calculateMercariProfit,
    validatePoshmarkInputs,
    calculatePoshmarkProfit,
    validateEtsyInputs,
    calculateEtsyProfit,
    validateFBInputs,
    calculateFBProfit,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    validateCalcInputs,
    blankCalcResults,
    validateEbayInputs,
    calculateEbayFeesTotal,
    calculateEbayProfit,
    initPlatformCalculators,
    logCalculatorSale,
    readMercariInputs,
    readPoshmarkInputs,
    renderCalcResults,
    validateMercariInputs,
    calculateMercariProfit,
    validatePoshmarkInputs,
    calculatePoshmarkProfit,
    validateEtsyInputs,
    calculateEtsyProfit,
    validateFBInputs,
    calculateFBProfit,
});
