/* ==========================================================================
   example-figures.mjs — which shown figures are still the shipped examples
   (#679). Loads as-is under Node (module.exports) and in the browser.
   ========================================================================== */
import { DEFAULT_PROJECTION } from './quick-start-facts.mjs';

const DEFAULT_GROSS_INCOME = 100000;
const DEFAULT_EXPENSES = {
    housing: 1500,
    utilities: 250,
    food: 400,
    transport: 300,
    healthcare: 150,
    discretionary: 500,
};

// Returns the groups still at their example values. Editing any one value
// in a group, or confirming the figures, clears it.
function exampleFigures(state) {
    const s = state || {};
    if (s.assumptionsConfirmed === true) return [];
    const groups = [];
    if (s.taxGrossIncome === DEFAULT_GROSS_INCOME) groups.push('income');
    const expenses = s.expenses || {};
    const insurances = s.insurances || {};
    if (
        Object.keys(DEFAULT_EXPENSES).every(
            (k) => expenses[k] === DEFAULT_EXPENSES[k],
        ) &&
        !insurances.car?.amt &&
        !insurances.home?.amt
    )
        groups.push('spending');
    const projection = s.projectionSettings || {};
    const defaults = DEFAULT_PROJECTION;
    if (
        Object.keys(defaults).every(
            (k) => projection[k] === undefined || projection[k] === defaults[k],
        )
    )
        groups.push('growth assumptions');
    return groups;
}

export { DEFAULT_GROSS_INCOME, DEFAULT_EXPENSES, exampleFigures };

// Temporary bridge for the classic page scripts (#568).
if (typeof window !== 'undefined')
    window.FireExampleFigures = {
        DEFAULT_GROSS_INCOME,
        DEFAULT_EXPENSES,
        exampleFigures,
    };
