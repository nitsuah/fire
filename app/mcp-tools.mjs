/* ==========================================================================
   mcp-tools.mjs — Pure, browser-safe MCP tool definitions handler.

   Thin re-export layer that routes to module-specific handlers.
   Module contains NO Node built-in imports (no fs, no db.js, no audit-log
   writes) reads no environment variables. Its helpers in ./lib are native
   ES modules (.mjs), so browser host loads them directly - no bundler.
   handleTool is synchronous; paging keys use built-in synchronous
   fingerprint (pagingFingerprint).
   ========================================================================== */

import { TOOLS } from './lib/mcp-tool-definitions.mjs';
import {
    handleFireStatusSummary,
    handleGetNetWorth,
    handleGetAccounts,
    handleGetPortfolio,
    handleGetCds,
    handleGetUpcomingEvents,
    handleGetExpenses,
    handleGetInsurances,
    handleGetProjectionSettings,
} from './lib/mcp-tools-financial.mjs';
import {
    handleGetSideGigIncome,
    handleGetSideGigTaxSummary,
} from './lib/mcp-tools-side-gig.mjs';
import {
    handleGetConcentrationRisk,
    handleSimulateRebalance,
    handleGetSwrSensitivity,
    handleGetDiversificationScore,
} from './lib/mcp-tools-risk.mjs';
import {
    handleGetTransactions,
    handleGetRecurringCharges,
    handleGetEmergencyRunway,
    handleGetNetWorthTrend,
} from './lib/mcp-tools-transactions.mjs';
import { handleGetWallets } from './lib/mcp-tools-crypto.mjs';
import { MAX_PAGE_SIZE, pagingFingerprint } from './lib/mcp-tools-helpers.mjs';
import { computeNetWorthBreakdown } from './lib/mcp-net-worth.mjs';

export { TOOLS };
export { MAX_PAGE_SIZE };
export { computeNetWorthBreakdown };
export { pagingFingerprint };

/**
 * Main tool handler — routes to the appropriate module handler.
 * @param {string} name - Tool name
 * @param {object} state - Application state
 * @param {object} toolArgs - Tool arguments
 * @param {object} options - Options (hasher for paging)
 * @returns {object} Tool result
 */
export function handleTool(name, state, toolArgs = {}, options = {}) {
    // handleTool is synchronous by contract; an injected hasher must be too.
    const hashFn =
        typeof options.hasher === 'function'
            ? options.hasher
            : pagingFingerprint;

    switch (name) {
        case 'fire_status_summary':
            return handleFireStatusSummary(state);

        case 'get_net_worth':
            return handleGetNetWorth(state);

        case 'get_accounts':
            return handleGetAccounts(state, toolArgs);

        case 'get_portfolio':
            return handleGetPortfolio(state);

        case 'get_cds':
            return handleGetCds(state);

        case 'get_upcoming_events':
            return handleGetUpcomingEvents(state, toolArgs);

        case 'get_expenses':
            return handleGetExpenses(state);

        case 'get_insurances':
            return handleGetInsurances(state);

        case 'get_projection_settings':
            return handleGetProjectionSettings(state);

        case 'get_side_gig_income':
            return handleGetSideGigIncome(state, toolArgs);

        case 'get_side_gig_tax_summary':
            return handleGetSideGigTaxSummary(state, toolArgs);

        case 'get_concentration_risk':
            return handleGetConcentrationRisk(state);

        case 'simulate_rebalance':
            return handleSimulateRebalance(state, toolArgs);

        case 'get_swr_sensitivity':
            return handleGetSwrSensitivity(state, toolArgs);

        case 'get_transactions':
            return handleGetTransactions(state, toolArgs, options);

        case 'get_recurring_charges':
            return handleGetRecurringCharges(state, toolArgs);

        case 'get_emergency_runway':
            return handleGetEmergencyRunway(state);

        case 'get_net_worth_trend':
            return handleGetNetWorthTrend(state, toolArgs);

        case 'get_diversification_score':
            return handleGetDiversificationScore(state);

        case 'get_wallets':
            return handleGetWallets(state);

        default:
            throw new Error(`Unknown tool: ${name}`);
    }
}
