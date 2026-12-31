/* ==========================================================================
   layout-widgets.js — Dashboard widgets and the widget picker
   Split from layout-manager.js: adds methods to LayoutManager, so load
   after it.
   ========================================================================== */

Object.assign(LayoutManager, {
    // ── Dashboard widgets ───────────────────────────────────────────────
    borrow(id) {
        const home = this.homeOf(id);
        if (!home || home === DASH_TAB) return;
        const at = this.locate(id);
        if (at && at.paneId === DASH_TAB) return; // already pinned
        if (at)
            this.layout.boards[at.paneId][at.ri].cells[at.ci][at.idx] =
                `ph:${id}`;
        this.placeInBoard(DASH_TAB, id);
        this.commit();
    },

    returnHome(id) {
        const ph = this.locate(`ph:${id}`);
        this.removeToken(id);
        if (ph) this.layout.boards[ph.paneId][ph.ri].cells[ph.ci][ph.idx] = id;
        this.commit();
        this.resizeCharts(this.cards.get(id).el);
    },

    removeFromDashboard(id) {
        if (this.homeOf(id) !== DASH_TAB) {
            this.returnHome(id);
            return;
        }
        this.removeToken(id);
        if (!this.layout.hidden.includes(id)) this.layout.hidden.push(id);
        this.commit();
    },

    restoreDashCard(id) {
        this.layout.hidden = this.layout.hidden.filter((h) => h !== id);
        this.placeInBoard(DASH_TAB, id);
        this.commit();
        this.resizeCharts(this.cards.get(id).el);
    },

    // ── Widget picker (Dashboard) ───────────────────────────────────────
    openPicker({ focusId = null } = {}) {
        // Rebuilding after Add/Remove keeps the original opener.
        if (!document.querySelector('.lm-picker-overlay'))
            this.pickerOpener = document.activeElement;
        this.closePicker({ restoreFocus: false });
        const overlay = document.createElement('div');
        overlay.className = 'lm-picker-overlay';
        overlay.innerHTML = `<div class="lm-picker" role="dialog" aria-modal="true" aria-labelledby="lm-picker-title">
            <div class="lm-picker-head">
                <h2 id="lm-picker-title">Add widgets to your Dashboard</h2>
                <button type="button" class="lm-btn" data-lm-close aria-label="Close">✕</button>
            </div>
            <p class="text-muted lm-picker-hint">Pinned cards move to the Dashboard and leave a link behind on their home tab. They land in the first empty cell, or a new full-width section.</p>
            <div class="lm-picker-body"></div>
        </div>`;
        const body = overlay.querySelector('.lm-picker-body');
        const groups = new Map();
        this.cards.forEach((entry, id) => {
            const isDash = entry.pane.id === DASH_TAB;
            if (isDash && !this.layout.hidden.includes(id)) return;
            const group = isDash
                ? 'Removed from Dashboard'
                : this.tabName(entry.pane.id);
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group).push({ id, entry, isDash });
        });
        if (!groups.size)
            body.innerHTML =
                '<p class="text-muted">Every card is already on your Dashboard.</p>';
        groups.forEach((items, group) => {
            const sec = document.createElement('section');
            sec.className = 'lm-picker-group';
            const h = document.createElement('h3');
            h.textContent = group;
            sec.appendChild(h);
            items.forEach(({ id, entry, isDash }) => {
                const pinned = !isDash && this.locate(id)?.paneId === DASH_TAB;
                const row = document.createElement('div');
                row.className = 'lm-picker-row';
                const name = document.createElement('span');
                name.textContent = entry.title;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = pinned ? 'action-btn' : 'primary-btn';
                btn.textContent = pinned ? 'Remove' : 'Add';
                btn.dataset.lmPick = id;
                btn.setAttribute(
                    'aria-label',
                    `${btn.textContent} ${entry.title}`,
                );
                btn.addEventListener('click', () => {
                    if (isDash) this.restoreDashCard(id);
                    else if (pinned) this.returnHome(id);
                    else this.borrow(id);
                    // Re-render with the new state, focus staying on this row.
                    this.openPicker({ focusId: id });
                });
                row.append(name, btn);
                sec.appendChild(row);
            });
            body.appendChild(sec);
        });
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay || e.target.closest('[data-lm-close]'))
                this.closePicker();
        });
        overlay.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closePicker();
                return;
            }
            if (e.key !== 'Tab') return;
            // Keep Tab inside the dialog.
            const focusables = [
                ...overlay.querySelectorAll(
                    'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
                ),
            ];
            if (!focusables.length) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        });
        document.body.appendChild(overlay);
        const target =
            (focusId &&
                overlay.querySelector(
                    `[data-lm-pick="${CSS.escape(focusId)}"]`,
                )) ||
            overlay.querySelector('[data-lm-close]');
        target.focus();
    },

    closePicker({ restoreFocus = true } = {}) {
        const overlay = document.querySelector('.lm-picker-overlay');
        if (!overlay) return;
        overlay.remove();
        if (restoreFocus) {
            if (this.pickerOpener?.isConnected) this.pickerOpener.focus();
            this.pickerOpener = null;
        }
    },
});

export {};
