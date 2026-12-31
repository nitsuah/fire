import { describe, it, expect, vi } from 'vitest';
import { asClassic } from './load-classic-scripts.mjs';
import fs from 'node:fs';
import vm from 'node:vm';

const htmlUtilsSource = fs.readFileSync(
    new URL('../../app/lib/html-utils.mjs', import.meta.url),
    'utf8',
);

const spendingSource = fs.readFileSync(
    new URL('../../app/lib/managers/spending-upload.js', import.meta.url),
    'utf8',
);

function createFakeElement(initialHtml = '') {
    let html = initialHtml;
    return {
        get innerHTML() {
            return html;
        },
        set innerHTML(value) {
            html = value;
        },
        setAttribute: vi.fn(),
        getAttribute: vi.fn(),
        classList: {
            add: vi.fn(),
            remove: vi.fn(),
            contains: vi.fn(),
        },
        closest: vi.fn(),
        dataset: {},
    };
}

function hostedHarness() {
    const saveState = vi.fn(async () => {});
    const refreshAllUI = vi.fn();
    const alert = vi.fn();
    const showSideGigToast = vi.fn();
    const formatCurrency = vi.fn((amt) => `$${amt.toFixed(2)}`);

    const merchantMapEditorEl = createFakeElement();
    const tbodySpendingTransactionsEl = createFakeElement();

    const docGetElementById = vi.fn((id) => {
        if (id === 'merchant-map-editor') return merchantMapEditorEl;
        if (id === 'tbody-spending-transactions')
            return tbodySpendingTransactionsEl;
        return null;
    });

    const document = {
        getElementById: docGetElementById,
        addEventListener: vi.fn(),
    };

    const window = {};

    const context = vm.createContext({
        state: {
            merchantCategoryOverrides: {},
            spendingTransactions: [],
        },
        saveState,
        refreshAllUI,
        alert,
        console: {
            ...console,
            error: vi.fn(),
        },
        escHtml: undefined, // will be set after running html-utils
        formatCurrency,
        showSideGigToast,
        document,
        window,
        addEventListener: vi.fn(),
    });

    // Run html-utils first to get escHtml
    vm.runInContext(asClassic(htmlUtilsSource), context);

    // Run spending-upload script
    vm.runInContext(spendingSource, context);

    // The script assigns window.updateSpendingTxCategory and window.deleteSpendingTx
    // These are now on context.window

    return {
        context,
        window: context.window,
        saveState,
        refreshAllUI,
        alert,
        showSideGigToast,
        formatCurrency,
        merchantMapEditorEl,
        tbodySpendingTransactionsEl,
        docGetElementById,
    };
}

describe('spending-upload', () => {
    describe('SPENDING_CATEGORIES', () => {
        it('contains the expected categories', () => {
            const { context } = hostedHarness();
            const cats = vm.runInContext('SPENDING_CATEGORIES', context);
            expect(cats).toEqual([
                { value: 'housing', label: 'Housing' },
                { value: 'utilities', label: 'Utilities' },
                { value: 'food', label: 'Food & Groceries' },
                { value: 'transport', label: 'Transportation' },
                { value: 'healthcare', label: 'Healthcare' },
                { value: 'discretionary', label: 'Discretionary' },
            ]);
        });
    });

    describe('addMerchantMapRow', () => {
        it('creates new-merchant with discretionary category', async () => {
            const { context, saveState, merchantMapEditorEl } = hostedHarness();
            saveState.mockResolvedValueOnce(undefined);

            await context.addMerchantMapRow();

            expect(
                context.state.merchantCategoryOverrides['new-merchant'],
            ).toBe('discretionary');
            expect(saveState).toHaveBeenCalledTimes(1);
            expect(merchantMapEditorEl.innerHTML).toContain('new-merchant');
        });

        it('creates new-merchant-1 on second call when first exists', async () => {
            const { context, saveState } = hostedHarness();
            saveState.mockResolvedValue(undefined);

            await context.addMerchantMapRow();
            await context.addMerchantMapRow();

            expect(
                context.state.merchantCategoryOverrides['new-merchant'],
            ).toBe('discretionary');
            expect(
                context.state.merchantCategoryOverrides['new-merchant-1'],
            ).toBe('discretionary');
            expect(saveState).toHaveBeenCalledTimes(2);
        });

        it('removes the key when saveState rejects', async () => {
            const { context, saveState } = hostedHarness();
            saveState.mockRejectedValueOnce(new Error('save failed'));

            await context.addMerchantMapRow();

            expect(
                context.state.merchantCategoryOverrides['new-merchant'],
            ).toBeUndefined();
        });
    });

    describe('renameMerchantMapKeyword', () => {
        it('lowercases and trims, moves category to new key, removes old key', async () => {
            const { context, saveState, merchantMapEditorEl } = hostedHarness();
            context.state.merchantCategoryOverrides = { 'Old Key': 'food' };
            saveState.mockResolvedValueOnce(undefined);

            await context.renameMerchantMapKeyword('Old Key', '  NEW-KEY  ');

            expect(context.state.merchantCategoryOverrides['new-key']).toBe(
                'food',
            );
            expect(
                context.state.merchantCategoryOverrides['Old Key'],
            ).toBeUndefined();
            expect(merchantMapEditorEl.innerHTML).toContain('new-key');
        });

        it('is a no-op for blank input', async () => {
            const { context, saveState } = hostedHarness();
            context.state.merchantCategoryOverrides = { existing: 'food' };
            saveState.mockResolvedValueOnce(undefined);

            await context.renameMerchantMapKeyword('existing', '   ');
            await context.renameMerchantMapKeyword('existing', '');

            expect(context.state.merchantCategoryOverrides['existing']).toBe(
                'food',
            );
            expect(saveState).not.toHaveBeenCalled();
        });

        it('calls alert and leaves both keys when renaming onto existing different key', async () => {
            const { context, alert, saveState } = hostedHarness();
            context.state.merchantCategoryOverrides = {
                old: 'food',
                existing: 'transport',
            };
            saveState.mockResolvedValueOnce(undefined);

            await context.renameMerchantMapKeyword('old', 'existing');

            expect(alert).toHaveBeenCalledWith(
                'A mapping for "existing" already exists.',
            );
            expect(context.state.merchantCategoryOverrides['old']).toBe('food');
            expect(context.state.merchantCategoryOverrides['existing']).toBe(
                'transport',
            );
            expect(saveState).not.toHaveBeenCalled();
        });

        it('restores old key and category on saveState rejection, removes new key', async () => {
            const { context, saveState } = hostedHarness();
            context.state.merchantCategoryOverrides = { old: 'food' };
            saveState.mockRejectedValueOnce(new Error('save failed'));

            await context.renameMerchantMapKeyword('old', 'new');

            expect(context.state.merchantCategoryOverrides['old']).toBe('food');
            expect(
                context.state.merchantCategoryOverrides['new'],
            ).toBeUndefined();
        });
    });

    describe('setMerchantMapCategory', () => {
        it('sets the category', async () => {
            const { context, saveState } = hostedHarness();
            context.state.merchantCategoryOverrides = { key: 'food' };
            saveState.mockResolvedValueOnce(undefined);

            await context.setMerchantMapCategory('key', 'transport');

            expect(context.state.merchantCategoryOverrides['key']).toBe(
                'transport',
            );
        });

        it('restores previous category on saveState rejection', async () => {
            const { context, saveState } = hostedHarness();
            context.state.merchantCategoryOverrides = { key: 'food' };
            saveState.mockRejectedValueOnce(new Error('save failed'));

            await context.setMerchantMapCategory('key', 'transport');

            expect(context.state.merchantCategoryOverrides['key']).toBe('food');
        });
    });

    describe('deleteMerchantMapRow', () => {
        it('removes the key and re-renders', async () => {
            const { context, saveState, merchantMapEditorEl } = hostedHarness();
            context.state.merchantCategoryOverrides = {
                'to-delete': 'food',
                keep: 'transport',
            };
            saveState.mockResolvedValueOnce(undefined);

            await context.deleteMerchantMapRow('to-delete');

            expect(
                context.state.merchantCategoryOverrides['to-delete'],
            ).toBeUndefined();
            expect(context.state.merchantCategoryOverrides['keep']).toBe(
                'transport',
            );
            expect(merchantMapEditorEl.innerHTML).toContain('keep');
            expect(merchantMapEditorEl.innerHTML).not.toContain('to-delete');
        });

        it('restores the key on saveState rejection', async () => {
            const { context, saveState } = hostedHarness();
            context.state.merchantCategoryOverrides = { 'to-delete': 'food' };
            saveState.mockRejectedValueOnce(new Error('save failed'));

            await context.deleteMerchantMapRow('to-delete');

            expect(context.state.merchantCategoryOverrides['to-delete']).toBe(
                'food',
            );
        });
    });

    describe('renderMerchantMapEditor', () => {
        it('renders "No custom mappings yet" text when overrides is empty', () => {
            const { context, merchantMapEditorEl } = hostedHarness();
            context.state.merchantCategoryOverrides = {};

            context.renderMerchantMapEditor();

            expect(merchantMapEditorEl.innerHTML).toContain(
                'No custom mappings yet',
            );
        });

        it('escapes HTML in keyword (XSS test)', () => {
            const { context, merchantMapEditorEl } = hostedHarness();
            const malicious = '"><img src=x onerror=alert(1)>';
            context.state.merchantCategoryOverrides = {
                [malicious]: 'discretionary',
            };

            context.renderMerchantMapEditor();

            expect(merchantMapEditorEl.innerHTML).toContain('&lt;img');
            expect(merchantMapEditorEl.innerHTML).not.toContain('<img');
            // onerror appears as literal text in the escaped attribute value, that's fine
            // The key protection is that < and > are escaped so no actual HTML tags execute
        });
    });

    describe('renderSpendingTransactionsTable', () => {
        it('renders "No transactions uploaded yet." row when list is empty', () => {
            const { context, tbodySpendingTransactionsEl } = hostedHarness();
            context.state.spendingTransactions = [];

            context.renderSpendingTransactionsTable();

            expect(tbodySpendingTransactionsEl.innerHTML).toContain(
                'No transactions uploaded yet',
            );
        });

        it('escapes HTML in merchant/id (XSS test)', () => {
            const { context, tbodySpendingTransactionsEl } = hostedHarness();
            context.state.spendingTransactions = [
                {
                    id: '<script>alert(1)</script>',
                    date: '2024-01-01',
                    merchant: '<b>EVIL</b>',
                    amount: 10,
                    category: 'food',
                },
            ];

            context.renderSpendingTransactionsTable();

            expect(tbodySpendingTransactionsEl.innerHTML).toContain(
                '&lt;script&gt;',
            );
            expect(tbodySpendingTransactionsEl.innerHTML).toContain(
                '&lt;b&gt;',
            );
            expect(tbodySpendingTransactionsEl.innerHTML).not.toContain(
                '<script>',
            );
            expect(tbodySpendingTransactionsEl.innerHTML).not.toContain('<b>');
        });

        it('matching category option has selected attribute', () => {
            const { context, tbodySpendingTransactionsEl } = hostedHarness();
            context.state.spendingTransactions = [
                {
                    id: 'tx1',
                    date: '2024-01-01',
                    merchant: 'Test',
                    amount: 10,
                    category: 'transport',
                },
            ];

            context.renderSpendingTransactionsTable();

            expect(tbodySpendingTransactionsEl.innerHTML).toContain(
                'value="transport" selected',
            );
        });
    });

    describe('window.updateSpendingTxCategory', () => {
        it('changes the category', async () => {
            const { context, saveState, window } = hostedHarness();
            context.state.spendingTransactions = [
                { id: 'tx1', category: 'food' },
            ];
            saveState.mockResolvedValueOnce(undefined);

            await window.updateSpendingTxCategory('tx1', 'transport');

            expect(context.state.spendingTransactions[0].category).toBe(
                'transport',
            );
        });

        it('reverts category when saveState rejects', async () => {
            const { context, saveState, window } = hostedHarness();
            context.state.spendingTransactions = [
                { id: 'tx1', category: 'food' },
            ];
            saveState.mockRejectedValueOnce(new Error('save failed'));

            await window.updateSpendingTxCategory('tx1', 'transport');

            expect(context.state.spendingTransactions[0].category).toBe('food');
        });

        it('ignores unknown id', async () => {
            const { context, saveState, window } = hostedHarness();
            context.state.spendingTransactions = [
                { id: 'tx1', category: 'food' },
            ];
            saveState.mockResolvedValueOnce(undefined);

            await window.updateSpendingTxCategory('unknown', 'transport');

            expect(context.state.spendingTransactions[0].category).toBe('food');
            expect(saveState).not.toHaveBeenCalled();
        });
    });

    describe('window.deleteSpendingTx', () => {
        it('removes the transaction and calls refreshAllUI', async () => {
            const { context, saveState, refreshAllUI, window } =
                hostedHarness();
            context.state.spendingTransactions = [
                { id: 'tx1', category: 'food' },
                { id: 'tx2', category: 'transport' },
            ];
            saveState.mockResolvedValueOnce(undefined);

            await window.deleteSpendingTx('tx1');

            expect(context.state.spendingTransactions).toHaveLength(1);
            expect(context.state.spendingTransactions[0].id).toBe('tx2');
            expect(refreshAllUI).toHaveBeenCalledTimes(1);
        });

        it('restores the list on saveState rejection and does not call refreshAllUI', async () => {
            const { context, saveState, refreshAllUI, window } =
                hostedHarness();
            context.state.spendingTransactions = [
                { id: 'tx1', category: 'food' },
                { id: 'tx2', category: 'transport' },
            ];
            saveState.mockRejectedValueOnce(new Error('save failed'));

            await window.deleteSpendingTx('tx1');

            expect(context.state.spendingTransactions).toHaveLength(2);
            expect(refreshAllUI).not.toHaveBeenCalled();
        });
    });
});
