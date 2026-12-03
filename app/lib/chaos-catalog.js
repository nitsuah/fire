/* ==========================================================================
   chaos-catalog.js — The life-event catalog used by chaos-events.js
   Data only. Load before chaos-events.js.
   
   UMD like chaos-events.js: browser global `FireChaosCatalog`, CommonJS
   for tests.
   ========================================================================== */

/* global module */
(function (root) {
    'use strict';

    // Outcome fields (all real, today's dollars — the projection is real-terms):
    //   cost          one-time cost
    //   gain          one-time gain
    //   incomeMonths  months of income lost (income ≈ annual savings + annual
    //                 expenses); 0 once retired
    //   annual        recurring change to yearly cash flow (negative = cost)
    //   years         how long `annual` lasts; null = until retirement
    //   nwPct         one-time fraction of net worth (e.g. -0.2 for a divorce)
    //   w             relative weight when picking the outcome
    //
    // rate: life-average chance per year while inside [ageMin, ageMax].
    // max: lifetime cap. gap: minimum years between repeats.
    // working: only happens before the retirement age.
    // needsPaycheck: only while there is earned income to lose or grow
    //   (job loss, pay cut, bonus, RSUs); skipped for someone between jobs.
    // chain: follow-up events, e.g. a parent's care → funeral → inheritance.
    //   Each { id, chance, after: [minYears, maxYears] } is rolled when the
    //   event happens; rate 0 events only ever arrive through a chain.
    // flowGrowth: recurring costs that outpace inflation (see EXCESS_GROWTH).
    const CATALOG = [
        // ── Health ──────────────────────────────────────────────────────
        {
            id: 'gallbladder',
            icon: '🏥',
            label: 'Gallbladder surgery',
            category: 'health',
            rate: 0.008,
            ageMin: 30,
            max: 1,
            outcomes: [
                {
                    label: 'In-network, deductible already met',
                    cost: 2500,
                    w: 3,
                },
                { label: 'High-deductible plan', cost: 6000, w: 3 },
                {
                    label: 'Complications + extra hospital nights',
                    cost: 14000,
                    w: 1,
                },
            ],
        },
        {
            id: 'er-visit',
            icon: '🚑',
            label: 'ER visit / broken bone',
            category: 'health',
            rate: 0.04,
            max: 3,
            gap: 3,
            outcomes: [
                { label: 'Urgent care + X-ray', cost: 1200, w: 4 },
                { label: 'ER visit with a cast', cost: 3500, w: 3 },
                { label: 'Surgery to set the fracture', cost: 7500, w: 1 },
            ],
        },
        {
            id: 'dental',
            icon: '🦷',
            label: 'Dental emergency',
            category: 'health',
            rate: 0.05,
            max: 4,
            gap: 3,
            outcomes: [
                { label: 'Root canal + crown', cost: 1800, w: 4 },
                { label: 'Extraction + implant', cost: 4500, w: 2 },
                { label: 'Multiple implants', cost: 9000, w: 1 },
            ],
        },
        {
            id: 'major-illness',
            icon: '🎗️',
            label: 'Serious illness',
            category: 'health',
            rate: 0.006,
            ageMin: 35,
            max: 1,
            outcomes: [
                {
                    label: 'Treatment hits the out-of-pocket max',
                    cost: 9000,
                    w: 3,
                },
                {
                    label: 'OOP max + 3 months off work',
                    cost: 9000,
                    incomeMonths: 3,
                    w: 2,
                },
                {
                    label: 'OOP max + 6-month recovery',
                    cost: 9000,
                    incomeMonths: 6,
                    w: 1,
                },
            ],
        },
        {
            id: 'joint-replacement',
            icon: '🦿',
            label: 'Knee / hip replacement',
            category: 'health',
            rate: 0.012,
            ageMin: 55,
            max: 1,
            outcomes: [
                { label: 'Covered, deductible + PT copays', cost: 3500, w: 3 },
                { label: 'Out-of-network surgeon', cost: 7000, w: 2 },
            ],
        },
        // ── Pets ────────────────────────────────────────────────────────
        {
            id: 'cat-cancer',
            icon: '🐈',
            label: 'Cat cancer diagnosis',
            category: 'pets',
            rate: 0.012,
            max: 2,
            gap: 8,
            outcomes: [
                { label: 'Palliative care', cost: 1500, w: 3 },
                { label: 'Tumor removal surgery', cost: 5000, w: 2 },
                { label: 'Surgery + chemotherapy', cost: 10000, w: 1 },
            ],
        },
        {
            id: 'dog-surgery',
            icon: '🐕',
            label: 'Dog emergency surgery',
            category: 'pets',
            rate: 0.02,
            max: 3,
            gap: 4,
            outcomes: [
                { label: 'Swallowed a sock', cost: 3500, w: 3 },
                { label: 'Torn ACL repair', cost: 5500, w: 2 },
                { label: 'Spinal surgery', cost: 9000, w: 1 },
            ],
        },
        // ── Family ──────────────────────────────────────────────────────
        {
            id: 'wedding',
            chain: [{ id: 'child', chance: 0.45, after: [1, 4] }],
            icon: '💍',
            label: 'Wedding',
            category: 'family',
            rate: 0.03,
            ageMin: 24,
            ageMax: 40,
            max: 1,
            outcomes: [
                { label: 'Courthouse + party', cost: 5000, w: 2 },
                { label: 'Typical wedding', cost: 30000, w: 3 },
                { label: 'Big destination wedding', cost: 60000, w: 1 },
            ],
        },
        {
            id: 'child',
            flowGrowth: 'kids',
            chain: [{ id: 'childcare-ends', chance: 0.6, after: [4, 6] }],
            icon: '👶',
            label: 'Child birth',
            category: 'family',
            rate: 0.045,
            ageMin: 24,
            ageMax: 42,
            max: 3,
            gap: 2,
            outcomes: [
                {
                    label: 'Frugal parenting',
                    cost: 2500,
                    annual: -8000,
                    years: 18,
                    w: 2,
                },
                {
                    label: 'Typical costs (USDA average)',
                    cost: 3000,
                    annual: -12000,
                    years: 18,
                    w: 3,
                },
                {
                    label: 'Full-time daycare years',
                    cost: 4000,
                    annual: -16000,
                    years: 18,
                    w: 1,
                },
            ],
        },
        {
            id: 'divorce',
            icon: '💔',
            label: 'Divorce',
            category: 'family',
            rate: 0.006,
            ageMin: 28,
            ageMax: 65,
            max: 1,
            outcomes: [
                { label: 'Amicable split', cost: 8000, nwPct: -0.2, w: 2 },
                { label: 'Contested divorce', cost: 35000, nwPct: -0.35, w: 1 },
            ],
        },
        {
            id: 'parent-care',
            flowGrowth: 'care',
            chain: [{ id: 'funeral', chance: 0.6, after: [2, 6] }],
            icon: '🧓',
            label: 'Aging parent needs care',
            category: 'family',
            rate: 0.02,
            ageMin: 40,
            ageMax: 70,
            max: 1,
            outcomes: [
                {
                    label: 'Help with assisted living',
                    annual: -9000,
                    years: 4,
                    w: 3,
                },
                {
                    label: 'Parent moves in with you',
                    annual: -5000,
                    years: 6,
                    w: 2,
                },
                {
                    label: 'Full-time memory care help',
                    annual: -20000,
                    years: 3,
                    w: 1,
                },
            ],
        },
        {
            id: 'family-loan',
            icon: '🤝',
            label: 'Family loan never repaid',
            category: 'family',
            rate: 0.02,
            max: 2,
            gap: 5,
            outcomes: [
                { label: 'Covered a few months of rent', cost: 2500, w: 3 },
                { label: 'Bailed out a car loan', cost: 8000, w: 2 },
                { label: 'Paid off a sibling’s debt', cost: 15000, w: 1 },
            ],
        },
        {
            id: 'funeral',
            chain: [
                { id: 'inherit-house', chance: 0.25, after: [0, 1] },
                { id: 'inheritance', chance: 0.35, after: [0, 1] },
            ],
            icon: '⚱️',
            label: 'Family funeral costs',
            category: 'family',
            rate: 0.012,
            ageMin: 30,
            max: 2,
            gap: 5,
            outcomes: [
                { label: 'Cremation + memorial', cost: 6000, w: 3 },
                { label: 'Traditional burial', cost: 12000, w: 2 },
            ],
        },
        {
            id: 'inheritance',
            icon: '🕊️',
            label: 'Inheritance',
            category: 'family',
            positive: true,
            rate: 0.003,
            ageMin: 40,
            ageMax: 75,
            max: 1,
            outcomes: [
                { label: 'Modest estate share', gain: 15000, w: 3 },
                { label: 'Paid-off house sold', gain: 60000, w: 2 },
                { label: 'Large estate', gain: 200000, w: 1 },
            ],
        },
        // ── Career (pre-retirement only) ────────────────────────────────
        {
            id: 'job-loss',
            chain: [{ id: 'new-job', chance: 0.6, after: [0, 1] }],
            needsPaycheck: true,
            icon: '📉',
            label: 'Job loss',
            category: 'career',
            rate: 0.03,
            working: true,
            max: 3,
            gap: 4,
            outcomes: [
                { label: 'Rehired in ~2 months', incomeMonths: 2, w: 3 },
                { label: '6-month job search', incomeMonths: 6, w: 2 },
                {
                    label: 'Year-long search (after benefits)',
                    incomeMonths: 10,
                    w: 1,
                },
            ],
        },
        {
            id: 'new-job',
            icon: '🚀',
            label: 'New job / promotion',
            category: 'career',
            positive: true,
            rate: 0.045,
            working: true,
            max: 3,
            gap: 4,
            // Wages barely beat inflation, so a raise is a few good years,
            // not a permanent step up. Amounts are the extra *savings* kept
            // after lifestyle creep and taxes, not the raise itself.
            outcomes: [
                {
                    label: 'Lateral move with a signing bonus',
                    gain: 4000,
                    w: 3,
                },
                {
                    label: 'Promotion (raises stall after a few years)',
                    annual: 6000,
                    years: 5,
                    w: 2,
                },
                {
                    label: 'Big career jump + signing bonus',
                    gain: 5000,
                    annual: 10000,
                    years: 6,
                    w: 1,
                },
            ],
        },
        {
            id: 'bonus',
            needsPaycheck: true,
            icon: '🎁',
            label: 'Unexpected bonus',
            category: 'career',
            positive: true,
            rate: 0.07,
            working: true,
            max: 10,
            gap: 2,
            outcomes: [
                { label: 'Spot bonus', gain: 3000, w: 4 },
                { label: 'Strong year-end bonus', gain: 8000, w: 2 },
                { label: 'Record-year payout', gain: 20000, w: 1 },
            ],
        },
        {
            id: 'side-hustle',
            icon: '💡',
            label: 'Side hustle takes off',
            category: 'career',
            positive: true,
            rate: 0.02,
            working: true,
            max: 2,
            gap: 5,
            outcomes: [
                {
                    label: 'Steady weekend income',
                    annual: 6000,
                    years: 4,
                    w: 3,
                },
                { label: 'Breakout product', annual: 15000, years: 5, w: 1 },
            ],
        },
        {
            id: 'pay-cut',
            needsPaycheck: true,
            icon: '✂️',
            label: 'Pay cut / reduced hours',
            category: 'career',
            rate: 0.02,
            working: true,
            max: 2,
            gap: 5,
            outcomes: [
                {
                    label: 'Company-wide pay cut',
                    annual: -6000,
                    years: 2,
                    w: 3,
                },
                { label: 'Forced part-time', annual: -12000, years: 3, w: 1 },
            ],
        },
        {
            id: 'rsu',
            needsPaycheck: true,
            icon: '📈',
            label: 'Equity / RSUs pay off',
            category: 'career',
            positive: true,
            rate: 0.015,
            working: true,
            max: 2,
            gap: 4,
            outcomes: [
                { label: 'Small grant vests', gain: 15000, w: 3 },
                { label: 'Stock ran up', gain: 40000, w: 2 },
                { label: 'Startup acquisition', gain: 90000, w: 1 },
            ],
        },
        // ── Housing ─────────────────────────────────────────────────────
        {
            id: 'roof-hvac',
            icon: '🏠',
            label: 'Roof / HVAC replacement',
            category: 'housing',
            rate: 0.035,
            max: 3,
            gap: 8,
            outcomes: [
                { label: 'New HVAC system', cost: 9000, w: 3 },
                { label: 'New roof', cost: 15000, w: 2 },
                { label: 'Roof and HVAC together', cost: 24000, w: 1 },
            ],
        },
        {
            id: 'water-damage',
            icon: '💧',
            label: 'Water damage',
            category: 'housing',
            rate: 0.01,
            max: 2,
            gap: 6,
            outcomes: [
                { label: 'Burst pipe, insurance deductible', cost: 2500, w: 3 },
                { label: 'Partial coverage', cost: 12000, w: 2 },
                { label: 'Uninsured flood', cost: 35000, w: 1 },
            ],
        },
        {
            id: 'rent-hike',
            flowGrowth: 'rent',
            icon: '🏢',
            label: 'Rent hike / forced move',
            category: 'housing',
            rate: 0.04,
            max: 3,
            gap: 4,
            outcomes: [
                { label: 'Moving costs', cost: 4000, w: 3 },
                { label: 'Rent +$250/mo', annual: -3000, years: 5, w: 2 },
                {
                    label: 'Forced into a pricier area',
                    cost: 4000,
                    annual: -6000,
                    years: 5,
                    w: 1,
                },
            ],
        },
        // ── Auto ────────────────────────────────────────────────────────
        {
            id: 'car-accident',
            flowGrowth: 'insurance',
            icon: '🚗',
            label: 'Car accident',
            category: 'auto',
            rate: 0.03,
            max: 3,
            gap: 4,
            outcomes: [
                { label: 'Collision deductible', cost: 1000, w: 4 },
                {
                    label: 'At fault + premium hike',
                    cost: 2000,
                    annual: -1200,
                    years: 3,
                    w: 2,
                },
                {
                    label: 'Total loss, underwater on the loan',
                    cost: 12000,
                    w: 1,
                },
            ],
        },
        {
            id: 'car-repair',
            icon: '🔧',
            label: 'Major car repair',
            category: 'auto',
            rate: 0.05,
            max: 4,
            gap: 3,
            outcomes: [
                { label: 'Brakes + suspension', cost: 2500, w: 3 },
                { label: 'Transmission rebuild', cost: 4500, w: 2 },
                { label: 'Engine replacement', cost: 7000, w: 1 },
            ],
        },
        {
            id: 'new-car',
            icon: '🚙',
            label: 'Car needs replacing',
            category: 'auto',
            rate: 0.06,
            max: 4,
            gap: 6,
            outcomes: [
                { label: 'Reliable used car', cost: 8000, w: 3 },
                { label: 'New economy car', cost: 18000, w: 2 },
                { label: 'New SUV / truck', cost: 30000, w: 1 },
            ],
        },
        // ── Windfalls ───────────────────────────────────────────────────
        {
            id: 'windfall',
            icon: '🍀',
            label: 'Unexpected windfall',
            category: 'windfall',
            positive: true,
            rate: 0.03,
            max: 3,
            gap: 4,
            outcomes: [
                { label: 'Surprise tax refund', gain: 2000, w: 4 },
                { label: 'Sold a collection', gain: 8000, w: 2 },
                { label: 'Lottery / crypto moonshot', gain: 40000, w: 1 },
            ],
        },
        // ── Legal & money ───────────────────────────────────────────────
        {
            id: 'identity-theft',
            icon: '🕵️',
            label: 'Identity theft / scam',
            category: 'legal',
            rate: 0.012,
            max: 2,
            gap: 5,
            outcomes: [
                { label: 'Mostly recovered by the bank', cost: 500, w: 3 },
                { label: 'Partial loss', cost: 3000, w: 2 },
                { label: 'Wire scam, unrecoverable', cost: 9000, w: 1 },
            ],
        },
        {
            id: 'tax-bill',
            icon: '🧾',
            label: 'Surprise tax bill',
            category: 'legal',
            rate: 0.015,
            max: 2,
            gap: 4,
            outcomes: [
                { label: 'IRS underpayment notice', cost: 2500, w: 3 },
                { label: 'Audit + penalties', cost: 9000, w: 1 },
            ],
        },
        {
            id: 'lawsuit',
            icon: '⚖️',
            label: 'Lawsuit',
            category: 'legal',
            rate: 0.004,
            max: 1,
            outcomes: [
                { label: 'Settled out of court', cost: 8000, w: 2 },
                {
                    label: 'Judgment beyond insurance limits',
                    cost: 30000,
                    w: 1,
                },
            ],
        },
        // ── More good news (and the follow-ups) ─────────────────────────
        {
            id: 'inherit-house',
            icon: '🏡',
            label: 'Inherited a house',
            category: 'family',
            positive: true,
            rate: 0.002,
            ageMin: 28,
            max: 1,
            outcomes: [
                { label: 'Sold the paid-off house', gain: 220000, w: 2 },
                {
                    label: 'Moved in: no more rent (upkeep + taxes still due)',
                    cost: 6000,
                    annual: 15000,
                    years: 99,
                    w: 2,
                },
                {
                    label: 'Kept it as a rental',
                    cost: 9000,
                    annual: 11000,
                    years: 99,
                    w: 1,
                },
            ],
        },
        {
            id: 'childcare-ends',
            icon: '🎒',
            label: 'Kid starts school, daycare ends',
            category: 'family',
            positive: true,
            rate: 0,
            max: 3,
            outcomes: [
                {
                    label: 'Part-time care until middle school',
                    annual: 4000,
                    years: 12,
                    w: 2,
                },
                { label: 'Daycare bill gone', annual: 7000, years: 12, w: 1 },
            ],
        },
        {
            id: 'refinance',
            icon: '🏦',
            label: 'Refinanced at a lower rate',
            category: 'housing',
            positive: true,
            rate: 0.015,
            ageMin: 25,
            max: 2,
            gap: 6,
            outcomes: [
                {
                    label: 'Rate dropped ~1%',
                    cost: 3000,
                    annual: 2400,
                    years: 15,
                    w: 3,
                },
                {
                    label: 'Rate dropped ~2%',
                    cost: 4000,
                    annual: 4800,
                    years: 15,
                    w: 1,
                },
            ],
        },
        {
            id: 'car-paid-off',
            icon: '🔑',
            label: 'Car loan paid off',
            category: 'auto',
            positive: true,
            rate: 0.04,
            max: 3,
            gap: 5,
            outcomes: [
                {
                    label: 'Kept driving it, payment gone',
                    annual: 4200,
                    years: 4,
                    w: 3,
                },
                {
                    label: 'Paid-off car lasted for years',
                    annual: 5400,
                    years: 6,
                    w: 1,
                },
            ],
        },
        {
            id: 'roommate',
            icon: '🛋️',
            label: 'Took in a roommate',
            category: 'housing',
            positive: true,
            rate: 0.015,
            ageMin: 21,
            ageMax: 45,
            max: 2,
            gap: 4,
            outcomes: [
                { label: 'Spare room rented', annual: 7200, years: 3, w: 3 },
                {
                    label: 'House hack: rented the basement unit',
                    annual: 12000,
                    years: 4,
                    w: 1,
                },
            ],
        },
        {
            id: 'settlement',
            icon: '📬',
            label: 'Settlement or claim payout',
            category: 'windfall',
            positive: true,
            rate: 0.02,
            max: 3,
            gap: 3,
            outcomes: [
                { label: 'Class-action check', gain: 400, w: 4 },
                { label: 'Unclaimed property found', gain: 1500, w: 2 },
                {
                    label: 'Insurance claim paid out above the deductible',
                    gain: 6000,
                    w: 1,
                },
            ],
        },
        {
            id: 'family-gift',
            icon: '🎀',
            label: 'Gift from family',
            category: 'family',
            positive: true,
            rate: 0.012,
            ageMax: 50,
            max: 2,
            gap: 5,
            outcomes: [
                { label: 'Help with a big expense', gain: 5000, w: 3 },
                { label: 'Down-payment help', gain: 20000, w: 1 },
            ],
        },
    ];

    if (typeof module !== 'undefined' && module.exports)
        module.exports = CATALOG;
    else root.FireChaosCatalog = CATALOG;
})(globalThis);
