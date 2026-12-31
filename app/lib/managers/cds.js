/* ==========================================================================
   managers/cds.js — Certificate of Deposit CRUD manager
   ========================================================================== */

function initCDManager() {
    const form = document.getElementById('form-cd-entry');

    const _today = new Date();
    document.getElementById('cd-start').value =
        `${_today.getFullYear()}-${String(_today.getMonth() + 1).padStart(2, '0')}-${String(_today.getDate()).padStart(2, '0')}`;

    const maturityInput = document.getElementById('cd-maturity');
    const errorEl = document.getElementById('cd-form-error');
    const showError = (message, invalidDate = false) => {
        errorEl.textContent = message;
        errorEl.hidden = !message;
        maturityInput.setAttribute('aria-invalid', String(invalidDate));
    };
    form.addEventListener('input', () => showError(''));

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const bank = document.getElementById('cd-bank').value;
        const principal = parseFloat(
            document.getElementById('cd-principal').value,
        );
        const rate = parseFloat(document.getElementById('cd-rate').value);
        const startDate = document.getElementById('cd-start').value;
        const maturity = maturityInput.value;

        if (startDate && maturity && startDate > maturity) {
            showError('Maturity must be on or after the start date.', true);
            maturityInput.focus();
            return;
        }
        showError('');

        if (
            bank &&
            !isNaN(principal) &&
            principal > 0 &&
            !isNaN(rate) &&
            startDate &&
            maturity
        ) {
            const entry = {
                id: Date.now().toString(),
                bank: bank,
                principal: principal,
                rate: rate,
                startDate: startDate,
                maturity: maturity,
            };
            state.cds.push(entry);
            try {
                await saveState();
            } catch (err) {
                state.cds = state.cds.filter((cd) => cd.id !== entry.id);
                console.error('Failed to save CD:', err);
                showError('Could not save this CD. Please try again.');
                return;
            }
            refreshAllUI();
            form.reset();
            const _d = new Date();
            document.getElementById('cd-start').value =
                `${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, '0')}-${String(_d.getDate()).padStart(2, '0')}`;
        }
    });
}

window.deleteCD = async function (id) {
    const prev = state.cds.slice();
    state.cds = state.cds.filter((cd) => cd.id !== id);
    try {
        await saveState();
    } catch (err) {
        state.cds = prev;
        console.error('Failed to delete CD:', err);
        return;
    }
    refreshAllUI();
};

window.startEditCD = function (id) {
    editingCDs.push(id);
    renderUnifiedHoldingsTable();
};

window.cancelEditCD = function (id) {
    editingCDs = editingCDs.filter((x) => x !== id);
    renderUnifiedHoldingsTable();
};

window.saveEditCD = async function (id) {
    const bankInput = document.getElementById(`edit-cd-bank-${id}`);
    const principalInput = document.getElementById(`edit-cd-principal-${id}`);
    const rateInput = document.getElementById(`edit-cd-rate-${id}`);
    const startInput = document.getElementById(`edit-cd-start-${id}`);
    const matInput = document.getElementById(`edit-cd-maturity-${id}`);

    const bank = bankInput.value;
    const principal = parseFloat(principalInput.value);
    if (!Number.isFinite(principal) || principal <= 0) return;
    const rate = parseFloat(rateInput.value);
    if (!Number.isFinite(rate)) return;
    const startDate = startInput.value;
    const maturity = matInput.value;
    if (startDate && maturity && startDate > maturity) return;

    const cdIndex = state.cds.findIndex((cd) => cd.id === id);
    if (cdIndex !== -1) {
        const prev = { ...state.cds[cdIndex] };
        state.cds[cdIndex].bank = bank;
        state.cds[cdIndex].principal = principal;
        state.cds[cdIndex].rate = rate;
        state.cds[cdIndex].startDate = startDate;
        state.cds[cdIndex].maturity = maturity;

        editingCDs = editingCDs.filter((x) => x !== id);
        try {
            await saveState();
        } catch (err) {
            state.cds[cdIndex] = prev;
            editingCDs.push(id);
            console.error('Failed to save CD edit:', err);
            return;
        }
        refreshAllUI();
    }
};

export { initCDManager };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, { initCDManager });
