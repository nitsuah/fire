'use strict';

// Google OAuth and token storage for Drive backup. Split from gdrive-backup.js,
// which re-exports the public names.

const fs = require('fs');
const path = require('path');
const crypto = require('./node-crypto');

const GDRIVE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GDRIVE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

function tokenFilePath() {
    // Lazy: the hosted function has no data dir and never loads db.js.
    return path.join(require('./db').DATA_DIR, 'tokens-gdrive.json');
}

function isOAuthConfigured() {
    return Boolean(
        process.env.GDRIVE_CLIENT_ID &&
        process.env.GDRIVE_CLIENT_SECRET &&
        fs.existsSync(tokenFilePath()),
    );
}

function isConfigured() {
    return isOAuthConfigured();
}

// ─── Token storage (encrypted with SYNC_MASTER_KEY when available) ────────────

function encryptToken(json) {
    const masterKey = process.env.SYNC_MASTER_KEY;
    if (!masterKey || !/^[0-9a-fA-F]{64}$/.test(masterKey)) {
        throw new Error(
            'SYNC_MASTER_KEY must be set (64 hex chars) to store Drive tokens securely.',
        );
    }
    const key = Buffer.from(masterKey, 'hex');
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    let enc = cipher.update(json, 'utf8', 'hex');
    enc += cipher.final('hex');
    const tag = cipher.getAuthTag().toString('hex');
    return JSON.stringify({
        enc: true,
        iv: iv.toString('hex'),
        tag,
        data: enc,
    });
}

function decryptToken(raw) {
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return raw;
    }
    if (!parsed.enc) return raw;
    const masterKey = process.env.SYNC_MASTER_KEY;
    if (!masterKey || !/^[0-9a-fA-F]{64}$/.test(masterKey))
        throw new Error(
            'SYNC_MASTER_KEY required (64 hex chars) to read stored Drive token',
        );
    const key = Buffer.from(masterKey, 'hex');
    const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(parsed.iv, 'hex'),
        { authTagLength: 16 },
    );
    decipher.setAuthTag(Buffer.from(parsed.tag, 'hex'));
    let dec = decipher.update(parsed.data, 'hex', 'utf8');
    dec += decipher.final('utf8');
    return dec;
}

function saveTokens(tokens) {
    const json = JSON.stringify(tokens);
    const stored = encryptToken(json);
    const finalPath = tokenFilePath();
    const tmpPath = `${finalPath}.tmp`;
    fs.writeFileSync(tmpPath, stored, { mode: 0o600 });
    fs.chmodSync(tmpPath, 0o600);
    fs.renameSync(tmpPath, finalPath);
}

function loadTokens() {
    let raw;
    try {
        raw = fs.readFileSync(tokenFilePath(), 'utf8');
    } catch (e) {
        if (e.code === 'ENOENT') {
            throw Object.assign(
                new Error(
                    'Google Drive not authorized. Visit /api/backup/drive/authorize to connect.',
                ),
                { status: 503 },
            );
        }
        throw e;
    }
    return JSON.parse(decryptToken(raw));
}

// ─── OAuth2 URL + callback ────────────────────────────────────────────────────

function getRedirectUri() {
    return (
        process.env.GDRIVE_REDIRECT_URI ||
        `http://localhost:${process.env.PORT || 3001}/api/backup/drive/callback`
    );
}

function generateAuthUrl(state, redirectUri = getRedirectUri()) {
    const params = new URLSearchParams({
        client_id: process.env.GDRIVE_CLIENT_ID,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: DRIVE_SCOPE,
        access_type: 'offline',
        prompt: 'consent',
        state,
    });
    return `${GDRIVE_AUTH_ENDPOINT}?${params}`;
}

// Exchanges an authorization code for {access_token, refresh_token, expiry}
// without storing anything.
async function requestTokens(code, redirectUri = getRedirectUri()) {
    const res = await fetch(GDRIVE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            code,
            client_id: process.env.GDRIVE_CLIENT_ID,
            client_secret: process.env.GDRIVE_CLIENT_SECRET,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
        }).toString(),
        signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`Token exchange failed (${res.status}): ${text}`);
    }
    const tokens = await res.json();
    if (!tokens.refresh_token) {
        throw new Error(
            'Google did not return a refresh token. Ensure the app was authorized with access_type=offline and prompt=consent.',
        );
    }
    return {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expiry: Date.now() + (tokens.expires_in || 3600) * 1000,
    };
}

async function exchangeCodeForTokens(code) {
    const tokens = await requestTokens(code);
    saveTokens(tokens);
    return tokens;
}

function isAccessTokenFresh(tokens) {
    return Boolean(
        tokens.access_token &&
        tokens.expiry &&
        tokens.expiry > Date.now() + 60_000,
    );
}

// Returns {tokens, changed}: the stored grant as-is while its access token
// is fresh, otherwise refreshed. A dead refresh token throws
// {status: 401, code: 'gdrive_revoked'}.
async function refreshTokens(stored) {
    if (isAccessTokenFresh(stored)) return { tokens: stored, changed: false };
    const res = await fetch(GDRIVE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: process.env.GDRIVE_CLIENT_ID,
            client_secret: process.env.GDRIVE_CLIENT_SECRET,
            refresh_token: stored.refresh_token,
            grant_type: 'refresh_token',
        }).toString(),
        signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
        const text = await res.text();
        if (res.status === 400 || res.status === 401) {
            throw Object.assign(
                new Error(
                    `Drive token revoked or expired. Re-authorize at /api/backup/drive/authorize`,
                ),
                { status: 401, code: 'gdrive_revoked' },
            );
        }
        throw Object.assign(
            new Error(`Token refresh failed (${res.status}): ${text}`),
            { status: res.status },
        );
    }
    const data = await res.json();
    return {
        tokens: {
            ...stored,
            access_token: data.access_token,
            expiry: Date.now() + (data.expires_in || 3600) * 1000,
        },
        changed: true,
    };
}

async function getOAuthAccessToken() {
    const stored = loadTokens();
    let result;
    try {
        result = await refreshTokens(stored);
    } catch (err) {
        if (err.code === 'gdrive_revoked') {
            try {
                fs.unlinkSync(tokenFilePath());
            } catch {
                /* already gone */
            }
        }
        throw err;
    }
    if (result.changed) saveTokens(result.tokens);
    return result.tokens.access_token;
}

module.exports = {
    isOAuthConfigured,
    isConfigured,
    generateAuthUrl,
    requestTokens,
    exchangeCodeForTokens,
    refreshTokens,
    getOAuthAccessToken,
};
