/* ==========================================================================
   side-gig.js — Side Hustle Hub Manager, ledger actions and report imports
   eBay: side-gig-ebay.js; Plaid: side-gig-plaid.js; fee calculators:
   side-gig-calculators.js
   Depends on globals: state, saveState, refreshAllUI, formatCurrency
   ========================================================================== */

function showSideGigToast(message, type = 'success') {
    let toast = document.getElementById('sidegig-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'sidegig-toast';
        toast.className = 'app-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.dataset.type = type;
    toast.classList.add('is-visible');
    clearTimeout(showSideGigToast.timer);
    showSideGigToast.timer = setTimeout(() => {
        toast.classList.remove('is-visible');
    }, 4500);
}

function initSideGigManager() {
    const priceInput = document.getElementById('ebay-price');
    const costInput = document.getElementById('ebay-cost');
    const shippingCharged = document.getElementById('ebay-shipping-charged');
    const shippingActual = document.getElementById('ebay-shipping-actual');
    const catRateInput = document.getElementById('ebay-category-rate');
    const adRateInput = document.getElementById('ebay-ad-rate');

    const inputs = [
        priceInput,
        costInput,
        shippingCharged,
        shippingActual,
        catRateInput,
        adRateInput,
    ];

    inputs.forEach((input) => {
        input.addEventListener('input', calculateEbayProfit);
        input.addEventListener('change', calculateEbayProfit);
    });

    document
        .getElementById('btn-save-ebay-sale')
        .addEventListener('click', async () => {
            if (!validateEbayInputs()) return;
            const gross =
                parseFloat(priceInput.value) +
                parseFloat(shippingCharged.value);
            const fees = calculateEbayFeesTotal();
            const shippingCost = parseFloat(shippingActual.value);
            const costBasis = parseFloat(costInput.value);
            const netProfit = gross - fees - shippingCost - costBasis;

            // Item cost is kept out of `expenses` so tax tagging can apply it
            // as cost basis (see side-gig-tax.js).
            state.sideGigLedger.push({
                id: Date.now().toString(),
                date: localIsoDate(),
                desc: `eBay Sale: $${priceInput.value} Item`,
                category: 'eBay',
                revenue: gross,
                expenses: fees + shippingCost,
                costBasis,
                basisType: 'business',
                net: netProfit,
            });
            await saveState();
            refreshAllUI();
            alert('eBay sale successfully logged to Side Income history!');
        });

    // eBay OAuth Integration
    const ebayOauthBtn = document.getElementById('btn-ebay-oauth');
    if (ebayOauthBtn) {
        ebayOauthBtn.addEventListener('click', () => {
            oauthStartFlow(
                EBAY_CONNECT_PENDING_KEY,
                '/api/sync/ebay/authorize',
            );
        });
    }

    // Finish a browser-only OAuth round-trip, then check status
    consumeEbayOauthFragment();
    checkEbayConnection();

    // Check Plaid connection status on load
    checkPlaidConnection();

    // Initialize Plaid Link
    initPlaidLink();

    const manualForm = document.getElementById('form-sidegig-manual');
    manualForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const desc = document.getElementById('sg-desc').value;
        const cat = document.getElementById('sg-cat').value;
        const revenue = parseFloat(document.getElementById('sg-revenue').value);
        const expense =
            parseFloat(document.getElementById('sg-expense').value) || 0;
        const basisType = document.getElementById('sg-basis').value;
        const costRaw = document.getElementById('sg-cost').value;
        const costBasis = costRaw === '' ? null : parseFloat(costRaw);

        if (desc && !isNaN(revenue)) {
            state.sideGigLedger.push({
                id: Date.now().toString(),
                date: localIsoDate(),
                desc: desc,
                category: cat,
                revenue: revenue,
                expenses: expense,
                ...(basisType ? { basisType } : {}),
                ...(costBasis !== null && !isNaN(costBasis)
                    ? { costBasis }
                    : {}),
                net: revenue - expense - (costBasis || 0),
            });
            await saveState();
            refreshAllUI();
            manualForm.reset();
        }
    });

    initSideGigLedgerActions();
    calculateEbayProfit();
}

// Inline edits from the ledger table: tag how an item was acquired, and its
// cost basis (blank = unknown).
window.updateSideGigTax = async function (id, field, value) {
    const idx = state.sideGigLedger.findIndex((sg) => sg.id === id);
    if (idx < 0) return;
    const entry = state.sideGigLedger[idx];
    if (field === 'basisType') {
        if (value) entry.basisType = value;
        else delete entry.basisType;
    } else if (field === 'costBasis') {
        state.sideGigLedger[idx] = applyCostBasis(entry, value);
    }
    await saveState();
    refreshAllUI();
};

// Delegated so ledger ids never end up inside inline JS handlers.
function initSideGigLedgerActions() {
    document
        .getElementById('btn-sg-bulk-tag')
        ?.addEventListener('click', async () => {
            const basis = document.getElementById('sg-bulk-basis')?.value;
            const { ledger, tagged } = tagUntaggedSales(
                state.sideGigLedger,
                basis,
            );
            if (!tagged) {
                alert('Every sale already has a tax tag.');
                return;
            }
            state.sideGigLedger = ledger;
            await saveState();
            refreshAllUI();
        });
    document
        .getElementById('sg-filter-missing-cost')
        ?.addEventListener('change', () => renderSideGigLedgerTable());

    const table = document.getElementById('table-sidegig-history');
    if (!table) return;
    // Fast cost entry: Enter saves this item's cost and jumps to the next
    // row's cost box (the change handler below does the saving).
    table.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const input = e.target.closest('.sg-cost-input');
        if (!input) return;
        e.preventDefault();
        const inputs = [...table.querySelectorAll('.sg-cost-input')];
        const nextId = inputs[inputs.indexOf(input) + 1]?.dataset.sgId;
        input.blur(); // fires change → save → re-render
        if (nextId) {
            setTimeout(() => {
                const next = [...table.querySelectorAll('.sg-cost-input')].find(
                    (el) => el.dataset.sgId === nextId,
                );
                next?.focus();
                next?.select();
            }, 150);
        }
    });
    table.addEventListener('change', (e) => {
        const el = e.target.closest('[data-sg-field]');
        if (el) updateSideGigTax(el.dataset.sgId, el.dataset.sgField, el.value);
    });
    table.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sg-delete]');
        if (btn) deleteSideGigEntry(btn.dataset.sgDelete);
    });
}

window.deleteSideGigEntry = async function (id) {
    state.sideGigLedger = state.sideGigLedger.filter((sg) => sg.id !== id);
    await saveState();
    refreshAllUI();
};

// Import an eBay Seller Hub listings sales report into the Side Gig Ledger.
// Returns true when the text was an eBay report (even if nothing was new).
async function importEbayReportText(text, fileName) {
    const report = parseEbayListingsReport(parseCSVText(text));
    if (!report) return false;
    if (!report.range) {
        alert(
            'Could not read the report date range ("Report for … to …"), so it was not imported.',
        );
        return true;
    }
    if (report.items.length === 0) {
        alert('That eBay report has no sales rows to import.');
        return true;
    }
    const before = state.sideGigLedger;
    const merged = mergeEbayReport(before, report);
    state.sideGigLedger = merged.ledger;
    try {
        await saveState();
    } catch (err) {
        state.sideGigLedger = before;
        console.error('Failed to save eBay report import:', err);
        alert('Could not save the eBay import.');
        return true;
    }
    refreshAllUI();
    const parts = [`${merged.added} added`];
    if (merged.replaced)
        parts.push(`${merged.replaced} updated from a newer report`);
    if (merged.updated)
        parts.push(`${merged.updated} re-imported with corrected amounts`);
    if (merged.skipped) parts.push(`${merged.skipped} already imported`);
    alert(`eBay report ${fileName || ''}: ${parts.join(', ')}.`);
    return true;
}

// Import a Mercari / Poshmark / FB Marketplace export into the ledger.
// Returns true when the text was one of those reports.
async function importMarketplaceReportText(text, fileName) {
    const report = parseMarketplaceReport(parseCSVText(text));
    if (!report) return false;
    if (!report.entries.length) {
        alert(`That ${report.category} file has no sales rows to import.`);
        return true;
    }
    const before = state.sideGigLedger;
    const merged = mergeMarketplaceEntries(before, report.entries);
    state.sideGigLedger = merged.ledger;
    try {
        await saveState();
    } catch (err) {
        state.sideGigLedger = before;
        console.error('Failed to save %s import:', report.category, err);
        alert(`Could not save the ${report.category} import.`);
        return true;
    }
    refreshAllUI();
    const parts = [`${merged.added} added`];
    if (merged.skipped) parts.push(`${merged.skipped} already imported`);
    if (report.skipped)
        parts.push(`${report.skipped} canceled/returned or blank rows skipped`);
    alert(`${report.category} report ${fileName || ''}: ${parts.join(', ')}.`);
    return true;
}

function initEbayReportUpload() {
    const btn = document.getElementById('btn-ebay-report-upload');
    const input = document.getElementById('ebay-report-input');
    if (!btn || !input) return;
    btn.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        try {
            const text = await file.text();
            const ok =
                (await importEbayReportText(text, file.name)) ||
                (await importMarketplaceReportText(text, file.name));
            if (!ok)
                alert(
                    'That file is not a recognised sales report (eBay listings report, Mercari sales history, Poshmark sales report, or the FB Marketplace template).',
                );
        } catch (err) {
            console.error('Failed to read eBay report:', err);
            alert('Could not read that file.');
        } finally {
            input.value = '';
        }
    });
}

export {
    showSideGigToast,
    initSideGigManager,
    initSideGigLedgerActions,
    importEbayReportText,
    importMarketplaceReportText,
    initEbayReportUpload,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    showSideGigToast,
    initSideGigManager,
    initSideGigLedgerActions,
    importEbayReportText,
    importMarketplaceReportText,
    initEbayReportUpload,
});
