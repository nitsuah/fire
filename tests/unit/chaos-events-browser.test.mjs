// The page loads the chaos engine as classic scripts (no CommonJS). Expected
// values were recorded from the single-file chaos-events.js (#788).
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
    scriptsInPageOrder,
    loadClassicScripts,
    plain,
} from './load-classic-scripts.mjs';

const require = createRequire(import.meta.url);
const SCRIPTS = scriptsInPageOrder(/^lib\/chaos-[a-z-]*\.js$/);
const digest = (value) =>
    createHash('sha256').update(JSON.stringify(value)).digest('hex');

function run(FC) {
    const base = { seed: 12345, currentAge: 30, retireAge: 55, span: 40 };
    const events = FC.generateEvents(base);
    const sim = FC.simulate({
        ...base,
        events,
        startNW: 250000,
        cashFraction: 0.2,
        realReturn: 0.05,
        savings: 30000,
        annualExpenses: 60000,
        inflation: 0.03,
        mitigations: FC.MITIGATIONS.map((m) => m.id),
    });
    return { events, sim };
}

describe('chaos engine as page scripts', () => {
    const browser = loadClassicScripts(SCRIPTS, {}).FireChaos;
    const node = require('../../app/lib/chaos-events.js');

    it('exposes FireChaos with the same API in both runtimes', () => {
        expect(Object.keys(browser)).toEqual(Object.keys(node));
        expect(Object.keys(browser)).toMatchInlineSnapshot(`
          [
            "CATEGORIES",
            "CATALOG",
            "MITIGATIONS",
            "EXCESS_GROWTH",
            "MAX_EVENTS_PER_YEAR",
            "makeRng",
            "newSeed",
            "generateEvents",
            "excludedEventIds",
            "inapplicableMitigationIds",
            "describeExclusions",
            "simulate",
            "eventsNearIndex",
            "eventsInWindow",
            "describeImpact",
            "whenLabel",
            "fmtMoney",
          ]
        `);
        expect(plain(browser.CATALOG)).toEqual(plain(node.CATALOG));
    });

    it('produces the recorded catalog and seeded timeline', () => {
        const { events, sim } = run(browser);
        expect({
            catalog: browser.CATALOG.length,
            catalogDigest: digest(browser.CATALOG),
            events: events.length,
            eventsDigest: digest(events),
            simDigest: digest(sim),
        }).toMatchInlineSnapshot(`
          {
            "catalog": 37,
            "catalogDigest": "bdf141c2204138d1b0073ef6e91b39c201a508e803f2cef9ab208162de5ae7bf",
            "events": 28,
            "eventsDigest": "271937eaccc152e21ae4cc7f7053068d1a3065f0eabfb1c5faa4f101e9a10551",
            "simDigest": "d273f9967bed79b625bb84403ce3ce6e439f3f3f5fd50df67eaef4cd99f7cdcb",
          }
        `);
        expect(plain(run(node))).toEqual(plain({ events, sim }));
    });
});
