/* ==========================================================================
   csv-import.js — CSV Import and Parsing (Fidelity, Chase, Capital One)
   Depends on globals: state, saveState, refreshAllUI, schedulePriceRefresh
   ========================================================================== */

function initCSVImport() {
    const dragZone = document.getElementById('csv-drag-zone');
    const fileInput = document.getElementById('csv-file-input');

    dragZone.addEventListener('click', () => {
        if (dragZone.classList.contains('disabled')) return;
        fileInput.click();
    });

    dragZone.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (dragZone.classList.contains('disabled')) return;
        fileInput.click();
    });

    dragZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dragZone.classList.add('dragover');
    });

    dragZone.addEventListener('dragleave', () => {
        dragZone.classList.remove('dragover');
    });

    dragZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dragZone.classList.remove('dragover');
        if (dragZone.classList.contains('disabled')) return;
        if (e.dataTransfer.files.length) {
            processCSVFile(e.dataTransfer.files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (dragZone.classList.contains('disabled')) {
            fileInput.value = '';
            return;
        }
        if (e.target.files.length) {
            processCSVFile(e.target.files[0]);
        }
    });
}

// Manual Fidelity/Chase/CapOne CSV import and Plaid transaction sync both
// feed the same expense pipeline, so leaving both on invites duplicate
// entries. Called whenever Plaid connection/sync-enabled status is checked
// (see checkPlaidConnection/loadPlaidSettingsPanel in side-gig-plaid.js) — Plaid
// "active" means linked AND not manually paused via the Settings toggle.
function setFidelityImportDisabled(disabled) {
    const dragZone = document.getElementById('csv-drag-zone');
    const fileInput = document.getElementById('csv-file-input');
    if (!dragZone) return;
    dragZone.classList.toggle('disabled', disabled);
    dragZone.setAttribute('aria-disabled', disabled ? 'true' : 'false');
    if (fileInput) fileInput.disabled = disabled;
    const label = dragZone.querySelector('.fo-import-label');
    if (!label) return;
    if (disabled) {
        if (!label.dataset.originalText) {
            label.dataset.originalText = label.textContent;
        }
        label.textContent =
            'CSV import disabled while Plaid sync is active (Settings → Plaid Transaction Sync) — prevents duplicate expenses.';
    } else if (label.dataset.originalText) {
        label.textContent = label.dataset.originalText;
    }
}
window.setFidelityImportDisabled = setFidelityImportDisabled;

function processCSVFile(file) {
    const reader = new FileReader();
    reader.onload = async (e) => {
        const text = e.target.result;
        if (await importEbayReportText(text, file.name)) return;
        const rows = parseCSVText(text);
        if (rows.length === 0) {
            showSideGigToast('File appears to be empty.', 'error');
            return;
        }

        let source;
        let records;
        const headerRowStr = rows[0].join(',').toLowerCase();

        if (
            headerRowStr.includes('account number') &&
            headerRowStr.includes('symbol')
        ) {
            source = 'Fidelity Positions';
            records = parseFidelityPositions(rows);
        } else if (
            headerRowStr.includes('transaction date') &&
            headerRowStr.includes('amount') &&
            headerRowStr.includes('memo')
        ) {
            source = 'Chase Statement';
            records = parseChaseStatement(rows);
        } else if (
            headerRowStr.includes('card no.') &&
            headerRowStr.includes('debit') &&
            headerRowStr.includes('credit')
        ) {
            source = 'Capital One Statement';
            records = parseCapitalOneStatement(rows);
        } else {
            source = 'Generic Financial List';
            records = parseFidelityPositions(rows);
        }

        if (records > 0) {
            state.importedFiles.push({
                name: file.name,
                source: source,
                date:
                    new Date().toLocaleDateString() +
                    ' ' +
                    new Date().toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                    }),
                records: records,
            });
            await saveState();
            refreshAllUI();
            // Kick off price refresh for newly imported symbols
            schedulePriceRefresh();
            showSideGigToast(
                `Successfully imported ${records} records from ${source} export.`,
            );
        } else {
            showSideGigToast(
                'Unsupported CSV format or no data records found inside the file.',
                'error',
            );
        }
    };
    reader.readAsText(file);
}

// quoteAtFieldStartOnly keeps a stray quote inside an unquoted field as text.
function parseCSVText(text, { quoteAtFieldStartOnly = false } = {}) {
    let lines = [];
    let row = [''];
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
        let c = text[i];
        let next = text[i + 1];
        const literalQuote =
            quoteAtFieldStartOnly && !inQuotes && row[row.length - 1] !== '';
        if (c === '"' && !literalQuote) {
            if (inQuotes && next === '"') {
                row[row.length - 1] += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (c === ',' && !inQuotes) {
            row.push('');
        } else if ((c === '\r' || c === '\n') && !inQuotes) {
            if (c === '\r' && next === '\n') {
                i++;
            }
            lines.push(row);
            row = [''];
        } else {
            row[row.length - 1] += c;
        }
    }
    if (row.length > 1 || row[0] !== '') {
        lines.push(row);
    }
    return lines;
}

function parseFidelityPositions(rows) {
    const headers = rows[0].map((h) => h.trim());

    const idxAccountName = headers.findIndex(
        (h) => h.toLowerCase() === 'account name',
    );
    const idxSymbol = headers.findIndex((h) => h.toLowerCase() === 'symbol');
    const idxDescription = headers.findIndex(
        (h) => h.toLowerCase() === 'description',
    );
    const idxQuantity = headers.findIndex(
        (h) => h.toLowerCase() === 'quantity',
    );
    const idxLastPrice = headers.findIndex(
        (h) => h.toLowerCase() === 'last price',
    );
    const idxCurrentValue = headers.findIndex(
        (h) => h.toLowerCase() === 'current value',
    );
    const idxCostBasis = headers.findIndex(
        (h) => h.toLowerCase() === 'cost basis total',
    );

    const idxGainLossDollar = headers.findIndex(
        (h) =>
            h.toLowerCase().includes('gain/loss dollar') &&
            !h.toLowerCase().includes('today'),
    );
    const idxGainLossPercent = headers.findIndex(
        (h) =>
            h.toLowerCase().includes('gain/loss percent') &&
            !h.toLowerCase().includes('today'),
    );

    if (idxSymbol === -1 || idxCurrentValue === -1) return 0;

    let importedCount = 0;
    state.importedPositions = [];

    for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (row.length < 2) continue;

        const sym = (row[idxSymbol] || '').trim();
        const rawVal = (row[idxCurrentValue] || '').trim();

        if (!sym || (sym.includes('*') && rawVal === '')) continue;
        if (
            row[0] &&
            (row[0].toLowerCase().includes('the data') ||
                row[0].toLowerCase().includes('brokerage services'))
        ) {
            break;
        }

        const cleanedValue = parseFloat(rawVal.replace(/[^0-9.-]/g, ''));
        const qty = parseFloat(
            (row[idxQuantity] || '0').replace(/[^0-9.-]/g, ''),
        );
        const price = parseFloat(
            (row[idxLastPrice] || '0').replace(/[^0-9.-]/g, ''),
        );
        const basis = parseFloat(
            (row[idxCostBasis] || '0').replace(/[^0-9.-]/g, ''),
        );

        const rawGainDollar = row[idxGainLossDollar] || '';
        const rawGainPercent = row[idxGainLossPercent] || '';
        const gainDollar =
            parseFloat(rawGainDollar.replace(/[^0-9.-]/g, '')) || 0;
        const gainPercent =
            parseFloat(rawGainPercent.replace(/[^0-9.-]/g, '')) || 0;

        if (isNaN(cleanedValue)) continue;

        const cleanBasis = isNaN(basis) ? 0 : basis;
        const finalGainDollar =
            gainDollar || (cleanBasis > 0 ? cleanedValue - cleanBasis : 0);
        const finalGainPercent =
            gainPercent ||
            (cleanBasis > 0
                ? ((cleanedValue - cleanBasis) / cleanBasis) * 100
                : 0);

        state.importedPositions.push({
            account: row[idxAccountName] || 'Brokerage',
            symbol: sym,
            description: row[idxDescription] || '',
            quantity: isNaN(qty) ? 0 : qty,
            lastPrice: isNaN(price) ? 0 : price,
            value: cleanedValue,
            costBasis: cleanBasis,
            pnlDollar: finalGainDollar,
            pnlPercent: finalGainPercent,
        });
        importedCount++;
    }
    return importedCount;
}

export {
    initCSVImport,
    setFidelityImportDisabled,
    parseCSVText,
    parseFidelityPositions,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    initCSVImport,
    setFidelityImportDisabled,
    parseCSVText,
    parseFidelityPositions,
});
