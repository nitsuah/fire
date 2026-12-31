'use strict';

// CoinTracker's MCP (Streamable HTTP, JSON-RPC) session. Split from
// cointracker-connector.js, which re-exports these names.

const { connectorError } = require('./cointracker-error');

const MCP_URL =
    process.env.COINTRACKER_MCP_URL || 'https://mcp.cointracker.com/mcp';

// CoinTracker sits behind Cloudflare bot rules that reject the default
// Node/undici user agent (403); a named client UA is allowed.
const USER_AGENT = 'fire-tracker/1.1 (+https://github.com/nitsuah/fire)';

const MCP_PROTOCOL_VERSION = '2025-06-18';

// Every CoinTracker request is bounded, so a stalled upstream can't hang
// the handler (or the browser's Sync button) indefinitely.
const REQUEST_TIMEOUT_MS = 15 * 1000;

function timeoutSignal() {
    return AbortSignal.timeout(REQUEST_TIMEOUT_MS);
}

// ─── MCP (Streamable HTTP, JSON-RPC) ─────────────────────────────────────────

// Streamable HTTP may answer a POST with plain JSON or an SSE stream; take
// the JSON-RPC message whose id matches the request.
// Non-secret shape of an access token, for diagnosing a 401: whether it
// is a JWT (and its audience/scope/issuer) or an opaque/encrypted token.
// Never includes the token, its signature or the subject.
function describeToken(token) {
    const parts = String(token || '').split('.');
    if (parts.length === 5) return { format: 'jwe (opaque, encrypted)' };
    if (parts.length !== 3) return { format: 'opaque' };
    try {
        const claims = JSON.parse(
            Buffer.from(parts[1], 'base64url').toString('utf8'),
        );
        return {
            format: 'jwt',
            aud: claims.aud ?? null,
            scope: claims.scope ?? claims.scp ?? null,
            iss: claims.iss ?? null,
            // Auth0 RBAC: present-but-empty means the user lacks the API
            // permission; absent means RBAC isn't what dropped the scope.
            permissions: Array.isArray(claims.permissions)
                ? claims.permissions
                : null,
        };
    } catch {
        return { format: 'unparseable jwt' };
    }
}

function parseRpcResponse(text, contentType, id) {
    if (!/text\/event-stream/i.test(contentType || '')) {
        return text ? JSON.parse(text) : null;
    }
    for (const event of text.split(/\r?\n\r?\n/)) {
        const data = event
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart())
            .join('\n');
        if (!data) continue;
        try {
            const msg = JSON.parse(data);
            if (msg && msg.id === id) return msg;
        } catch {
            /* keep scanning */
        }
    }
    return null;
}

function createMcpSession(accessToken, fetchImpl = fetch) {
    let sessionId = null;
    let nextId = 1;

    async function post(message) {
        const headers = {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            Authorization: `Bearer ${accessToken}`,
            'User-Agent': USER_AGENT,
            'MCP-Protocol-Version': MCP_PROTOCOL_VERSION,
        };
        if (sessionId) headers['Mcp-Session-Id'] = sessionId;
        const res = await fetchImpl(MCP_URL, {
            signal: timeoutSignal(),
            method: 'POST',
            headers,
            body: JSON.stringify(message),
        });
        if (res.status === 401) {
            const err = connectorError(
                'CoinTracker rejected the access token.',
                'unauthorized',
                401,
            );
            err.diagnostic = describeToken(accessToken);
            throw err;
        }
        if (res.status === 403) {
            throw connectorError(
                'CoinTracker denied MCP access. CoinTracker MCP may require a paid plan or early access.',
                'cointracker_forbidden',
                403,
            );
        }
        if (!res.ok && res.status !== 202) {
            throw connectorError(
                `CoinTracker MCP request failed (HTTP ${res.status}).`,
                'mcp_failed',
                502,
            );
        }
        const sid = res.headers.get('mcp-session-id');
        if (sid) sessionId = sid;
        return res;
    }

    async function request(method, params = {}) {
        const id = nextId++;
        const res = await post({ jsonrpc: '2.0', id, method, params });
        const msg = parseRpcResponse(
            await res.text(),
            res.headers.get('content-type'),
            id,
        );
        if (!msg) {
            throw connectorError(
                `CoinTracker MCP returned no response to ${method}.`,
                'mcp_failed',
                502,
            );
        }
        if (msg.error) {
            throw connectorError(
                `CoinTracker MCP ${method} failed: ${msg.error.message || 'error'}`,
                'mcp_failed',
                502,
            );
        }
        return msg.result;
    }

    return {
        async initialize() {
            const result = await request('initialize', {
                protocolVersion: MCP_PROTOCOL_VERSION,
                capabilities: {},
                clientInfo: { name: 'fire-tracker', version: '1.1.0' },
            });
            await post({
                jsonrpc: '2.0',
                method: 'notifications/initialized',
            });
            return result;
        },
        async listTools() {
            const tools = [];
            let cursor;
            // Bounded: a misbehaving server can't loop us forever.
            for (let page = 0; page < 10; page++) {
                const result = await request(
                    'tools/list',
                    cursor ? { cursor } : {},
                );
                tools.push(...(result?.tools || []));
                cursor = result?.nextCursor;
                if (!cursor) break;
            }
            return tools;
        },
        callTool(name, args = {}) {
            return request('tools/call', { name, arguments: args });
        },
    };
}

module.exports = {
    MCP_URL,
    USER_AGENT,
    timeoutSignal,
    parseRpcResponse,
    createMcpSession,
    describeToken,
};
