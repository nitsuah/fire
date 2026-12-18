/* ==========================================================================
   mcp-tools-transactions.mjs - MCP tool handlers split from mcp-tools.mjs (no behavior change).
   Native ES module, no Node built-ins - browser-safe.
   ========================================================================== */

import { summarizeNetWorthHistory } from './net-worth-history.mjs';
import { detectRecurringCharges } from './recurring-charges.mjs';
import { computeNetWorthBreakdown } from './mcp-net-worth.mjs';
import { MAX_PAGE_SIZE, pagingFingerprint } from './mcp-tools-helpers.mjs';

/**
 * Handler for the get_transactions tool.
 */
export function handleGetTransactions(state, toolArgs = {}, options = {}) {
    // handleTool is synchronous by contract; an injected hasher must be too.
    const hashFn =
        typeof options.hasher === 'function'
            ? options.hasher
            : pagingFingerprint;
    const pagingRequested =
        toolArgs.offset !== undefined || toolArgs.pagingKey !== undefined;

    const DAY_MS = 1000 * 60 * 60 * 24;
    const asDate = (v, field) => {
        if (v === undefined || v === null || v === '') return null;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v)))
            throw new Error(`${field} must be YYYY-MM-DD, got "${v}"`);
        const t = Date.parse(`${v}T00:00:00Z`);
        if (Number.isNaN(t))
            throw new Error(`${field} is not a real date: "${v}"`);
        return t;
    };
    const from = asDate(toolArgs.from, 'from');
    const to = asDate(toolArgs.to, 'to');
    if (from !== null && to !== null && from > to)
        throw new Error('from must not be after to');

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
                      throw new Error('offset must be a non-negative integer');
                  })()
            : 0;

    // Validate pagingKey if offset > 0
    const pagingKey = toolArgs.pagingKey;
    if (offset > 0 && !pagingKey) {
        throw new Error('pagingKey is required when offset > 0');
    }

    // Rows come from CSV imports (locale dates like "9/24/2026") and
    // Plaid (YYYY-MM-DD), so filter on the parsed instant, not a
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
            if (from !== null && t < from) continue;
            // `to` is inclusive of the whole day.
            if (to !== null && t > to + DAY_MS - 1) continue;
        }
        rows.push({ txn, t });
    }

    const matched = rows.length;
    rows.sort((a, b) => {
        const at = Number.isNaN(a.t) ? -Infinity : a.t;
        const bt = Number.isNaN(b.t) ? -Infinity : b.t;
        return bt - at;
    });

    // Compute pagingKey from matched rows (before applying offset/limit)
    let currentPagingKey = null;
    if (pagingRequested) {
        currentPagingKey = hashFn(rows.map((r) => r.txn.id).join(','));
        if (typeof currentPagingKey !== 'string') {
            // e.g. an async (Web Crypto) hasher: a Promise key would
            // serialize to {} and fail every later page as stale.
            throw new Error(
                'options.hasher must return a string synchronously',
            );
        }

        // Verify pagingKey if provided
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

    // Only add pagingKey and nextOffset when the caller requested paging
    if (pagingRequested) {
        result.pagingKey = currentPagingKey;
        if (nextOffset !== null) {
            result.nextOffset = nextOffset;
        }
    }

    return result;
}

/**
 * Handler for the get_recurring_charges tool.
 */
export function handleGetRecurringCharges(state, toolArgs = {}) {
    const minOccurrences =
        Number.isInteger(toolArgs.minOccurrences) &&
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
        charges.reduce((s, c) => s + c.monthlyEquivalent, 0),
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
 * Handler for the get_emergency_runway tool.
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
 * Handler for the get_net_worth_trend tool.
 */
export function handleGetNetWorthTrend(state, toolArgs = {}) {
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
