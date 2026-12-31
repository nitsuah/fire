/* ==========================================================================
   chaos-catalog-life.js — Housing, auto, windfall, legal and follow-up events
   of the life-event catalog (see chaos-catalog.js for the field guide).
   Data only. Load before chaos-catalog.js.

   UMD like chaos-catalog.js: browser global `FireChaosCatalogLife`,
   CommonJS for tests.
   ========================================================================== */

/* global module */
(function (root) {
    'use strict';

    const CATALOG = [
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
    else root.FireChaosCatalogLife = CATALOG;
})(globalThis);

export {};
