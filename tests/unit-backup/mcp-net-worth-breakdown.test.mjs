// Characterization of computeNetWorthBreakdown, plus the tool list order.
// Expected values were recorded before the split of mcp-tools.mjs (#788).
import { describe, it, expect } from 'vitest';
import {
    TOOLS,
    MAX_PAGE_SIZE,
    computeNetWorthBreakdown,
} from '../../app/mcp-tools.mjs';

describe('computeNetWorthBreakdown', () => {
    it('handles an empty state', () => {
        expect(computeNetWorthBreakdown({})).toMatchInlineSnapshot(`
          {
            "cash": 0,
            "cds": 0,
            "cryptoWallets": 0,
            "equities": 0,
            "otherAssets": 0,
            "realEstate": 0,
            "total": 0,
            "vehicles": 0,
          }
        `);
    });

    it('buckets every asset class and nets loans', () => {
        expect(
            computeNetWorthBreakdown({
                importedPositions: [
                    { symbol: 'SPAXX**', value: 100 },
                    { symbol: 'FDRXX', value: 50 },
                    { description: 'FIDELITY MONEY MARKET', value: 25 },
                    { symbol: 'VTI', value: 1000 },
                    {},
                ],
                customAccounts: [
                    { type: 'Cash', value: 10 },
                    { type: 'Savings', value: 20 },
                    { type: 'Brokerage', value: 30 },
                    { type: 'HSA', value: 40 },
                    { type: 'Crypto', value: 50, address: '0xAA' },
                    { type: 'Other', value: 60 },
                    { type: 'Cash' },
                ],
                cds: [{ principal: 500 }, {}],
                realEstate: [
                    { marketValue: 900, mortgageBalance: 400 },
                    { marketValue: 100, mortgageBalance: 400 },
                ],
                vehicles: [
                    { currentValue: 300, loanBalance: 100 },
                    { loanBalance: 5 },
                ],
                wallets: [
                    { address: '0xaa', lastUsdValue: 999 },
                    { address: '0xbb', lastUsdValue: 7 },
                    {},
                ],
            }),
        ).toMatchInlineSnapshot(`
          {
            "cash": 205,
            "cds": 500,
            "cryptoWallets": 1006,
            "equities": 1120,
            "otherAssets": 60,
            "realEstate": 500,
            "total": 3591,
            "vehicles": 200,
          }
        `);
    });
});

describe('tool registry', () => {
    it('keeps the definitions and page size', () => {
        expect(TOOLS.map((t) => t.name)).toMatchInlineSnapshot(`
          [
            "fire_status_summary",
            "get_net_worth",
            "get_accounts",
            "get_portfolio",
            "get_cds",
            "get_upcoming_events",
            "get_expenses",
            "get_insurances",
            "get_projection_settings",
            "get_side_gig_income",
            "get_side_gig_tax_summary",
            "get_wallets",
            "get_concentration_risk",
            "simulate_rebalance",
            "get_swr_sensitivity",
            "get_transactions",
            "get_recurring_charges",
            "get_emergency_runway",
            "get_net_worth_trend",
            "get_diversification_score",
          ]
        `);
        expect(MAX_PAGE_SIZE).toMatchInlineSnapshot(`1000`);
    });
});
