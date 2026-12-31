/* ==========================================================================
   tables/diversification-tips.js — Diversification tip catalogue used by
   renderDiversificationSuggestions in tables/dashboard.js
   ========================================================================== */

// Diversification Tip Tiles - Data-driven suggestions with curated resources
// Each tip's check and message receive the context object built by
// renderDiversificationSuggestions, including the imported positions.
// Shared page helpers used here, defined by earlier or startup scripts and
// only called at render time: isSettledCash, BROAD_MARKET_FUNDS, escHtml.

// Holdings that are 20% or more of the portfolio, ignoring cash and broad funds.
function divsConcentratedPositions(positions, totalPortfolioValue) {
    return positions
        .map((pos) => ({
            pos,
            weight: ((pos.value || 0) / totalPortfolioValue) * 100,
        }))
        .filter(
            ({ pos, weight }) =>
                weight >= 20 &&
                !isSettledCash(pos) &&
                !BROAD_MARKET_FUNDS.has(String(pos.symbol || '').toUpperCase()),
        );
}

// Years of expenses covered by cash and CDs.
function divsCashBufferYears({ cdsPct, cashPct, nw, annualExpenses }) {
    if (!(annualExpenses > 0)) return Infinity;
    return ((cashPct / 100) * nw + (cdsPct / 100) * nw) / annualExpenses;
}

const DIVERSIFICATION_TIPS = [
    {
        id: 'high-cash',
        title: 'High Cash Allocation',
        icon: '💵',
        check: ({ cashPct }) => cashPct > 30,
        severity: 'info',
        message: ({ cashPct }) =>
            `Cash is ${cashPct.toFixed(0)}% of NW — consider deploying into higher-yield CDs or index funds.`,
        links: [
            {
                label: 'CD Ladder Strategy',
                url: 'https://www.investopedia.com/terms/c/cdladder.asp',
                external: true,
            },
            {
                label: 'High-Yield Savings vs CDs',
                url: 'https://www.nerdwallet.com/article/banking/cd-vs-savings-account',
                external: true,
            },
        ],
    },
    {
        id: 'high-equity',
        title: 'Equity Concentration Risk',
        icon: '📈',
        check: ({ eqPct }) => eqPct > 70,
        severity: 'warning',
        message: ({ eqPct }) =>
            `Equities are ${eqPct.toFixed(0)}% of NW — bonds or CD exposure could reduce volatility.`,
        links: [
            {
                label: 'Asset Allocation Models',
                url: 'https://www.vanguard.com/learn/asset-allocation',
                external: true,
            },
            {
                label: 'Bond ETF Guide',
                url: 'https://www.etf.com/etfanalytics/etf-finder',
                external: true,
            },
        ],
    },
    {
        id: 'low-equity',
        title: 'Low Equity Exposure',
        icon: '📉',
        check: ({ nw, eqPct }) => eqPct < 30 && nw > 50000,
        severity: 'info',
        message: ({ eqPct }) =>
            `Equities are only ${eqPct.toFixed(0)}% of NW — long-term FIRE typically needs more equity growth.`,
        links: [
            {
                label: 'Total Market Index Funds',
                url: 'https://www.bogleheads.org/wiki/Three-fund_portfolio',
                external: true,
            },
            {
                label: 'FIRE Portfolio Construction',
                url: 'https://earlyretirementnow.com/safe-withdrawal-rates/',
                external: true,
            },
        ],
    },
    {
        id: 'high-cds',
        title: 'Heavy Fixed Income',
        icon: '💿',
        check: ({ cdsPct }) => cdsPct > 40,
        severity: 'info',
        message: ({ cdsPct }) =>
            `CDs are ${cdsPct.toFixed(0)}% of NW — solid fixed income, but ensure enough equity for long-term growth.`,
        links: [
            {
                label: 'CD Ladder Calculator',
                url: 'https://www.bankrate.com/cd-ladder-calculator',
                external: true,
            },
        ],
    },
    {
        id: 'no-real-estate',
        title: 'Missing Real Estate',
        icon: '🏠',
        check: ({ nw, rePct }) => rePct === 0 && nw > 100000,
        severity: 'info',
        message: () =>
            `No real estate in portfolio — property can diversify away from market correlation.`,
        links: [
            {
                label: 'REITs vs Direct Property',
                url: 'https://www.investopedia.com/articles/investing/092915/reits-vs-rental-property.asp',
                external: true,
            },
            {
                label: 'Real Estate Crowdfunding',
                url: 'https://www.forbes.com/advisor/investing/real-estate-crowdfunding/',
                external: true,
            },
        ],
    },
    {
        id: 'single-stock',
        title: 'Single-Stock Concentration',
        icon: '⚠️',
        check: ({ positions, totalPortfolioValue }) => {
            if (!totalPortfolioValue || totalPortfolioValue <= 0) return false;
            return (
                divsConcentratedPositions(positions, totalPortfolioValue)
                    .length > 0
            );
        },
        severity: 'warning',
        message: ({ positions, totalPortfolioValue }) => {
            const concentrated = divsConcentratedPositions(
                positions,
                totalPortfolioValue,
            ).map(
                ({ pos, weight }) =>
                    `${escHtml(pos.symbol)} (${weight.toFixed(1)}%)`,
            );
            return concentrated.length === 1
                ? `${concentrated[0]} makes up more than 20% of your equity — a single stock that large increases concentration risk.`
                : `${concentrated.join(', ')} exceed 20% each — concentration risk detected.`;
        },
        links: [
            {
                label: 'Diversification Benefits',
                url: 'https://www.investopedia.com/terms/d/diversification.asp',
                external: true,
            },
            {
                label: 'Tax-Efficient Rebalancing',
                url: 'https://www.bogleheads.org/wiki/Tax-efficient_fund_placement',
                external: true,
            },
        ],
    },
    {
        id: 'no-international',
        title: 'No International Exposure',
        icon: '🌍',
        check: ({ positions, totalPortfolioValue }) => {
            if (!totalPortfolioValue || totalPortfolioValue <= 0) return false;
            let hasIntl = false;
            for (const pos of positions) {
                const sym = pos.symbol || '';
                const desc = pos.description || '';
                // Common international ETF tickers
                if (
                    [
                        'VT',
                        'VXUS',
                        'VEU',
                        'IXUS',
                        'IEFA',
                        'IEMG',
                        'VWO',
                        'VEA',
                    ].includes(sym) ||
                    desc.toLowerCase().includes('international') ||
                    desc.toLowerCase().includes('emerging') ||
                    desc.toLowerCase().includes('ex-us') ||
                    desc.toLowerCase().includes('ex us') ||
                    desc.toLowerCase().includes('global') ||
                    desc.toLowerCase().includes('world')
                ) {
                    hasIntl = true;
                    break;
                }
            }
            return !hasIntl && totalPortfolioValue > 10000;
        },
        severity: 'info',
        message: () =>
            `No international equities detected — global diversification reduces country-specific risk.`,
        links: [
            {
                label: 'Total International ETFs',
                url: 'https://etfdb.com/etfs/total-international/',
                external: true,
            },
            {
                label: 'Why Global Diversification',
                url: 'https://www.bogleheads.org/wiki/International_diversification',
                external: true,
            },
        ],
    },
    {
        id: 'emergency-fund',
        title: 'Emergency Fund Watcher',
        icon: '🛟',
        check: ({ monthlyExpenses, cashMonths }) =>
            monthlyExpenses > 0 && cashMonths < 6,
        severity: ({ cashMonths }) => (cashMonths < 3 ? 'warning' : 'info'),
        message: ({ cashMonths }) =>
            `Liquid cash covers about ${cashMonths.toFixed(1)} months of expenses — 3–6 months is the usual safety net before investing the rest.`,
        links: [
            {
                label: 'How Big Should It Be?',
                url: 'https://www.investopedia.com/terms/e/emergency_fund.asp',
                external: true,
            },
        ],
    },
    {
        id: 'savings-rate',
        title: 'Savings Rate Check',
        icon: '🏦',
        // Uses total income (salary + interest/yield + side hustle), not
        // salary alone — with little or no salary (between jobs, retired)
        // salary-only math gave absurd rates like -2,440,000%. Skipped once
        // FIRE is reached: in drawdown, savings rate is no longer the goal.
        check: ({ grossIncome, annualExpenses, fireReached }) =>
            !fireReached &&
            grossIncome > 0 &&
            annualExpenses > 0 &&
            (grossIncome - annualExpenses) / grossIncome < 0.15,
        severity: ({ grossIncome, annualExpenses }) =>
            grossIncome - annualExpenses < 0 ? 'warning' : 'info',
        message: ({ grossIncome, annualExpenses }) =>
            `Your rough savings rate is ${(((grossIncome - annualExpenses) / grossIncome) * 100).toFixed(0)}% (all income — salary, interest and side hustle — vs. expenses incl. tax drag). Rates above ~20% shorten the road to FIRE dramatically.`,
        links: [
            {
                label: 'Savings Rate & FIRE',
                url: 'https://www.investopedia.com/terms/s/savings-rate.asp',
                external: true,
            },
        ],
    },
    {
        id: 'cd-maturing-soon',
        title: 'CD Maturing Soon',
        icon: '⏰',
        check: ({ cdsSoon }) => cdsSoon.length > 0,
        severity: 'info',
        message: ({ cdsSoon }) =>
            `${cdsSoon.length} CD${cdsSoon.length === 1 ? ' matures' : 's mature'} within 60 days — decide now whether to roll over, ladder, or redeploy so the cash isn't left idle.`,
        links: [
            {
                label: 'CD Ladder Strategy',
                url: 'https://www.investopedia.com/terms/c/cdladder.asp',
                external: true,
            },
        ],
    },
    {
        id: 'cd-maturity-concentration',
        title: 'CD Maturity Concentration',
        icon: '📊',
        check: ({ cds }) => {
            if (!cds || cds.length < 3) return false;
            const now = Date.now();
            // Get all future CDs with their maturity dates and principal
            const futureCds = cds
                .map((cd) => ({
                    maturity: new Date(cd.maturity).getTime(),
                    principal: cd.principal || 0,
                }))
                .filter((cd) => cd.maturity >= now)
                .sort((a, b) => a.maturity - b.maturity);
            if (futureCds.length < 3) return false;
            const totalValue = futureCds.reduce(
                (sum, cd) => sum + cd.principal,
                0,
            );
            if (totalValue === 0) return false;
            // Sliding 90-day window: check if any window has >60% of total CD value
            const windowMs = 90 * 86400000;
            for (let i = 0; i < futureCds.length; i++) {
                const windowStart = futureCds[i].maturity;
                const windowEnd = windowStart + windowMs;
                let windowValue = 0;
                for (
                    let j = i;
                    j < futureCds.length && futureCds[j].maturity <= windowEnd;
                    j++
                ) {
                    windowValue += futureCds[j].principal;
                }
                if (windowValue / totalValue > 0.6) {
                    const startDate = new Date(windowStart).toLocaleDateString(
                        undefined,
                        { month: 'short', day: 'numeric', year: 'numeric' },
                    );
                    const endDate = new Date(windowEnd).toLocaleDateString(
                        undefined,
                        { month: 'short', day: 'numeric', year: 'numeric' },
                    );
                    return {
                        windowStart: startDate,
                        windowEnd: endDate,
                        pct: ((windowValue / totalValue) * 100).toFixed(0),
                    };
                }
            }
            return false;
        },
        severity: 'warning',
        message: ({ cds }) => {
            // Recompute the check to get window details
            if (!cds || cds.length < 3) return '';
            const now = Date.now();
            const futureCds = cds
                .map((cd) => ({
                    maturity: new Date(cd.maturity).getTime(),
                    principal: cd.principal || 0,
                }))
                .filter((cd) => cd.maturity >= now)
                .sort((a, b) => a.maturity - b.maturity);
            if (futureCds.length < 3) return '';
            const totalValue = futureCds.reduce(
                (sum, cd) => sum + cd.principal,
                0,
            );
            if (totalValue === 0) return '';
            const windowMs = 90 * 86400000;
            for (let i = 0; i < futureCds.length; i++) {
                const windowStart = futureCds[i].maturity;
                const windowEnd = windowStart + windowMs;
                let windowValue = 0;
                for (
                    let j = i;
                    j < futureCds.length && futureCds[j].maturity <= windowEnd;
                    j++
                ) {
                    windowValue += futureCds[j].principal;
                }
                if (windowValue / totalValue > 0.6) {
                    const startDate = new Date(windowStart).toLocaleDateString(
                        undefined,
                        { month: 'short', day: 'numeric', year: 'numeric' },
                    );
                    const endDate = new Date(windowEnd).toLocaleDateString(
                        undefined,
                        { month: 'short', day: 'numeric', year: 'numeric' },
                    );
                    const pct = ((windowValue / totalValue) * 100).toFixed(0);
                    return `More than ${pct}% of CD value matures between ${startDate} and ${endDate} — reinvestment timing risk. Consider staggering maturities.`;
                }
            }
            return '';
        },
        links: [
            {
                label: 'CD Ladder Strategy',
                url: 'https://www.investopedia.com/terms/c/cdladder.asp',
                external: true,
            },
            {
                label: 'Reinvestment Risk',
                url: 'https://www.investopedia.com/terms/r/reinvestment-risk.asp',
                external: true,
            },
        ],
    },
    {
        id: 'early-retirement-cash-buffer',
        title: 'Early-Retirement Cash Buffer',
        icon: '🛡️',
        check: (ctx) =>
            ctx.fireReached &&
            ctx.annualExpenses > 0 &&
            divsCashBufferYears(ctx) < 2,
        severity: 'warning',
        message: (ctx) => {
            if (!ctx.fireReached || ctx.annualExpenses <= 0) return '';
            const bufferYears = divsCashBufferYears(ctx);
            const shortfallYears = (2 - bufferYears).toFixed(1);
            return `Cash + CDs cover only ${bufferYears.toFixed(1)} years of expenses (shortfall: ${shortfallYears} years to reach 2-year buffer). Sequence-of-returns risk is highest in early retirement. This is general guidance, not personalized financial advice.`;
        },
        links: [
            {
                label: 'Sequence of Returns Risk',
                url: 'https://www.investopedia.com/terms/s/sequence-risk.asp',
                external: true,
            },
            {
                label: 'Cash Buffer in Retirement',
                url: 'https://www.kitces.com/blog/cash-reserve-bucket-strategy-retirement-distribution-planning/',
                external: true,
            },
        ],
    },
    {
        id: 'aggressive-swr',
        title: 'Aggressive Withdrawal Rate',
        icon: '🎯',
        check: ({ swr }) => swr > 4.5,
        severity: 'warning',
        message: ({ swr }) =>
            `Your safe withdrawal rate is set to ${swr}% — above the classic 4% rule, which raises the risk of running out in a long retirement.`,
        links: [
            {
                label: 'The 4% Rule',
                url: 'https://www.investopedia.com/terms/f/four-percent-rule.asp',
                external: true,
            },
        ],
    },
    {
        id: 'crypto-share',
        title: 'Crypto Share of Net Worth',
        icon: '🪙',
        check: ({ cryptoPct }) => cryptoPct > 10,
        severity: 'info',
        message: ({ cryptoPct }) =>
            `Crypto is ${cryptoPct.toFixed(0)}% of net worth — high volatility; many planners cap speculative assets around 5–10%.`,
        links: [
            {
                label: 'Rebalancing Basics',
                url: 'https://www.investopedia.com/terms/r/rebalancing.asp',
                external: true,
            },
        ],
    },
    {
        id: 'metals-share',
        title: 'Precious Metals Share',
        icon: '🥇',
        check: ({ metalsPct }) => metalsPct > 10,
        severity: 'info',
        message: ({ metalsPct }) =>
            `Precious metals are ${metalsPct.toFixed(0)}% of net worth — they pay no income and can stay flat for years; many planners keep them around 5–10%.`,
        links: [
            {
                label: 'Rebalancing Basics',
                url: 'https://www.investopedia.com/terms/r/rebalancing.asp',
                external: true,
            },
        ],
    },
];

export { DIVERSIFICATION_TIPS };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, { DIVERSIFICATION_TIPS });
