/* ==========================================================================
   mcp-tools-risk.mjs - MCP tool handlers split from mcp-tools.mjs (no behavior change).
   Native ES module, no Node built-ins - browser-safe.
   ========================================================================== */

import {
    ASSET_CLASSES,
    getAllocationAmounts,
    scoreDiversification,
    getAnnualExpensesTotal,
    getAggregateNetWorth,
} from './aggregates.mjs';
import { sweepRebalances } from './rebalance-sweep.mjs';
import { computeNetWorthBreakdown } from './mcp-net-worth.mjs';

/**
 * Handler for the get_concentration_risk tool.
 */
export function handleGetConcentrationRisk(state) {
    const b = computeNetWorthBreakdown(state);
    const total = b.total;
    if (total <= 0) {
        return {
            risk: [],
            total,
            unavailableReason: 'non_positive_net_worth',
        };
    }
    const positions = state.importedPositions || [];
    const risk = positions
        .filter((p) => p.value / total > 0.1)
        .map((p) => ({
            symbol: p.symbol,
            percentage: Math.round((p.value / total) * 1000) / 10,
        }));
    return { risk, total };
}

/**
 * Handler for the simulate_rebalance tool.
 */
export function handleSimulateRebalance(state, toolArgs = {}) {
    if (toolArgs.chaos === true) {
        return sweepRebalances(state, toolArgs.options || {});
    }
    const { soldAsset, amount, boughtAsset } = toolArgs;
    if (
        !ASSET_CLASSES.includes(soldAsset) ||
        !ASSET_CLASSES.includes(boughtAsset) ||
        soldAsset === boughtAsset ||
        typeof amount !== 'number' ||
        !Number.isFinite(amount) ||
        amount <= 0
    ) {
        throw new Error(
            `Invalid input: soldAsset and boughtAsset must be different values of ${ASSET_CLASSES.join(', ')}, and amount must be > 0.`,
        );
    }
    const before = getAllocationAmounts(state);
    if (amount > before[soldAsset]) {
        throw new Error(
            `Invalid input: amount exceeds the ${soldAsset} balance (${Math.round(before[soldAsset])}).`,
        );
    }
    const after = {
        ...before,
        [soldAsset]: before[soldAsset] - amount,
        [boughtAsset]: before[boughtAsset] + amount,
    };
    const positions = state.importedPositions || [];
    const b = scoreDiversification(before, positions);
    const a = scoreDiversification(after, positions);
    return {
        status: 'simulated',
        note: 'Hypothetical only — nothing is traded or saved.',
        moved: { from: soldAsset, to: boughtAsset, amount },
        before: { weightsPct: b.weights, score: b.score },
        after: { weightsPct: a.weights, score: a.score },
        scoreChange: a.score - b.score,
    };
}

/**
 * Handler for the get_swr_sensitivity tool.
 */
export function handleGetSwrSensitivity(state, toolArgs = {}) {
    const { swr, marketDipPercent } = toolArgs;
    if (
        typeof swr !== 'number' ||
        swr <= 0 ||
        swr > 20 ||
        typeof marketDipPercent !== 'number' ||
        marketDipPercent < 0 ||
        marketDipPercent > 100
    ) {
        throw new Error(
            'Invalid input: swr (0–20) and marketDipPercent (0–100) are required.',
        );
    }
    const amounts = getAllocationAmounts(state);
    const netWorth = getAggregateNetWorth(state);
    const atRisk = amounts.equities + amounts.crypto + amounts.metals;
    const afterDip = netWorth - atRisk * (marketDipPercent / 100);
    const annualExpenses = getAnnualExpensesTotal(
        state.expenses || {},
        state.insurances,
        state.taxRate || 0,
    );
    const row = (rate) => {
        const before = netWorth * (rate / 100);
        const after = afterDip * (rate / 100);
        return {
            swr: rate,
            withdrawalBeforeDip: Math.round(before),
            withdrawalAfterDip: Math.round(after),
            coversExpensesAfterDip: after >= annualExpenses,
        };
    };
    const main = row(swr);
    return {
        swr,
        marketDipPercent,
        netWorth: Math.round(netWorth),
        marketExposed: Math.round(atRisk),
        netWorthAfterDip: Math.round(afterDip),
        annualExpenses: Math.round(annualExpenses),
        ...main,
        coversExpensesBeforeDip: main.withdrawalBeforeDip >= annualExpenses,
        shortfallAfterDip: Math.max(
            0,
            Math.round(annualExpenses - main.withdrawalAfterDip),
        ),
        fireNumberAtSwr: Math.round(annualExpenses / (swr / 100)),
        comparison: [3, 3.5, 4, 4.5, 5].map(row),
    };
}

/**
 * Handler for the get_diversification_score tool.
 */
export function handleGetDiversificationScore(state) {
    const result = scoreDiversification(
        getAllocationAmounts(state),
        state.importedPositions || [],
    );
    return result || { score: null, unavailableReason: 'no_assets' };
}
