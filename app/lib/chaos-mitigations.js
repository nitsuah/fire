/* ==========================================================================
   chaos-mitigations.js — The coverage catalog used by chaos-events.js
   Data only. Load before chaos-events.js.

   UMD like chaos-catalog.js: browser global `FireChaosMitigations`,
   CommonJS for tests.
   ========================================================================== */

/* global module */
(function (root) {
    'use strict';

    // 🛡️ Mitigations: coverage people can buy or set up ahead of time.
    // reduction = share of the covered cost removed (0 = pays it from
    // savings without debt, no net-worth change); part = which part of the
    // hit it shrinks; premium = real yearly cost, charged every year when on.
    const MITIGATIONS = [
        {
            id: 'pet-insurance',
            icon: '🐾',
            label: 'Pet insurance',
            covers: ['cat-cancer', 'dog-surgery'],
            reduction: 0.8,
            part: 'cost',
            premium: 600,
            tip: 'Accident-and-illness plans usually reimburse 70–90% of vet bills after the deductible. Enroll while pets are young: pre-existing conditions are excluded.',
        },
        {
            id: 'health-oop',
            icon: '🩺',
            label: 'Low out-of-pocket health plan or a funded HSA',
            covers: [
                'gallbladder',
                'er-visit',
                'major-illness',
                'joint-replacement',
            ],
            reduction: 0.5,
            part: 'cost',
            premium: 1200,
            tip: 'A lower out-of-pocket maximum caps the big bills; an HSA pays them with pre-tax money. Check the in-network OOP max, not just the premium.',
        },
        {
            id: 'disability',
            icon: '🛟',
            label: 'Long-term disability insurance',
            covers: ['major-illness'],
            reduction: 0.6,
            part: 'income',
            premium: 900,
            tip: 'Replaces ~60% of pay if illness keeps you out of work for months. Often cheap or free through an employer.',
        },
        {
            id: 'dental',
            icon: '🦷',
            label: 'Dental insurance or a discount plan',
            covers: ['dental'],
            reduction: 0.5,
            part: 'cost',
            premium: 420,
            tip: 'Most plans pay ~50% of major work like crowns and implants, after a waiting period and up to an annual maximum.',
        },
        {
            id: 'umbrella',
            icon: '☂️',
            label: 'Umbrella liability policy',
            covers: ['lawsuit'],
            reduction: 0.9,
            part: 'cost',
            premium: 300,
            tip: '$1M of extra liability coverage typically costs a few hundred dollars a year, and matters more as net worth grows.',
        },
        {
            id: 'water-rider',
            icon: '💧',
            label: 'Water-backup / flood coverage',
            covers: ['water-damage'],
            reduction: 0.7,
            part: 'cost',
            premium: 180,
            tip: 'Standard home and renters policies exclude sewer backup and floods. A rider or NFIP policy closes the gap.',
        },
        {
            id: 'gap-insurance',
            icon: '🚗',
            label: 'Gap insurance + good liability limits',
            covers: ['car-accident'],
            reduction: 0.5,
            part: 'cost',
            premium: 120,
            tip: 'Gap pays the loan balance when a financed car is totaled for less than you owe.',
        },
        {
            id: 'credit-freeze',
            icon: '🔒',
            label: 'Credit freeze + account alerts',
            covers: ['identity-theft'],
            reduction: 0.8,
            part: 'cost',
            premium: 0,
            tip: 'Free at all three bureaus. Add transaction alerts and never wire money on a phone or email request.',
        },
        {
            id: 'safe-harbor',
            icon: '🧾',
            label: 'Safe-harbor tax withholding',
            covers: ['tax-bill'],
            reduction: 0.8,
            part: 'cost',
            premium: 0,
            tip: 'Withholding or paying estimates of at least 100% of last year’s tax (110% at higher incomes) avoids underpayment penalties.',
        },
        {
            id: 'emergency-fund',
            icon: '⛑️',
            label: '6-month emergency fund',
            covers: [
                'job-loss',
                'pay-cut',
                'car-repair',
                'new-car',
                'roof-hvac',
            ],
            reduction: 0,
            part: 'cost',
            premium: 0,
            tip: 'Doesn’t make the bill smaller, but you pay it from cash instead of credit cards or selling investments in a downturn.',
        },
    ];

    if (typeof module !== 'undefined' && module.exports)
        module.exports = MITIGATIONS;
    else root.FireChaosMitigations = MITIGATIONS;
})(globalThis);

export {};
