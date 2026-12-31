/* ==========================================================================
   layout-drag.js — Drag and drop (pointer events)
   Split from layout-manager.js: adds methods to LayoutManager, so load
   after it.
   ========================================================================== */

Object.assign(LayoutManager, {
    // ── Drag & drop (pointer events: mouse, pen and touch) ──────────────
    enableDrag(card, handle) {
        handle.addEventListener('pointerdown', (e) => {
            if (e.button !== undefined && e.button !== 0) return;
            const pane = card.closest('.tab-pane');
            if (!pane?.classList.contains('lm-editing')) return;
            e.preventDefault();
            const paneId = pane.id;
            const root = this.roots.get(paneId);
            const scroller = document.querySelector('.scroll-container');
            const origin = {
                parent: card.parentElement,
                next: card.nextSibling,
            };

            const drop = document.createElement('div');
            drop.className = 'lm-drop-ph';
            drop.style.height = Math.min(card.offsetHeight, 220) + 'px';
            card.replaceWith(drop);

            const ghost = document.createElement('div');
            ghost.className = 'lm-ghost';
            ghost.textContent = `⠿ ${card.dataset.lmTitle}`;
            document.body.appendChild(ghost);
            pane.classList.add('lm-drag-active');

            let lastX = e.clientX;
            let lastY = e.clientY;
            let hot = null;
            const setHot = (el) => {
                if (hot === el) return;
                hot?.classList.remove('lm-hot');
                hot = el;
                hot?.classList.add('lm-hot');
            };
            const placeGhost = () => {
                ghost.style.left = lastX + 'px';
                ghost.style.top = lastY + 'px';
            };
            placeGhost();

            let raf = requestAnimationFrame(function scroll() {
                if (scroller) {
                    const r = scroller.getBoundingClientRect();
                    const edge = 80;
                    let dy = 0;
                    if (lastY < r.top + edge)
                        dy = -Math.ceil((r.top + edge - lastY) / 5);
                    else if (lastY > r.bottom - edge)
                        dy = Math.ceil((lastY - (r.bottom - edge)) / 5);
                    if (dy) scroller.scrollTop += dy;
                }
                raf = requestAnimationFrame(scroll);
            });

            const insertInCell = (cell, y) => {
                const items = [...cell.children].filter(
                    (c) =>
                        c !== drop &&
                        (c.dataset.lmId || c.dataset.lmPlaceholderFor),
                );
                const before = items.find((c) => {
                    const r = c.getBoundingClientRect();
                    return y < r.top + r.height / 2;
                });
                if (before) cell.insertBefore(drop, before);
                else cell.appendChild(drop);
            };

            const onMove = (ev) => {
                lastX = ev.clientX;
                lastY = ev.clientY;
                placeGhost();
                const under = document.elementFromPoint(lastX, lastY);
                if (!under || !root.contains(under)) return;
                const gapEl = under.closest('.lm-row-gap');
                if (gapEl) {
                    if (drop.parentElement !== gapEl) gapEl.appendChild(drop);
                    setHot(gapEl);
                    return;
                }
                let cell = under.closest('.lm-cell');
                if (!cell) {
                    // Row bar or row padding: the nearest cell by x.
                    const row = under.closest('.lm-row');
                    if (!row) return;
                    const cells = [
                        ...row.querySelectorAll(':scope > .lm-cell'),
                    ];
                    cell = cells.reduce((best, c) => {
                        const r = c.getBoundingClientRect();
                        const d = Math.abs(lastX - (r.left + r.width / 2));
                        return !best || d < best.d ? { c, d } : best;
                    }, null)?.c;
                    if (!cell) return;
                }
                insertInCell(cell, lastY);
                setHot(cell);
            };

            const finish = (cancel) => {
                cancelAnimationFrame(raf);
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onCancel);
                window.removeEventListener('keydown', onKey);
                setHot(null);
                ghost.remove();
                pane.classList.remove('lm-drag-active');
                if (cancel || !drop.isConnected) {
                    drop.remove();
                    origin.parent.insertBefore(card, origin.next);
                    return;
                }
                drop.replaceWith(card);
                this.readBoard(paneId);
                this.commit();
            };
            const onUp = () => finish(false);
            const onCancel = () => finish(true);
            const onKey = (ev) => {
                if (ev.key === 'Escape') finish(true);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onCancel);
            window.addEventListener('keydown', onKey);
        });
    },
});

export {};
