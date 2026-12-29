// Exit 1 when the newest fire backup in Drive is older than MAX_AGE_DAYS.
const {
    GDRIVE_CLIENT_ID,
    GDRIVE_CLIENT_SECRET,
    GDRIVE_REFRESH_TOKEN,
    GDRIVE_BACKUP_FOLDER_ID,
    MAX_AGE_DAYS = '3',
} = process.env;
const FOLDER_NAME = 'fire-tracker-backups';

function fail(msg) {
    console.error(`::error::${msg}`);
    process.exit(1);
}

// Until the secrets exist, warn instead of failing every day.
const missing = Object.entries({
    GDRIVE_CLIENT_ID,
    GDRIVE_CLIENT_SECRET,
    GDRIVE_REFRESH_TOKEN,
})
    .filter(([, v]) => !v)
    .map(([k]) => k);
if (missing.length) {
    console.log(
        `::warning::Backup freshness not checked: set ${missing.join(', ')}`,
    );
    process.exit(0);
}

async function accessToken() {
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: GDRIVE_CLIENT_ID,
            client_secret: GDRIVE_CLIENT_SECRET,
            refresh_token: GDRIVE_REFRESH_TOKEN,
            grant_type: 'refresh_token',
        }),
        signal: AbortSignal.timeout(10000),
    });
    if (!res.ok)
        fail(
            `Drive token refresh failed (${res.status}); re-mint GDRIVE_REFRESH_TOKEN`,
        );
    return (await res.json()).access_token;
}

async function drive(token, q, orderBy) {
    const params = new URLSearchParams({
        q,
        fields: 'files(id,name,modifiedTime)',
        pageSize: '1',
    });
    if (orderBy) params.set('orderBy', orderBy);
    const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?${params}`,
        {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(10000),
        },
    );
    if (!res.ok) fail(`Drive list failed (${res.status}): ${await res.text()}`);
    return (await res.json()).files || [];
}

const token = await accessToken();
let folderId = GDRIVE_BACKUP_FOLDER_ID;
if (folderId && !/^[A-Za-z0-9_-]+$/.test(folderId)) {
    fail('GDRIVE_BACKUP_FOLDER_ID is not a Drive folder id');
}
if (!folderId) {
    const [folder] = await drive(
        token,
        `name = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    );
    if (!folder) fail(`Drive folder ${FOLDER_NAME} not found`);
    folderId = folder.id;
}
const [newest] = await drive(
    token,
    `'${folderId}' in parents and trashed = false`,
    'modifiedTime desc',
);
if (!newest) fail('No backups in the Drive folder');
const ageDays = (Date.now() - Date.parse(newest.modifiedTime)) / 86_400_000;
console.log(
    `Newest backup: ${newest.name} (${newest.modifiedTime}), ${ageDays.toFixed(1)} days old`,
);
if (ageDays > Number(MAX_AGE_DAYS))
    fail(
        `Newest backup is ${ageDays.toFixed(1)} days old (limit ${MAX_AGE_DAYS})`,
    );
