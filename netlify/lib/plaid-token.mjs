// The sealed hosted Plaid token (AES-256-GCM under SYNC_MASTER_KEY). Split
// from netlify/functions/plaid.mjs.
import crypto from '../../app/lib/node-crypto.js';

const PLAID_TOKEN_VERSION = 1;
// Rolling expiry: every response re-seals the token, so this only locks out
// a browser that has been idle for the whole window.
const PLAID_TOKEN_TTL_SECONDS = 180 * 24 * 60 * 60;

const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

function encryptionKey() {
    return crypto
        .createHash('sha256')
        .update(process.env.SYNC_MASTER_KEY)
        .digest();
}

export function invalidTokenError() {
    return Object.assign(
        new Error(
            'Saved Plaid connection is invalid or expired. Link your account again.',
        ),
        { code: 'INVALID_TOKEN', status: 401 },
    );
}

export function seal(payload) {
    const withExpiry = {
        ...payload,
        exp: Math.floor(Date.now() / 1000) + PLAID_TOKEN_TTL_SECONDS,
    };
    const iv = crypto.randomBytes(GCM_IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv, {
        authTagLength: GCM_TAG_BYTES,
    });
    const ciphertext = Buffer.concat([
        cipher.update(JSON.stringify(withExpiry), 'utf8'),
        cipher.final(),
    ]);
    return [
        PLAID_TOKEN_VERSION,
        iv.toString('base64url'),
        cipher.getAuthTag().toString('base64url'),
        ciphertext.toString('base64url'),
    ].join('.');
}

export function unseal(value) {
    const key = encryptionKey();
    try {
        const [version, ivText, tagText, dataText, ...rest] = String(
            value || '',
        ).split('.');
        if (Number(version) !== PLAID_TOKEN_VERSION || !dataText || rest.length)
            throw new Error('malformed token');
        const iv = Buffer.from(ivText, 'base64url');
        const tag = Buffer.from(tagText, 'base64url');
        if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES)
            throw new Error('bad IV or auth tag length');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {
            authTagLength: GCM_TAG_BYTES,
        });
        decipher.setAuthTag(tag);
        const plaintext = Buffer.concat([
            decipher.update(Buffer.from(dataText, 'base64url')),
            decipher.final(),
        ]).toString('utf8');
        const payload = JSON.parse(plaintext);
        if (
            !Number.isFinite(payload.exp) ||
            payload.exp <= Math.floor(Date.now() / 1000)
        ) {
            throw new Error('expired');
        }
        return payload;
    } catch (err) {
        console.warn('[Netlify Plaid] rejected hosted token:', err.message);
        throw invalidTokenError();
    }
}
