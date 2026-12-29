import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, it, expect } from 'vitest';

const read = (path) =>
    readFileSync(new URL(`../../app/lib/${path}`, import.meta.url), 'utf8');

// The settings export/import and the CSV parser they share a page with.
function page(state) {
    const out = {};
    const context = vm.createContext({
        state,
        window: {},
        document: {
            createElement: () => ({
                setAttribute: (name, value) => (out[name] = value),
                click: () => {},
                remove: () => {},
            }),
            body: { appendChild: () => {} },
            addEventListener: () => {},
            getElementById: () => null,
        },
        FileReader: class {
            readAsText(file) {
                out.done = this.onload({ target: { result: file } });
            }
        },
        saveState: async () => {},
        refreshAllUI: () => {},
        alert: () => {},
    });
    vm.runInContext(read('csv-import.js'), context);
    vm.runInContext(read('managers/settings.js'), context);
    return {
        exportText() {
            context.exportCSV();
            return decodeURIComponent(
                out.href.slice(out.href.indexOf(',') + 1),
            );
        },
        async importText(text) {
            context.importCSV({ target: { files: [text], value: '' } });
            await out.done;
            return context.state;
        },
    };
}

const empty = () => ({
    customAccounts: [],
    importedPositions: [],
    cds: [],
    realEstate: [],
    vehicles: [],
});

describe('holdings CSV round trip', () => {
    it('keeps names with a comma, a quote and a line break', async () => {
        const names = ['Smith, Joint', 'The "rainy day" fund', 'Two\nlines'];
        const csv = page({
            ...empty(),
            customAccounts: names.map((name) => ({
                type: 'Cash',
                name,
                value: 1200,
                costBasis: 1000,
                account: 'A, B',
            })),
            cds: [{ bank: 'First, Bank', principal: 500 }],
        }).exportText();

        const state = await page(empty()).importText(csv);

        expect(
            state.customAccounts.map((a) => [a.name, a.value, a.costBasis]),
        ).toEqual(names.map((name) => [name, 1200, 1000]));
        expect(state.cds.map((c) => [c.bank, c.principal])).toEqual([
            ['First, Bank', 500],
        ]);
    });

    it('still reads an older unquoted file with a stray quote', async () => {
        const state = await page(empty()).importText(
            'Type,Name,Value,Cost Basis,P&L,Account\n' +
                'Cash,6" ruler fund,10,10,0,\n' +
                'Savings,Plain,20,20,0,\n',
        );
        expect(state.customAccounts.map((a) => [a.name, a.value])).toEqual([
            ['6" ruler fund', 10],
            ['Plain', 20],
        ]);
    });
});
