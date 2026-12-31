/* ==========================================================================
   layout-manager.js — Dashboard-builder layout for every tab

   Each tab is a board of rows ("sections"). A row has a column layout
   (1, 2, 2 wide-left, 2 wide-right, 3, 3 wide-center, 4) and each column
   (cell) stacks one or more cards. Outside Customize mode empty cells
   collapse, so a row holding a single card spans the full width.

   - Click a card's title to collapse/expand it.
   - ✎ Customize: a grid canvas where cards are dragged (mouse or touch)
     between cells, or onto "New section" gaps between rows; the target
     cell highlights and a placeholder shows where the card lands. Each
     section has a layout picker, ↑/↓ and delete. ↑/↓ on a card swaps it
     with its neighbour in reading order (keyboard alternative to drag).
   - Dashboard: ＋ Add widget pins any card from another tab (its home tab
     keeps a "Move back here" placeholder); ✕ removes Dashboard cards.

   Cards are moved, never cloned, so every element id and event handler
   keeps working wherever the card lives. Persisted per browser in
   localStorage, like the growth-chart size and sidebar state.

   Constants and defaults: layout-config.js. Rendering, drag and drop and
   Dashboard widgets: layout-render.js, layout-drag.js, layout-widgets.js.
   ========================================================================== */

const LayoutManager = {
    layout: null,
    pickerOpener: null, // focus returns here when the picker closes
    cards: new Map(), // id -> { el, pane, title }
    roots: new Map(), // paneId -> .lm-board
    parking: new Map(), // paneId -> hidden holder for removed cards
    placeholders: new Map(), // card id -> "pinned to Dashboard" element
    ready: false,

    save() {
        const { boards, collapsed, hidden } = this.layout;
        try {
            localStorage.setItem(
                LAYOUT_STORAGE_KEY,
                JSON.stringify({ v: 2, boards, collapsed, hidden }),
            );
            localStorage.removeItem(LEGACY_LAYOUT_KEY);
        } catch {
            /* storage unavailable — layout just won't persist */
        }
    },

    slug(text) {
        return (
            String(text || '')
                .toLowerCase()
                .replace(/&amp;/g, 'and')
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')
                .slice(0, 40) || 'card'
        );
    },

    titleEl(card) {
        return [...card.querySelectorAll('.card-title')].find(
            (t) => t.closest('.card') === card,
        );
    },

    tabName(paneId) {
        const tab = paneId.replace(/^tab-/, '');
        return (
            document.querySelector(`.nav-btn[data-tab="${tab}"] .nav-label`)
                ?.textContent || tab
        );
    },

    panes() {
        return [...document.querySelectorAll('.tab-pane')].filter((p) =>
            this.roots.has(p.id),
        );
    },

    // ── Registration: find each tab's top-level cards, give them ids and
    // controls, and swap the tab's hand-built containers for a board. ──
    register() {
        document.querySelectorAll('.tab-pane').forEach((pane) => {
            const used = new Set();
            const homeContainers = new Set();
            pane.querySelectorAll('.card').forEach((card) => {
                // Hidden helper cards stay put, but a card that a controller
                // shows later (data-lm-adopt, e.g. Quick Start) must be adopted
                // now, or it is stranded in a column hideEmptiedContainers hides.
                if (
                    (card.hasAttribute('hidden') &&
                        !card.hasAttribute('data-lm-adopt')) ||
                    card.parentElement.closest('.card')
                )
                    return;
                const tEl = this.titleEl(card);
                const title =
                    card.dataset.cardTitle ||
                    (tEl ? tEl.textContent.trim() : '') ||
                    'Card';
                let id =
                    card.id ||
                    card.dataset.cardId ||
                    `${pane.id.replace(/^tab-/, '')}:${this.slug(title)}`;
                while (used.has(id)) id += '-2';
                used.add(id);
                card.dataset.lmId = id;
                card.dataset.lmTitle = title;
                this.cards.set(id, { el: card, pane, title });
                homeContainers.add(card.parentElement);
                this.decorate(card, tEl);
            });
            if (!homeContainers.size) return;

            const root = document.createElement('div');
            root.className = 'lm-board';
            root.dataset.pane = pane.id;
            // Insert at the tab's top level, before the first old container.
            let anchor = [...homeContainers][0];
            while (anchor.parentElement !== pane) anchor = anchor.parentElement;
            pane.insertBefore(root, anchor);
            const park = document.createElement('div');
            park.className = 'lm-parking';
            park.hidden = true;
            pane.appendChild(park);
            this.roots.set(pane.id, root);
            this.parking.set(pane.id, park);
            this.oldContainers = [
                ...(this.oldContainers || []),
                ...homeContainers,
            ];
        });
    },

    // Hide the old layout containers once the cards have left them; they
    // may still hold hidden helper elements that renderers write into.
    hideEmptiedContainers() {
        const visibleChild = (el) =>
            [...el.children].some(
                (c) =>
                    !c.classList.contains('lm-emptied') &&
                    !c.hidden &&
                    c.style.display !== 'none' &&
                    c.tagName !== 'SCRIPT',
            );
        (this.oldContainers || []).forEach((el) => {
            let node = el;
            while (node && !node.classList.contains('tab-pane')) {
                if (visibleChild(node)) break;
                node.classList.add('lm-emptied');
                node = node.parentElement;
            }
        });
    },

    decorate(card, tEl) {
        const id = card.dataset.lmId;
        if (tEl) {
            // Stays a heading for assistive tech (no role override); the
            // edit-mode ▾ button is the labelled toggle with aria-expanded.
            tEl.classList.add('lm-collapsible');
            tEl.setAttribute('tabindex', '0');
            tEl.title = 'Click to collapse / expand';
            const toggle = (e) => {
                if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')
                    return;
                if (e.type === 'keydown') e.preventDefault();
                this.setCollapsed(id, !card.classList.contains('lm-collapsed'));
            };
            tEl.addEventListener('click', toggle);
            tEl.addEventListener('keydown', toggle);
        } else {
            card.classList.add('lm-untitled');
        }

        const ctl = document.createElement('div');
        ctl.className = 'lm-controls';
        ctl.innerHTML = `
            <button type="button" class="lm-handle" aria-label="Drag to move" title="Drag to move">⠿</button>
            <span class="lm-ctl-title"></span>
            <button type="button" class="lm-btn" data-lm-act="up" aria-label="Move earlier" title="Move earlier">↑</button>
            <button type="button" class="lm-btn" data-lm-act="down" aria-label="Move later" title="Move later">↓</button>
            <button type="button" class="lm-btn" data-lm-act="collapse" aria-label="Collapse card" aria-expanded="true" title="Collapse / expand">▾</button>
            <button type="button" class="lm-btn lm-btn-remove" data-lm-act="remove" aria-label="Remove from Dashboard" title="Remove from Dashboard">✕</button>`;
        ctl.querySelector('.lm-ctl-title').textContent = card.dataset.lmTitle;
        card.prepend(ctl);
        ctl.addEventListener('click', (e) => {
            const act = e.target.closest('[data-lm-act]')?.dataset.lmAct;
            if (act === 'up') this.step(id, -1);
            else if (act === 'down') this.step(id, 1);
            else if (act === 'collapse')
                this.setCollapsed(id, !card.classList.contains('lm-collapsed'));
            else if (act === 'remove') this.removeFromDashboard(id);
        });
        this.enableDrag(card, ctl.querySelector('.lm-handle'));
    },

    // ── Collapse ────────────────────────────────────────────────────────
    setCollapsed(id, collapsed, persist = true) {
        const entry = this.cards.get(id);
        if (!entry) return;
        entry.el.classList.toggle('lm-collapsed', collapsed);
        entry.el
            .querySelector('[data-lm-act="collapse"]')
            ?.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        if (!collapsed) this.resizeCharts(entry.el);
        if (!persist) return;
        if (collapsed) this.layout.collapsed[id] = true;
        else delete this.layout.collapsed[id];
        this.save();
    },

    resizeCharts(root) {
        if (typeof Chart === 'undefined' || !Chart.getChart) return;
        requestAnimationFrame(() =>
            root
                .querySelectorAll('canvas')
                .forEach((c) => Chart.getChart(c)?.resize()),
        );
    },

    // ── Board model helpers ─────────────────────────────────────────────
    defaultBoard(paneId) {
        return (DEFAULT_BOARDS[paneId] || []).map(([layout, cells]) =>
            newRow(
                layout,
                cells.map((c) => [...c]),
            ),
        );
    },

    locate(token) {
        for (const [paneId, rows] of Object.entries(this.layout.boards))
            for (let ri = 0; ri < rows.length; ri++)
                for (let ci = 0; ci < rows[ri].cells.length; ci++) {
                    const idx = rows[ri].cells[ci].indexOf(token);
                    if (idx >= 0) return { paneId, ri, ci, idx };
                }
        return null;
    },

    removeToken(token) {
        const at = this.locate(token);
        if (at)
            this.layout.boards[at.paneId][at.ri].cells[at.ci].splice(at.idx, 1);
        return at;
    },

    // First empty cell of a board, else a new full-width row at the end.
    placeInBoard(paneId, token) {
        const rows = this.layout.boards[paneId];
        for (const row of rows) {
            const empty = row.cells.find((c) => c.length === 0);
            if (empty) {
                empty.push(token);
                return;
            }
        }
        rows.push(newRow('1', [[token]]));
    },

    homeOf(id) {
        return this.cards.get(id)?.pane.id;
    },

    // Make the saved boards agree with the cards that actually exist:
    // every card exactly once (or removed from the Dashboard), every pin
    // paired with a placeholder on its home tab, and cell counts matching
    // each row's layout. `prune` drops sections with nothing in them.
    sanitize({ prune = false } = {}) {
        const L = this.layout;
        this.panes().forEach((p) => {
            if (!Array.isArray(L.boards[p.id])) L.boards[p.id] = [];
        });
        Object.keys(L.boards).forEach((k) => {
            if (!this.roots.has(k)) delete L.boards[k];
        });
        L.hidden = L.hidden.filter(
            (id) => this.cards.has(id) && this.homeOf(id) === DASH_TAB,
        );
        const seen = new Set(L.hidden);
        const pinned = new Set();
        // Pass 1: cards (not placeholders).
        Object.entries(L.boards).forEach(([paneId, rows]) => {
            L.boards[paneId] = rows
                .filter((r) => r && Array.isArray(r.cells))
                .map((r) => {
                    const layout = ROW_LAYOUTS[r.layout] ? r.layout : '1';
                    const n = ROW_LAYOUTS[layout].cols.length;
                    let cells = r.cells.map((c) =>
                        (Array.isArray(c) ? c : []).filter((t) => {
                            if (typeof t !== 'string') return false;
                            if (isPh(t)) return true;
                            const home = this.homeOf(t);
                            const ok =
                                home &&
                                !seen.has(t) &&
                                (home === paneId || paneId === DASH_TAB);
                            if (ok) {
                                seen.add(t);
                                if (home !== paneId) pinned.add(t);
                            }
                            return ok;
                        }),
                    );
                    if (cells.length > n)
                        cells = [
                            ...cells.slice(0, n - 1),
                            cells.slice(n - 1).flat(),
                        ];
                    while (cells.length < n) cells.push([]);
                    return { id: r.id || newRow('1', []).id, layout, cells };
                });
        });
        // Pass 2: placeholders valid only for pinned cards on their home tab.
        const phSeen = new Set();
        Object.entries(L.boards).forEach(([paneId, rows]) =>
            rows.forEach((r) => {
                r.cells = r.cells.map((c) =>
                    c.filter((t) => {
                        if (!isPh(t)) return true;
                        const id = phId(t);
                        const ok =
                            pinned.has(id) &&
                            this.homeOf(id) === paneId &&
                            !phSeen.has(id);
                        if (ok) phSeen.add(id);
                        return ok;
                    }),
                );
            }),
        );
        pinned.forEach((id) => {
            if (!phSeen.has(id))
                L.boards[this.homeOf(id)].push(newRow('1', [[`ph:${id}`]]));
        });
        // Cards missing from every board go home in their own row.
        this.cards.forEach((entry, id) => {
            if (!seen.has(id))
                L.boards[entry.pane.id].push(newRow('1', [[id]]));
        });
        if (prune)
            Object.keys(L.boards).forEach((k) => {
                L.boards[k] = L.boards[k].filter((r) =>
                    r.cells.some((c) => c.length),
                );
            });
    },

    // ── Per-tab toolbar + edit mode ─────────────────────────────────────
    addToolbars() {
        this.panes().forEach((pane) => {
            const isDash = pane.id === DASH_TAB;
            const bar = document.createElement('div');
            bar.className = 'lm-toolbar';
            bar.innerHTML = `
                <span class="lm-hint">Drag ⠿ cards between cells or onto “New section” gaps · pick a layout per section · click a title to collapse</span>
                ${isDash ? '<button type="button" class="lm-tool-btn" data-lm-tool="add">＋ Add widget</button>' : ''}
                <button type="button" class="lm-tool-btn" data-lm-tool="section">＋ Section</button>
                <button type="button" class="lm-tool-btn" data-lm-tool="reset">↺ Reset</button>
                <button type="button" class="lm-tool-btn lm-tool-edit" data-lm-tool="edit" aria-pressed="false">✎ Customize</button>`;
            bar.addEventListener('click', (e) => {
                const tool = e.target.closest('[data-lm-tool]')?.dataset.lmTool;
                if (tool === 'edit') this.toggleEdit(pane);
                else if (tool === 'add') this.openPicker();
                else if (tool === 'section') this.addRow(pane.id);
                else if (tool === 'reset') this.resetPane(pane);
            });
            pane.prepend(bar);
        });
    },

    toggleEdit(pane, force) {
        const on = force ?? !pane.classList.contains('lm-editing');
        document.querySelectorAll('.tab-pane.lm-editing').forEach((p) => {
            p.classList.remove('lm-editing');
            const b = p.querySelector('.lm-tool-edit');
            if (b) {
                b.textContent = '✎ Customize';
                b.setAttribute('aria-pressed', 'false');
            }
        });
        if (on) {
            pane.classList.add('lm-editing');
            const b = pane.querySelector('.lm-tool-edit');
            b.textContent = '✓ Done';
            b.setAttribute('aria-pressed', 'true');
        }
        // Leaving edit mode drops sections left empty.
        this.commit({ prune: !on });
    },

    resetPane(pane) {
        if (
            !confirm(
                'Reset this tab to its default sections and expand every card?',
            )
        )
            return;
        const L = this.layout;
        const id = pane.id;
        if (id === DASH_TAB) {
            L.hidden = [];
        } else {
            // Its cards pinned to the Dashboard come home too.
            L.boards[DASH_TAB] = (L.boards[DASH_TAB] || []).map((r) => ({
                ...r,
                cells: r.cells.map((c) =>
                    c.filter((t) => this.homeOf(t) !== id),
                ),
            }));
        }
        L.boards[id] = this.defaultBoard(id);
        if (id === DASH_TAB) {
            // Anything pinned from other tabs goes back too.
            Object.keys(L.boards).forEach((k) => {
                if (k === DASH_TAB) return;
                L.boards[k].forEach((r) =>
                    r.cells.forEach((c, ci) => {
                        r.cells[ci] = c.map((t) => (isPh(t) ? phId(t) : t));
                    }),
                );
            });
        }
        this.cards.forEach((entry, cid) => {
            if (entry.pane.id === id || this.locate(cid)?.paneId === id) {
                this.setCollapsed(cid, false, false);
                delete L.collapsed[cid];
            }
        });
        this.commit({ prune: !pane.classList.contains('lm-editing') });
    },

    refresh() {
        if (this.ready) this.renderAll();
    },

    init() {
        this.layout = loadLayout();
        this.register();
        this.addToolbars();
        this.panes().forEach((p) => {
            const rows = this.layout.boards[p.id];
            if (!Array.isArray(rows) || !rows.length)
                this.layout.boards[p.id] = this.defaultBoard(p.id);
        });
        // Before the hidden filter / v1 migration walk the rows: drop
        // malformed saved rows and tokens.
        this.sanitize();
        // Dashboard cards removed earlier stay off the default board.
        this.layout.boards[DASH_TAB] = (this.layout.boards[DASH_TAB] || []).map(
            (r) => ({
                ...r,
                cells: r.cells.map((c) =>
                    c.filter((t) => !this.layout.hidden.includes(t)),
                ),
            }),
        );
        (this.layout.legacyBorrowed || []).forEach((id) => {
            const at = this.cards.has(id) && this.locate(id);
            if (at && at.paneId !== DASH_TAB) {
                this.layout.boards[at.paneId][at.ri].cells[at.ci][at.idx] =
                    `ph:${id}`;
                this.placeInBoard(DASH_TAB, id);
            }
        });
        delete this.layout.legacyBorrowed;
        Object.keys(this.layout.collapsed).forEach((id) => {
            if (this.cards.has(id)) this.setCollapsed(id, true, false);
        });
        this.ready = true;
        this.commit({ prune: true });
        this.hideEmptiedContainers();

        // Charts on a tab render while it's hidden; size them on arrival.
        document.querySelectorAll('.nav-btn').forEach((btn) =>
            btn.addEventListener('click', () => {
                const pane = document.getElementById(`tab-${btn.dataset.tab}`);
                if (pane) this.resizeCharts(pane);
            }),
        );
    },
};

function initLayoutManager() {
    LayoutManager.init();
}
window.LayoutManager = LayoutManager;

export { LayoutManager, initLayoutManager };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, { LayoutManager, initLayoutManager });
