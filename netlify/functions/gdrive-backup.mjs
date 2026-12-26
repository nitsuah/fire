// Google Drive backup routes for the browser-only deploy
// (/api/backup/drive/*, rewritten here by netlify.toml). Reuses the Drive API
// + AES-256-GCM helpers in app/lib/gdrive-backup.js. Stateless, like
// etsy.mjs: the OAuth state rides in a sealed HttpOnly cookie, and the grant,
// sealed with SYNC_MASTER_KEY, lives in HttpOnly cookies scoped to
// /api/backup/drive (app/lib/grant-cookie.js) that page scripts cannot read;
// the browser keeps only a `cookie` marker. There is no db.json
// here: the browser sends the state to back up, and restore hands the
// decrypted state back for the browser to apply.

import crypto from '../../app/lib/node-crypto.js';
import gdrive from '../../app/lib/gdrive-backup.js';
import oauthNonce from '../../app/lib/oauth-nonce.js';
import grant from '../../app/lib/grant-cookie.js';
import { encrypt, decrypt } from '../../app/lib/crypto-utils.js';
import {
    json,
    redirect,
    methodNotAllowed,
    cookie,
    withCookies,
} from '../lib/http.mjs';

const COOKIE_NAME = 'gdrive_oauth';
const COOKIE_PATH = '/api/backup/drive';
const GRANT = 'gdrive_grant';
const CALLBACK_PATH = '/api/backup/drive/callback';
const PENDING_TTL_MS = 10 * 60 * 1000;
// Netlify caps a synchronous function request body at 6 MB.
const MAX_STATE_BYTES = 5 * 1024 * 1024;
// Older clients' request bodies carry the sealed grant plus the state, so allow a little over
// the state cap before refusing to parse at all.
const MAX_BODY_BYTES = MAX_STATE_BYTES + 64 * 1024;
const TOO_LARGE = Symbol('too-large');

const clientConfigured = () =>
    Boolean(process.env.GDRIVE_CLIENT_ID && process.env.GDRIVE_CLIENT_SECRET);
const masterKeySet = () =>
    /^[0-9a-f]{64}$/i.test(process.env.SYNC_MASTER_KEY || '');

function action(pathname) {
    // /api/backup/drive[/<action>] or /.netlify/functions/gdrive-backup[/<action>].
    const match = pathname.match(/\/(?:drive|gdrive-backup)(?:\/([^/]+))?\/?$/);
    return match ? match[1] || '' : null;
}

function redirectUriFor(origin) {
    return process.env.GDRIVE_REDIRECT_URI || `${origin}${CALLBACK_PATH}`;
}

function pendingCookie(value, secure, maxAge = 600) {
    return `${COOKIE_NAME}=${value}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function unsealPending(value) {
    if (!value) return null;
    try {
        const pending = JSON.parse(decrypt(decodeURIComponent(value)));
        return pending?.exp > Date.now() ? pending : null;
    } catch {
        return null;
    }
}

function statesMatch(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    if (!a || a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export const sealTokens = (tokens) => encrypt(JSON.stringify(tokens));

export function unsealTokens(blob) {
    try {
        const tokens = JSON.parse(decrypt(String(blob)));
        if (!tokens?.refresh_token) throw new Error('no refresh token');
        return tokens;
    } catch {
        throw Object.assign(
            new Error(
                'Stored Google Drive connection is unreadable. Reconnect Google Drive.',
            ),
            { status: 401, code: 'gdrive_token_invalid' },
        );
    }
}

function notConfigured() {
    console.error(
        '[Backup] Drive not configured: GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET and a 64-hex SYNC_MASTER_KEY are required.',
    );
    return json(503, {
        error: 'Google Drive backup is not configured on this deploy.',
        code: 'not_configured',
    });
}

// authorize and callback are top-level navigations, so failures go back to
// the SPA as a fragment rather than leaving the user on a bare JSON page.
function authorize(url) {
    const nonce = oauthNonce.cleanNonce(url.searchParams.get('n'));
    if (!clientConfigured() || !masterKeySet()) {
        notConfigured();
        return redirect(
            `/#gdrive-error=not_configured${oauthNonce.nonceSuffix(nonce)}`,
        );
    }
    const redirectUri = redirectUriFor(url.origin);
    const state = crypto.randomBytes(16).toString('hex');
    const sealed = encodeURIComponent(
        encrypt(
            JSON.stringify({
                state,
                redirectUri,
                nonce,
                exp: Date.now() + PENDING_TTL_MS,
            }),
        ),
    );
    return redirect(gdrive.generateAuthUrl(state, redirectUri), {
        'Set-Cookie': pendingCookie(sealed, url.protocol === 'https:'),
    });
}

async function callback(req, url) {
    const clear = pendingCookie('', url.protocol === 'https:', 0);
    const params = url.searchParams;
    const pending = unsealPending(cookie(req, COOKIE_NAME));
    const suffix = oauthNonce.nonceSuffix(pending?.nonce);
    const secure = url.protocol === 'https:';
    const back = (fragment, cookies = []) =>
        withCookies(redirect(`/#${fragment}${suffix}`), [clear, ...cookies]);
    if (!clientConfigured() || !masterKeySet())
        return back('gdrive-error=not_configured');
    if (!pending || !statesMatch(params.get('state'), pending.state))
        return back('gdrive-error=invalid_state');
    const code = params.get('code');
    if (!code) {
        const reason = String(params.get('error') || 'access_denied').slice(
            0,
            100,
        );
        return back(`gdrive-error=${encodeURIComponent(reason)}`);
    }
    try {
        const tokens = await gdrive.requestTokens(code, pending.redirectUri);
        return back(
            `gdrive-connected=${grant.GRANT_MARKER}`,
            grant.grantCookies(GRANT, COOKIE_PATH, sealTokens(tokens), {
                secure,
            }),
        );
    } catch (err) {
        console.error('[Backup] Drive token exchange failed:', err.message);
        return back('gdrive-error=exchange_failed');
    }
}

async function readBody(req, maxBytes = Infinity) {
    try {
        const text = (await req.text()) || '{}';
        if (Buffer.byteLength(text) > maxBytes) return { [TOO_LARGE]: true };
        const body = JSON.parse(text);
        return body && typeof body === 'object' && !Array.isArray(body)
            ? body
            : {};
    } catch {
        return {};
    }
}

function errorResponse(err, fallback, extra = {}) {
    if (err.code === 'gdrive_revoked' || err.code === 'gdrive_token_invalid')
        return json(401, { error: err.message, code: err.code });
    if (err.code === 'gdrive_backup_unreadable')
        return json(422, { error: err.message, code: err.code, ...extra });
    if (
        err.code === 'gdrive_legacy_backup' ||
        err.code === 'gdrive_plaintext_backup'
    )
        return json(422, { error: err.message, code: err.code, ...extra });
    // Not one of this app's backups (wrong folder, or trashed) — see
    // assertBackupFileInFolder. Say so plainly instead of "try again".
    if (err.code === 'gdrive_not_a_backup')
        return json(404, { error: err.message, code: err.code });
    const timedOut = err.name === 'TimeoutError' || err.name === 'AbortError';
    console.error('[Backup] %s:', fallback, err.message);
    // Drive errors carry Google's explanation (see driveError in the lib);
    // anything else stays generic.
    const fromDrive = err.status >= 400 && 'driveReason' in err;
    let message = `${fallback}. Try again later.`;
    if (timedOut)
        message = 'Google Drive did not respond in time. Try again shortly.';
    else if (fromDrive) message = err.message;
    return json(timedOut ? 504 : err.status >= 400 ? err.status : 502, {
        error: message,
        code: timedOut ? 'timeout' : 'gdrive_api_failed',
        ...(fromDrive && err.driveReason ? { reason: err.driveReason } : {}),
        ...extra,
    });
}

// The grant for a request: the cookie, or a blob an older client still sends
// in the body (POST) or the X-GDrive-Tokens header (GET).
function pickGrant(req, legacy) {
    return {
        ...grant.pickGrant(req.headers.get('cookie'), GRANT, legacy),
        secure: new URL(req.url).protocol === 'https:',
    };
}

// Writes `sealed` into the grant cookie, or clears it when the grant is dead.
function settle(res, picked, sealed) {
    const opts = { secure: picked.secure };
    if (res.status === 401)
        return withCookies(
            res,
            grant.clearGrantCookies(GRANT, COOKIE_PATH, opts),
        );
    if (!sealed) return res;
    return withCookies(
        res,
        grant.grantCookies(GRANT, COOKIE_PATH, sealed, opts),
    );
}

// Unseals + refreshes the grant, runs `fn(accessToken)`, and stores a resealed
// grant in the cookie whenever the access token was refreshed (or a legacy
// blob was adopted, never over an existing cookie), even when the Drive call
// itself fails.
async function withDrive(picked, fallback, fn) {
    let refreshed;
    try {
        refreshed = await gdrive.refreshTokens(unsealTokens(picked.sealed));
    } catch (err) {
        return settle(errorResponse(err, fallback), picked, null);
    }
    const sealed = refreshed.changed
        ? sealTokens(refreshed.tokens)
        : picked.adopted
          ? picked.sealed
          : null;
    const extra = sealed || picked.stale ? { tokens: grant.GRANT_MARKER } : {};
    try {
        return settle(
            json(200, {
                ...(await fn(refreshed.tokens.access_token)),
                ...extra,
            }),
            picked,
            sealed,
        );
    } catch (err) {
        return settle(errorResponse(err, fallback, extra), picked, sealed);
    }
}

async function upload(req) {
    const body = await readBody(req, MAX_BODY_BYTES);
    if (body[TOO_LARGE])
        return json(413, { error: 'State is too large to back up.' });
    const picked = pickGrant(req, body.tokens);
    // Validate the sealed grant before doing any work on caller-supplied state.
    try {
        unsealTokens(picked.sealed);
    } catch (err) {
        return settle(errorResponse(err, 'Drive upload failed'), picked, null);
    }
    const state = body.state;
    if (!state || typeof state !== 'object' || Array.isArray(state))
        return json(400, { error: 'state (an object) is required.' });
    const payload = JSON.stringify(state);
    if (Buffer.byteLength(payload) > MAX_STATE_BYTES)
        return json(413, { error: 'State is too large to back up.' });
    return withDrive(picked, 'Drive upload failed', async (token) => ({
        status: 'success',
        ...(await gdrive.uploadBackupWithToken(token, payload)),
    }));
}

async function list(req) {
    // An older client sends its blob in a header here (GET has no body).
    const picked = pickGrant(req, req.headers.get('x-gdrive-tokens'));
    return withDrive(picked, 'Drive list failed', async (token) => ({
        files: await gdrive.listBackupsWithToken(token),
    }));
}

async function restore(req) {
    const body = await readBody(req);
    const { fileId } = body;
    if (!fileId) return json(400, { error: 'fileId is required.' });
    if (typeof fileId !== 'string' || !gdrive.DRIVE_FILE_ID_RE.test(fileId))
        return json(400, { error: 'Invalid Google Drive file ID.' });
    return withDrive(
        pickGrant(req, body.tokens),
        'Drive restore failed',
        async (token) => {
            // The token can read any Drive file it can see, so prove the ID is
            // one of this app's backups before fetching its contents.
            await gdrive.assertBackupFileInFolder(token, fileId);
            const encrypted = await gdrive.downloadBackupWithToken(
                token,
                fileId,
            );
            // Only account-bound backups need the account lookup.
            const accountId = gdrive.isBoundBackup(encrypted)
                ? await gdrive.getAccountId(token)
                : undefined;
            return {
                status: 'success',
                state: decryptRestored(encrypted, accountId),
            };
        },
    );
}

// A backup sealed with another key, or a corrupted file, fails the GCM auth
// check or JSON parsing; either way it is a named 422, not a 502.
function decryptRestored(encrypted, accountId) {
    let restored = null;
    try {
        restored = JSON.parse(gdrive.decryptBackup(encrypted, accountId));
    } catch (err) {
        if (
            err.code === 'gdrive_legacy_backup' ||
            err.code === 'gdrive_plaintext_backup'
        )
            throw err;
    }
    if (!restored || typeof restored !== 'object' || Array.isArray(restored))
        throw Object.assign(
            new Error(
                'This backup could not be restored. Possible causes: the file is corrupted; it was encrypted with a different SYNC_MASTER_KEY; or it was made by a different Google account.',
            ),
            { code: 'gdrive_backup_unreadable' },
        );
    return restored;
}

export default async function handler(req) {
    const url = new URL(req.url);
    const name = action(url.pathname);
    const method = req.method;

    if (name === 'status') {
        if (method !== 'GET') return methodNotAllowed('GET');
        // `authorized` is the browser's call here: it holds the `cookie` marker.
        return json(200, {
            authorized: false,
            clientConfigured: clientConfigured(),
            masterKeySet: masterKeySet(),
            hosted: true,
        });
    }
    if (name === 'authorize' || name === 'callback') {
        if (method !== 'GET') return methodNotAllowed('GET');
        return name === 'authorize' ? authorize(url) : callback(req, url);
    }

    const routes = {
        '': ['POST', upload],
        list: ['GET', list],
        restore: ['POST', restore],
    };
    const route = Object.hasOwn(routes, name) ? routes[name] : null;
    if (!route)
        return json(404, { error: 'Unknown Google Drive backup endpoint.' });
    if (method !== route[0]) return methodNotAllowed(route[0]);
    if (!clientConfigured() || !masterKeySet()) return notConfigured();
    return route[1](req);
}
