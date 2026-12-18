/* ==========================================================================
   mcp-tools-side-gig.mjs - MCP tool handlers split from mcp-tools.mjs (no behavior change).
   Native ES module, no Node built-ins - browser-safe.
   ========================================================================== */

import { saleAmounts, summarizeSideGigTax } from './side-gig-tax.mjs';

/**
 * Handler for the get_side_gig_income tool.
 */
export function handleGetSideGigIncome(state, toolArgs = {}) {
    const ledger = state.sideGigLedger || [];
    // Apply limit (default 200, max 1000)
    const limit = Math.min(
        Math.max(1, Math.floor(toolArgs.limit || 200)),
        1000,
    );
    const limitedLedger = ledger.slice(0, limit);
    const truncated = ledger.length > limit;
    const byPlatform = {};
    // Totals always cover the whole ledger; only the entries list is capped.
    for (const entry of ledger) {
        const platform = entry.category || entry.platform || 'Other';
        if (!byPlatform[platform]) {
            byPlatform[platform] = { count: 0, gross: 0, net: 0 };
        }
        byPlatform[platform].count++;
        byPlatform[platform].gross += saleAmounts(entry).revenue;
        byPlatform[platform].net += entry.net || 0;
    }
    return {
        entries: limitedLedger,
        byPlatform,
        totalNet:
            Math.round(ledger.reduce((s, e) => s + (e.net || 0), 0) * 100) /
            100,
        count: ledger.length,
        ...(truncated ? { truncated: true } : {}),
    };
}

/**
 * Handler for the get_side_gig_tax_summary tool.
 */
export function handleGetSideGigTaxSummary(state, toolArgs = {}) {
    const year = Number.isInteger(toolArgs.year) ? toolArgs.year : undefined;
    return summarizeSideGigTax(state.sideGigLedger || [], { year });
}
