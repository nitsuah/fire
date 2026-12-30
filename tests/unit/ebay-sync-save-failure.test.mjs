import { describe, it, expect, vi } from 'vitest';
import { asClassic } from './load-classic-scripts.mjs';
import fs from 'node:fs';
import vm from 'node:vm';

const TOKEN_KEY = 'fire_tracker_ebay_token';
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
        state: { sideGigLedger: [], ebaySyncEnabled: true },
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

const syncResponse = (body, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
});

describe('eBay sync saveState failure rollback', () => {
    it('rejects on saveState failure and ledger is empty afterwards', async () => {
        const { context } = hostedHarness();
        const error = new Error('private storage failure');
        context.saveState.mockRejectedValue(error);
        context.fetch.mockResolvedValue(
            syncResponse({
                entries: [{ id: 'ebay-1', amount: 5 }],
                syncedAt: FIXED_NOW,
            }),
        );
        await expect(context.syncEbayViaFunction()).rejects.toBe(error);
        expect(context.state.sideGigLedger).toHaveLength(0);
    });

    it('retries after saveState failure and adds entry on success', async () => {
        const { context } = hostedHarness();
        const error = new Error('private storage failure');
        context.saveState.mockRejectedValueOnce(error);
        context.fetch.mockResolvedValue(
            syncResponse({
                entries: [{ id: 'ebay-1', amount: 5 }],
                syncedAt: FIXED_NOW,
            }),
        );
        await expect(context.syncEbayViaFunction()).rejects.toBe(error);
        expect(context.state.sideGigLedger).toHaveLength(0);

        context.saveState.mockResolvedValue(undefined);
        const result = await context.syncEbayViaFunction();
        expect(result).toMatchObject({ added: 1 });
        expect(context.state.sideGigLedger).toHaveLength(1);
        expect(context.state.sideGigLedger[0].id).toBe('ebay-1');
    });

    it('restores token marker on saveState failure when marker was written', async () => {
        const { context, values } = hostedHarness();
        const error = new Error('private storage failure');
        context.saveState.mockRejectedValue(error);
        context.fetch.mockResolvedValue(
            syncResponse({
                tokens: 'cookie',
                entries: [{ id: 'ebay-1', amount: 5 }],
                syncedAt: FIXED_NOW,
            }),
        );
        await expect(context.syncEbayViaFunction()).rejects.toBe(error);
        expect(values.get(TOKEN_KEY)).toBe('sealed-credential');
        const outcomeKey = 'fire_tracker_ebay_last_sync_outcome';
        const outcome = JSON.parse(values.get(outcomeKey));
        expect(outcome.ok).toBe(false);
        expect(outcome.errorCode).toBe('storage_error');
        expect(outcome.at).toBe(FIXED_NOW);
    });
    it('retries after a token refresh and failed save, adding the same entry once', async () => {
        const { context, values } = hostedHarness();
        const error = new Error('private storage failure');
        context.saveState.mockRejectedValueOnce(error);
        context.fetch.mockResolvedValue(
            syncResponse({
                tokens: 'cookie',
                entries: [{ id: 'ebay-1', amount: 5 }],
                syncedAt: FIXED_NOW,
            }),
        );
        await expect(context.syncEbayViaFunction()).rejects.toBe(error);
        expect(context.state.sideGigLedger).toHaveLength(0);
        expect(values.get(TOKEN_KEY)).toBe('sealed-credential');

        context.saveState.mockResolvedValue(undefined);
        const result = await context.syncEbayViaFunction();
        expect(result).toMatchObject({ added: 1 });
        expect(context.state.sideGigLedger).toHaveLength(1);
        expect(context.state.sideGigLedger[0].id).toBe('ebay-1');
        expect(values.get(TOKEN_KEY)).not.toBe('sealed-credential');
    });
});
