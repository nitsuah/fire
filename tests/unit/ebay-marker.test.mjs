import { describe, it, expect, vi } from 'vitest';
import { asClassic } from './load-classic-scripts.mjs';
import fs from 'node:fs';
import vm from 'node:vm';

const TOKEN_KEY = 'fire_tracker_ebay_token';
const PENDING_KEY = 'fire_tracker_ebay_connect_pending';
const FIXED_NOW = '2026-10-30T12:00:00.000Z';

const makeStorage = (values = new Map()) => ({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
});

const source = (name) =>
    fs.readFileSync(new URL('../../app/lib/' + name, import.meta.url), 'utf8');

function hostedHarness() {
    const values = new Map([[TOKEN_KEY, 'sealed-credential']]);
    const context = vm.createContext({
        localStorage: makeStorage(values),
        sessionStorage: makeStorage(),
        Date: class extends Date {
            constructor(...args) {
                super(...(args.length ? args : [FIXED_NOW]));
            }
        },
        state: { sideGigLedger: [] },
        fetch: vi.fn(),
        saveState: vi.fn().mockResolvedValue(undefined),
        document: { getElementById: () => null },
        window: { location: { hash: '', pathname: '/', search: '' } },
        history: { replaceState: vi.fn() },
        alert: vi.fn(),
        console,
    });
    context.crypto = globalThis.crypto;
    vm.runInContext(asClassic(source('html-utils.mjs')), context);
    vm.runInContext(source('ebay-status.js'), context);
    vm.runInContext(source('side-gig-ebay.js'), context);
    vm.runInContext(source('side-gig.js'), context);
    context.showSideGigToast = vi.fn();
    return { context, values };
}

function setOAuthNonce(context, nonce) {
    context.sessionStorage.setItem(PENDING_KEY, nonce);
}

describe('eBay grant marker handling', () => {
    it('stores "cookie" when fragment value is "cookie"', () => {
        const { context, values } = hostedHarness();
        const nonce = 'ab'.repeat(16);
        setOAuthNonce(context, nonce);
        context.window.location.hash = `#ebay-connected=cookie&n=${nonce}`;
        context.consumeEbayOauthFragment();
        expect(values.get(TOKEN_KEY)).toBe('cookie');
    });

    it('stores nothing and warns when fragment value is not "cookie"', () => {
        const { context, values } = hostedHarness();
        const nonce = 'ab'.repeat(16);
        setOAuthNonce(context, nonce);
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const toastSpy = vi
            .spyOn(context, 'showSideGigToast')
            .mockImplementation(() => {});
        context.window.location.hash = `#ebay-connected=unexpected-value&n=${nonce}`;
        context.consumeEbayOauthFragment();
        expect(values.get(TOKEN_KEY)).toBe('sealed-credential'); // unchanged
        expect(warnSpy).toHaveBeenCalledWith(
            '[eBay] Unexpected connect marker; ignoring.',
        );
        expect(toastSpy).toHaveBeenCalledWith(
            'eBay connection failed (unexpected marker). Please try again.',
            'error',
        );
        warnSpy.mockRestore();
        toastSpy.mockRestore();
    });

    it('sync response with tokens: "cookie" replaces legacy blob with "cookie"', async () => {
        const { context, values } = hostedHarness();
        values.set(TOKEN_KEY, 'legacy-sealed-blob');
        const syncResponse = (data, status = 200) => ({
            ok: status >= 200 && status < 300,
            status,
            json: async () => data,
        });
        context.fetch.mockResolvedValue(
            syncResponse({
                tokens: 'cookie',
                entries: [],
                syncedAt: FIXED_NOW,
            }),
        );
        await context.syncEbayViaFunction();
        expect(values.get(TOKEN_KEY)).toBe('cookie');
    });

    it('sync response with other tokens string leaves stored value unchanged', async () => {
        const { context, values } = hostedHarness();
        values.set(TOKEN_KEY, 'existing-marker');
        const syncResponse = (data, status = 200) => ({
            ok: status >= 200 && status < 300,
            status,
            json: async () => data,
        });
        context.fetch.mockResolvedValue(
            syncResponse({
                tokens: 'other-tokens',
                entries: [],
                syncedAt: FIXED_NOW,
            }),
        );
        await context.syncEbayViaFunction();
        expect(values.get(TOKEN_KEY)).toBe('existing-marker');
    });
});
