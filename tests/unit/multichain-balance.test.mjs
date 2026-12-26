// Fake explorers: per-host native balances/tokens; RPC hosts answer with a
// hex balance; hosts in `fail` return 503.
function fakeFetch({ natives = {}, tokens = {}, fail = [] } = {}) {
    return vi.fn(async (url) => {
        const u = String(url);
        const urlObj = new URL(u);
        const host = urlObj.hostname;
        if (fail.includes(host)) return new Response('boom', { status: 503 });
        // Exact path matching to avoid CodeQL incomplete-url-substring-sanitization
        if (urlObj.pathname.endsWith('/token-balances'))
            return Response.json(tokens[host] || []);
        if (urlObj.pathname.includes('/api/v2/addresses/'))
            return Response.json(
                natives[host] || { coin_balance: '0', exchange_rate: '2000' },
            );
        // Exact hostname matching (avoids CodeQL incomplete-url-substring-sanitization)
        if (host === 'query1.finance.yahoo.com' || host === 'finance.yahoo.com')
            return Response.json({
                chart: { result: [{ meta: { regularMarketPrice: 600 } }] },
            });
        return Response.json({ result: natives[host] || '0x0' });
    });
}

import { describe, it, expect, vi } from 'vitest';
import { getJson } from '../../app/lib/multichain-balance.js';

describe('getJson', () => {
    it('returns parsed JSON when fetch returns valid JSON', async () => {
        const fetchImpl = fakeFetch({});
        const result = await getJson('http://example.com', {}, fetchImpl);
        expect(result).toEqual({ data: 'ok' });
    });

    it('rejects with message and status 502 when fetch json throws SyntaxError', async () => {
        const fetchImpl = fakeFetch({
            json: async () => {
                throw new SyntaxError('Invalid JSON');
            },
        });
        await expect(
            getJson('http://example.com', {}, fetchImpl),
        ).rejects.toMatchObject({
            message: 'Provider returned an unreadable reply',
            status: 502,
        });
    });

    it('rejects with message and status 502 when fetch json throws any error', async () => {
        const fetchImpl = fakeFetch({
            json: async () => {
                throw new Error('Network error');
            },
        });
        await expect(
            getJson('http://example.com', {}, fetchImpl),
        ).rejects.toMatchObject({
            message: 'Provider returned an unreadable reply',
            status: 502,
        });
    });
});
