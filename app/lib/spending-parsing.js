/* Spending statement parsing (Chase, Capital One, per-transaction CSV).
   Split from csv-import.js; loaded as a classic script after it.
*/

const _CHASE_CAT_MAP = {
    automotive: 'transport',
    'bills & utilities': 'utilities',
    'food & drink': 'food',
    gas: 'transport',
    groceries: 'food',
    'health & wellness': 'healthcare',
    medical: 'healthcare',
    home: 'housing',
    travel: 'transport',
    entertainment: 'discretionary',
    shopping: 'discretionary',
    personal: 'discretionary',
};

// Keep in sync with CAPITALONE_CATEGORY_MAP in app/lib/finance-parsing.js —
// this file is browser-loaded (no bundler/require), so the two maps can't
// share a module; a mismatch here silently reclassifies transactions
// differently depending on which parser handled them. A parity test in
// tests covers both maps against the same category-key set.
const _C1_CAT_MAP = {
    'grocery store/supermarket': 'food',
    restaurant: 'food',
    'fast food': 'food',
    'other food & beverage': 'food',
    'coffee shops': 'food',
    'gas/automobile': 'transport',
    automotive: 'transport',
    'taxi/ride shares': 'transport',
    utilities: 'utilities',
    'phone/cable': 'utilities',
    internet: 'utilities',
    'health care': 'healthcare',
    dentist: 'healthcare',
    pharmacy: 'healthcare',
    doctor: 'healthcare',
    'rent payment': 'housing',
    'home improvement': 'housing',
    'hotel/resort': 'discretionary',
    entertainment: 'discretionary',
    merchandise: 'discretionary',
    clothing: 'discretionary',
    'online shopping': 'discretionary',
    travel: 'transport',
};

const _KEYWORD_MAP = [
    { keys: ['rent', 'lease', 'mortgage', 'hoa', 'apartment'], cat: 'housing' },
    {
        keys: [
            'electric',
            'water bill',
            'gas company',
            'internet',
            'comcast',
            'xfinity',
            'spectrum',
            'at&t',
            'verizon fios',
            't-mobile',
        ],
        cat: 'utilities',
    },
    {
        keys: [
            'grocery',
            'safeway',
            'kroger',
            'trader joe',
            'whole foods',
            'aldi',
            'publix',
            'costco',
            'walmart',
            'restaurant',
            'pizza',
            'burger',
            'mcdonald',
            'chipotle',
            'starbucks',
            'doordash',
            'grubhub',
            'ubereats',
            'instacart',
        ],
        cat: 'food',
    },
    {
        keys: [
            'shell ',
            'exxon',
            'bp ',
            'chevron',
            'mobil ',
            'speedway',
            'gas station',
            'fuel',
            'uber ',
            'lyft ',
            'parking',
            'toll',
            'auto repair',
            'jiffy lube',
            'firestone',
            'car wash',
        ],
        cat: 'transport',
    },
    {
        keys: [
            'pharmacy',
            'cvs ',
            'walgreens',
            'rite aid',
            'hospital',
            'medical',
            'dental',
            'vision',
            'kaiser',
            'urgent care',
        ],
        cat: 'healthcare',
    },
];

function _descToExpenseCategory(desc) {
    const lower = (desc || '').toLowerCase();
    for (const { keys, cat } of _KEYWORD_MAP) {
        if (keys.some((k) => lower.includes(k))) return cat;
    }
    return 'discretionary';
}

function _calcStatementMonths(dates) {
    if (!dates.length) return 1;
    const ts = dates.map((d) => new Date(d).getTime()).filter((t) => !isNaN(t));
    if (ts.length < 2) return 1;
    return Math.max(
        1,
        Math.round(
            (Math.max(...ts) - Math.min(...ts)) / (1000 * 60 * 60 * 24 * 30.44),
        ),
    );
}

function _applyStatementCategories(cats, months) {
    const m = months || 1;
    let applied = false;
    for (const [cat, total] of Object.entries(cats)) {
        if (total > 0 && state.expenses[cat] !== undefined) {
            state.expenses[cat] = Math.round(total / m);
            const el = document.getElementById(`exp-${cat}`);
            if (el) el.value = state.expenses[cat];
            applied = true;
        }
    }
    return applied;
}

function parseChaseStatement(rows) {
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const idxDate = headers.findIndex((h) => h.includes('transaction date'));
    const idxDesc = headers.findIndex((h) => h.includes('description'));
    const idxCat = headers.findIndex((h) => h === 'category');
    const idxAmt = headers.findIndex((h) => h === 'amount');
    if (idxAmt === -1) return 0;

    const cats = {
        housing: 0,
        utilities: 0,
        food: 0,
        transport: 0,
        healthcare: 0,
        discretionary: 0,
    };
    const dates = [];
    let imported = 0;

    for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (row.length < 3) continue;
        const amount = parseFloat(row[idxAmt]);
        if (isNaN(amount) || amount >= 0) continue;
        const charge = Math.abs(amount);
        imported++;
        if (idxDate !== -1 && row[idxDate]) dates.push(row[idxDate]);
        const rawCat =
            idxCat !== -1 ? (row[idxCat] || '').toLowerCase().trim() : '';
        const mappedCat = _CHASE_CAT_MAP[rawCat];
        if (mappedCat) {
            cats[mappedCat] += charge;
        } else {
            const desc = idxDesc !== -1 ? row[idxDesc] || '' : '';
            cats[_descToExpenseCategory(desc)] += charge;
        }
    }

    if (imported > 0) {
        const months = _calcStatementMonths(dates);
        _applyStatementCategories(cats, months);
    }
    return imported;
}

// ─── Per-transaction spending import (Expenses tab CSV upload) ────────────
// Client-side copy of finance-parsing.js's parseSpendingTransactions — kept
// in sync per the project's dual-copy convention (client can't require() the
// server CJS module directly since it's loaded via plain <script> tags).

function _sniffSpendingFormat(headerRowStr) {
    if (
        headerRowStr.includes('transaction date') &&
        headerRowStr.includes('amount') &&
        (headerRowStr.includes('memo') || headerRowStr.includes('description'))
    ) {
        return 'chase';
    }
    if (
        headerRowStr.includes('card no.') &&
        headerRowStr.includes('debit') &&
        headerRowStr.includes('credit')
    ) {
        return 'capitalone';
    }
    return 'generic';
}

function matchMerchantOverride(merchant, overrides) {
    if (!overrides) return null;
    const lower = (merchant || '').toLowerCase();
    for (const [keyword, cat] of Object.entries(overrides)) {
        if (keyword && lower.includes(keyword.toLowerCase())) return cat;
    }
    return null;
}

function parseSpendingTransactions(rows, overrides = {}) {
    if (!rows || rows.length < 2) return [];
    const headerRowStr = rows[0].join(',').toLowerCase();
    const format = _sniffSpendingFormat(headerRowStr);
    const headers = rows[0].map((h) => h.trim().toLowerCase());

    const findIdx = (candidates) =>
        headers.findIndex((h) => candidates.some((c) => h.includes(c)));
    const idxDate = findIdx(['transaction date', 'date']);
    const idxDesc = findIdx(['description', 'memo', 'merchant', 'payee']);
    const idxCat = headers.findIndex((h) => h === 'category');
    const idxAmount = headers.findIndex((h) => h === 'amount');
    const idxDebit = headers.indexOf('debit');

    const txns = [];
    for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length < 2) continue;

        let amount;
        if (format === 'chase' && idxAmount !== -1) {
            const raw = parseFloat(row[idxAmount]);
            if (isNaN(raw) || raw >= 0) continue;
            amount = Math.abs(raw);
        } else if (format === 'capitalone' && idxDebit !== -1) {
            const raw = parseFloat(row[idxDebit]);
            if (isNaN(raw) || raw <= 0) continue;
            amount = raw;
        } else {
            const raw = idxAmount !== -1 ? parseFloat(row[idxAmount]) : NaN;
            if (isNaN(raw) || raw === 0) continue;
            amount = Math.abs(raw);
        }

        const merchant = idxDesc !== -1 ? (row[idxDesc] || '').trim() : '';
        if (!merchant) continue;
        const date = idxDate !== -1 ? (row[idxDate] || '').trim() : '';
        const rawCat =
            idxCat !== -1 ? (row[idxCat] || '').toLowerCase().trim() : '';

        let category = matchMerchantOverride(merchant, overrides);
        if (!category && format === 'chase' && _CHASE_CAT_MAP[rawCat]) {
            category = _CHASE_CAT_MAP[rawCat];
        }
        if (!category && format === 'capitalone') {
            for (const [key, val] of Object.entries(_C1_CAT_MAP)) {
                if (rawCat.includes(key)) {
                    category = val;
                    break;
                }
            }
        }
        if (!category) category = _descToExpenseCategory(merchant);

        txns.push({
            id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            date,
            merchant,
            amount: Math.round(amount * 100) / 100,
            category,
        });
    }
    return txns;
}

function parseCapitalOneStatement(rows) {
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const idxDate = headers.findIndex((h) => h.includes('transaction date'));
    const idxDesc = headers.findIndex((h) => h.includes('description'));
    const idxCat = headers.findIndex((h) => h === 'category');
    const idxDebit = headers.indexOf('debit');
    if (idxDebit === -1) return 0;

    const cats = {
        housing: 0,
        utilities: 0,
        food: 0,
        transport: 0,
        healthcare: 0,
        discretionary: 0,
    };
    const dates = [];
    let imported = 0;

    for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (row.length <= idxDebit) continue;
        const debit = parseFloat(row[idxDebit]);
        if (isNaN(debit) || debit <= 0) continue;
        imported++;
        if (idxDate !== -1 && row[idxDate]) dates.push(row[idxDate]);
        const rawCat =
            idxCat !== -1 ? (row[idxCat] || '').toLowerCase().trim() : '';
        let mapped = null;
        for (const [key, val] of Object.entries(_C1_CAT_MAP)) {
            if (rawCat.includes(key)) {
                mapped = val;
                break;
            }
        }
        if (mapped) {
            cats[mapped] += debit;
        } else {
            const desc = idxDesc !== -1 ? row[idxDesc] || '' : '';
            cats[_descToExpenseCategory(desc)] += debit;
        }
    }

    if (imported > 0) {
        const months = _calcStatementMonths(dates);
        _applyStatementCategories(cats, months);
    }
    return imported;
}

export {
    parseChaseStatement,
    matchMerchantOverride,
    parseSpendingTransactions,
    parseCapitalOneStatement,
};

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, {
    parseChaseStatement,
    matchMerchantOverride,
    parseSpendingTransactions,
    parseCapitalOneStatement,
});
