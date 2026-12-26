'use strict';

const crypto = require('crypto');
const express = require('express');
const path = require('path');
const session = require('express-session');

const {
    DATA_DIR,
    DB_FILE,
    initDatabase,
    rotateMasterKey,
    readState,
    mutateState,
} = require('./lib/db');
const { loadTokens } = require('./lib/token-store');
const { verifyStripeSignature } = require('./lib/stripe-webhook-signature');
const { tokensMatch } = require('./lib/safe-compare');
const {
    checkAndRecord,
    validateEventId,
} = require('./lib/stripe-webhook-idempotency');
const { recordNetWorthSnapshot } = require('./lib/net-worth-history.mjs');
const { collectLiveQuotes } = require('./lib/server-reprice');
const { applyLiveValues } = require('./lib/live-values');
const { runDailyBackup } = require('./lib/local-backup');
const { findAvailablePort } = require('./lib/server-utils');
const { refreshYahooCrumb } = require('./lib/yahoo-prices');

const stateRouter = require('./routes/state');
const syncRouter = require('./routes/sync');
const accountsRouter = require('./routes/accounts');
const cdsRouter = require('./routes/cds');
const pricesRouter = require('./routes/prices');
const metalsRouter = require('./routes/metals');
const walletsRouter = require('./routes/wallets');
const backupRouter = require('./routes/backup');
const vehiclesRouter = require('./routes/vehicles');

const PREFERRED_PORT = parseInt(process.env.PORT) || 3001;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

console.log(`[Server Init] DATA_DIR: ${DATA_DIR}`);
console.log(`[Server Init] DB_FILE: ${DB_FILE}`);

// ─── Fail-fast checks (production only) ──────────────────────────────────────

const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET || SESSION_SECRET === 'change_me_in_production') {
    if (IS_PRODUCTION) {
        console.error(
            '[Server] FATAL: SESSION_SECRET must be set to a strong random value in production.',
        );
        process.exit(1);
    } else {
        console.warn(
            '[Server] WARNING: SESSION_SECRET is not set or is using the default placeholder. ' +
                'Set a strong random value in production.',
        );
    }
}

// API auth is required by default (fail-fast if no key is configured); set
// FIRE_AUTH_DISABLED=true to explicitly opt out for local-only use.
const AUTH_DISABLED = process.env.FIRE_AUTH_DISABLED === 'true';
const API_KEY = process.env.FIRE_API_KEY || null;
if (!AUTH_DISABLED && !API_KEY) {
    console.error(
        '[Server] FATAL: FIRE_API_KEY must be set (API auth is required by default). ' +
            'Set FIRE_API_KEY, or set FIRE_AUTH_DISABLED=true to run without auth for local-only use.',
    );
    process.exit(1);
}
if (AUTH_DISABLED) {
    console.warn(
        '[Server] WARNING: FIRE_AUTH_DISABLED=true — all /api/* routes are unauthenticated.',
    );
}

const ADMIN_KEY = process.env.FIRE_ADMIN_KEY || null;
if (!ADMIN_KEY && IS_PRODUCTION) {
    console.error(
        '[Server] FATAL: FIRE_ADMIN_KEY must be set in production (required for key rotation).',
    );
    process.exit(1);
}

// Interface the server listens on. Loopback by default; container images
// set FIRE_BIND_HOST=0.0.0.0 (the compose stack publishes the port on
// 127.0.0.1 only).
const BIND_HOST = process.env.FIRE_BIND_HOST || '127.0.0.1';

// ─── Rate limiter ─────────────────────────────────────────────────────────────

let rateLimitFn;
try {
    rateLimitFn = require('express-rate-limit').rateLimit;
} catch {
    rateLimitFn = null;
}

// The Playwright UI suite (config/playwright.config.js) drives one local
// server at ~600 /api requests a minute from one IP, past the general
// limit, so late tests got 429s. It sets FIRE_RATE_LIMIT_DISABLED=true for
// its own server (with NODE_ENV=test). The flag only takes effect when
// NODE_ENV is explicitly test or development, so a deploy with NODE_ENV
// unset or misspelled keeps its limits.
const RATE_LIMIT_BYPASS_ENVS = new Set(['test', 'development']);
const RATE_LIMIT_DISABLED =
    process.env.FIRE_RATE_LIMIT_DISABLED === 'true' &&
    RATE_LIMIT_BYPASS_ENVS.has(process.env.NODE_ENV);
if (process.env.FIRE_RATE_LIMIT_DISABLED === 'true') {
    console.warn(
        RATE_LIMIT_DISABLED
            ? '[Server] WARNING: FIRE_RATE_LIMIT_DISABLED=true — /api rate limiting is off (test use only).'
            : `[Server] WARNING: FIRE_RATE_LIMIT_DISABLED is ignored unless NODE_ENV is test or development (NODE_ENV=${process.env.NODE_ENV || 'unset'}).`,
    );
}

function makeRateLimiter(limit, windowMs, message, skip) {
    if (!rateLimitFn || RATE_LIMIT_DISABLED) return (req, res, next) => next();
    return rateLimitFn({
        windowMs,
        limit,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: message },
        ...(skip ? { skip } : {}),
    });
}

const generalLimiter = makeRateLimiter(
    300,
    60 * 1000,
    'Too many requests. Slow down.',
);
// Connector status reads (GET /api/sync/<provider>/status) only read local
// state and make no upstream call. Every page load fires one per connector,
// so they stay under the general limiter only; counting them here made
// quick reloads 429 the status cards.
const syncLimiter = makeRateLimiter(
    30,
    60 * 1000,
    'Too many sync requests. Slow down.',
    (req) => req.method === 'GET' && /^\/[a-z]+\/status\/?$/.test(req.path),
);

// ─── App setup ───────────────────────────────────────────────────────────────

// nosemgrep: javascript.express.security.audit.express-check-csurf-middleware-usage.express-check-csurf-middleware-usage -- /api routes need the x-api-key header, which another site cannot send; the SameSite=Lax session only holds OAuth state
const app = express();

// Caddy (config/Caddyfile) terminates TLS and reverse-proxies to this app
// over plain HTTP, setting X-Forwarded-Proto/X-Forwarded-Host along the way.
// The Compose stack sets FIRE_TRUST_PROXY=1 so req.protocol/req.get('host')
// report "https"/the public host (e.g. the eBay OAuth redirect URI in
// routes/sync.js) and the rate limiters key on the forwarded client address.
// Without a proxy in front the setting stays off: forwarded headers would be
// client-supplied, and the limiters must key on the socket address.
const TRUST_PROXY = (process.env.FIRE_TRUST_PROXY || '').trim();
if (TRUST_PROXY) {
    app.set(
        'trust proxy',
        /^\d+$/.test(TRUST_PROXY) ? Number(TRUST_PROXY) : TRUST_PROXY,
    );
}

app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
        'Content-Security-Policy',
        [
            "default-src 'self'",
            "script-src 'self' cdn.jsdelivr.net",
            "style-src 'self' fonts.googleapis.com",
            "font-src 'self' fonts.gstatic.com",
            "img-src 'self' data:",
            "connect-src 'self' query1.finance.yahoo.com finance.yahoo.com cdn.jsdelivr.net",
            "frame-ancestors 'none'",
        ].join('; '),
    );
    next();
});

app.use(
    express.json({
        limit: '1mb',
        verify: (req, _res, buf) => {
            req.rawBody = buf;
        },
    }),
);

// Stripe webhook (#348). Stripe signs the exact request bytes; the global
// express.json() above keeps them in req.rawBody via its verify hook. The route
// is registered before session and API-key auth (Stripe cannot send our key; the
// signature is the trust boundary) but keeps the general rate limiter.
app.post('/api/sync/stripe/webhook', generalLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');

    // The signing secret is stored encrypted with SYNC_MASTER_KEY
    // (token-store -> crypto-utils), so without a valid master key it cannot
    // be read and the endpoint is not configured.
    if (!/^[0-9a-fA-F]{64}$/.test(process.env.SYNC_MASTER_KEY || '')) {
        return res.status(503).json({ error: 'Stripe webhook not configured' });
    }

    const tokens = loadTokens('stripe');
    const secret = tokens?.webhookSigningSecret;
    if (!secret) {
        return res.status(503).json({ error: 'Stripe webhook not configured' });
    }

    const header = req.headers['stripe-signature'];
    if (!header) {
        console.log('[Stripe Webhook] missing_header');
        return res.status(400).json({ error: 'Invalid signature' });
    }

    const payload = req.rawBody;
    if (!payload) {
        console.log('[Stripe Webhook] missing_body');
        return res.status(400).json({ error: 'Invalid signature' });
    }
    const verification = verifyStripeSignature({
        payload,
        header,
        secret,
    });

    if (!verification.ok) {
        console.log(`[Stripe Webhook] ${verification.code}`);
        return res.status(400).json({ error: 'Invalid signature' });
    }

    let event;
    try {
        event = JSON.parse(payload.toString());
    } catch {
        console.log('[Stripe Webhook] parse_error');
        return res.status(400).json({ error: 'Invalid signature' });
    }

    // Validate event.id shape
    if (!validateEventId(event.id)) {
        console.log('[Stripe Webhook] invalid_event_id');
        return res.status(400).json({ error: 'Invalid signature' });
    }

    // Idempotency check: has this event already been processed?
    let idempotency;
    try {
        idempotency = await checkAndRecord(event.id, event.type);
    } catch (err) {
        // Store unavailable or corrupt: 500 so Stripe retries later; the code
        // goes to the log only, never to the response.
        console.log(
            `[Stripe Webhook] idempotency_store_error code=${err?.code || 'unknown'}`,
        );
        return res.status(500).json({ error: 'Webhook processing failed' });
    }
    if (!idempotency.processed) {
        console.log(`[Stripe Webhook] duplicate_event id=${event.id}`);
        return res.json({ received: true, duplicate: true });
    }

    // Record minimal sync status if store exists
    try {
        const state = readState();
        if (state && typeof state === 'object') {
            if (!state.stripeWebhookStatus) state.stripeWebhookStatus = {};
            state.stripeWebhookStatus.lastWebhookAt = new Date().toISOString();
            state.stripeWebhookStatus.lastEventType = event.type;
            await mutateState((s) => {
                s.stripeWebhookStatus = state.stripeWebhookStatus;
            });
        }
    } catch {
        // Ignore state update failures
    }

    return res.json({ received: true });
});

// The session only carries OAuth state between authorize and callback. Without a
// configured secret (development only) each start signs with a fresh random one.
app.use(
    // nosemgrep: javascript.express.security.audit.express-cookie-settings.express-cookie-session-no-domain, javascript.express.security.audit.express-cookie-settings.express-cookie-session-no-secure, javascript.express.security.audit.express-cookie-settings.express-cookie-session-no-expires -- without a domain the cookie stays on this host only; secure is on in production, and maxAge sets the expiry
    session({
        name: 'fire.sid',
        secret: SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            sameSite: 'lax',
            secure: IS_PRODUCTION,
            path: '/',
            maxAge: 60 * 60 * 1000,
        },
    }),
);

app.use(express.static(__dirname));
app.use('/docs', express.static(path.join(__dirname, '../docs')));

// Limiters run before the key check so repeated bad-key requests are
// throttled too.
app.use('/api', generalLimiter);
app.use('/api/sync', syncLimiter);

// Uptime/post-deploy probe (#546): booleans only, never values, so no key needed.
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        configured: {
            ebay: Boolean(process.env.EBAY_CLIENT_ID),
            etsy: Boolean(process.env.ETSY_CLIENT_ID),
            plaid: Boolean(process.env.PLAID_CLIENT_ID),
            drive: Boolean(process.env.GDRIVE_CLIENT_ID),
        },
    });
});

if (!AUTH_DISABLED) {
    app.use('/api', (req, res, next) => {
        // Only the callback is a browser-redirect that Google initiates; authorize is user-initiated
        if (req.path === '/backup/drive/callback') {
            return next();
        }
        // Same for CoinTracker's OAuth redirect; the encrypted state/PKCE
        // cookie is that endpoint's trust boundary.
        if (req.path === '/sync/cointracker/callback') {
            return next();
        }
        // Etsy's OAuth redirect: the sealed state/PKCE cookie set by the
        // (key-gated) authorize step is this endpoint's trust boundary.
        if (req.path === '/sync/etsy/callback') {
            return next();
        }
        // eBay's own servers call this directly (both the GET challenge-
        // response verification and the POST deletion notification) — they
        // can't send our x-api-key. The verification token / endpoint-URL
        // match (see routes/sync.js) is that endpoint's own trust boundary.
        if (req.path === '/sync/ebay/marketplace-account-deletion') {
            return next();
        }
        // Stripe webhook: Stripe's servers call this directly and can't send
        // our x-api-key. The signature verification (stripe-webhook-signature.js)
        // is this endpoint's trust boundary.
        if (req.path === '/sync/stripe/webhook') {
            return next();
        }
        const key = req.headers['x-api-key'];
        if (!tokensMatch(key, API_KEY)) {
            return res.status(401).json({ error: 'Unauthorized.' });
        }
        next();
    });
}

app.use('/mcp', generalLimiter, require('./routes/mcp'));

initDatabase();

app.use('/api/state', stateRouter);
app.use('/api/sync', syncRouter);
app.use('/api/accounts', accountsRouter);
app.use('/api/cds', cdsRouter);
app.use('/api/prices', pricesRouter);
app.use('/api/metals', metalsRouter);
app.use('/api/wallets', walletsRouter);
app.use('/api/backup', backupRouter);
app.use('/api/vehicles', vehiclesRouter);

// Key rotation endpoint — requires FIRE_ADMIN_KEY header regardless of FIRE_API_KEY
app.post('/api/admin/rotate-key', async (req, res) => {
    if (!ADMIN_KEY || !tokensMatch(req.headers['x-admin-key'], ADMIN_KEY)) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    const { newKey } = req.body;
    if (!newKey || !/^[0-9a-fA-F]{64}$/.test(newKey)) {
        return res
            .status(400)
            .json({ error: 'newKey must be 64 hex characters.' });
    }
    try {
        const result = await rotateMasterKey(newKey);
        res.json({
            status: 'success',
            reencrypted: { tokens: result.tokens, backups: result.backups },
            message:
                'Database, provider token files and local backups re-encrypted with the new key. Update SYNC_MASTER_KEY in your .env. Backups already stored in Google Drive keep the old key; run a new Drive backup.',
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Any /api/* request that didn't match a mounted router or route above
// (typo'd path, wrong method, stale client hitting a renamed/removed
// endpoint) must still get a JSON response — without this, Express falls
// through to its built-in default 404, which is an HTML page
// ("<!DOCTYPE html>...Cannot GET ..."). Every client-side fetch caller in
// this app expects JSON and calls res.json() on the result, so an HTML 404
// throws "Unexpected token '<' ... is not valid JSON" out of that call
// instead of surfacing the actual "not found" error.
app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found.', path: req.originalUrl });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
    console.error('[Server] Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error.' });
});

// Re-price holdings, then record today's net-worth snapshot — now and
// hourly (today's entry is updated in place), so the dashboard/MCP have
// real history to chart. Prices used to refresh only while a dashboard tab
// was open, so with none open every snapshot repeated the last total; the
// server now fetches quotes itself (app/lib/server-reprice.js). Only started
// when the server actually listens — never on a bare require() (tests,
// tooling).
function scheduleNetWorthSnapshots() {
    const record = async () => {
        let quotes = { positions: [], metals: [] };
        try {
            quotes = await collectLiveQuotes(readState());
        } catch (err) {
            console.warn('[Reprice] Failed:', err.message);
        }
        await mutateState((db) => {
            const n = applyLiveValues(db, quotes);
            if (n) console.log(`[Reprice] Updated ${n} holding(s).`);
            recordNetWorthSnapshot(db);
        });
    };
    const run = () =>
        record().catch((err) =>
            console.warn('[NetWorth] Snapshot failed:', err.message),
        );
    run();
    setInterval(run, 60 * 60 * 1000).unref();
}

// Daily rotated local copy of db.json (data/backups/, newest 14 kept).
// Checked hourly; only the first run of each day writes a copy.
function scheduleLocalBackups() {
    const run = () => {
        try {
            const r = runDailyBackup({ dbFile: DB_FILE });
            if (r.created) console.log(`[Backup] Saved ${r.created}`);
            if (r.pruned.length)
                console.log(`[Backup] Pruned ${r.pruned.join(', ')}`);
            if (r.tmpErrors.length)
                console.warn(
                    `[Backup] Could not remove stale temp files: ${r.tmpErrors.join(', ')}`,
                );
            if (r.tmpRemoved.length)
                console.log(
                    `[Backup] Removed stale temp files: ${r.tmpRemoved.join(', ')}`,
                );
        } catch (err) {
            console.warn('[Backup] Local backup failed:', err.message);
        }
    };
    run();
    setInterval(run, 60 * 60 * 1000).unref();
}

module.exports = app;

if (require.main === module) {
    findAvailablePort([PREFERRED_PORT, 3002, 3003, 3004, 3005])
        .then((port) => {
            const server = app.listen(port, BIND_HOST, () => {
                if (port !== PREFERRED_PORT) {
                    console.warn(
                        `[Server] Port ${PREFERRED_PORT} in use — using ${port} instead.`,
                    );
                }
                console.log(
                    `🔥 fire server running at http://${BIND_HOST}:${port}`,
                );
                refreshYahooCrumb().catch(() => {});
                // Backup first, so the day's copy is the untouched
                // start-of-day state.
                scheduleLocalBackups();
                scheduleNetWorthSnapshots();
            });
            server.on('error', (err) => {
                console.error('[Server] Listen error:', err);
                process.exit(1);
            });
        })
        .catch((err) => {
            console.error('[Server] Failed to find available port:', err);
            process.exit(1);
        });
}
