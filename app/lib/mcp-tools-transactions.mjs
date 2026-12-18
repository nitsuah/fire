/* ==========================================================================
   mcp-tools-transactions.mjs — Transaction MCP tool handlers.
   Native ES module, no Node built-ins — browser-safe.
   ========================================================================== */

import { detectRecurringCharges } from './recurring-charges.mjs';
import { computeNetWorthBreakdown } from './mcp-net-worth.mjs';
import { summarizeNetWorthHistory } from './net-worth-history.mjs';
import { MAX_PAGE_SIZE, pagingFingerprint } from './mcp-tools-helpers.mjs';

/**
 * Validates and parses a date string in YYYY-MM-DD format.
 * Returns a Date object or throws an error.
 */
function asDate(str, label) {
    if (!str) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        throw new Error(`${label} must be YYYY-MM-DD`);
    }
    const d = new Date(`${str}T00:00:00`);
    if (Number.isNaN(d.getTime())) {
        throw new Error(`${label} is not a real date`);
    }
    return d;
}

const DAY_MS = 1000 * 60 * 60 * 24;

/**
 * Handler for get_transactions tool.
 */
export function handleGetTransactions(state, toolArgs, options = {}) {
    const hashFn =
        typeof options.hasher === 'function'
            ? options.hasher
            : pagingFingerprint;
    const from = asDate(toolArgs.from, 'from');
    const to = asDate(toolArgs.to, 'to');
    if (from !== null && to !== null && from > to) {
        throw new Error('from must not be after to');
    }
    const category =
        typeof toolArgs.category === 'string' && toolArgs.category
            ? toolArgs.category.toLowerCase()
            : null;
    const merchant =
        typeof toolArgs.merchant === 'string' && toolArgs.merchant
            ? toolArgs.merchant.toLowerCase()
            : null;
    const limit =
        Number.isInteger(toolArgs.limit) && toolArgs.limit > 0
            ? Math.min(toolArgs.limit, MAX_PAGE_SIZE)
            : 200;

    // Validate offset
    const offset =
        toolArgs.offset !== undefined
            ? Number.isInteger(toolArgs.offset) && toolArgs.offset >= 0
                ? toolArgs.offset
                : (() => {
                      throw new Error('offset must be non-negative integer');
                  })()
            : 0;

    // Validate pagingKey if offset > 0
    const pagingKey = toolArgs.pagingKey;
    if (offset > 0 && !pagingKey) {
        throw new Error('pagingKey is required when offset > 0');
    }

    // Rows come CSV imports (locale dates like "9/24/2026") and
    // Plaid (YYYY-MM-DD), so filter on parsed instant, not
    // string prefix.
    const rows = [];
    for (const txn of state.spendingTransactions || []) {
        if (!txn) continue;
        if (category && String(txn.category || '').toLowerCase() !== category)
            continue;
        if (
            merchant &&
            !String(txn.merchant || '')
                .toLowerCase()
                .includes(merchant)
        )
            continue;
        const t = Date.parse(txn.date);
        if (from !== null || to !== null) {
            if (Number.isNaN(t)) continue;
            if (from !== null && t < from.getTime()) continue;
            // `to` inclusive whole day.
            if (to !== null && t > to.getTime() + DAY_MS - 1) continue;
        }
        rows.push({ txn, t });
    }

    const matched = rows.length;
    rows.sort((a, b) => {
        const at = Number.isNaN(a.t) ? -Infinity : a.t;
        const bt = Number.isNaN(b.t) ? -Infinity : b.t;
        return bt - at;
    });

    // Match original behavior: pagingRequested is true if offset or pagingKey provided
    const pagingRequested =
        toolArgs.offset !== undefined || toolArgs.pagingKey !== undefined;
    let currentPagingKey = null;
    if (pagingRequested) {
        currentPagingKey = hashFn(rows.map((r) => r.txn.id).join(','));
        if (typeof currentPagingKey !== 'string') {
            // e.g. an async (Web Crypto) hasher: Promise key would
            // serialize to {} fail every later page stale.
            throw new Error('options.hasher must return string synchronously');
        }

        // Verify pagingKey provided
        if (offset > 0 && pagingKey !== currentPagingKey) {
            throw new Error(
                'stale_offset: data changed since last page; restart query from offset 0',
            );
        }
    }

    const byCategory = {};
    let total = 0;
    for (const { txn } of rows) {
        const amt = Number(txn.amount) || 0;
        const cat = txn.category || 'uncategorized';
        byCategory[cat] = (byCategory[cat] || 0) + amt;
        total += amt;
    }
    const round2 = (n) => Math.round(n * 100) / 100;

    const pagedRows = rows.slice(offset, offset + limit);
    const nextOffset =
        matched > offset + pagedRows.length ? offset + pagedRows.length : null;

    const result = {
        transactions: pagedRows.map(({ txn }) => ({
            id: txn.id,
            date: txn.date,
            merchant: txn.merchant,
            amount: txn.amount,
            category: txn.category,
        })),
        count: pagedRows.length,
        matched,
        total: round2(total),
        byCategory: Object.fromEntries(
            Object.entries(byCategory).map(([k, v]) => [k, round2(v)]),
        ),
        limit,
    };

    // Only pagingKey and nextOffset when caller requested paging
    if (pagingRequested) {
        result.pagingKey = currentPagingKey;
        if (nextOffset !== null) {
            result.nextOffset = nextOffset;
        }
    }
    return result;
}

/**
 * Handler for get_recurring_charges tool.
 */
export function handleGetRecurringCharges(state, toolArgs) {
    const minOccurrences =
        Number.isInteger(toolArgs?.minOccurrences) &&
        toolArgs.minOccurrences >= 1
            ? toolArgs.minOccurrences
            : null;
    const result = detectRecurringCharges(state.spendingTransactions || []);
    if (!minOccurrences) return result;
    const charges = result.charges.filter(
        (c) => c.occurrences >= minOccurrences,
    );
    const round2 = (n) => Math.round(n * 100) / 100;
    const monthlyTotal = round2(
        charges.reduce((s, c) => s + (c.monthlyEquivalent || 0), 0),
    );
    return {
        charges,
        count: charges.length,
        monthlyTotal,
        annualTotal: round2(monthlyTotal * 12),
        minOccurrences,
    };
}

/**
 * Handler for get_emergency_runway tool.
 */
export function handleGetEmergencyRunway(state) {
    const b = computeNetWorthBreakdown(state);
    const expenses = state.expenses || {};
    const monthlyTotal = Object.values(expenses).reduce(
        (s, v) => s + (v || 0),
        0,
    );
    if (monthlyTotal <= 0) {
        return {
            runwayMonths: null,
            unavailableReason: 'no_monthly_expenses',
        };
    }
    if (b.total <= 0) {
        return {
            runwayMonths: null,
            unavailableReason: 'non_positive_net_worth',
        };
    }
    return { runwayMonths: Math.round(b.total / monthlyTotal) };
}

/**
 * Handler for get_net_worth_trend tool.
 */
export function handleGetNetWorthTrend(state, toolArgs) {
    const s = summarizeNetWorthHistory(state.netWorthHistory);
    if (!s.latest) {
        return {
            points: [],
            unavailableReason: 'no_snapshots_yet',
        };
    }
    const days =
        Number.isInteger(toolArgs.days) && toolArgs.days > 0
            ? toolArgs.days
            : null;
    const points = (days ? s.points.slice(-days) : s.points).map((p) => ({
        date: p.date,
        total: Math.round(p.total),
        pricesAsOf: p.pricesAsOf ?? null,
        stale: typeof p.stale === 'boolean' ? p.stale : null,
    }));
    return {
        latest: {
            date: s.latest.date,
            total: Math.round(s.latest.total),
        },
        changes: s.changes,
        trackingSince: s.points[0].date,
        count: s.points.length,
        stalePoints: s.points.filter((p) => p.stale === true).length,
        points,
    };
}
