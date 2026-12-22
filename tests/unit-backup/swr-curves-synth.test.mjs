import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(
    new URL('../../promo/swr-curves/synth.py', import.meta.url),
);
const hasNumpy = (cmd) => spawnSync(cmd, ['-c', 'import numpy']).status === 0;
const py = ['python3', 'python'].find(hasNumpy);

// The promo render image ships numpy; skip where it is not installed.
describe.skipIf(!py)('swr-curves synth.py', () => {
    const dir = mkdtempSync(join(tmpdir(), 'swr-synth-'));
    const run = (spot, name) => {
        const input = join(dir, `${name}.json`);
        writeFileSync(input, JSON.stringify(spot));
        return spawnSync(py, [script, input, join(dir, `${name}.wav`)], {
            encoding: 'utf8',
        });
    };

    it('writes a non-silent stereo 44.1 kHz WAV of the spot duration', () => {
        const r = run(
            { duration: 2, narration: [{ t: 0.5 }, { t: -1 }, { t: 99 }] },
            'ok',
        );
        expect(r.status).toBe(0);
        const wav = readFileSync(join(dir, 'ok.wav'));
        expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
        expect(wav.readUInt16LE(22)).toBe(2);
        expect(wav.readUInt32LE(24)).toBe(44100);
        expect(wav.readUInt32LE(40)).toBe(44100 * 2 * 2 * 2);
        let peak = 0;
        for (let i = 44; i + 1 < wav.length; i += 2) {
            peak = Math.max(peak, Math.abs(wav.readInt16LE(i)));
        }
        expect(peak).toBeGreaterThan(100);
    });

    it('sizes the data chunk from the requested duration', () => {
        // data bytes = seconds * 44100 frames * 2 channels * 2 bytes
        for (const seconds of [0.5, 1]) {
            const name = `len-${seconds}`;
            expect(run({ duration: seconds, narration: [] }, name).status).toBe(
                0,
            );
            const wav = readFileSync(join(dir, `${name}.wav`));
            expect(wav.readUInt32LE(40)).toBe(seconds * 44100 * 2 * 2);
        }
    });

    it('exits with a clear message when duration is missing', () => {
        const r = run({ narration: [] }, 'bad');
        expect(r.status).not.toBe(0);
        expect(r.stderr).toContain('invalid spot configuration');
    });
});
