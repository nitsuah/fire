/* global module */
'use strict';

// The field names CoinTracker responses use and the readers that pull values
// out of them. Split from cointracker-normalize.js (#788); pure.

const VALUE_KEYS = [
    'usd_value',
    'value_usd',
    'usdValue',
    'valueUsd',
    'fiat_value',
    'fiatValue',
    'total_value',
    'totalValue',
    'market_value',
    'marketValue',
    'balance_usd',
    'current_value',
    'currentValue',
    'fiat_balance',
    'fiatBalance',
    'balance_in_usd',
    'value_in_usd',
    'valueInUsd',
    'usd',
    'value',
];
// get_connected_accounts reports each account's fiat value as `balance`
// (CoinTracker's reported figure) and `calculated_balance` (derived from its
// transactions). On a holding row `balance` means a coin quantity, so these
// are only read at account level.
const ACCOUNT_VALUE_KEYS = [
    ...VALUE_KEYS,
    'balance',
    'calculated_balance',
    'current_balance',
];
const ID_KEYS = [
    'id',
    'wallet_id',
    'account_id',
    'uuid',
    'connected_account_handle',
    'handle',
];
const NAME_KEYS = [
    'name',
    'label',
    'display_name',
    'displayName',
    'wallet_name',
    'nickname',
    'exchange',
    'integration',
    'source',
];
const HOLDING_KEYS = ['holdings', 'balances', 'assets', 'positions', 'tokens'];
const ADDRESS_KEYS = [
    'address',
    'public_address',
    'publicAddress',
    'wallet_address',
    'walletAddress',
    'addresses',
    'ens',
    'ens_name',
    'ensName',
];
const CHAIN_KEYS = ['blockchain', 'chain', 'network', 'chains', 'networks'];

// "$1,234.56", 1234.56, {amount: "1234.56"} → 1234.56; anything else → null.
function toNumber(value) {
    if (value == null) return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string') {
        const cleaned = value
            .replace(/[$€£,\s]/g, '')
            .replace(/[A-Za-z]{3}$/, '');
        const n = Number(cleaned);
        return cleaned && Number.isFinite(n) ? n : null;
    }
    if (typeof value === 'object') {
        return toNumber(value.amount ?? value.value ?? value.usd);
    }
    return null;
}

function firstNumber(obj, keys) {
    for (const key of keys) {
        const n = toNumber(obj?.[key]);
        if (n !== null) return n;
    }
    return null;
}

function firstId(obj) {
    for (const key of ID_KEYS) {
        const v = obj?.[key];
        if ((typeof v === 'string' && v.trim()) || typeof v === 'number')
            return String(v).trim();
    }
    return null;
}

function firstString(obj, keys) {
    for (const key of keys) {
        const v = obj?.[key];
        if (typeof v === 'string' && v.trim()) return v.trim();
        if (v && typeof v === 'object' && typeof v.name === 'string')
            return v.name.trim();
    }
    return null;
}

function collectStrings(obj, keys) {
    const out = new Set();
    for (const key of keys) {
        const v = obj?.[key];
        const list = Array.isArray(v) ? v : [v];
        for (const item of list) {
            if (typeof item === 'string' && item.trim()) out.add(item.trim());
            else if (item && typeof item === 'object') {
                const s = item.address || item.name || item.id;
                if (typeof s === 'string' && s.trim()) out.add(s.trim());
            }
        }
    }
    return [...out];
}

module.exports = {
    VALUE_KEYS,
    ACCOUNT_VALUE_KEYS,
    NAME_KEYS,
    HOLDING_KEYS,
    ADDRESS_KEYS,
    CHAIN_KEYS,
    toNumber,
    firstNumber,
    firstId,
    firstString,
    collectStrings,
};
