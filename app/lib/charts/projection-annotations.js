/* Projection chart annotations, chaos tooltips and the event timeline.
   Split from charts/projections.js; loaded as a classic script after it.
*/

function buildProjectionAnnotations(
    retirementLineIndex,
    cdEvents,
    nwData,
    fireNumber,
) {
    const annotations = {};
    if (retirementLineIndex >= 0) {
        annotations['retireLine'] = {
            type: 'line',
            xMin: retirementLineIndex,
            xMax: retirementLineIndex,
            borderColor: 'rgba(245,158,11,0.85)',
            borderWidth: 2,
            borderDash: [6, 4],
            label: {
                display: true,
                content: '🎯 Retire',
                position: 'start',
                color: '#f59e0b',
                font: { size: 10, family: 'Outfit' },
                backgroundColor: 'rgba(245,158,11,0.12)',
                padding: 4,
                yAdjust: -10,
            },
        };
    }

    if (nwData && fireNumber > 0) {
        const milestones = [
            {
                key: 'lean',
                label: '75% Lean',
                pct: 0.75,
                color: '#f59e0b',
                yAdj: 18,
            },
            {
                key: 'fire',
                label: '100% FIRE',
                pct: 1.0,
                color: '#f43f5e',
                yAdj: 0,
            },
            {
                key: 'fat',
                label: '125% Fat',
                pct: 1.25,
                color: '#8b5cf6',
                yAdj: -18,
            },
        ];
        milestones.forEach((m) => {
            const target = fireNumber * m.pct;
            const idx = nwData.findIndex((v) => v >= target);
            if (idx >= 0) {
                annotations[`cross_${m.key}`] = {
                    type: 'point',
                    xValue: idx,
                    yValue: nwData[idx],
                    backgroundColor: m.color,
                    radius: 7,
                    borderColor: 'rgba(255,255,255,0.9)',
                    borderWidth: 2,
                    label: {
                        display: true,
                        content: m.label,
                        color: m.color,
                        backgroundColor: 'rgba(8,11,17,0.88)',
                        font: { size: 10, family: 'Outfit', weight: '700' },
                        padding: { x: 6, y: 3 },
                        borderRadius: 4,
                        position: 'top',
                        yAdjust: m.yAdj - 14,
                    },
                };
            }
        });
    }
    cdEvents.forEach((ev, i) => {
        annotations[`cd_${i}`] = {
            type: 'line',
            xMin: ev.yearIndex,
            xMax: ev.yearIndex,
            borderColor: 'rgba(16,185,129,0.6)',
            borderWidth: 1,
            borderDash: [3, 4],
            label: {
                display: true,
                content: `💰 ${ev.label}`,
                position: 'end',
                color: '#10b981',
                font: { size: 9, family: 'Inter' },
                backgroundColor: 'rgba(16,185,129,0.1)',
                padding: 3,
                yAdjust: 10 + i * 16,
            },
        };
    });
    return annotations;
}

/* ---------------------------------------------------------------------------
   Chaos-mode chart helpers (events come from lib/chaos-events.js via
   buildProjectionData → sliceProjectionData).
   --------------------------------------------------------------------------- */

// Marker for each life event, placed at its fractional year (month/12) on
// the net worth line. ▲ green = increase, ▼ red = decrease; the ring is the
// event category's color.
function buildChaosAnnotations(chaos, nwData) {
    const annotations = {};
    if (!chaos || !nwData || !nwData.length) return annotations;
    const cats = window.FireChaos.CATEGORIES;
    chaos.events.forEach((ev) => {
        const x = Math.min(ev.yearIndex + ev.month / 12, nwData.length - 1);
        const i0 = Math.floor(x);
        const i1 = Math.min(i0 + 1, nwData.length - 1);
        const y = nwData[i0] + (nwData[i1] - nwData[i0]) * (x - i0);
        const up = (chaos.impacts[ev.id]?.total ?? 0) >= 0;
        annotations[`chaos_${ev.id}`] = {
            type: 'point',
            xValue: x,
            yValue: y,
            pointStyle: 'triangle',
            rotation: up ? 0 : 180,
            radius: 6,
            backgroundColor: up ? '#10b981' : '#f43f5e',
            borderColor: cats[ev.category]?.color || '#ffffff',
            borderWidth: 2,
        };
    });
    return annotations;
}

// Extra tooltip lines for the hovered/tapped index: every event whose
// marker is nearest that point, with its outcome and dollar impact.
function chaosTooltipLines(chaos, idx) {
    if (!chaos) return [];
    const evs = window.FireChaos.eventsNearIndex(chaos.events, idx);
    if (!evs.length) return [];
    const lines = ['', '🌪️ Life events:'];
    evs.forEach((ev) => {
        lines.push(
            `${ev.icon} ${ev.label} (${window.FireChaos.whenLabel(ev)})`,
        );
        if (ev.cause) lines.push(`    after ${ev.cause}`);
        lines.push(`    ${ev.outcome.label}`);
        lines.push(
            `    ${window.FireChaos.describeImpact(ev, chaos.impacts[ev.id])}`,
        );
    });
    return lines;
}

function noChaosDataset(data, borderWidth) {
    return {
        label: 'Without chaos',
        data: data.noChaosData,
        borderColor: 'rgba(156,163,175,0.55)',
        borderDash: [4, 4],
        borderWidth,
        fill: false,
        tension: 0.35,
        pointRadius: 0,
        order: 7,
    };
}

// Chip list of the events inside the current window, under each chart.
// Mirrors the tooltips for touch users and anyone scanning the timeline.
function renderChaosTimeline(containerId, data, { compact = false } = {}) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const chaos = data.chaos;
    if (!chaos) {
        el.hidden = true;
        el.innerHTML = '';
        return;
    }
    const FC = window.FireChaos;
    const cats = FC.CATEGORIES;
    const last = data.nwData.length - 1;
    const delta =
        last >= 0 && data.noChaosData
            ? data.nwData[last] - data.noChaosData[last]
            : 0;
    const down = chaos.events.filter(
        (ev) => (chaos.impacts[ev.id]?.total ?? 0) < 0,
    ).length;
    const up = chaos.events.length - down;
    const n = chaos.events.length;
    const summaryInner = `<span>🌪️ <strong>${n}</strong> life event${n === 1 ? '' : 's'} in view</span><span class="chaos-count-neg">▼ ${down}</span><span class="chaos-count-pos">▲ ${up}</span><span>Net effect by ${escHtml(data.labels[last] || '')}: <strong class="${delta < 0 ? 'text-coral' : 'text-emerald'}">${FC.fmtMoney(delta)}</strong></span>`;
    const chips = chaos.events
        .map((ev) => {
            const imp = chaos.impacts[ev.id];
            const isUp = (imp?.total ?? 0) >= 0;
            const cat = cats[ev.category] || {
                label: ev.category,
                color: '#9ca3af',
            };
            return `<li class="chaos-chip ${isUp ? 'is-up' : 'is-down'}" data-cat-color="${cat.color}">
                <span class="chaos-chip-icon" aria-hidden="true">${ev.icon}</span>
                <span class="chaos-chip-body">
                    <span class="chaos-chip-title">${escHtml(ev.label)} <span class="chaos-chip-term">${ev.term === 'long' ? 'long-term' : 'one-time'}</span></span>
                    <span class="chaos-chip-meta">${escHtml(FC.whenLabel(ev))} · ${escHtml(cat.label)} · ${escHtml(ev.outcome.label)}</span>
                    ${ev.cause ? `<span class="chaos-chip-cause">after ${escHtml(ev.cause)}</span>` : ''}
                    <span class="chaos-chip-impact">${isUp ? '▲' : '▼'} ${escHtml(FC.describeImpact(ev, imp))}</span>
                </span>
            </li>`;
        })
        .join('');
    const list = n
        ? `<ul class="chaos-chip-list">${chips}</ul>`
        : '<p class="text-muted chaos-empty">No life events in this window — try a longer range or reroll.</p>';
    const excluded =
        chaos.excluded && chaos.excluded.length
            ? `<p class="chaos-excluded"><span class="text-muted">Excluded by profile: </span>${escHtml(chaos.excluded.join(', '))}</p>`
            : '';
    el.hidden = false;
    const html = compact
        ? `<details class="chaos-details"><summary class="chaos-summary">${summaryInner}</summary>${excluded}${list}</details>`
        : `<div class="chaos-summary">${summaryInner}</div>${excluded}${list}`;
    el.innerHTML = html;
    // CSP: category colors go through the CSSOM, not style="" in markup.
    el.querySelectorAll('[data-cat-color]').forEach((li) =>
        li.style.setProperty('--chaos-cat', li.dataset.catColor),
    );
}

export {
    buildProjectionAnnotations,
    buildChaosAnnotations,
    chaosTooltipLines,
    noChaosDataset,
    renderChaosTimeline,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    buildProjectionAnnotations,
    buildChaosAnnotations,
    chaosTooltipLines,
    noChaosDataset,
    renderChaosTimeline,
});
