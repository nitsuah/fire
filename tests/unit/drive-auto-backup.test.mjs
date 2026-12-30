import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
    runDailyDriveBackup,
    readStatus,
    recordSuccess,
} from '../../app/lib/drive-auto-backup.js';

let dir;
let upload;
const env = { SYNC_MASTER_KEY: 'a'.repeat(64) };
const run = (over = {}) =>
    runDailyDriveBackup({
        dataDir: dir,
        readState: () => ({ v: 1 }),
        isConfigured: () => true,
        uploadBackup: upload,
        env,
        now: new Date(2026, 11, 20, 9),
        clock: () => over.now ?? new Date(2026, 11, 20, 9),
        ...over,
    });

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fire-drive-'));
    upload = vi.fn(async () => ({ fileName: 'fire-backup-2026-12-20.json' }));
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('runDailyDriveBackup', () => {
    it('uploads the state once a day and records the success', async () => {
        expect(await run()).toEqual({ uploaded: true, skipped: null });
        expect(JSON.parse(upload.mock.calls[0][0])).toEqual({ v: 1 });
        expect(readStatus(dir)).toMatchObject({
            lastSuccessAt: new Date(2026, 11, 20, 9).toISOString(),
            lastFileName: 'fire-backup-2026-12-20.json',
            lastError: null,
        });

        const later = await run({ now: new Date(2026, 11, 20, 23) });
        expect(later.skipped).toBe('already-today');
        await run({ now: new Date(2026, 11, 21, 0, 5) });
        expect(upload).toHaveBeenCalledTimes(2);
    });

    it('records when an upload finished, so one crossing midnight counts once', async () => {
        const finished = new Date(2026, 11, 21, 0, 2);
        await run({
            now: new Date(2026, 11, 20, 23, 59),
            clock: () => finished,
        });
        expect(readStatus(dir).lastSuccessAt).toBe(finished.toISOString());

        const later = await run({ now: new Date(2026, 11, 21, 1) });
        expect(later.skipped).toBe('already-today');
        expect(upload).toHaveBeenCalledTimes(1);
    });

    it('never replaces a newer success with an older one', () => {
        recordSuccess(dir, 'newer.json', new Date(2026, 11, 21, 8));
        recordSuccess(dir, 'older.json', new Date(2026, 11, 20, 23));
        expect(readStatus(dir)).toMatchObject({
            lastSuccessAt: new Date(2026, 11, 21, 8).toISOString(),
            lastFileName: 'newer.json',
        });
    });

    it('records a failure, keeps the last success and tries again', async () => {
        await run();
        const next = new Date(2026, 11, 21, 9);
        upload.mockRejectedValueOnce(new Error('Drive upload failed (503)'));
        await expect(run({ now: next })).rejects.toThrow('503');
        expect(readStatus(dir)).toMatchObject({
            lastSuccessAt: new Date(2026, 11, 20, 9).toISOString(),
            lastError: { message: 'Drive upload failed (503)' },
        });

        expect((await run({ now: next })).uploaded).toBe(true);
        expect(readStatus(dir).lastError).toBeNull();
    });

    it('uploads once even when the status cannot be written', async () => {
        fs.mkdirSync(path.join(dir, 'drive-backup-status.json.tmp'));
        expect(await run()).toMatchObject({ uploaded: true });
        expect((await run()).skipped).toBe('already-today');
        expect(upload).toHaveBeenCalledTimes(1);
    });

    it('says so when a grant that worked has gone', async () => {
        await run();
        const result = await run({
            isConfigured: () => false,
            now: new Date(2026, 11, 21, 9),
        });
        expect(result.skipped).toBe('not-configured');
        expect(readStatus(dir).lastError.message).toContain('disconnected');
    });

    it.each([
        ['never connected', { isConfigured: () => false }, 'not-configured'],
        ['no master key', { env: {} }, 'not-configured'],
        [
            'switched off',
            { env: { ...env, FIRE_DRIVE_AUTO_BACKUP: '0' } },
            'disabled',
        ],
    ])('does nothing when %s', async (_name, over, skipped) => {
        expect(await run(over)).toEqual({ uploaded: false, skipped });
        expect(upload).not.toHaveBeenCalled();
        expect(fs.readdirSync(dir)).toEqual([]);
    });
});
