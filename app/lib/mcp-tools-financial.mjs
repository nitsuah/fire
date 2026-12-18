/* ==========================================================================
   mcp-tools-financial.mjs — Financial MCP tool handlers.
   Native ES module, no Node built-ins — browser-safe.
   ========================================================================== */

import { buildProjectionData } from './finance-calcs.mjs';
import {
    fireStatus,
    ASSET_CLASSES,
    getAllocationAmounts,
    getAggregateNetWorth,
    getAnnualExpensesTotal,
    insuranceToMonthly,
    getInsuranceMonthly,
    getEstimatedAnnualInterest,
} from './aggregates.mjs';
import { computeNetWorthBreakdown } from './mcp-net-worth.mjs';
import { summarizeDataFreshness } from './data-freshness.mjs';
import { summarizeNetWorthHistory } from './net-worth-history.mjs';
import { MAX_PAGE_SIZE } from './mcp-tools-helpers.mjs';

/**
 * Handler for fire_status_summary tool.
 */
export function handleFireStatusSummary(state) {
    const proj = buildProjectionData(state);
    const { coastFireLine, passiveIncome, netWithdrawal, blendedReturn, depletionAge } = proj;
    const { networth, fireNumber, progressPercent, yearsToFire } = fireStatus(state);
    const annualExpenses = fireNumber * ((state.projectionSettings?.swr || 4.0) / 100);
    const monthlyExpenses = annualExpenses / 12;
    const settings = state.projectionSettings || {};
    const coastFireNumber = coastFireLine[0] || 0;
    return {
        fireNumber: Math.round(fireNumber),
        currentNetWorth: Math.round(networth),
        progressPercent: Math.round(progressPercent * 10) / 10,
        yearsToFire,
        currentAge: settings.currentAge || null,
        retireAge: settings.retireAge || null,
        monthlyExpenses: Math.round(monthlyExpenses),
        annualExpenses: Math.round(monthlyExpenses * 12),
        swr: settings.swr || 4.0,
        coastFireNumber: Math.round(coastFireNumber),
        coastFireReached: networth >= coastFireNumber,
        passiveIncome: Math.round(passiveIncome || 0),
        netWithdrawalNeeded: Math.round(netWithdrawal || 0),
        blendedReturnPct: Math.round((blendedReturn || 0) * 10) / 10,
        depletionAge: depletionAge || { base: null, bull: null, bear: null },
        dataFreshness: summarizeDataFreshness(state),
    };
}

/**
 * Handler for get_net_worth tool.
 */
export function handleGetNetWorth(state) {
    const b = computeNetWorthBreakdown(state);
    return {
        total: Math.round(b.total),
        breakdown: {
            equities: Math.round(b.equities),
            cash: Math.round(b.cash),
            cds: Math.round(b.cds),
            otherAssets: Math.round(b.otherAssets),
            realEstate: Math.round(b.realEstate),
            vehicles: Math.round(b.vehicles),
            cryptoWallets: Math.round(b.cryptoWallets),
        },
        dataFreshness: summarizeDataFreshness(state),
    };
}

/**
 * Handler for get_accounts tool.
 */
export function handleGetAccounts(state, toolArgs) {
    const wantType =
        typeof toolArgs?.type === 'string' && toolArgs.type
            ? toolArgs.type
            : null;
    const accounts = (state.customAccounts || [])
        .filter((a) => !wantType || a.type === wantType)
        .map((a) => ({
            id: a.id,
            name: a.name,
            type: a.type,
            value: a.value || 0,
            apy: a.apy || 0,
            ...(a.type === 'Metal'
                ? {
                    metalType: a.metalType,
                    weightOz: a.weightOz,
                    spotPricePerOz: a.spotPricePerOz ?? null,
                    payoutPct: a.payoutPct ?? null,
                    valueLastRefreshed: a.valueLastRefreshed ?? null,
                }
                : {}),
        }));
    const interest = getEstimatedAnnualInterest(
        state.customAccounts,
        state.cds,
    );
    return {
        accounts,
        estimatedAnnualInterest: {
            savings: Math.round(interest.savings),
            cds: Math.round(interest.cds),
            staking: Math.round(interest.staking),
            total: Math.round(interest.total),
        },
        total: Math.round(accounts.reduce((s, a) => s + a.value, 0)),
        hsaTotal: Math.round(
            (state.customAccounts || []).reduce(
                (s, a) => (a.type === 'HSA' ? s + (a.value || 0) : s),
                0,
            ),
        ),
        count: accounts.length,
        typeFilter: wantType,
    };
}

/**
 * Handler for get_portfolio tool.
 */
/**
 * Handler for get_portfolio tool.
 */
export function handleGetPortfolio(state) {
    const positions = (state.importedPositions || []).map((p) => {
        const pl =
            p.value != null && p.costBasis != null
                ? Math.round((p.value - p.costBasis) * 100) / 100
                : null;
        const plPercent =
            p.costBasis && p.costBasis !== 0
                ? Math.round(((p.value - p.costBasis) / p.costBasis) * 1000) / 10
                : null;
        return {
            symbol: p.symbol,
            description: p.description,
            quantity: p.quantity,
            value: p.value,
            costBasis: p.costBasis,
            pl,
            plPercent,
            priceUpdatedAt: p.priceUpdatedAt || null,
        };
    });
    return {
        positions,
        totalValue: Math.round(
            positions.reduce((s, p) => s + (p.value || 0), 0),
        ),
        totalPL:
            Math.round(
                positions.reduce((s, p) => s + (p.pl || 0), 0) * 100,
            ) / 100,
        count: positions.length,
        dataFreshness: summarizeDataFreshness(state),
    };
}

/**
 * Handler for get_cds tool.
 */
export function handleGetCds(state) {
    const now = Date.now();
    const DAY_MS = 1000 * 60 * 60 * 24;
    const cds = (state.cds || []).map((cd) => {
        const maturity = cd.maturity ? Date.parse(cd.maturity) : NaN;
        const daysToMaturity = Number.isNaN(maturity)
            ? null
            : Math.ceil((maturity - now) / DAY_MS);
        return {
            id: cd.id,
            bank: cd.bank,
            principal: cd.principal || 0,
            rate: cd.rate || 0,
            maturity: cd.maturity,
            daysToMaturity,
        };
    });
    const dated = cds.filter((cd) => Number.isFinite(cd.daysToMaturity));
    const sorted = [...dated].sort(
        (a, b) => a.daysToMaturity - b.daysToMaturity,
    );
    return {
        cds,
        totalPrincipal: cds.reduce((s, cd) => s + cd.principal, 0),
        count: cds.length,
        nextMaturity: sorted[0] || null,
    };
}

/**
 * Handler for get_upcoming_events tool.
 */
export function handleGetUpcomingEvents(state, toolArgs) {
    const DAY_MS = 1000 * 60 * 60 * 24;
    const days =
        Number.isInteger(toolArgs?.days) && toolArgs.days >= 1 && toolArgs.days <= 730
            ? toolArgs.days
            : 90;
    const GRACE_DAYS = 7;
    const events = [];
    for (const cd of state.cds || []) {
        const t = cd?.maturity ? Date.parse(cd.maturity) : NaN;
        if (Number.isNaN(t)) continue;
        const daysAway = Math.ceil((t - Date.now()) / DAY_MS);
        if (daysAway > days || daysAway < -GRACE_DAYS) continue;
        events.push({
            date: new Date(t).toISOString().slice(0, 10),
            daysAway,
            type: 'cd_maturity',
            label: cd.bank ? `${cd.bank} CD` : 'CD',
            amount: cd.principal || 0,
            rate: cd.rate || 0,
        });
    }
    events.sort((a, b) => a.daysAway - b.daysAway);
    return { days, events, count: events.length, pastGraceDays: GRACE_DAYS };
}

/**
 * Handler for get_expenses tool.
 */
export function handleGetExpenses(state) {
    const expenses = state.expenses || {};
    const monthlyTotal = Object.values(expenses).reduce(
        (s, v) => s + (v || 0),
        0,
    );
    const proj = buildProjectionData(state);
    return {
        breakdown: expenses,
        monthlyTotal: Math.round(monthlyTotal),
        annualTotal: Math.round(monthlyTotal * 12),
        taxRate: state.taxRate || 0,
        fireBasisAnnualTotal: Math.round(proj.annualExpenses),
        fireBasisMonthlyTotal: Math.round(proj.annualExpenses / 12),
    };
}

/**
 * Handler for get_insurances tool.
 */
export function handleGetInsurances(state) {
    const ins = state.insurances || {};
    const rows = Object.entries(ins).map(([policy, v]) => {
        const amt = Number(v?.amt) || 0;
        const freq = v?.freq || 'monthly';
        const monthly = insuranceToMonthly({ amt, freq });
        return {
            policy,
            amount: amt,
            frequency: freq,
            monthly: Math.round(monthly * 100) / 100,
            annual: Math.round(monthly * 12 * 100) / 100,
        };
    });
    const monthlyTotal = getInsuranceMonthly(ins);
    return {
        policies: rows,
        monthlyTotal: Math.round(monthlyTotal * 100) / 100,
        annualTotal: Math.round(monthlyTotal * 12 * 100) / 100,
    };
}

/**
 * Handler for get_projection_settings tool.
 */
export function handleGetProjectionSettings(state) {
    const s = state.projectionSettings || {};
    return {
        currentAge: s.currentAge || 35,
        retireAge: s.retireAge || 65,
        annualSavings: s.annualSavings || 20000,
        expectedReturn: s.expectedReturn || 7,
        inflationRate: s.inflationRate || 3,
        swr: s.swr || 4,
        spanYears: s.spanYears || 30,
    };
}
