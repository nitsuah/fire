import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
    pricesCache,
    refreshYahooCrumb,
} = require('../../app/lib/yahoo-prices.js');

beforeEach(() => {
    pricesCache.crumb = '';
    pricesCache.cookie = '';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('refreshYahooCrumb', () => {
    it('success: getSetCookie returns array, crumb trimmed', async () => {
        let firstCall = true;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                if (firstCall) {
                    firstCall = false;
                    return {
                        ok: true,
                        headers: {
                            getSetCookie: () => [
                                'A1=one; Path=/',
                                'A3=three; Path=/',
                                // Only A1 and A3 are kept, so this one must be dropped.
                                'B=no; Path=/',
                            ],
                        },
                    };
                }
                return {
                    ok: true,
                    text: async () => ' abc123 ',
                };
            }),
        );

        const result = await refreshYahooCrumb();
        expect(result).toBe(true);
        expect(pricesCache.crumb).toBe('abc123');
        expect(pricesCache.cookie).toBe('A1=one; A3=three');
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(fetch.mock.calls[1][1].headers.Cookie).toBe('A1=one; A3=three');
    });

    it('accepts a crumb of exactly 100 characters', async () => {
        const crumb = 'a'.repeat(100);
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValueOnce({
                    ok: true,
                    headers: { getSetCookie: () => ['A1=test; Path=/'] },
                })
                .mockResolvedValueOnce({ ok: true, text: async () => crumb }),
        );

        expect(await refreshYahooCrumb()).toBe(true);
        expect(pricesCache.crumb).toBe(crumb);
    });

    it('no getSetCookie: falls back to headers.get', async () => {
        let firstCall = true;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                if (firstCall) {
                    firstCall = false;
                    return {
                        ok: true,
                        headers: {
                            get: (name) => {
                                if (name === 'set-cookie') {
                                    return 'A1=fallback; Path=/';
                                }
                                return null;
                            },
                        },
                    };
                }
                return {
                    ok: true,
                    text: async () => ' crumb123 ',
                };
            }),
        );

        const result = await refreshYahooCrumb();
        expect(result).toBe(true);
        expect(pricesCache.crumb).toBe('crumb123');
        expect(pricesCache.cookie).toBe('A1=fallback');
    });

    it.each([
        ['<html>blocked</html>', 'HTML response'],
        ['', 'empty string'],
        ['a'.repeat(101), '101 characters'],
    ])(
        'crumb reply %s returns false and cache stays empty',
        async (crumbText) => {
            let firstCall = true;
            vi.stubGlobal(
                'fetch',
                vi.fn(async () => {
                    if (firstCall) {
                        firstCall = false;
                        return {
                            ok: true,
                            headers: {
                                getSetCookie: () => ['A1=test; Path=/'],
                            },
                        };
                    }
                    return {
                        ok: true,
                        text: async () => crumbText,
                    };
                }),
            );

            const result = await refreshYahooCrumb();
            expect(result).toBe(false);
            expect(pricesCache.crumb).toBe('');
            expect(pricesCache.cookie).toBe('');
        },
    );

    it('second reply ok: false returns false and cache stays empty', async () => {
        let firstCall = true;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                if (firstCall) {
                    firstCall = false;
                    return {
                        ok: true,
                        headers: {
                            getSetCookie: () => ['A1=test; Path=/'],
                        },
                    };
                }
                return {
                    ok: false,
                    status: 500,
                };
            }),
        );

        const result = await refreshYahooCrumb();
        expect(result).toBe(false);
        expect(pricesCache.crumb).toBe('');
        expect(pricesCache.cookie).toBe('');
    });

    it('fetch rejects returns false and does not throw', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw new Error('network error');
            }),
        );

        const result = await refreshYahooCrumb();
        expect(result).toBe(false);
        expect(pricesCache.crumb).toBe('');
        expect(pricesCache.cookie).toBe('');
    });
});
