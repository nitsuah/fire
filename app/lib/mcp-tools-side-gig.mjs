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
    // Apply year filter if specified
    const filteredLedger =
        toolArgs.year !== undefined
            ? ledger.filter((entry) => entry.year === toolArgs.year)
            : ledger;
    // Apply limit (default 200, max 1000)
    const limit =
        toolArgs.limit !== undefined
            ? Math.min(Math.max(1, Math.floor(toolArgs.limit)), 1000)
            : filteredLedger.length;
    const limitedLedger = filteredLedger.slice(0, limit);
    const truncated = filteredLedger.length > limit;
    const byPlatform = {};
    // Totals always cover the whole filtered ledger; only the entries list is capped.
    for (const entry of filteredLedger) {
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
            Math.round(
                filteredLedger.reduce((s, e) => s + (e.net || 0), 0) * 100,
            ) / 100,
        count: filteredLedger.length,
        truncated,
    };
}

/**
 * Handler for the get_side_gig_tax_summary tool.
 */
export function handleGetSideGigTaxSummary(state, toolArgs = {}) {
    const year = Number.isInteger(toolArgs.year) ? toolArgs.year : undefined;
    return summarizeSideGigTax(state.sideGigLedger || [], { year });
}
