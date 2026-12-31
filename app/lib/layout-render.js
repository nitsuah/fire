/* ==========================================================================
   layout-render.js — Board rendering and section operations
   Split from layout-manager.js: adds methods to LayoutManager, so load
   after it.
   ========================================================================== */

Object.assign(LayoutManager, {
    // ── Rendering ───────────────────────────────────────────────────────
    isWide(token) {
        return (
            !isPh(token) &&
            !!this.cards.get(token)?.el.classList.contains('growth-size-wide')
        );
    },

    tokenEl(token) {
        if (!isPh(token)) return this.cards.get(token)?.el;
        const id = phId(token);
        if (!this.placeholders.has(id)) {
            const ph = document.createElement('div');
            ph.className = 'card glass-card lm-placeholder';
            ph.dataset.lmPlaceholderFor = id;
            ph.innerHTML = `<p>📌 <strong></strong> is pinned to your Dashboard.</p>
                <div class="lm-placeholder-actions">
                    <button type="button" class="action-btn" data-lm-ph="go">Go to Dashboard</button>
                    <button type="button" class="action-btn" data-lm-ph="back">Move back here</button>
                </div>`;
            ph.querySelector('strong').textContent =
                this.cards.get(id)?.title || id;
            ph.addEventListener('click', (e) => {
                const act = e.target.closest('[data-lm-ph]')?.dataset.lmPh;
                if (act === 'go')
                    document.getElementById('btn-tab-dashboard')?.click();
                else if (act === 'back') this.returnHome(id);
            });
            this.placeholders.set(id, ph);
        }
        return this.placeholders.get(id);
    },

    layoutPreview(key) {
        return ROW_LAYOUTS[key].cols
            .map((f) => `<span data-flex="${f}"></span>`)
            .join('');
    },

    rowBar(paneId, ri, row, total) {
        const bar = document.createElement('div');
        bar.className = 'lm-row-bar';
        bar.innerHTML = `
            <span class="lm-row-label">Section ${ri + 1}</span>
            <div class="lm-layouts" role="group" aria-label="Section layout">
                ${Object.entries(ROW_LAYOUTS)
                    .map(
                        ([key, l]) =>
                            `<button type="button" class="lm-layout-btn${key === row.layout ? ' active' : ''}" data-lm-layout="${key}" aria-pressed="${key === row.layout}" aria-label="${l.label}" title="${l.label}">${this.layoutPreview(key)}</button>`,
                    )
                    .join('')}
            </div>
            <span class="lm-row-spacer"></span>
            <button type="button" class="lm-btn" data-lm-row="up" aria-label="Move section up" title="Move section up"${ri === 0 ? ' disabled' : ''}>↑</button>
            <button type="button" class="lm-btn" data-lm-row="down" aria-label="Move section down" title="Move section down"${ri === total - 1 ? ' disabled' : ''}>↓</button>
            <button type="button" class="lm-btn lm-btn-remove-row" data-lm-row="delete" aria-label="Delete section" title="Delete section (its cards move to a neighbouring section)">🗑</button>`;
        // CSP: no style="" in markup — size the preview bars via the CSSOM.
        bar.querySelectorAll('[data-flex]').forEach((sp) => {
            sp.style.flex = sp.dataset.flex;
        });
        bar.addEventListener('click', (e) => {
            const lay = e.target.closest('[data-lm-layout]')?.dataset.lmLayout;
            const act = e.target.closest('[data-lm-row]')?.dataset.lmRow;
            if (lay) this.setRowLayout(paneId, ri, lay);
            else if (act === 'up') this.moveRow(paneId, ri, -1);
            else if (act === 'down') this.moveRow(paneId, ri, 1);
            else if (act === 'delete') this.deleteRow(paneId, ri);
        });
        return bar;
    },

    renderPane(paneId, placed) {
        const root = this.roots.get(paneId);
        const pane = document.getElementById(paneId);
        const editing = pane.classList.contains('lm-editing');
        const rows = this.layout.boards[paneId];
        // Park companion controls first: clearing the board would detach them,
        // and the rebuild below re-adds them next to their card.
        const park = this.parking.get(paneId);
        if (park) {
            root.querySelectorAll('[data-lm-companion]').forEach((c) =>
                park.appendChild(c),
            );
        }
        root.textContent = '';
        const gap = (index) => {
            const g = document.createElement('div');
            g.className = 'lm-row-gap';
            g.dataset.gap = index;
            return g;
        };
        const addRowEl = (cells, layoutKey, ri, row) => {
            const filled = editing
                ? cells.map((c, i) => ({ c, i }))
                : cells.map((c, i) => ({ c, i })).filter(({ c }) => c.length);
            if (!filled.length) return;
            const el = document.createElement('div');
            el.className = 'lm-row';
            if (ri !== null) el.dataset.row = ri;
            const fr = ROW_LAYOUTS[layoutKey].cols;
            el.style.gridTemplateColumns =
                filled.length === 1
                    ? 'minmax(0, 1fr)'
                    : filled.map(({ i }) => `minmax(0, ${fr[i]}fr)`).join(' ');
            el.dataset.cols = filled.length;
            if (editing && row)
                el.appendChild(this.rowBar(paneId, ri, row, rows.length));
            filled.forEach(({ c, i }) => {
                const cell = document.createElement('div');
                cell.className = 'lm-cell';
                cell.dataset.cell = i;
                c.forEach((t) => {
                    const node = this.tokenEl(t);
                    if (!node) return;
                    cell.appendChild(node);
                    // A companion control (e.g. Quick Start's reopen button) lives
                    // beside its card and must survive this cell being rebuilt.
                    if (node.id) {
                        document
                            .querySelectorAll(
                                `[data-lm-companion="${node.id}"]`,
                            )
                            .forEach((c) => cell.appendChild(c));
                    }
                    if (!isPh(t)) placed.add(t);
                });
                if (editing && !c.length) {
                    const hint = document.createElement('div');
                    hint.className = 'lm-cell-empty';
                    hint.textContent = 'Drop a card here';
                    cell.appendChild(hint);
                }
                el.appendChild(cell);
            });
            root.appendChild(el);
        };
        rows.forEach((row, ri) => {
            if (editing) root.appendChild(gap(ri));
            let cells = row.cells;
            // The growth chart's ⤢ expander: outside Customize mode a wide
            // card gets a full-width row of its own above its section.
            if (!editing) {
                const filledCount = cells.filter((c) => c.length).length;
                const wide = cells
                    .flat()
                    .filter(
                        (t) =>
                            this.isWide(t) &&
                            (filledCount > 1 ||
                                cells.find((c) => c.includes(t)).length > 1),
                    );
                wide.forEach((t) => addRowEl([[t]], '1', null, null));
                cells = cells.map((c) => c.filter((t) => !wide.includes(t)));
            }
            addRowEl(cells, row.layout, ri, row);
        });
        if (editing) {
            root.appendChild(gap(rows.length));
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'lm-add-row';
            add.textContent = '＋ Add section';
            add.addEventListener('click', () => this.addRow(paneId));
            root.appendChild(add);
        }
    },

    renderAll() {
        const placed = new Set();
        this.panes().forEach((p) => this.renderPane(p.id, placed));
        // Removed / not-yet-placed cards wait (still in the DOM, so their
        // renderers keep working) in their home tab's hidden parking spot.
        this.cards.forEach((entry, id) => {
            if (!placed.has(id))
                this.parking.get(entry.pane.id)?.appendChild(entry.el);
        });
        const active = document.querySelector('.tab-pane.active');
        if (active) this.resizeCharts(active);
    },

    commit({ prune = false } = {}) {
        this.sanitize({ prune });
        this.save();
        this.renderAll();
    },

    // ── Section operations ──────────────────────────────────────────────
    setRowLayout(paneId, ri, key) {
        const row = this.layout.boards[paneId][ri];
        if (!row || !ROW_LAYOUTS[key]) return;
        const n = ROW_LAYOUTS[key].cols.length;
        const cells = row.cells;
        // Fewer columns: cards from dropped columns stack into the last one.
        if (cells.length > n)
            row.cells = [...cells.slice(0, n - 1), cells.slice(n - 1).flat()];
        while (row.cells.length < n) row.cells.push([]);
        row.layout = key;
        this.commit();
    },

    moveRow(paneId, ri, dir) {
        const rows = this.layout.boards[paneId];
        const j = ri + dir;
        if (j < 0 || j >= rows.length) return;
        [rows[ri], rows[j]] = [rows[j], rows[ri]];
        this.commit();
    },

    deleteRow(paneId, ri) {
        const rows = this.layout.boards[paneId];
        const [row] = rows.splice(ri, 1);
        const tokens = row.cells.flat();
        if (tokens.length) {
            const target = rows[ri - 1] || rows[ri];
            if (target) target.cells[target.cells.length - 1].push(...tokens);
            else rows.push(newRow('1', [tokens]));
        }
        this.commit();
    },

    addRow(paneId) {
        this.layout.boards[paneId].push(newRow('2', [[], []]));
        this.commit();
    },

    // ↑/↓ on a card: swap with its neighbour in reading order.
    step(id, dir) {
        const at = this.locate(id);
        if (!at) return;
        const rows = this.layout.boards[at.paneId];
        const order = [];
        rows.forEach((r, ri) =>
            r.cells.forEach((c, ci) =>
                c.forEach(
                    (t, idx) => !isPh(t) && order.push({ t, ri, ci, idx }),
                ),
            ),
        );
        const i = order.findIndex((o) => o.t === id);
        const other = order[i + dir];
        if (!other) return;
        rows[at.ri].cells[at.ci][at.idx] = other.t;
        rows[other.ri].cells[other.ci][other.idx] = id;
        this.commit();
        this.cards
            .get(id)
            .el.querySelector(`[data-lm-act="${dir < 0 ? 'up' : 'down'}"]`)
            ?.focus();
    },

    // Rebuild a tab's board from the DOM after a drag (edit mode only:
    // every cell is rendered, so DOM order is the full model).
    readBoard(paneId) {
        const root = this.roots.get(paneId);
        const old = this.layout.boards[paneId];
        const tokensIn = (el) =>
            [...el.children]
                .map((c) =>
                    c.dataset.lmId
                        ? c.dataset.lmId
                        : c.dataset.lmPlaceholderFor
                          ? `ph:${c.dataset.lmPlaceholderFor}`
                          : null,
                )
                .filter(Boolean);
        const rows = [];
        [...root.children].forEach((el) => {
            if (el.classList.contains('lm-row-gap')) {
                const t = tokensIn(el);
                if (t.length) rows.push(newRow('1', [t]));
            } else if (el.classList.contains('lm-row')) {
                const prev = old[Number(el.dataset.row)];
                rows.push({
                    id: prev.id,
                    layout: prev.layout,
                    cells: [...el.querySelectorAll(':scope > .lm-cell')].map(
                        tokensIn,
                    ),
                });
            }
        });
        this.layout.boards[paneId] = rows;
    },
});

export {};
