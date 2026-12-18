/* ==========================================================================
   mcp-tools-crypto.mjs - MCP tool handlers split from mcp-tools.mjs (no behavior change).
   Native ES module, no Node built-ins - browser-safe.
   ========================================================================== */

import { coinTrackerAddresses } from './cointracker-merge.mjs';

/**
 * Handler for the get_wallets tool.
 */
export function handleGetWallets(state) {
    const covered = coinTrackerAddresses(state.customAccounts);
    const wallets = (state.wallets || []).map((w) => ({
        id: w.id,
        chain: w.chain,
        label: w.label,
        address: `...${w.address.slice(-8)}`,
        lastUsdValue:
            w.lastUsdValue != null
                ? Math.round(w.lastUsdValue * 100) / 100
                : null,
        lastBalance: w.lastBalance,
        lastFetched: w.lastFetched,
        warning: w.warning || null,
        coveredByCoinTracker: covered.has(
            String(w.address || '').toLowerCase(),
        ),
    }));
    return {
        wallets,
        totalUsdValue:
            Math.round(
                wallets.reduce((s, w) => s + (w.lastUsdValue || 0), 0) * 100,
            ) / 100,
        count: wallets.length,
    };
}
