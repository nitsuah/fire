import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const spot = JSON.parse(
    readFileSync(
        new URL('../../promo/tour-85s/spot.json', import.meta.url),
        'utf8',
    ),
);
const transcript = readFileSync(
    new URL('../../site/assets/tour-85s-transcript.txt', import.meta.url),
    'utf8',
);
const html = readFileSync(
    new URL('../../site/index.html', import.meta.url),
    'utf8',
);

describe('85-second tour transcript', () => {
    it('matches every narrated scene exactly and in order', () => {
        const expected = [
            'Transcript — fire 85s narrated tour',
            '',
            ...spot.scenes
                .filter((scene) => typeof scene.say === 'string')
                .map((scene) => scene.say),
            '',
        ].join('\n');
        expect(transcript).toBe(expected);
    });

    it('links the transcript immediately after the tour video figure', () => {
        const videoStart = html.indexOf('<video id="tour-vid"');
        const figureEnd = html.indexOf('</figure>', videoStart);
        expect(videoStart).toBeGreaterThanOrEqual(0);
        expect(figureEnd).toBeGreaterThan(videoStart);
        const afterFigure = figureEnd + '</figure>'.length;
        expect(html.slice(afterFigure, afterFigure + 250)).toMatch(
            /^\s*<p class="video-transcript-link"><a href="assets\/tour-85s-transcript\.txt"/,
        );
    });
});
