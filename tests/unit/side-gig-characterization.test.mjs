// Characterization of the Side Hustle Hub classic scripts. Expected values were
// recorded from the single-file side-gig.js before it was split (#788).
import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as fees from '../../app/lib/side-gig-fees.mjs';
import {
    scriptsInPageOrder,
    loadClassicScripts,
    plain,
} from './load-classic-scripts.mjs';

const SCRIPTS = scriptsInPageOrder(/^lib\/side-gig[a-z-]*\.js$/);

function element(value = '') {
    const el = {
        value,
        textContent: '',
        className: '',
        hidden: false,
        disabled: false,
        checked: false,
        style: {},
        attributes: {},
        dataset: {},
        classList: { add() {}, remove() {} },
        listeners: [],
        validity: { badInput: false },
        validationMessage: '',
        options: [{ value }],
        setCustomValidity(message) {
            el.validationMessage = message;
        },
        setAttribute(name, v) {
            el.attributes[name] = v;
        },
        addEventListener(type, fn) {
            el.listeners.push({ type, fn });
        },
        querySelector: () => null,
        after() {},
    };
    return el;
}

function setup(values = {}) {
    const elements = {};
    const stored = new Map();
    const created = [];
    const globals = {
        elements,
        stored,
        state: { sideGigLedger: [] },
        document: {
            getElementById: (id) => elements[id] ?? null,
            querySelector: () => null,
            querySelectorAll: () => [],
            createElement: () => {
                const el = element();
                created.push(el);
                return el;
            },
            body: { appendChild() {} },
        },
        localStorage: {
            getItem: (k) => (stored.has(k) ? stored.get(k) : null),
            setItem: (k, v) => stored.set(k, String(v)),
            removeItem: (k) => stored.delete(k),
        },
        Date: class extends Date {
            constructor(...args) {
                super(...(args.length ? args : ['2026-10-01T12:00:00Z']));
            }
            static now() {
                return 1790856000000;
            }
        },
        formatCurrency: (n) => `$${n.toFixed(2)}`,
        localIsoDate: () => '2026-10-01',
        saveState: vi.fn(async () => {}),
        refreshAllUI: vi.fn(),
        alert: vi.fn(),
        setTimeout: () => 0,
        clearTimeout() {},
        console: { error() {}, warn() {}, log() {} },
        ...fees,
    };
    const provided = new Set(Object.keys(globals));
    globals.provided = provided;
    globals.window = globals;
    for (const [id, value] of Object.entries(values))
        elements[id] = element(value);
    return loadClassicScripts(SCRIPTS, globals);
}

function withResults(prefix, values) {
    const all = { ...values };
    for (const name of ['gross', 'fees', 'profit', 'roi'])
        all[`${prefix}-res-${name}`] = '';
    all[`btn-save-${prefix}-sale`] = '';
    return setup(all);
}

const results = (ctx, prefix) =>
    ['gross', 'fees', 'profit', 'roi'].map(
        (name) => ctx.elements[`${prefix}-res-${name}`].textContent,
    );

describe('side gig scripts', () => {
    let ctx;
    beforeAll(() => {
        ctx = setup();
    });

    it('declares the same global functions', () => {
        const names = Object.keys(ctx)
            .filter((k) => typeof ctx[k] === 'function')
            .filter((k) => !ctx.provided.has(k))
            .sort();
        expect(names).toMatchInlineSnapshot(`
          [
            "applyHostedPlaidAccounts",
            "applyHostedPlaidPositions",
            "applyHostedPlaidTransactions",
            "blankCalcResults",
            "calculateEbayFeesTotal",
            "calculateEbayProfit",
            "calculateEtsyProfit",
            "calculateFBProfit",
            "calculateMercariProfit",
            "calculatePoshmarkProfit",
            "checkEbayConnection",
            "checkPlaidConnection",
            "consumeEbayOauthFragment",
            "deleteSideGigEntry",
            "fetchEbayStatus",
            "getHostedPlaidToken",
            "handleEbayConnectionLost",
            "importEbayReportText",
            "importMarketplaceReportText",
            "initEbayReportUpload",
            "initPlaidLink",
            "initPlatformCalculators",
            "initSideGigLedgerActions",
            "initSideGigManager",
            "isApiSyncedEbayEntry",
            "isBrowserOnlyMode",
            "isBrowserOnlyModeAsync",
            "isHostedPlaid",
            "loadEbaySettingsPanel",
            "loadPlaidSettingsPanel",
            "localEbayStatus",
            "logCalculatorSale",
            "plaidLinkLabel",
            "plaidRequest",
            "plaidStatusBadge",
            "readEbayLocal",
            "readMercariInputs",
            "readPoshmarkInputs",
            "renderCalcResults",
            "runEbaySyncNow",
            "runPlaidTransactionsSyncNow",
            "setHostedPlaidToken",
            "showEbayAvailability",
            "showSideGigToast",
            "syncEbayViaFunction",
            "syncEbayViaServer",
            "toggleEbaySyncSetting",
            "togglePlaidSyncSetting",
            "updateSideGigTax",
            "validateCalcInputs",
            "validateEbayInputs",
            "validateEtsyInputs",
            "validateFBInputs",
            "validateMercariInputs",
            "validatePoshmarkInputs",
            "writeEbayLocal",
          ]
        `);
    });

    it('runs the Mercari, Poshmark, Etsy and FB calculators', () => {
        const mercari = withResults('mercari', {
            'mercari-price': '100',
            'mercari-cost': '40',
            'mercari-shipping-buyer': '10',
            'mercari-shipping-actual': '12',
        });
        mercari.calculateMercariProfit();
        const poshmark = withResults('poshmark', {
            'poshmark-price': '50',
            'poshmark-cost': '60',
            'poshmark-shipping-discount': '2',
        });
        poshmark.calculatePoshmarkProfit();
        const etsy = withResults('etsy', {
            'etsy-price': '30',
            'etsy-cost': '5',
            'etsy-shipping-charged': '6',
            'etsy-shipping-actual': '4',
            'etsy-ads-rate': '12',
        });
        etsy.calculateEtsyProfit();
        const fb = withResults('fb', {
            'fb-price': '200',
            'fb-cost': '50',
            'fb-shipping-actual': '8',
        });
        fb.elements['fb-is-shipped'] = element();
        fb.elements['fb-is-shipped'].checked = true;
        fb.elements['fb-fee-note'] = element();
        fb.calculateFBProfit();
        expect({
            mercari: results(mercari, 'mercari'),
            poshmark: results(poshmark, 'poshmark'),
            poshmarkClass: poshmark.elements['poshmark-res-profit'].className,
            etsy: results(etsy, 'etsy'),
            fb: results(fb, 'fb'),
            fbNote: fb.elements['fb-fee-note'].textContent,
        }).toMatchInlineSnapshot(`
          {
            "etsy": [
              "$36.00",
              "$8.19",
              "$18.81",
              "376.2%",
            ],
            "fb": [
              "$200.00",
              "$10.00",
              "$132.00",
              "264.0%",
            ],
            "fbNote": "FB checkout fee: 5% (min $0.40)",
            "mercari": [
              "$110.00",
              "$11.00",
              "$47.00",
              "117.5%",
            ],
            "poshmark": [
              "$50.00",
              "$10.00",
              "$-22.00",
              "-36.7%",
            ],
            "poshmarkClass": "result-value text-coral",
          }
        `);
    });

    it('blanks results and disables logging on invalid input', () => {
        const etsy = withResults('etsy', {
            'etsy-price': '-1',
            'etsy-cost': '',
            'etsy-shipping-charged': '',
            'etsy-shipping-actual': '',
            'etsy-ads-rate': '30',
        });
        etsy.calculateEtsyProfit();
        expect({
            results: results(etsy, 'etsy'),
            disabled: etsy.elements['btn-save-etsy-sale'].disabled,
            message: etsy.elements['etsy-price'].validationMessage,
            rate: etsy.elements['etsy-ads-rate'].validationMessage,
        }).toMatchInlineSnapshot(`
          {
            "disabled": true,
            "message": "Item price must be zero or greater.",
            "rate": "Etsy Ads rate must be between 0 and 25.",
            "results": [
              "—",
              "—",
              "—",
              "—",
            ],
          }
        `);
    });

    it('logs a calculator sale, tags it and deletes it', async () => {
        const c = setup();
        await c.logCalculatorSale('Mercari', {
            price: 100,
            gross: 110,
            fees: 13.333,
            shipping: 12,
            cost: 40,
            net: 44.667,
        });
        const logged = plain(c.state.sideGigLedger);
        c.applyCostBasis = (entry, value) => ({ ...entry, costBasis: +value });
        await c.updateSideGigTax(logged[0].id, 'basisType', 'personal');
        await c.updateSideGigTax(logged[0].id, 'costBasis', '15');
        const tagged = plain(c.state.sideGigLedger);
        await c.deleteSideGigEntry(logged[0].id);
        expect({
            logged,
            tagged,
            left: plain(c.state.sideGigLedger),
            saves: c.saveState.mock.calls.length,
        }).toMatchInlineSnapshot(`
          {
            "left": [],
            "logged": [
              {
                "category": "Mercari",
                "costBasis": 40,
                "date": "2026-10-01",
                "desc": "Mercari Sale: $100 Item",
                "expenses": 25.33,
                "id": "1790856000000",
                "net": 44.67,
                "revenue": 110,
              },
            ],
            "saves": 4,
            "tagged": [
              {
                "basisType": "personal",
                "category": "Mercari",
                "costBasis": 15,
                "date": "2026-10-01",
                "desc": "Mercari Sale: $100 Item",
                "expenses": 25.33,
                "id": "1790856000000",
                "net": 44.67,
                "revenue": 110,
              },
            ],
          }
        `);
    });

    it('merges hosted Plaid accounts, positions and transactions', () => {
        const c = setup();
        c.state.customAccounts = [
            { id: 'manual' },
            { id: 'legacy', source: 'plaid' },
            { id: 'old', source: 'plaid', plaidItemId: 'a' },
            { id: 'other', source: 'plaid', plaidItemId: 'b' },
        ];
        c.state.importedPositions = [
            { id: 'manual' },
            { id: 'legacy', source: 'plaid' },
            { id: 'old', source: 'plaid', plaidItemId: 'a' },
        ];
        c.state.spendingTransactions = [{ id: '1' }, { id: '2', amount: 1 }];
        c.applyHostedPlaidAccounts(
            [{ id: 'new', source: 'plaid', plaidItemId: 'a' }],
            ['a'],
            false,
        );
        c.applyHostedPlaidPositions([{ id: 'p' }], ['a'], true);
        c.applyHostedPlaidTransactions({
            transactions: {
                added: [{ id: '3' }, { id: '2' }],
                modified: [{ id: '2', amount: 9 }, { id: '4' }],
                removedIds: ['1'],
            },
        });
        expect(plain(c.state)).toMatchInlineSnapshot(`
          {
            "customAccounts": [
              {
                "id": "manual",
              },
              {
                "id": "other",
                "plaidItemId": "b",
                "source": "plaid",
              },
              {
                "id": "new",
                "plaidItemId": "a",
                "source": "plaid",
              },
            ],
            "importedPositions": [
              {
                "id": "manual",
              },
              {
                "id": "legacy",
                "source": "plaid",
              },
              {
                "id": "p",
              },
            ],
            "sideGigLedger": [],
            "spendingTransactions": [
              {
                "amount": 9,
                "id": "2",
              },
              {
                "id": "3",
              },
              {
                "id": "4",
              },
            ],
          }
        `);
    });

    it('labels Plaid status and the Link button', () => {
        const cases = [
            { configured: true, reauthRequired: true, itemCount: 1 },
            {
                connected: true,
                itemCount: 2,
                lastSync: { ok: false, errorCode: 'X' },
            },
            { connected: true, itemCount: 2 },
            { itemCount: 0 },
        ];
        expect(
            cases.map((d) => [
                plain(ctx.plaidStatusBadge(d)),
                ctx.plaidLinkLabel(d),
            ]),
        ).toMatchInlineSnapshot(`
          [
            [
              {
                "color": "var(--color-warning, var(--color-danger))",
                "label": "Re-link required (1 account) — Plaid needs you to sign in at the institution again",
                "linkable": true,
              },
              "Re-link Investment Account via Plaid",
            ],
            [
              {
                "color": "var(--color-danger)",
                "label": "Linked (2 accounts) · Last sync failed (X)",
                "linkable": true,
              },
              "Link Another Account via Plaid",
            ],
            [
              {
                "color": "var(--color-success)",
                "label": "Linked (2 accounts)",
                "linkable": true,
              },
              "Link Another Account via Plaid",
            ],
            [
              {
                "color": "var(--text-muted)",
                "label": "Not Linked",
                "linkable": true,
              },
              "Link Investment Account via Plaid",
            ],
          ]
        `);
    });

    it('reads browser-only eBay status from local storage', () => {
        const c = setup();
        const before = c.isBrowserOnlyMode();
        c.writeEbayLocal('fire_tracker_ebay_last_sync', '2026-09-30');
        c.ebayReadOutcome = () => null;
        expect({
            before,
            status: plain(c.localEbayStatus()),
            synced: c.isApiSyncedEbayEntry({ id: 'ebay-7', orderId: '7' }),
            manual: c.isApiSyncedEbayEntry({ id: '7', orderId: '7' }),
        }).toMatchInlineSnapshot(`
          {
            "before": true,
            "manual": false,
            "status": {
              "connected": false,
              "lastSync": "2026-09-30",
              "lastSyncOutcome": null,
              "syncEnabled": true,
            },
            "synced": true,
          }
        `);
    });

    it('wires the platform calculators to their inputs', () => {
        const c = setup({ 'etsy-price': '', 'mercari-price': '' });
        c.calculateEtsyProfit = c.calculateFBProfit = () => {};
        c.calculateMercariProfit = c.calculatePoshmarkProfit = () => {};
        c.initPlatformCalculators();
        expect(
            Object.fromEntries(
                Object.entries(c.elements).map(([id, el]) => [
                    id,
                    el.listeners.map((l) => l.type),
                ]),
            ),
        ).toMatchInlineSnapshot(`
          {
            "etsy-price": [
              "input",
            ],
            "mercari-price": [
              "input",
              "change",
            ],
          }
        `);
    });
});
