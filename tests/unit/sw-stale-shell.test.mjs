import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

describe('sw stale-shell matched rule', () => {
    let src;
    let handlers;
    let cacheMap;
    let fetchFn;
    let location;
    let clients;

    beforeEach(() => {
        src = readFileSync(new URL('../../app/sw.js', import.meta.url), 'utf8');
        handlers = {};
        cacheMap = new Map();
        fetchFn = vi.fn();
        location = { origin: 'https://x.test' };
        clients = {};

        const self = {
            addEventListener: (type, fn) => {
                handlers[type] = fn;
            },
            caches: {
                match: (req) =>
                    Promise.resolve(cacheMap.get(req.url) || undefined),
                open: () =>
                    Promise.resolve({
                        put: (req, res) => {
                            cacheMap.set(req.url, res);
                            return Promise.resolve();
                        },
                    }),
            },
            fetch: fetchFn,
            location,
            clients,
        };

        new Function('self', 'caches', 'fetch', 'location', 'clients', src)(
            self,
            self.caches,
            self.fetch,
            self.location,
            self.clients,
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.resetModules();
    });

    function makeEvent(request, clientId, resultingClientId) {
        const event = {
            request,
            clientId,
            resultingClientId,
            respondWith(p) {
                this.p = p;
            },
        };
        handlers.fetch(event);
        return event;
    }

    function makeNavigateRequest(url) {
        const req = new Request(url, { method: 'GET' });
        Object.defineProperty(req, 'mode', {
            value: 'navigate',
            configurable: true,
        });
        return req;
    }

    it('navigation fallback caches HTML then serves .js cache-first', async () => {
        const htmlRes = new Response('<html>cached</html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
        });
        const jsCached = new Response('const cached = 1;', {
            status: 200,
            headers: { 'Content-Type': 'application/javascript' },
        });
        const jsNetwork = new Response('const network = 2;', {
            status: 200,
            headers: { 'Content-Type': 'application/javascript' },
        });

        cacheMap.set('https://x.test/', htmlRes);
        cacheMap.set('https://x.test/app.js', jsCached);

        fetchFn
            .mockRejectedValueOnce(new Error('network down')) // navigation fetch fails
            .mockResolvedValueOnce(jsNetwork); // subsequent fetch for .js (should not be called)

        const navEvent = makeEvent(
            makeNavigateRequest('https://x.test/'),
            undefined,
            'client-123',
        );
        await navEvent.p;
        expect(navEvent.p).toBeDefined();
        const navRes = await navEvent.p;
        expect(navRes.status).toBe(200);
        expect(await navRes.text()).toBe('<html>cached</html>');

        // Now request /app.js from that client
        fetchFn.mockClear();
        const jsEvent = makeEvent(
            new Request('https://x.test/app.js', { method: 'GET' }),
            'client-123',
            undefined,
        );
        await jsEvent.p;
        expect(jsEvent.p).toBeDefined();
        const jsRes = await jsEvent.p;
        expect(await jsRes.text()).toBe('const cached = 1;');
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it('navigation success clears stale client; later .js goes to network', async () => {
        const htmlNetwork = new Response('<html>fresh</html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
        });
        const jsNetwork = new Response('const fresh = 1;', {
            status: 200,
            headers: { 'Content-Type': 'application/javascript' },
        });

        fetchFn
            .mockResolvedValueOnce(htmlNetwork) // navigation succeeds
            .mockResolvedValueOnce(jsNetwork); // later .js fetch

        const navEvent = makeEvent(
            makeNavigateRequest('https://x.test/'),
            undefined,
            'client-456',
        );
        await navEvent.p;
        const navRes = await navEvent.p;
        expect(await navRes.text()).toBe('<html>fresh</html>');

        // Now request /app.js from that client
        fetchFn.mockClear();
        const jsEvent = makeEvent(
            new Request('https://x.test/app.js', { method: 'GET' }),
            'client-456',
            undefined,
        );
        await jsEvent.p;
        const jsRes = await jsEvent.p;
        expect(await jsRes.text()).toBe('const fresh = 1;');
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('API requests never call respondWith', async () => {
        const apiRes = new Response('{"ok": true}', { status: 200 });
        fetchFn.mockResolvedValue(apiRes);

        const apiEvent = makeEvent(
            new Request('https://x.test/api/x', { method: 'GET' }),
            'client-123',
            undefined,
        );

        expect(apiEvent.p).toBeUndefined();
        expect(fetchFn).not.toHaveBeenCalled();
    });
    async function makeStale(clientId) {
        cacheMap.set('https://x.test/', new Response('<html>cached</html>'));
        fetchFn.mockRejectedValueOnce(new Error('network down'));
        const nav = makeEvent(
            makeNavigateRequest('https://x.test/'),
            undefined,
            clientId,
        );
        await nav.p;
        fetchFn.mockReset();
    }

    it('stale client .js cache miss falls back to network', async () => {
        await makeStale('client-miss');
        fetchFn.mockResolvedValueOnce(new Response('const net = 1;'));
        const ev = makeEvent(
            new Request('https://x.test/missing.js', { method: 'GET' }),
            'client-miss',
            undefined,
        );
        const res = await ev.p;
        expect(await res.text()).toBe('const net = 1;');
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('stale client .css is served cache-first', async () => {
        await makeStale('client-css');
        cacheMap.set('https://x.test/app.css', new Response('a{}'));
        const ev = makeEvent(
            new Request('https://x.test/app.css', { method: 'GET' }),
            'client-css',
            undefined,
        );
        const res = await ev.p;
        expect(await res.text()).toBe('a{}');
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it('cross-origin requests never call respondWith', () => {
        const ev = makeEvent(
            new Request('https://cdn.other.test/lib.js', { method: 'GET' }),
            'client-123',
            undefined,
        );
        expect(ev.p).toBeUndefined();
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it('stale client that later navigates successfully is no longer stale', async () => {
        await makeStale('client-back');
        fetchFn.mockResolvedValueOnce(new Response('<html>fresh</html>'));
        const nav = makeEvent(
            makeNavigateRequest('https://x.test/'),
            undefined,
            'client-back',
        );
        await nav.p;
        fetchFn.mockReset();
        cacheMap.set(
            'https://x.test/app.js',
            new Response('const cached = 1;'),
        );
        fetchFn.mockResolvedValueOnce(new Response('const fresh = 2;'));
        const ev = makeEvent(
            new Request('https://x.test/app.js', { method: 'GET' }),
            'client-back',
            undefined,
        );
        const res = await ev.p;
        expect(await res.text()).toBe('const fresh = 2;');
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });
});
