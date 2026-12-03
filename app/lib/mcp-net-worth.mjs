// Net worth bucketed by asset class, for the MCP tools. Split from
// mcp-tools.mjs; browser safe like it.

import { coinTrackerAddresses } from './cointracker-merge.mjs';

export function computeNetWorthBreakdown(state) {
    let cash = 0,
        equities = 0,
        otherAssets = 0;
    for (const pos of state.importedPositions || []) {
        const sym = pos.symbol || '';
        const desc = pos.description || '';
        if (
            sym.includes('SPAXX') ||
            sym.includes('FDRXX') ||
            desc.includes('MONEY MARKET')
        ) {
            cash += pos.value || 0;
        } else {
            equities += pos.value || 0;
        }
    }
    for (const acc of state.customAccounts || []) {
        if (acc.type === 'Cash' || acc.type === 'Savings') {
            cash += acc.value || 0;
        } else if (
            acc.type === 'Brokerage' ||
            acc.type === 'HSA' ||
            acc.type === 'Crypto'
        ) {
            equities += acc.value || 0;
        } else {
            otherAssets += acc.value || 0;
        }
    }
    const cds = (state.cds || []).reduce((s, cd) => s + (cd.principal || 0), 0);
    const realEstate = (state.realEstate || []).reduce(
        (s, r) =>
            s + Math.max(0, (r.marketValue || 0) - (r.mortgageBalance || 0)),
        0,
    );
    const vehicles = (state.vehicles || []).reduce(
        (s, v) => s + Math.max(0, (v.currentValue || 0) - (v.loanBalance || 0)),
        0,
    );
    const covered = coinTrackerAddresses(state.customAccounts);
    const cryptoWallets = (state.wallets || []).reduce(
        (s, w) =>
            covered.has(String(w.address || '').toLowerCase())
                ? s
                : s + (w.lastUsdValue || 0),
        0,
    );
    const total =
        cash +
        equities +
        otherAssets +
        cds +
        realEstate +
        vehicles +
        cryptoWallets;
    return {
        total,
        cash,
        equities,
        otherAssets,
        cds,
        realEstate,
        vehicles,
        cryptoWallets,
    };
}
