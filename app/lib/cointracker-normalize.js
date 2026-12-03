'use strict';

// CoinTracker balance-tool selection and response normalization. Split from
// cointracker-connector.js; pure apart from COINTRACKER_BALANCE_TOOL.

const crypto = require('./node-crypto');
const { connectorError } = require('./cointracker-error');

// ─── Tool selection + normalization ──────────────────────────────────────────

// CoinTracker doesn't publish its MCP tool catalog, so pick the tool by
// name/description: it should be about wallets or accounts *and* balances
// or holdings, take no required arguments, and not be about transactions,
// tax or gains. COINTRACKER_BALANCE_TOOL pins an exact tool name.
function scoreTool(tool) {
    const name = String(tool?.name || '').toLowerCase();
    const text = `${name} ${String(tool?.description || '').toLowerCase()}`;
    const required = tool?.inputSchema?.required || [];
    if (required.length) return -1;
    let score = 0;
    if (/wallet|account|connection|source|integration/.test(text)) score += 3;
    if (/balance|holding|portfolio|position/.test(text)) score += 3;
    if (/wallet|account/.test(name)) score += 2;
    if (/balance|holding/.test(name)) score += 2;
    if (/transaction|tax|gain|loss|lot|cost.?basis|history|report/.test(name))
        score -= 6;
    return score;
}

function chooseBalanceTool(tools) {
    const pinned = process.env.COINTRACKER_BALANCE_TOOL;
    if (pinned) return tools.find((t) => t.name === pinned) || null;
    let best = null;
    let bestScore = 3;
    for (const tool of tools) {
        const score = scoreTool(tool);
        if (score > bestScore) {
            best = tool;
            bestScore = score;
        }
    }
    return best;
}

function extractPayload(result) {
    if (result?.isError) {
        const text = (result.content || [])
            .map((c) => c.text)
            .filter(Boolean)
            .join(' ');
        throw connectorError(
            `CoinTracker tool error: ${text.slice(0, 200) || 'unknown'}`,
            'mcp_failed',
            502,
        );
    }
    if (result?.structuredContent) return result.structuredContent;
    for (const part of result?.content || []) {
        if (part.type !== 'text' || !part.text) continue;
        try {
            return JSON.parse(part.text);
        } catch {
            /* not JSON; try the next part */
        }
    }
    throw connectorError(
        'CoinTracker returned balances fire cannot read (no JSON content).',
        'unparseable',
        502,
    );
}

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

function normalizeHolding(h) {
    if (!h || typeof h !== 'object') return null;
    const symbol = assetSymbol(h) || null;
    const quantity = firstNumber(h, ['amount', 'quantity', 'balance', 'units']);
    const usdValue = firstNumber(h, VALUE_KEYS);
    if (!symbol && usdValue === null) return null;
    return { symbol: symbol ? symbol.toUpperCase() : null, quantity, usdValue };
}

const SYMBOL_KEYS = ['symbol', 'ticker', 'asset_symbol', 'assetSymbol'];

function assetSymbol(item) {
    return (
        firstString(item, SYMBOL_KEYS) ||
        firstString(item?.asset || {}, SYMBOL_KEYS) ||
        (typeof item?.currency === 'string' ? item.currency.trim() : null) ||
        firstString(
            item?.currency && typeof item.currency === 'object'
                ? item.currency
                : {},
            SYMBOL_KEYS,
        )
    );
}

// A per-asset row ("8.05 ETH, $19,528") rather than a wallet: it names an
// asset and has no addresses or nested holdings of its own.
function looksLikeAsset(item) {
    return (
        Boolean(item) &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        Boolean(assetSymbol(item)) &&
        !collectStrings(item, ADDRESS_KEYS).length &&
        !HOLDING_KEYS.some((k) => Array.isArray(item[k]))
    );
}

function looksLikeWallet(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return 0;
    if (looksLikeAsset(item)) return 0;
    let score = 0;
    if (firstString(item, NAME_KEYS)) score++;
    if (firstId(item)) score++;
    if (collectStrings(item, ADDRESS_KEYS).length) score += 2;
    if (firstNumber(item, ACCOUNT_VALUE_KEYS) !== null) score++;
    if (HOLDING_KEYS.some((k) => Array.isArray(item[k]))) score += 2;
    if (collectStrings(item, CHAIN_KEYS).length) score++;
    return score;
}

// Find the array of wallet/account-like objects anywhere in the payload.
function findWalletArray(payload, depth = 0) {
    if (depth > 4 || payload == null) return null;
    if (Array.isArray(payload)) {
        const objs = payload.filter((x) => x && typeof x === 'object');
        if (objs.length && objs.every((x) => looksLikeWallet(x) >= 2))
            return objs;
        return null;
    }
    if (typeof payload !== 'object') return null;
    for (const key of [
        'connected_accounts',
        'wallets',
        'accounts',
        'connections',
        'sources',
        'data',
        'items',
        'results',
    ]) {
        const hit = findWalletArray(payload[key], depth + 1);
        if (hit) return hit;
    }
    for (const value of Object.values(payload)) {
        const hit = findWalletArray(value, depth + 1);
        if (hit) return hit;
    }
    return null;
}

const TICKER_KEY_RE = /^[A-Za-z0-9.$-]{1,12}$/;

// An asset-level portfolio: an array of asset rows, or an object keyed by
// ticker ({ETH: {amount, value}, ...}). Returns normalized holdings or null.
function findAssetHoldings(payload, depth = 0) {
    if (depth > 4 || payload == null || typeof payload !== 'object')
        return null;
    if (Array.isArray(payload)) {
        const objs = payload.filter((x) => x && typeof x === 'object');
        if (!objs.length || !objs.every(looksLikeAsset)) return null;
        const holdings = objs.map(normalizeHolding).filter(Boolean);
        return holdings.length ? holdings : null;
    }
    const entries = Object.entries(payload);
    const keyedByTicker =
        entries.length > 0 &&
        entries.every(
            ([k, v]) =>
                TICKER_KEY_RE.test(k) &&
                v &&
                typeof v === 'object' &&
                !Array.isArray(v) &&
                (firstNumber(v, VALUE_KEYS) !== null ||
                    firstNumber(v, ['amount', 'quantity', 'balance']) !== null),
        );
    if (keyedByTicker) {
        const holdings = entries
            .map(([k, v]) => normalizeHolding({ symbol: k, ...v }))
            .filter(Boolean);
        if (holdings.length) return holdings;
    }
    for (const key of [
        'assets',
        'holdings',
        'balances',
        'positions',
        'tokens',
        'portfolio',
        'data',
        'items',
        'results',
    ]) {
        const hit = findAssetHoldings(payload[key], depth + 1);
        if (hit) return hit;
    }
    for (const value of Object.values(payload)) {
        const hit = findAssetHoldings(value, depth + 1);
        if (hit) return hit;
    }
    return null;
}

// Keys can themselves be data (wallet addresses, emails, ids, account names),
// so only keys shaped like API field names (lower-case start, letters and
// underscores) are kept in the outline below.
function maskKey(key) {
    if (/^(0x[0-9a-f]{8,}|bc1|[13][1-9A-HJ-NP-Za-km-z]{25,})/i.test(key))
        return '<address>';
    return /^[a-z][A-Za-z_]{0,39}$/.test(key) ? key : '<key>';
}

// The structure of a payload with every value replaced by its type, so a
// response fire can't read can be shared to fix the parser without exposing
// balances, names or addresses.
function payloadShape(value, depth = 0) {
    if (value === null) return 'null';
    if (Array.isArray(value)) {
        if (!value.length) return [];
        return depth >= 5
            ? [`array(${value.length})`]
            : [payloadShape(value[0], depth + 1), `…${value.length} items`];
    }
    if (typeof value !== 'object') return typeof value;
    if (depth >= 5) return 'object';
    const out = {};
    const keys = Object.keys(value);
    for (const key of keys.slice(0, 40))
        out[maskKey(key)] = payloadShape(value[key], depth + 1);
    if (keys.length > 40) out['…'] = `${keys.length - 40} more keys`;
    return out;
}

function stableId(name, addresses) {
    return crypto
        .createHash('sha256')
        .update(
            `${name}|${addresses
                .map((a) => a.toLowerCase())
                .sort()
                .join(',')}`,
        )
        .digest('hex')
        .slice(0, 16);
}

// Provider-neutral wallet records: one per CoinTracker wallet/account, with
// its addresses, chains, current USD value and per-asset holdings.
function normalizeWallets(payload) {
    const items = findWalletArray(payload) || [];
    const wallets = [];
    const warnings = [];
    const skippedProviderIds = [];
    for (const item of items) {
        const name = firstString(item, NAME_KEYS) || 'CoinTracker wallet';
        const addresses = collectStrings(item, ADDRESS_KEYS);
        const holdingsRaw = HOLDING_KEYS.map((k) => item[k]).find(
            Array.isArray,
        );
        const holdings = (holdingsRaw || [])
            .map(normalizeHolding)
            .filter(Boolean);
        const holdingsTotal = holdings.some((h) => h.usdValue !== null)
            ? holdings.reduce((s, h) => s + (h.usdValue || 0), 0)
            : null;
        // CoinTracker flags accounts it can't value right now; their balance
        // field isn't trustworthy then.
        const usdValue =
            item.values_unavailable === true
                ? null
                : (firstNumber(item, ACCOUNT_VALUE_KEYS) ?? holdingsTotal);
        const providerId = firstId(item) || stableId(name, addresses);
        if (usdValue === null) {
            // Still in CoinTracker, so its existing row is kept, not dropped.
            skippedProviderIds.push(providerId);
            warnings.push(
                `Skipped "${name}": no USD value in CoinTracker's response.`,
            );
            continue;
        }
        wallets.push({
            providerId,
            name,
            kind: firstString(item, [
                'connected_account_type',
                'account_type',
                'type',
                'kind',
                'source_type',
                'category',
            ]),
            chains: collectStrings(item, CHAIN_KEYS),
            addresses,
            usdValue: Math.round(usdValue * 100) / 100,
            holdings,
        });
    }
    // fire has no FX conversion, so balances in another base currency are
    // never stored as USD: every account is skipped (its row kept as-is)
    // and the sync is partial, so nothing is removed either.
    const currency = payload?.context?.base_currency;
    const foreign = typeof currency === 'string' && currency !== 'USD';
    const keepAll = (ids) => ({
        wallets: [],
        warnings: [
            `CoinTracker reports values in ${currency}, and fire only reads USD. Nothing was updated; set CoinTracker's base currency to USD and sync again.`,
        ],
        skippedProviderIds: ids,
        partial: true,
    });
    if (items.length && foreign)
        return keepAll([
            ...skippedProviderIds,
            ...wallets.map((w) => w.providerId),
        ]);
    const returned = Number(payload?.returned_count);
    // An absent total is unknown: Number(null) would read as 0.
    const total = Number(payload?.total_count ?? NaN);
    const truncated =
        payload?.truncated === true ||
        (Number.isFinite(returned) &&
            Number.isFinite(total) &&
            total > returned);
    if (items.length && truncated)
        warnings.push(
            Number.isFinite(total)
                ? `CoinTracker returned ${items.length} of ${total} accounts; the rest are kept as they were.`
                : 'CoinTracker truncated the account list; accounts not returned are kept as they were.',
        );
    if (!items.length) {
        const holdings = findAssetHoldings(payload);
        const valued = holdings?.filter((h) => h.usdValue !== null) || [];
        if (valued.length) {
            if (foreign) return keepAll(['cointracker-portfolio']);
            // Holdings by asset, not by wallet: one portfolio account for the
            // whole CoinTracker balance. A payload-level total wins over the
            // sum when CoinTracker reports one.
            const total =
                firstNumber(payload, VALUE_KEYS) ??
                firstNumber(payload, [
                    'total',
                    'portfolio_value',
                    'net_worth',
                ]) ??
                valued.reduce((sum, h) => sum + h.usdValue, 0);
            wallets.push({
                providerId: 'cointracker-portfolio',
                name: 'CoinTracker portfolio',
                kind: 'portfolio',
                chains: [],
                addresses: [],
                usdValue: Math.round(total * 100) / 100,
                holdings,
            });
            if (valued.length < holdings.length)
                warnings.push(
                    `${holdings.length - valued.length} asset(s) had no USD value and are not counted.`,
                );
            return {
                wallets,
                warnings,
                skippedProviderIds,
                partial: truncated,
            };
        }
        warnings.push(
            holdings
                ? 'CoinTracker returned assets without USD values.'
                : 'CoinTracker returned no wallets or accounts fire could recognize.',
        );
        // partial: nothing was recognized, so absence proves nothing. The
        // shape (no values) lets the user share what CoinTracker sent.
        return {
            wallets,
            warnings,
            skippedProviderIds,
            partial: true,
            payloadShape: payloadShape(payload),
        };
    }
    // partial when truncated: accounts CoinTracker didn't return this time
    // must be kept, not removed.
    return { wallets, warnings, skippedProviderIds, partial: truncated };
}

function summarizeTools(tools) {
    return tools.map((t) => ({
        name: t.name,
        description: String(t.description || '').slice(0, 300),
        arguments: Object.keys(t.inputSchema?.properties || {}),
        required: t.inputSchema?.required || [],
        score: scoreTool(t),
    }));
}

module.exports = {
    scoreTool,
    chooseBalanceTool,
    extractPayload,
    toNumber,
    normalizeWallets,
    payloadShape,
    summarizeTools,
};
