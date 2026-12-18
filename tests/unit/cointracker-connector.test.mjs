import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'crypto';
import ct from '../../app/lib/cointracker-connector.js';

// CoinTracker connector (OAuth + read-only MCP client), the shared handlers
// and the Netlify Function. Every network call goes through a fake fetch.

const ENV = {
    // Test-only 64-hex-char key, not a real secret.
    SYNC_MASTER_KEY: '33'.repeat(32),
    COINTRACKER_CLIENT_ID: undefined,
    COINTRACKER_BALANCE_TOOL: undefined,
    COINTRACKER_REDIRECT_URI: undefined,
};
const saved = {};

beforeEach(() => {
    for (const [k, v] of Object.entries(ENV)) {
        saved[k] = process.env[k];
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    for (const k of Object.keys(ENV)) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const jsonRes = (status, body, headers = {}) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json', ...headers },
    });

const TOOLS = [
    {
        name: 'get_transactions',
        description: 'List wallet transactions',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'get_wallet_balances',
        description:
            'Current balances for each connected wallet and exchange account',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'get_wallet_detail',
        description: 'Balances for one wallet',
        inputSchema: {
            type: 'object',
            properties: { wallet_id: { type: 'string' } },
            required: ['wallet_id'],
        },
    },
];

const BALANCES = {
    wallets: [
        {
            id: 'w1',
            name: 'Ledger ETH',
            blockchain: 'ethereum',
            address: '0xAbC0000000000000000000000000000000000001',
            holdings: [
                { symbol: 'eth', amount: '1.5', usd_value: '$4,500.00' },
                { symbol: 'USDC', amount: 100, usd_value: 100 },
            ],
        },
        { id: 'w2', name: 'Coinbase', type: 'exchange', total_value: 250.5 },
        { id: 'w3', name: 'Dust wallet', address: 'bc1qxyz' },
    ],
};

// Fake MCP server + token endpoint. `opts.unauthorizedOnce` makes the
// first initialize answer 401; `opts.sse` answers in SSE framing.
function fakeCoinTracker(opts = {}) {
    const calls = [];
    let rejected = false;
    const impl = vi.fn(async (url, init = {}) => {
        const body = init.body ? String(init.body) : '';
        calls.push({ url: String(url), init, body });
        if (String(url) === ct.ENDPOINTS.token) {
            const params = new URLSearchParams(body);
            if (opts.tokenError)
                return jsonRes(400, { error: opts.tokenError });
            return jsonRes(200, {
                access_token: `at-${params.get('grant_type')}`,
                refresh_token: 'rt-new',
                expires_in: 3600,
            });
        }
        if (String(url) === ct.ENDPOINTS.register) {
            return jsonRes(201, { client_id: 'dcr-client' });
        }
        if (String(url) === ct.ENDPOINTS.revoke)
            return new Response(null, { status: 200 });
        if (String(url) === ct.MCP_URL) {
            if (opts.forbidden) return new Response('', { status: 403 });
            const msg = JSON.parse(body);
            if (
                msg.method === 'initialize' &&
                opts.unauthorizedOnce &&
                !rejected
            ) {
                rejected = true;
                return new Response('', { status: 401 });
            }
            if (!('id' in msg)) return new Response(null, { status: 202 });
            let result;
            if (msg.method === 'initialize')
                result = { protocolVersion: '2025-06-18', capabilities: {} };
            if (msg.method === 'tools/list')
                result = { tools: opts.tools || TOOLS };
            if (msg.method === 'tools/call')
                result = {
                    content: [
                        {
                            type: 'text',
                            text: JSON.stringify(opts.payload || BALANCES),
                        },
                    ],
                };
            const reply = { jsonrpc: '2.0', id: msg.id, result };
            if (opts.sse) {
                return new Response(
                    `event: message\ndata: ${JSON.stringify(reply)}\n\n`,
                    {
                        status: 200,
                        headers: {
                            'content-type': 'text/event-stream',
                            'mcp-session-id': 'sess-1',
                        },
                    },
                );
            }
            return jsonRes(200, reply, { 'mcp-session-id': 'sess-1' });
        }
        throw new Error(`unexpected fetch ${url}`);
    });
    return { impl, calls };
}

const TOKENS = {
    v: 1,
    client_id: 'dcr-client',
    access_token: 'at-old',
    refresh_token: 'rt-old',
    expires_at: Date.now() + 3600_000,
    connected_at: '2026-10-01T00:00:00.000Z',
};

describe('OAuth helpers', () => {
    it('builds an S256 PKCE authorization URL bound to the MCP resource', () => {
        const { verifier, challenge } = ct.createPkce();
        expect(challenge).toBe(
            crypto.createHash('sha256').update(verifier).digest('base64url'),
        );
        const url = new URL(
            ct.buildAuthorizationUrl({
                clientId: 'c1',
                redirectUri: 'https://x.test/api/sync/cointracker/callback',
                state: 's1',
                challenge,
            }),
        );
        expect(url.origin + url.pathname).toBe(ct.ENDPOINTS.authorize);
        expect(url.searchParams.get('code_challenge_method')).toBe('S256');
        expect(url.searchParams.get('scope')).toBe('mcp:read offline_access');
        expect(url.searchParams.get('resource')).toBe(ct.MCP_URL);
    });

    it('registers a public client dynamically, or uses COINTRACKER_CLIENT_ID', async () => {
        const { impl, calls } = fakeCoinTracker();
        expect(await ct.registerClient('https://x.test/cb', impl)).toBe(
            'dcr-client',
        );
        const reg = JSON.parse(calls[0].body);
        expect(reg.token_endpoint_auth_method).toBe('none');
        expect(reg.redirect_uris).toEqual(['https://x.test/cb']);
        expect(calls[0].init.headers['User-Agent']).toBe(ct.USER_AGENT);

        process.env.COINTRACKER_CLIENT_ID = 'pinned';
        const spy = vi.fn();
        expect(await ct.registerClient('https://x.test/cb', spy)).toBe(
            'pinned',
        );
        expect(spy).not.toHaveBeenCalled();
    });

    it('maps invalid_grant on refresh to cointracker_revoked', async () => {
        const { impl } = fakeCoinTracker({ tokenError: 'invalid_grant' });
        await expect(ct.refreshTokens(TOKENS, impl)).rejects.toMatchObject({
            code: 'cointracker_revoked',
            status: 401,
        });
    });

    it('keeps the old refresh token when none is rotated in', async () => {
        const impl = vi.fn(async () =>
            jsonRes(200, { access_token: 'a2', expires_in: 60 }),
        );
        const next = await ct.refreshTokens(TOKENS, impl);
        expect(next.refresh_token).toBe('rt-old');
        expect(next.connected_at).toBe(TOKENS.connected_at);
    });

    it('round-trips sealed tokens and rejects garbage', () => {
        expect(ct.unsealTokens(ct.sealTokens(TOKENS))).toEqual(TOKENS);
        expect(() => ct.unsealTokens('nope')).toThrow(/unreadable/);
    });

    it('expires the pending OAuth cookie', () => {
        const sealed = ct.sealPending({ state: 's', verifier: 'v' });
        expect(ct.unsealPending(sealed).state).toBe('s');
        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 11 * 60 * 1000);
        expect(ct.unsealPending(sealed)).toBeNull();
    });
});

describe('MCP client', () => {
    it('parses JSON and SSE JSON-RPC responses', () => {
        expect(
            ct.parseRpcResponse('{"id":1,"result":{}}', 'application/json', 1),
        ).toEqual({
            id: 1,
            result: {},
        });
        const sse =
            'data: {"id":9}\n\nevent: message\ndata: {"id":2,"result":{"ok":true}}\n\n';
        expect(ct.parseRpcResponse(sse, 'text/event-stream', 2).result.ok).toBe(
            true,
        );
    });

    it('picks the wallet-balance tool, never transactions or tools needing arguments', () => {
        expect(ct.chooseBalanceTool(TOOLS).name).toBe('get_wallet_balances');
        expect(ct.chooseBalanceTool([TOOLS[0], TOOLS[2]])).toBeNull();
        process.env.COINTRACKER_BALANCE_TOOL = 'get_transactions';
        expect(ct.chooseBalanceTool(TOOLS).name).toBe('get_transactions');
    });

    it('surfaces tool errors and non-JSON output', () => {
        expect(() =>
            ct.extractPayload({
                isError: true,
                content: [{ type: 'text', text: 'boom' }],
            }),
        ).toThrow(/boom/);
        expect(() =>
            ct.extractPayload({ content: [{ type: 'text', text: 'hello' }] }),
        ).toThrow(/cannot read/);
        expect(ct.extractPayload({ structuredContent: { a: 1 } })).toEqual({
            a: 1,
        });
    });
});

describe('normalizeWallets', () => {
    it('normalizes wallets, sums holdings and skips value-less entries', () => {
        const { wallets, warnings } = ct.normalizeWallets(BALANCES);
        expect(wallets).toHaveLength(2);
        expect(wallets[0]).toMatchObject({
            providerId: 'w1',
            name: 'Ledger ETH',
            chains: ['ethereum'],
            addresses: ['0xAbC0000000000000000000000000000000000001'],
            usdValue: 4600,
        });
        expect(wallets[0].holdings[0]).toEqual({
            symbol: 'ETH',
            quantity: 1.5,
            usdValue: 4500,
        });
        expect(wallets[1]).toMatchObject({
            providerId: 'w2',
            kind: 'exchange',
            usdValue: 250.5,
        });
        expect(warnings[0]).toMatch(/Dust wallet/);
    });

    it('finds wallet arrays nested anywhere and derives stable ids', () => {
        const payload = {
            data: {
                accounts: [
                    { label: 'Phantom', addresses: ['SoLaddr'], value: '12' },
                ],
            },
        };
        const a = ct.normalizeWallets(payload).wallets[0];
        const b = ct.normalizeWallets(payload).wallets[0];
        expect(a.name).toBe('Phantom');
        expect(a.providerId).toMatch(/^[0-9a-f]{16}$/);
        expect(a.providerId).toBe(b.providerId);
    });

    it('warns instead of inventing wallets from an unrecognized payload', () => {
        const { wallets, warnings } = ct.normalizeWallets({ total: 5 });
        expect(wallets).toEqual([]);
        expect(warnings[0]).toMatch(/no wallets/);
    });

    it('reads an asset-level portfolio as one portfolio account, not one wallet per asset', () => {
        const payload = {
            portfolio: {
                assets: [
                    {
                        name: 'Ethereum',
                        symbol: 'ETH',
                        quantity: '8.05847714',
                        value: { amount: '19528.99', currency: 'USD' },
                    },
                    {
                        name: 'Polygon (prev. MATIC)',
                        symbol: 'POL',
                        quantity: 28211.422,
                        value: 2699.71,
                    },
                    {
                        asset: { name: 'Bitcoin', symbol: 'btc' },
                        amount: 0.00844119,
                        usd_value: '$688.65',
                    },
                ],
            },
        };
        const { wallets, warnings, partial } = ct.normalizeWallets(payload);
        expect(partial).toBe(false);
        expect(warnings).toEqual([]);
        expect(wallets).toHaveLength(1);
        expect(wallets[0]).toMatchObject({
            providerId: 'cointracker-portfolio',
            name: 'CoinTracker portfolio',
            kind: 'portfolio',
            usdValue: 22917.35,
        });
        expect(wallets[0].holdings.map((h) => h.symbol)).toEqual([
            'ETH',
            'POL',
            'BTC',
        ]);
        expect(wallets[0].holdings[0]).toEqual({
            symbol: 'ETH',
            quantity: 8.05847714,
            usdValue: 19528.99,
        });
    });

    it('reads holdings keyed by ticker and prefers a reported total', () => {
        const { wallets } = ct.normalizeWallets({
            total_value: '2,500.00',
            balances: {
                AVAX: { amount: 250, usd_value: 2455.06 },
                PIXL: { amount: 100000, usd_value: 419.7 },
            },
        });
        expect(wallets).toHaveLength(1);
        expect(wallets[0].usdValue).toBe(2500);
        expect(wallets[0].holdings.map((h) => h.symbol)).toEqual([
            'AVAX',
            'PIXL',
        ]);
    });

    it('still reads wallets that hold assets (assets do not shadow wallets)', () => {
        const { wallets } = ct.normalizeWallets(BALANCES);
        expect(wallets.map((w) => w.providerId)).toEqual(['w1', 'w2']);
    });

    it('returns a value-free outline of an unreadable payload', () => {
        const payload = {
            result: {
                summary: { networth: 25791.41, currency: 'USD' },
                byAddress: {
                    '0xAbC0000000000000000000000000000000000001': {
                        label: 'My Ledger',
                        amount: 3,
                    },
                },
                notes: ['private note', 'another'],
            },
        };
        const r = ct.normalizeWallets(payload);
        expect(r.partial).toBe(true);
        expect(r.wallets).toEqual([]);
        expect(r.payloadShape).toEqual({
            result: {
                summary: { networth: 'number', currency: 'string' },
                byAddress: {
                    '<address>': { label: 'string', amount: 'number' },
                },
                notes: ['string', '…2 items'],
            },
        });
        const text = JSON.stringify(r.payloadShape);
        for (const secret of ['25791', 'My Ledger', '0xAbC', 'private'])
            expect(text).not.toContain(secret);
    });

    // Shape taken from a live get_connected_accounts response (values are
    // made up): fiat value in `balance`/`calculated_balance` strings, keyed
    // by connected_account_handle, no addresses or holdings.
    const CONNECTED = () => ({
        context: { base_currency: 'USD', as_of_timestamp: '2026-10-14T23:46Z' },
        result_guidance: 'Use connected_account_handle to drill in.',
        applied_filters: { limit: 50, include_idle_accounts: false },
        connected_accounts: [
            {
                connected_account_handle: 'ca_ledger',
                connected_account_type: 'on_chain_wallet',
                name: 'Ledger ETH',
                platform: 'Ethereum',
                balance: '19528.99',
                calculated_balance: '19530.10',
                value_difference: '1.11',
                asset_count: 4,
                values_unavailable: false,
                transaction_count: null,
                sync_status: 'idle',
            },
            {
                connected_account_handle: 'ca_coinbase',
                connected_account_type: 'exchange',
                name: 'Coinbase',
                platform: 'Coinbase',
                balance: '$2,455.06',
                calculated_balance: '2455.06',
                asset_count: 2,
                values_unavailable: false,
                sync_status: 'idle',
            },
            {
                connected_account_handle: 'ca_manual',
                connected_account_type: 'manual_wallet',
                name: 'Paper wallet',
                platform: 'Bitcoin',
                balance: null,
                calculated_balance: '688.65 USD',
                asset_count: 1,
                values_unavailable: false,
                sync_status: 'not_applicable',
            },
            {
                connected_account_handle: 'ca_broken',
                connected_account_type: 'exchange',
                name: 'Broken exchange',
                platform: 'Kraken',
                balance: '0',
                calculated_balance: '0',
                asset_count: 0,
                values_unavailable: true,
                sync_status: 'failed',
            },
        ],
        other_transactions_bucket: {
            id: 'otb',
            value: null,
            asset_count: null,
        },
        returned_count: 4,
        total_count: 4,
        truncated: false,
        counts_by_type: { on_chain_wallet: 1, exchange: 2, manual_wallet: 1 },
        app_links: [
            { link_type: 'x', label: 'Open', url: 'https://x', reason: 'r' },
        ],
    });

    it('reads get_connected_accounts: balance as the value, handle as the id', () => {
        const { wallets, warnings, skippedProviderIds, partial, payloadShape } =
            ct.normalizeWallets(CONNECTED());
        expect(partial).toBe(false);
        expect(payloadShape).toBeUndefined();
        expect(
            wallets.map((w) => [w.providerId, w.name, w.kind, w.usdValue]),
        ).toEqual([
            ['ca_ledger', 'Ledger ETH', 'on_chain_wallet', 19528.99],
            ['ca_coinbase', 'Coinbase', 'exchange', 2455.06],
            // No reported balance: falls back to calculated_balance.
            ['ca_manual', 'Paper wallet', 'manual_wallet', 688.65],
        ]);
        // values_unavailable: kept as-is, not valued at $0.
        expect(skippedProviderIds).toEqual(['ca_broken']);
        expect(warnings).toEqual([
            'Skipped "Broken exchange": no USD value in CoinTracker\'s response.',
        ]);
    });

    it('treats a truncated account list as partial so missing accounts are kept', () => {
        const payload = CONNECTED();
        payload.total_count = 12;
        payload.truncated = true;
        const { partial, warnings } = ct.normalizeWallets(payload);
        expect(partial).toBe(true);
        expect(warnings.join(' ')).toMatch(/returned 4 of 12 accounts/);
    });

    it('never stores non-USD balances as USD: skips every account and keeps rows', () => {
        const payload = CONNECTED();
        payload.context.base_currency = 'EUR';
        const r = ct.normalizeWallets(payload);
        expect(r.wallets).toEqual([]);
        expect(r.partial).toBe(true);
        expect(r.skippedProviderIds.sort()).toEqual(
            ['ca_broken', 'ca_coinbase', 'ca_ledger', 'ca_manual'].sort(),
        );
        expect(r.warnings).toHaveLength(1);
        expect(r.warnings[0]).toMatch(/values in EUR, and fire only reads USD/);
    });

    it('still treats `balance` on a holding row as a quantity', () => {
        const { wallets } = ct.normalizeWallets({
            wallets: [
                {
                    id: 'w9',
                    name: 'Ledger',
                    address: '0x1',
                    holdings: [
                        { symbol: 'ETH', balance: '2', usd_value: 5000 },
                    ],
                },
            ],
        });
        expect(wallets[0].holdings[0]).toEqual({
            symbol: 'ETH',
            quantity: 2,
            usdValue: 5000,
        });
        expect(wallets[0].usdValue).toBe(5000);
    });

    it('requests the largest page the balance tool allows, and nothing it does not publish', () => {
        expect(
            ct.balanceToolArgs({
                inputSchema: {
                    properties: { limit: { type: 'integer', maximum: 200 } },
                },
            }),
        ).toEqual({ limit: 200 });
        expect(
            ct.balanceToolArgs({
                inputSchema: { properties: { limit: { type: 'integer' } } },
            }),
        ).toEqual({});
        expect(ct.balanceToolArgs({ inputSchema: {} })).toEqual({});
    });

    it('omits the outline when wallets were read', () => {
        expect(ct.normalizeWallets(BALANCES).payloadShape).toBeUndefined();
    });
});
