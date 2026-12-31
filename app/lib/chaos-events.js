/* ==========================================================================
   chaos-events.js — "Chaos mode" life-event engine for the projection chart

   A fixed catalog of realistic life events (surgery, a pet's cancer, a new
   job, a windfall, a child…). Each event has a life-average annual
   probability, an age window, and a small set of predefined outcomes with
   sensible dollar impacts — randomness only picks *which* event happens
   *when* and *which* predefined outcome it gets, never a free-form amount.

   Everything is seeded, so the same seed always yields the same timeline:
   toggling chaos off/on or switching the 1Y/5Y/All window shows the same
   life, and "Reroll" just picks a new seed.

   UMD like aggregates.js: browser global `FireChaos`, CommonJS for tests.
   The event catalog is in chaos-catalog.js.
   ========================================================================== */
/* global module, require */
(function (root) {
    'use strict';

    // Category metadata — drives marker colors and the timeline chips.
    const CATEGORIES = {
        health: { label: 'Health', color: '#f43f5e' },
        pets: { label: 'Pets', color: '#fb923c' },
        family: { label: 'Family', color: '#ec4899' },
        career: { label: 'Career', color: '#3b82f6' },
        housing: { label: 'Housing', color: '#a855f7' },
        auto: { label: 'Auto', color: '#eab308' },
        windfall: { label: 'Windfall', color: '#10b981' },
        legal: { label: 'Legal & Money', color: '#64748b' },
    };

    const CATALOG =
        typeof module !== 'undefined' && module.exports
            ? require('./chaos-catalog.js')
            : root.FireChaosCatalog;

    // One-time costs that cost more (in real terms) the later they happen.
    const COST_GROWTH_BY_CATEGORY = { health: 'medical', pets: 'vet' };

    // 🛡️ Mitigations (coverage people can buy or set up ahead of time) are in
    // chaos-mitigations.js.
    const MITIGATIONS =
        typeof module !== 'undefined' && module.exports
            ? require('./chaos-mitigations.js')
            : root.FireChaosMitigations;

    // Applying the events to the projection is in chaos-simulate.js.
    const { EXCESS_GROWTH, simulate } =
        typeof module !== 'undefined' && module.exports
            ? require('./chaos-simulate.js')
            : root.FireChaosSimulate;

    // Maps household answers to mitigations that cannot apply.
    // Missing or unrecognized answers leave every mitigation available.
    function inapplicableMitigationIds(profile) {
        const { pets, housing } = profile || {};
        const out = new Set();
        if (pets === 'none') out.add('pet-insurance');
        if (housing === 'rent') out.add('water-rider');
        return out;
    }

    const BY_ID = Object.fromEntries(CATALOG.map((d) => [d.id, d]));

    const MAX_EVENTS_PER_YEAR = 2;
    // Floor so short windows always show something: ≥1 event in the first
    // year and ≥3 in every 5-year block.
    const MIN_FIRST_YEAR = 1;
    const MIN_PER_BLOCK = 3;
    const BLOCK_YEARS = 5;

    const MONTHS = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
    ];

    // mulberry32 — tiny, fast, good-enough seeded PRNG.
    function makeRng(seed) {
        let a = seed >>> 0 || 1;
        return function () {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function newSeed() {
        return Math.floor(Math.random() * 0xffffffff) >>> 0 || 1;
    }

    function pickWeighted(items, rng, weightOf) {
        const total = items.reduce((s, it) => s + weightOf(it), 0);
        let r = rng() * total;
        for (const it of items) {
            r -= weightOf(it);
            if (r < 0) return it;
        }
        return items[items.length - 1];
    }

    function isEligible(def, age, retireAge, yr, history, earning, blocked) {
        if (blocked && blocked.has(def.id)) return false;
        if (def.ageMin !== undefined && age < def.ageMin) return false;
        if (def.ageMax !== undefined && age > def.ageMax) return false;
        if (def.working && age >= retireAge) return false;
        if (def.needsPaycheck && !earning) return false;
        const past = history[def.id] || [];
        if (past.length >= (def.max || Infinity)) return false;
        if (past.length && yr - past[past.length - 1] < (def.gap || 1))
            return false;
        return true;
    }

    // Maps optional household answers to the catalog ids they rule out. An
    // answer that is missing (or anything else) rules nothing out.
    //   pets: 'none' | 'cat' | 'dog' | 'both'
    //   children: 'no' | 'yes'
    //   housing: 'rent' | 'own'
    function excludedEventIds(profile) {
        const { pets, children, housing } = profile || {};
        const out = new Set();
        if (pets === 'none' || pets === 'dog') out.add('cat-cancer');
        if (pets === 'none' || pets === 'cat') out.add('dog-surgery');
        if (children === 'no') {
            out.add('child');
            out.add('childcare-ends');
        }
        if (housing === 'rent') {
            out.add('roof-hvac');
            out.add('refinance');
        }
        if (housing === 'own') out.add('rent-hike');
        return out;
    }

    // Returns short human-readable labels for the exclusions implied by a
    // household profile. Mirrors excludedEventIds but for UI display.
    function describeExclusions(profile) {
        const { pets, children, housing } = profile || {};
        const labels = [];
        if (pets === 'none') {
            labels.push('pet events');
        } else if (pets === 'cat') {
            labels.push('dog events');
        } else if (pets === 'dog') {
            labels.push('cat events');
        }
        if (children === 'no') {
            labels.push('child events');
        }
        if (housing === 'rent') {
            labels.push('homeowner events');
        }
        if (housing === 'own') {
            labels.push('rent-increase events');
        }
        return labels;
    }

    function makeEvent(def, yr, age, rng) {
        const outcome = pickWeighted(def.outcomes, rng, (o) => o.w || 1);
        return {
            id: `${def.id}@${yr}`,
            defId: def.id,
            icon: def.icon,
            label: def.label,
            category: def.category,
            positive: !!def.positive,
            yearIndex: yr,
            month: Math.floor(rng() * 12),
            age,
            outcome: { ...outcome },
            term: outcome.annual ? 'long' : 'short',
            flowGrowth: def.flowGrowth || null,
            costGrowth: COST_GROWTH_BY_CATEGORY[def.category] || null,
        };
    }

    /**
     * Build a deterministic life-event timeline.
     * @param {{seed:number,currentAge:number,retireAge:number,span:number,
     *   hasEarnedIncome?:boolean}} opts  hasEarnedIncome=false drops the
     *   paycheck-dependent events (job loss, pay cut, bonus, RSUs).
     * @returns {Array} events sorted by (yearIndex, month)
     */
    function generateEvents({
        seed,
        currentAge = 30,
        retireAge = 60,
        span = 30,
        hasEarnedIncome = true,
        profile,
    }) {
        const rng = makeRng(seed);
        const blocked = excludedEventIds(profile);
        const history = {};
        const perYear = Array.from({ length: Math.max(span, 0) }, () => []);
        const pending = {}; // yearIndex -> [{ defId, cause }]
        const record = (ev) => {
            perYear[ev.yearIndex].push(ev);
            (history[ev.defId] = history[ev.defId] || []).push(ev.yearIndex);
            (BY_ID[ev.defId].chain || []).forEach((c) => {
                if (rng() >= c.chance) return;
                const [lo, hi] = c.after;
                const y = ev.yearIndex + lo + Math.floor(rng() * (hi - lo + 1));
                if (y < span)
                    (pending[y] = pending[y] || []).push({
                        defId: c.id,
                        cause: ev,
                    });
            });
        };

        // Follow-ups are consequences, not coin flips. Drain a year's queue
        // until it's empty, so follow-ups queued while draining (same-year
        // chains) are handled too; a full year pushes them to the next one.
        const runPending = (yr) => {
            const queue = pending[yr];
            if (!queue) return;
            const age = currentAge + yr;
            while (queue.length) {
                const { defId, cause } = queue.shift();
                const def = BY_ID[defId];
                if (perYear[yr].length >= MAX_EVENTS_PER_YEAR) {
                    if (yr + 1 < span)
                        (pending[yr + 1] = pending[yr + 1] || []).push({
                            defId,
                            cause,
                        });
                    continue;
                }
                if (
                    !isEligible(
                        def,
                        age,
                        retireAge,
                        yr,
                        history,
                        hasEarnedIncome,
                        blocked,
                    )
                )
                    continue;
                const ev = makeEvent(def, yr, age, rng);
                if (cause.yearIndex === yr)
                    ev.month = Math.min(
                        11,
                        Math.max(ev.month, cause.month + 1),
                    );
                ev.cause = `${cause.icon} ${cause.label}, age ${cause.age}`;
                record(ev);
            }
        };
        const drainFrom = (yr) => {
            for (let y = yr; y < span; y++) runPending(y);
        };

        // Pass 1: each catalog event rolls against its life-average rate.
        for (let yr = 0; yr < span; yr++) {
            const age = currentAge + yr;
            runPending(yr);
            // Shuffle-free but fair: start the scan at a random offset so the
            // per-year cap doesn't always favor the catalog's first entries.
            const start = Math.floor(rng() * CATALOG.length);
            for (let k = 0; k < CATALOG.length; k++) {
                const def = CATALOG[(start + k) % CATALOG.length];
                const roll = rng();
                if (perYear[yr].length >= MAX_EVENTS_PER_YEAR) continue;
                if (
                    !isEligible(
                        def,
                        age,
                        retireAge,
                        yr,
                        history,
                        hasEarnedIncome,
                        blocked,
                    )
                )
                    continue;
                if (roll < def.rate) record(makeEvent(def, yr, age, rng));
            }
            runPending(yr);
        }

        // Pass 2: top up sparse windows so 1Y/5Y views aren't empty.
        const topUp = (yrFrom, yrTo, need) => {
            let guard = 50;
            while (need > 0 && guard-- > 0) {
                const years = [];
                for (let y = yrFrom; y < yrTo; y++)
                    if (perYear[y].length < MAX_EVENTS_PER_YEAR) years.push(y);
                if (!years.length) return;
                const yr = years[Math.floor(rng() * years.length)];
                const age = currentAge + yr;
                const pool = CATALOG.filter(
                    (d) =>
                        d.rate > 0 &&
                        isEligible(
                            d,
                            age,
                            retireAge,
                            yr,
                            history,
                            hasEarnedIncome,
                            blocked,
                        ),
                );
                if (!pool.length) continue;
                record(
                    makeEvent(
                        pickWeighted(pool, rng, (d) => d.rate),
                        yr,
                        age,
                        rng,
                    ),
                );
                need--;
                drainFrom(yr);
            }
        };
        if (span > 0) topUp(0, 1, MIN_FIRST_YEAR - perYear[0].length);
        for (let b = 0; b < span; b += BLOCK_YEARS) {
            const end = Math.min(b + BLOCK_YEARS, span);
            const have = perYear
                .slice(b, end)
                .reduce((s, l) => s + l.length, 0);
            const need =
                Math.ceil((MIN_PER_BLOCK * (end - b)) / BLOCK_YEARS) - have;
            topUp(b, end, need);
        }

        return perYear
            .flat()
            .sort((a, b) => a.yearIndex - b.yearIndex || a.month - b.month);
    }

    // Events whose marker sits nearest to chart index `idx` — what the
    // index-mode tooltip shows when hovering/tapping that point.
    function eventsNearIndex(events, idx) {
        return (events || []).filter(
            (ev) => Math.round(ev.yearIndex + ev.month / 12) === idx,
        );
    }

    function eventsInWindow(events, points) {
        if (!points) return events || [];
        // Points are inclusive year marks 0..points-1, so events that start
        // before the last displayed point are inside the window.
        return (events || []).filter(
            (ev) => ev.yearIndex + ev.month / 12 <= points - 1,
        );
    }

    function fmtMoney(n) {
        const abs = Math.abs(Math.round(n));
        const s =
            abs >= 1e6
                ? `$${(abs / 1e6).toFixed(2)}M`
                : abs >= 1e3
                  ? `$${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}K`
                  : `$${abs}`;
        return (n < 0 ? '−' : '+') + s;
    }

    const pct = (x) => `${(x * 100).toFixed((x * 100) % 1 ? 1 : 0)}%`;

    function describeImpact(ev, impact) {
        const parts = [];
        if (impact && impact.lump)
            parts.push(`${fmtMoney(impact.lump)} one-time`);
        if (impact && impact.annual && impact.years) {
            let flow = impact.ongoing
                ? `${fmtMoney(impact.annual)}/yr from then on`
                : `${fmtMoney(impact.annual)}/yr for ${impact.years} yr${impact.years === 1 ? '' : 's'}`;
            if (impact.growth)
                flow += impact.inflation
                    ? ` (rising ~${pct(impact.inflation + impact.growth)}/yr: inflation + ${pct(impact.growth)})`
                    : ` (rising ${pct(impact.growth)}/yr above inflation)`;
            parts.push(flow);
        }
        if (impact && impact.mitigatedBy && impact.mitigatedBy.length)
            parts.push(
                impact.saved
                    ? `🛡️ ${impact.mitigatedBy.join(' + ')} saved ${fmtMoney(impact.saved).slice(1)}`
                    : `🛡️ covered by ${impact.mitigatedBy.join(' + ')}`,
            );
        return parts.join(', ') || 'no net change';
    }

    function whenLabel(ev) {
        return `Age ${ev.age} · ${MONTHS[ev.month]}`;
    }

    const api = {
        CATEGORIES,
        CATALOG,
        MITIGATIONS,
        EXCESS_GROWTH,
        MAX_EVENTS_PER_YEAR,
        makeRng,
        newSeed,
        generateEvents,
        excludedEventIds,
        inapplicableMitigationIds,
        describeExclusions,
        simulate,
        eventsNearIndex,
        eventsInWindow,
        describeImpact,
        whenLabel,
        fmtMoney,
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.FireChaos = api;
})(globalThis);

export {};
