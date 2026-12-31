/* Chaos mode: applying a generated event timeline to the projection.
   Split from chaos-events.js; load before it (after chaos-mitigations.js).
*/
/* global module, require */
(function (root) {
    'use strict';

    const MITIGATIONS =
        typeof module !== 'undefined' && module.exports
            ? require('./chaos-mitigations.js')
            : root.FireChaosMitigations;

    // Real (above-inflation) growth. The projection is in today's dollars,
    // so a cost that rises with inflation is already flat on the chart;
    // these are the costs that have historically outrun it.
    const EXCESS_GROWTH = {
        rent: 0.01, // rent hikes: ~1%/yr over CPI
        kids: 0.01, // raising a child (education, care, health): ~1%/yr over CPI
        care: 0.03, // elder / home care: ~3%/yr over CPI
        insurance: 0.02, // premium hikes after a claim
        medical: 0.02, // medical bills: ~2%/yr over CPI
        vet: 0.02, // vet bills
    };

    /**
     * Real-terms projection of one path with life events applied. Mirrors
     * the base loop in projections.js (accumulate, then cash-first
     * withdrawals once retired) so with no events and no mitigations it
     * reproduces it exactly. Mutates nothing; returns per-event impacts.
     *
     * Accounting (all in today's dollars, like the chart):
     *  - one-time amounts land in their year, then compound with the rest
     *    of the portfolio; medical/vet bills grow ~2%/yr above inflation
     *  - recurring amounts change yearly savings (or, once retired, the
     *    yearly withdrawal) for their duration; rent, child costs, care and
     *    insurance escalate above inflation (EXCESS_GROWTH)
     *  - active mitigations shrink the covered part of a hit and charge
     *    their premium every year
     */
    function simulate({
        events,
        startNW,
        cashFraction = 0,
        realReturn,
        savings,
        annualExpenses,
        spending = annualExpenses,
        currentAge,
        retireAge,
        span,
        inflation = 0,
        mitigations = [],
    }) {
        // A month without a paycheck costs that month's savings plus the
        // living costs now paid from the portfolio: actual spending, not the
        // tax-padded annualExpenses used for the FIRE number (no paycheck,
        // no income tax on it).
        const income = Math.max(0, savings) + Math.max(0, spending);
        const active = MITIGATIONS.filter((m) => mitigations.includes(m.id));
        const premium = active.reduce((sum, m) => sum + m.premium, 0);
        const byYear = {};
        (events || []).forEach((ev) => {
            (byYear[ev.yearIndex] = byYear[ev.yearIndex] || []).push(ev);
        });
        const flows = []; // { annual, startYr, untilYr, g }
        const impacts = {};
        let savedTotal = 0;

        let nw = startNW;
        let cash = null;
        let invested = null;
        let depletionAge = null;
        const nwData = [];

        for (let yr = 0; yr <= span; yr++) {
            const age = currentAge + yr;
            nwData.push(Math.round(cash !== null ? cash + invested : nw));
            if (yr >= span) break;
            const retired = age >= retireAge;
            const yearsToRetire = Math.max(retireAge - age, 0);

            // Resolve this year's events into a lump sum + new recurring flows.
            let lump = 0;
            (byYear[yr] || []).forEach((ev) => {
                const o = ev.outcome;
                const curNW = cash !== null ? cash + invested : nw;
                const costG = EXCESS_GROWTH[ev.costGrowth] || 0;
                let cost = (o.cost || 0) * Math.pow(1 + costG, yr);
                let lostIncome =
                    o.incomeMonths && !retired
                        ? (income * o.incomeMonths) / 12
                        : 0;
                // Mitigations: the best cover for each part of the hit.
                const covering = active.filter((m) =>
                    m.covers.includes(ev.defId),
                );
                const best = (part) =>
                    covering
                        .filter((m) => m.part === part)
                        .reduce((r, m) => Math.max(r, m.reduction), 0);
                const saved = cost * best('cost') + lostIncome * best('income');
                cost *= 1 - best('cost');
                lostIncome *= 1 - best('income');
                savedTotal += saved;

                let evLump = (o.gain || 0) - cost - lostIncome;
                if (o.nwPct) evLump += Math.max(curNW, 0) * o.nwPct;
                let annualTotal = 0;
                let yrs = 0;
                const g = o.annual ? EXCESS_GROWTH[ev.flowGrowth] || 0 : 0;
                if (o.annual) {
                    yrs = Math.min(
                        o.years === null || o.years === undefined
                            ? yearsToRetire
                            : o.years,
                        span - yr,
                    );
                    if (yrs > 0) {
                        flows.push({
                            annual: o.annual,
                            startYr: yr,
                            untilYr: yr + yrs,
                            g,
                        });
                        for (let k = 0; k < yrs; k++)
                            annualTotal += o.annual * Math.pow(1 + g, k);
                    }
                }
                lump += evLump;
                impacts[ev.id] = {
                    lump: Math.round(evLump),
                    annual: o.annual || 0,
                    years: yrs,
                    ongoing: (o.years || 0) >= 99,
                    growth: g,
                    inflation,
                    saved: Math.round(saved),
                    mitigatedBy: covering.map((m) => m.label),
                    total: Math.round(evLump + annualTotal),
                };
            });
            const flow =
                flows
                    .filter((f) => yr >= f.startYr && yr < f.untilYr)
                    .reduce(
                        (sum, f) =>
                            sum + f.annual * Math.pow(1 + f.g, yr - f.startYr),
                        0,
                    ) - premium;

            if (!retired) {
                nw = nw * (1 + realReturn) + savings + flow + lump;
            } else {
                if (cash === null) {
                    cash = nw * cashFraction;
                    invested = nw * (1 - cashFraction);
                }
                // Same cash-first rule as projections.js; a negative "expense"
                // (net windfall) simply lands in cash.
                const expense = annualExpenses - flow - lump;
                const totalBefore = cash + invested;
                const cashDrawn = Math.min(cash, expense);
                const rawInvested =
                    invested * (1 + realReturn) - (expense - cashDrawn);
                cash -= cashDrawn;
                invested = Math.max(0, rawInvested);
                if (
                    depletionAge === null &&
                    (totalBefore > 0 || expense > 0) &&
                    cash + rawInvested <= 0
                )
                    depletionAge = age + 1;
            }
        }
        return {
            nwData,
            impacts,
            depletionAge,
            savedTotal: Math.round(savedTotal),
            premiumTotal: Math.round(premium * span),
        };
    }

    const api = { EXCESS_GROWTH, simulate };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.FireChaosSimulate = api;
})(globalThis);

export {};
