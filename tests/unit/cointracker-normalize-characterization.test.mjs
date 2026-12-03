// Characterization of CoinTracker tool selection and payload normalization.
// Expected values were recorded before the code left cointracker-connector.js
// (#788).
import { describe, it, expect, afterEach } from 'vitest';
import ct from '../../app/lib/cointracker-connector.js';

const pinned = process.env.COINTRACKER_BALANCE_TOOL;
afterEach(() => {
    if (pinned === undefined) delete process.env.COINTRACKER_BALANCE_TOOL;
    else process.env.COINTRACKER_BALANCE_TOOL = pinned;
});

const outcome = (fn) => {
    try {
        return fn();
    } catch (err) {
        return { message: err.message, code: err.code, status: err.status };
    }
};

describe('CoinTracker normalization', () => {
    it('keeps the public export list', () => {
        expect(Object.keys(ct)).toMatchInlineSnapshot(`
          [
            "MCP_URL",
            "ENDPOINTS",
            "SCOPE",
            "AUDIENCE",
            "USER_AGENT",
            "CALLBACK_PATH",
            "isConfigured",
            "redirectUriFor",
            "createPkce",
            "registerClient",
            "buildAuthorizationUrl",
            "exchangeCode",
            "refreshTokens",
            "revokeTokens",
            "sealTokens",
            "unsealTokens",
            "sealPending",
            "unsealPending",
            "statesMatch",
            "describeToken",
            "parseRpcResponse",
            "createMcpSession",
            "scoreTool",
            "chooseBalanceTool",
            "extractPayload",
            "toNumber",
            "normalizeWallets",
            "payloadShape",
            "balanceToolArgs",
            "summarizeTools",
            "syncWallets",
            "inspectTools",
          ]
        `);
    });

    it('honours a pinned balance tool', () => {
        const tools = [{ name: 'a' }, { name: 'list_wallet_balances' }];
        delete process.env.COINTRACKER_BALANCE_TOOL;
        const picked = ct.chooseBalanceTool(tools)?.name;
        process.env.COINTRACKER_BALANCE_TOOL = 'a';
        const forced = ct.chooseBalanceTool(tools)?.name;
        process.env.COINTRACKER_BALANCE_TOOL = 'missing';
        expect([picked, forced, ct.chooseBalanceTool(tools)])
            .toMatchInlineSnapshot(`
              [
                "list_wallet_balances",
                "a",
                null,
              ]
            `);
    });

    it('extracts payloads and reports tool errors', () => {
        expect(
            [
                { structuredContent: { a: 1 } },
                {
                    content: [
                        { type: 'image' },
                        { type: 'text', text: 'nope' },
                        { type: 'text', text: '{"b":2}' },
                    ],
                },
                { isError: true, content: [{ text: 'boom' }] },
                { isError: true },
                { content: [] },
            ].map((r) => outcome(() => ct.extractPayload(r))),
        ).toMatchInlineSnapshot(`
          [
            {
              "a": 1,
            },
            {
              "b": 2,
            },
            {
              "code": "mcp_failed",
              "message": "CoinTracker tool error: boom",
              "status": 502,
            },
            {
              "code": "mcp_failed",
              "message": "CoinTracker tool error: unknown",
              "status": 502,
            },
            {
              "code": "unparseable",
              "message": "CoinTracker returned balances fire cannot read (no JSON content).",
              "status": 502,
            },
          ]
        `);
    });

    it('parses numbers and tool arguments', () => {
        expect({
            numbers: [
                '$1,234.56',
                '12 USD',
                'abc',
                '',
                Infinity,
                { amount: '5' },
                { usd: 3 },
                true,
                null,
            ].map((v) => ct.toNumber(v)),
            args: [
                ct.balanceToolArgs({
                    inputSchema: { properties: { limit: { maximum: 200 } } },
                }),
                ct.balanceToolArgs({}),
            ],
        }).toMatchInlineSnapshot(`
          {
            "args": [
              {
                "limit": 200,
              },
              {},
            ],
            "numbers": [
              1234.56,
              12,
              null,
              null,
              null,
              5,
              3,
              null,
              null,
            ],
          }
        `);
    });

    it('normalizes wallet payloads', () => {
        const wallets = {
            data: {
                accounts: [
                    {
                        wallet_name: 'Cold',
                        addresses: [{ address: '0xAbC' }, 'bc1q'],
                        chain: { name: 'ethereum' },
                        holdings: [
                            { asset: { symbol: 'eth' }, amount: '2', usd: 10 },
                            { currency: 'btc', value: '5.555' },
                            { nothing: true },
                            null,
                        ],
                    },
                    {
                        id: 7,
                        name: 'Broken',
                        values_unavailable: true,
                        balance: 3,
                    },
                ],
            },
            returned_count: 2,
            total_count: 5,
        };
        expect([
            ct.normalizeWallets(wallets),
            ct.normalizeWallets({
                context: { base_currency: 'EUR' },
                wallets: [{ id: 'x', name: 'E', balance: 1 }],
            }),
            ct.normalizeWallets({
                portfolio: {
                    ETH: { amount: 1, value: 100 },
                    DOGE: { amount: 2 },
                },
            }),
            ct.normalizeWallets({ assets: [{ symbol: 'ETH', amount: 1 }] }),
            ct.normalizeWallets(null),
        ]).toMatchInlineSnapshot(`
          [
            {
              "partial": true,
              "skippedProviderIds": [
                "7",
              ],
              "wallets": [
                {
                  "addresses": [
                    "0xAbC",
                    "bc1q",
                  ],
                  "chains": [
                    "ethereum",
                  ],
                  "holdings": [
                    {
                      "quantity": 2,
                      "symbol": "ETH",
                      "usdValue": 10,
                    },
                    {
                      "quantity": null,
                      "symbol": "BTC",
                      "usdValue": 5.555,
                    },
                  ],
                  "kind": null,
                  "name": "Cold",
                  "providerId": "63a7e2eacb332231",
                  "usdValue": 15.56,
                },
              ],
              "warnings": [
                "Skipped "Broken": no USD value in CoinTracker's response.",
                "CoinTracker returned 2 of 5 accounts; the rest are kept as they were.",
              ],
            },
            {
              "partial": true,
              "skippedProviderIds": [
                "x",
              ],
              "wallets": [],
              "warnings": [
                "CoinTracker reports values in EUR, and fire only reads USD. Nothing was updated; set CoinTracker's base currency to USD and sync again.",
              ],
            },
            {
              "partial": false,
              "skippedProviderIds": [],
              "wallets": [
                {
                  "addresses": [],
                  "chains": [],
                  "holdings": [
                    {
                      "quantity": 1,
                      "symbol": "ETH",
                      "usdValue": 100,
                    },
                    {
                      "quantity": 2,
                      "symbol": "DOGE",
                      "usdValue": null,
                    },
                  ],
                  "kind": "portfolio",
                  "name": "CoinTracker portfolio",
                  "providerId": "cointracker-portfolio",
                  "usdValue": 100,
                },
              ],
              "warnings": [
                "1 asset(s) had no USD value and are not counted.",
              ],
            },
            {
              "partial": true,
              "payloadShape": {
                "assets": [
                  {
                    "amount": "number",
                    "symbol": "string",
                  },
                  "…1 items",
                ],
              },
              "skippedProviderIds": [],
              "wallets": [],
              "warnings": [
                "CoinTracker returned assets without USD values.",
              ],
            },
            {
              "partial": true,
              "payloadShape": "null",
              "skippedProviderIds": [],
              "wallets": [],
              "warnings": [
                "CoinTracker returned no wallets or accounts fire could recognize.",
              ],
            },
          ]
        `);
    });

    it('outlines unreadable payloads without leaking values', () => {
        expect(
            ct.payloadShape({
                '0x1234567890abcdef': [1, 2],
                ['k'.repeat(41)]: [],
                deep: { a: { b: { c: { d: { e: { f: 1 } } } } } },
                list: [[[[[[1]]]]]],
                none: null,
                many: Object.fromEntries(
                    Array.from({ length: 42 }, (_, i) => [`k${i}`, 's']),
                ),
            }),
        ).toMatchInlineSnapshot(`
          {
            "<address>": [
              "number",
              "…2 items",
            ],
            "<key>": [],
            "deep": {
              "a": {
                "b": {
                  "c": {
                    "d": "object",
                  },
                },
              },
            },
            "list": [
              [
                [
                  [
                    [
                      "array(1)",
                    ],
                    "…1 items",
                  ],
                  "…1 items",
                ],
                "…1 items",
              ],
              "…1 items",
            ],
            "many": {
              "k0": "string",
              "k1": "string",
              "k10": "string",
              "k11": "string",
              "k12": "string",
              "k13": "string",
              "k14": "string",
              "k15": "string",
              "k16": "string",
              "k17": "string",
              "k18": "string",
              "k19": "string",
              "k2": "string",
              "k20": "string",
              "k21": "string",
              "k22": "string",
              "k23": "string",
              "k24": "string",
              "k25": "string",
              "k26": "string",
              "k27": "string",
              "k28": "string",
              "k29": "string",
              "k3": "string",
              "k30": "string",
              "k31": "string",
              "k32": "string",
              "k33": "string",
              "k34": "string",
              "k35": "string",
              "k36": "string",
              "k37": "string",
              "k38": "string",
              "k39": "string",
              "k4": "string",
              "k5": "string",
              "k6": "string",
              "k7": "string",
              "k8": "string",
              "k9": "string",
              "…": "2 more keys",
            },
            "none": "null",
          }
        `);
        expect(
            ct.summarizeTools([
                { name: 'list_wallets', description: 'd'.repeat(400) },
            ]),
        ).toMatchInlineSnapshot(`
          [
            {
              "arguments": [],
              "description": "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
              "name": "list_wallets",
              "required": [],
              "score": 5,
            },
          ]
        `);
    });
});
