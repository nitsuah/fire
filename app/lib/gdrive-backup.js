'use strict';

const crypto = require('./node-crypto');

// Transport-agnostic Drive helpers shared by the Express routes
// (app/routes/backup.js, tokens kept in an encrypted file under DATA_DIR) and
// the Netlify Function (netlify/functions/gdrive-backup.mjs, tokens handed to
// the browser as a SYNC_MASTER_KEY-sealed blob). The *WithToken / requestTokens
// / refreshTokens primitives never touch the file store; the un-suffixed
// wrappers below them are the Express path.

const BACKUP_FOLDER_NAME = 'fire-tracker-backups';
const GDRIVE_API = 'https://www.googleapis.com';
const GDRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const {
    isOAuthConfigured,
    isConfigured,
    generateAuthUrl,
    requestTokens,
    exchangeCodeForTokens,
    refreshTokens,
    getOAuthAccessToken,
} = require('./gdrive-oauth');

const DRIVE_FILE_ID_RE = /^[A-Za-z0-9_-]+$/;

// ─── Backup encryption ────────────────────────────────────────────────────────

// Backup envelopes: v2 binds the ciphertext to the Drive account that wrote it
// (GCM additional authenticated data). An envelope without `v` is the older
// unbound format; it is only restored when explicitly allowed.
const BACKUP_VERSION = 2;

function backupKey() {
    const masterKey = process.env.SYNC_MASTER_KEY;
    if (!masterKey || !/^[0-9a-fA-F]{64}$/.test(masterKey)) {
        throw new Error(
            'SYNC_MASTER_KEY must be set (64 hex chars) to enable encrypted backup',
        );
    }
    return Buffer.from(masterKey, 'hex');
}

const backupAad = (accountId) => Buffer.from(`fire-backup:v2:${accountId}`);

// Stable id of the Drive account behind the token.
async function getAccountId(token) {
    const res = await fetch(`${GDRIVE_API}/drive/v3/about?fields=user`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw await driveError(res, 'Drive account lookup failed');
    const id = (await res.json())?.user?.permissionId;
    if (typeof id !== 'string' || !id) {
        throw Object.assign(new Error('Drive account id unavailable.'), {
            status: 502,
        });
    }
    return id;
}

// With an accountId the result is a v2 (bound) envelope; without one it is the
// legacy unbound format, kept only so older files can be produced in tests.
function encryptForBackup(json, accountId) {
    const key = backupKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    if (accountId) cipher.setAAD(backupAad(accountId));
    let enc = cipher.update(json, 'utf8', 'hex');
    enc += cipher.final('hex');
    const tag = cipher.getAuthTag().toString('hex');
    return JSON.stringify({
        enc: true,
        ...(accountId ? { v: BACKUP_VERSION } : {}),
        iv: iv.toString('hex'),
        tag,
        data: enc,
    });
}

// Error codes this module throws on purpose while decrypting a backup; any
// other error (including Node crypto/Buffer errors) is reported as unreadable.
const PASSTHROUGH_RESTORE_CODES = new Set([
    'gdrive_legacy_backup',
    'gdrive_plaintext_backup',
]);

const legacyRestoreAllowed = () =>
    process.env.FIRE_ALLOW_LEGACY_BACKUP_RESTORE === '1';

// True for a v2 (account-bound) envelope; unparsable input is not.
function isBoundBackup(raw) {
    try {
        const parsed = JSON.parse(raw);
        return Boolean(parsed?.enc) && parsed.v === BACKUP_VERSION;
    } catch {
        return false;
    }
}

function decryptBackup(raw, accountId) {
    const masterKey = process.env.SYNC_MASTER_KEY;
    if (!masterKey)
        throw new Error('SYNC_MASTER_KEY is required to decrypt a backup');
    const key = Buffer.from(masterKey, 'hex');
    const parsed = JSON.parse(raw);
    const bound = parsed?.enc && parsed.v === BACKUP_VERSION;
    const isObject =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed);
    if (isObject && !parsed.enc) {
        throw Object.assign(
            new Error(
                'This backup is a plaintext file, not an encrypted backup, and cannot be restored.',
            ),
            { status: 422, code: 'gdrive_plaintext_backup' },
        );
    }
    if (!bound && isObject && !legacyRestoreAllowed()) {
        throw Object.assign(
            new Error(
                'This backup predates account binding and cannot be restored on this deploy.',
            ),
            { status: 422, code: 'gdrive_legacy_backup' },
        );
    }
    if (!parsed?.enc) return raw;
    if (bound && !accountId) throw new Error('Backup account is required');
    const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(parsed.iv, 'hex'),
        { authTagLength: 16 },
    );
    if (bound) decipher.setAAD(backupAad(accountId));
    decipher.setAuthTag(Buffer.from(parsed.tag, 'hex'));
    let dec = decipher.update(parsed.data, 'hex', 'utf8');
    dec += decipher.final('utf8');
    return dec;
}

// ─── Drive operations ─────────────────────────────────────────────────────────

// Builds an Error from a failed Drive response, carrying Google's own
// explanation (e.g. "Google Drive API has not been used in project … or it
// is disabled") so callers can show why, not just the status code. Google's
// error bodies hold no credentials. `driveReason` is Google's reason code.
async function driveError(res, label) {
    let message = '';
    let reason;
    try {
        const text = await res.text();
        try {
            const err = JSON.parse(text).error;
            message = typeof err === 'string' ? err : err?.message || '';
            reason = err?.errors?.[0]?.reason || err?.status;
        } catch {
            message = text;
        }
    } catch {
        /* body unreadable */
    }
    message = String(message).replace(/\s+/g, ' ').trim().slice(0, 300);
    const error = new Error(
        `${label} (${res.status})${message ? `: ${message}` : ''}`,
    );
    error.status = res.status;
    error.driveReason = reason;
    return error;
}

async function getOrCreateFolder(token) {
    if (process.env.GDRIVE_BACKUP_FOLDER_ID) {
        return process.env.GDRIVE_BACKUP_FOLDER_ID;
    }
    const q = encodeURIComponent(
        `name='${BACKUP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    );
    const listRes = await fetch(
        `${GDRIVE_API}/drive/v3/files?q=${q}&fields=files(id,name)`,
        {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(10000),
        },
    );
    if (!listRes.ok)
        throw await driveError(listRes, 'Drive folder search failed');
    const { files } = await listRes.json();
    if (files?.length) return files[0].id;

    const createRes = await fetch(`${GDRIVE_API}/drive/v3/files`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            name: BACKUP_FOLDER_NAME,
            mimeType: 'application/vnd.google-apps.folder',
        }),
        signal: AbortSignal.timeout(10000),
    });
    if (!createRes.ok)
        throw await driveError(createRes, 'Drive folder creation failed');
    const folder = await createRes.json();
    return folder.id;
}

async function uploadBackupWithToken(token, dbJson) {
    const folderId = await getOrCreateFolder(token);
    const accountId = await getAccountId(token);
    const encrypted = encryptForBackup(dbJson, accountId);
    const date = new Date().toISOString().split('T')[0];
    const fileName = `fire-backup-${date}.json`;

    const metadata = JSON.stringify({ name: fileName, parents: [folderId] });
    const boundary = 'fire_backup_boundary';
    const body = [
        `--${boundary}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        metadata,
        `--${boundary}`,
        'Content-Type: application/json',
        '',
        encrypted,
        `--${boundary}--`,
    ].join('\r\n');

    const res = await fetch(`${GDRIVE_UPLOAD_API}/files?uploadType=multipart`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
        signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw await driveError(res, 'Drive upload failed');
    const file = await res.json();
    // Round trip: fetch the stored file back and decrypt it. Success is only
    // reported when it matches what was sent, so an upload that Drive accepted
    // but stored wrong (or that this key can't decrypt) is never "saved".
    try {
        await verifyUploadedBackup(token, file.id, dbJson, accountId);
    } catch (err) {
        // Don't leave an unverified file for list/restore to offer later.
        const removed = await deleteDriveFile(token, file.id);
        if (!removed)
            err.message +=
                ' The unverified file could not be removed from Drive; delete it by hand.';
        throw err;
    }
    return { fileId: file.id, fileName, folderId, verified: true };
}

// Best effort; returns whether the file is gone. drive.file scope covers
// files this app created.
async function deleteDriveFile(token, fileId) {
    try {
        const res = await fetch(
            `${GDRIVE_API}/drive/v3/files/${encodeURIComponent(fileId)}`,
            {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
                signal: AbortSignal.timeout(10000),
            },
        );
        return res.ok || res.status === 404;
    } catch {
        return false;
    }
}

async function verifyUploadedBackup(token, fileId, expectedJson, accountId) {
    const fail = (message, status = 502) =>
        Object.assign(new Error(`Backup verification failed: ${message}`), {
            status,
            code: 'gdrive_verify_failed',
        });
    let restored;
    try {
        const raw = await downloadBackupWithToken(token, fileId);
        // decryptBackup passes plaintext through (legacy restores), so
        // require the encrypted envelope here: a plaintext copy is not verified.
        if (JSON.parse(raw)?.enc !== true) {
            throw new Error('the stored file is not encrypted');
        }
        restored = decryptBackup(raw, accountId);
    } catch (err) {
        throw fail(
            `the uploaded file could not be read back (${err.message})`,
            err.status,
        );
    }
    if (restored !== expectedJson) {
        throw fail(
            'the file read back from Drive does not match the data sent.',
        );
    }
}

async function listBackupsWithToken(token) {
    const folderId = await getOrCreateFolder(token);
    const q = encodeURIComponent(
        `'${folderId}' in parents and name contains 'fire-backup-' and trashed=false`,
    );
    const res = await fetch(
        `${GDRIVE_API}/drive/v3/files?q=${q}&fields=files(id,name,size,createdTime)&orderBy=createdTime desc`,
        {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(10000),
        },
    );
    if (!res.ok) throw await driveError(res, 'Drive list failed');
    const { files } = await res.json();
    return files || [];
}

// Returns the backup file as stored (ciphertext).
async function downloadBackupWithToken(token, fileId) {
    if (typeof fileId !== 'string' || !DRIVE_FILE_ID_RE.test(fileId)) {
        throw new Error('Invalid Google Drive file ID.');
    }
    const encodedFileId = encodeURIComponent(fileId);
    const res = await fetch(
        `${GDRIVE_API}/drive/v3/files/${encodedFileId}?alt=media`,
        {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(30000),
        },
    );
    if (!res.ok) throw await driveError(res, 'Drive download failed');
    return res.text();
}

// Ownership boundary for restore: the server holds one Drive token, so
// `alt=media` on a bare file ID would happily hand back ANY file that token
// can see. A backup must live in our own folder before we read it.
// ponytail: one metadata round trip per restore. If that ever matters, fold
// the parent check into the media request's error handling instead.
async function assertBackupFileInFolder(token, fileId) {
    if (typeof fileId !== 'string' || !DRIVE_FILE_ID_RE.test(fileId)) {
        throw new Error('Invalid Google Drive file ID.');
    }
    const folderId = await getOrCreateFolder(token);
    const res = await fetch(
        `${GDRIVE_API}/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,parents,trashed`,
        {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(10000),
        },
    );
    if (!res.ok) throw await driveError(res, 'Drive file lookup failed');
    const file = await res.json();
    if (file?.trashed || !(file?.parents || []).includes(folderId)) {
        throw Object.assign(
            new Error(
                'That file is not one of this server’s backups; restore was refused.',
            ),
            { status: 404, code: 'gdrive_not_a_backup' },
        );
    }
    return folderId;
}

async function downloadAndDecryptBackupWithToken(token, fileId) {
    await assertBackupFileInFolder(token, fileId);
    const raw = await downloadBackupWithToken(token, fileId);
    // Only account-bound backups need the account lookup.
    const accountId = isBoundBackup(raw)
        ? await getAccountId(token)
        : undefined;
    // Decrypt or parse failures (corrupt file, other key or account) are a
    // named 422; coded errors (e.g. legacy refusal) pass through.
    try {
        const json = decryptBackup(raw, accountId);
        const parsed = JSON.parse(json);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
            throw new Error('not a state object');
        return json;
    } catch (err) {
        if (PASSTHROUGH_RESTORE_CODES.has(err.code)) throw err;
        throw Object.assign(
            new Error(
                'This backup could not be restored. Possible causes: the file is corrupted; it was encrypted with a different SYNC_MASTER_KEY; or it was made by a different Google account.',
            ),
            { status: 422, code: 'gdrive_backup_unreadable' },
        );
    }
}

async function uploadBackup(dbJson) {
    return uploadBackupWithToken(await getOAuthAccessToken(), dbJson);
}

async function listBackups() {
    return listBackupsWithToken(await getOAuthAccessToken());
}

async function downloadAndDecryptBackup(fileId) {
    if (typeof fileId !== 'string' || !DRIVE_FILE_ID_RE.test(fileId)) {
        throw new Error('Invalid Google Drive file ID.');
    }
    return downloadAndDecryptBackupWithToken(
        await getOAuthAccessToken(),
        fileId,
    );
}

module.exports = {
    DRIVE_FILE_ID_RE,
    isConfigured,
    isOAuthConfigured,
    generateAuthUrl,
    exchangeCodeForTokens,
    uploadBackup,
    listBackups,
    downloadAndDecryptBackup,
    // Store-free primitives for the hosted function.
    requestTokens,
    refreshTokens,
    encryptForBackup,
    decryptBackup,
    getAccountId,
    isBoundBackup,
    uploadBackupWithToken,
    listBackupsWithToken,
    downloadBackupWithToken,
    assertBackupFileInFolder,
};
