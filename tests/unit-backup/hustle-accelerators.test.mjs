import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';

const makeStorage = (values = new Map()) => ({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
});

const source = () =>
    fs.readFileSync(
        new URL(
            '../../app/lib/managers/hustle-accelerators.js',
            import.meta.url,
        ),
        'utf8',
    );

function createContext(options = {}) {
    const values = new Map();
    const storage = options.storage ?? makeStorage(values);

    const fakeElement = {
        _innerHTML: '',
        hidden: false,
        set innerHTML(value) {
            this._innerHTML = value;
        },
        get innerHTML() {
            return this._innerHTML ?? '';
        },
    };

    const context = vm.createContext({
        localStorage: storage,
        document: {
            getElementById: (id) =>
                id === 'hustle-accelerator' ? fakeElement : null,
            addEventListener: () => {},
            hidden: false,
        },
        console,
        setInterval: () => 0,
        encodeURIComponent: globalThis.encodeURIComponent,
        window: { location: { hash: '' } },
        ...options.extra,
    });

    vm.runInContext(source(), context);
    return { context, values, fakeElement };
}

describe('hustle-accelerators', () => {
    describe('HUSTLE_ACCELERATORS', () => {
        it('every link url starts with https://', () => {
            const { context } = createContext();
            const accelerators = vm.runInContext(
                'HUSTLE_ACCELERATORS',
                context,
            );
            for (const a of accelerators) {
                for (const link of a.links) {
                    expect(link.url).toMatch(/^https:\/\//);
                }
            }
        });

        it('every id is unique', () => {
            const { context } = createContext();
            const accelerators = vm.runInContext(
                'HUSTLE_ACCELERATORS',
                context,
            );
            const ids = accelerators.map((a) => a.id);
            expect(new Set(ids).size).toBe(ids.length);
        });
    });

    describe('getDismissedHustles', () => {
        it('returns [] with no key in storage', () => {
            const { context } = createContext();
            expect(context.getDismissedHustles()).toEqual([]);
        });

        it('returns [] on invalid JSON', () => {
            const { context, values } = createContext();
            values.set('fire_dismissed_hustles', 'not-json');
            expect(context.getDismissedHustles()).toEqual([]);
        });

        it('returns [] when stored JSON is not an array', () => {
            const { context, values } = createContext();
            values.set('fire_dismissed_hustles', JSON.stringify({}));
            expect(context.getDismissedHustles()).toEqual([]);
        });

        it('returns [] when localStorage.getItem throws', () => {
            const { context } = createContext();
            const broken = {
                getItem: () => {
                    throw new Error('denied');
                },
                setItem: () => {},
                removeItem: () => {},
            };
            context.localStorage = broken;
            expect(context.getDismissedHustles()).toEqual([]);
        });

        it('returns the stored array', () => {
            const { context, values } = createContext();
            values.set(
                'fire_dismissed_hustles',
                JSON.stringify(['arbitrage', 'cd-ladder']),
            );
            expect(context.getDismissedHustles()).toEqual([
                'arbitrage',
                'cd-ladder',
            ]);
        });
    });

    describe('saveDismissedHustles', () => {
        it('writes JSON under fire_dismissed_hustles', () => {
            const { context, values } = createContext();
            context.saveDismissedHustles(['arbitrage', 'freelance']);
            expect(JSON.parse(values.get('fire_dismissed_hustles'))).toEqual([
                'arbitrage',
                'freelance',
            ]);
        });

        it('does not throw when setItem throws', () => {
            const { context } = createContext();
            const broken = {
                getItem: () => null,
                setItem: () => {
                    throw new Error('quota');
                },
                removeItem: () => {},
            };
            context.localStorage = broken;
            expect(() => context.saveDismissedHustles(['x'])).not.toThrow();
        });
    });

    describe('activeHustles', () => {
        it('excludes dismissed ids', () => {
            const { context, values } = createContext();
            values.set(
                'fire_dismissed_hustles',
                JSON.stringify(['arbitrage', 'cd-ladder']),
            );
            const active = context.activeHustles();
            expect(active.length).toBe(5);
            expect(active.some((h) => h.id === 'arbitrage')).toBe(false);
            expect(active.some((h) => h.id === 'cd-ladder')).toBe(false);
        });

        it('returns all when none are dismissed', () => {
            const { context } = createContext();
            const active = context.activeHustles();
            expect(active.length).toBe(7);
        });
    });

    describe('renderHustleAccelerator', () => {
        it('does nothing when the element is missing', () => {
            const { context, fakeElement } = createContext({
                extra: {
                    document: {
                        getElementById: () => null,
                        addEventListener: () => {},
                        hidden: false,
                    },
                },
            });
            context.renderHustleAccelerator();
            expect(fakeElement.innerHTML).toBe('');
        });

        it('shows the first idea and 1 / N', () => {
            const { context, fakeElement } = createContext();
            vm.runInContext('hustleIndex = 0', context);
            context.renderHustleAccelerator();
            expect(fakeElement.innerHTML).toContain('E-commerce Arbitrage');
            expect(fakeElement.innerHTML).toContain('1 / 7');
        });

        it('wraps negative hustleIndex to the last item', () => {
            const { context, fakeElement } = createContext();
            vm.runInContext('hustleIndex = -1', context);
            context.renderHustleAccelerator();
            expect(fakeElement.innerHTML).toContain(
                'Rent Out Gear or a Spare Space',
            );
            expect(fakeElement.innerHTML).toContain('7 / 7');
        });

        it('wraps hustleIndex beyond length (N+3 -> index 3)', () => {
            const { context, fakeElement } = createContext();
            vm.runInContext('hustleIndex = 10', context);
            context.renderHustleAccelerator();
            expect(fakeElement.innerHTML).toContain(
                'Freelance Your Day-Job Skills',
            );
            expect(fakeElement.innerHTML).toContain('4 / 7');
        });

        it('with one dismissed id shows Restore dismissed (1) and idea count is N-1', () => {
            const { context, values, fakeElement } = createContext();
            values.set('fire_dismissed_hustles', JSON.stringify(['arbitrage']));
            vm.runInContext('hustleIndex = 0', context);
            context.renderHustleAccelerator();
            expect(fakeElement.innerHTML).toContain('Restore dismissed (1)');
            expect(fakeElement.innerHTML).toContain('1 / 6');
            expect(fakeElement.innerHTML).not.toContain('E-commerce Arbitrage');
        });

        it('with ALL ids dismissed renders hustle-mantra block and restore button with full count', () => {
            const { context, values, fakeElement } = createContext();
            const allIds = [
                'arbitrage',
                'cd-ladder',
                'local-service',
                'freelance',
                'digital-products',
                'tutoring',
                'rentals',
            ];
            values.set('fire_dismissed_hustles', JSON.stringify(allIds));
            context.renderHustleAccelerator();
            expect(fakeElement.innerHTML).toContain('hustle-mantra');
            expect(fakeElement.innerHTML).toContain('Restore dismissed (7)');
            expect(fakeElement.innerHTML).toContain('Another one');
        });
    });
});
