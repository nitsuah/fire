// Characterization of the layout manager's DOM-free behaviour. Expected values
// were recorded from the single-file layout-manager.js (#788). Rendering and
// drag and drop are covered in tests/e2e-ui/chaos-and-layout.spec.js.
import { describe, it, expect, vi } from 'vitest';
import {
    scriptsInPageOrder,
    loadClassicScripts,
    plain,
} from './load-classic-scripts.mjs';

const SCRIPTS = scriptsInPageOrder(/^lib\/layout-[a-z-]*\.js$/);

function setup(saved = {}) {
    const stored = new Map(Object.entries(saved));
    const globals = {
        stored,
        window: {},
        Date: class extends Date {
            static now() {
                return 1790856000000;
            }
        },
        localStorage: {
            getItem: (k) => stored.get(k) ?? null,
            setItem: (k, v) => stored.set(k, String(v)),
            removeItem: (k) => stored.delete(k),
        },
    };
    const context = loadClassicScripts(SCRIPTS, globals);
    const manager = context.window.LayoutManager;
    return { context, manager, stored };
}

function board() {
    const env = setup();
    const { manager } = env;
    const dash = { id: 'tab-dashboard' };
    const other = { id: 'tab-other' };
    const card = (pane) => ({
        pane,
        title: 't',
        el: { querySelector: () => null },
    });
    manager.cards.set('d:a', card(dash));
    manager.cards.set('o:b', card(other));
    manager.cards.set('o:c', card(other));
    manager.roots.set(dash.id, {});
    manager.roots.set(other.id, {});
    manager.panes = () => [dash, other];
    manager.commit = vi.fn();
    manager.resizeCharts = vi.fn();
    manager.layout = {
        boards: {
            'tab-dashboard': [
                { id: 'r1', layout: '2', cells: [['d:a', 'o:b'], ['gone']] },
            ],
            'tab-other': [{ id: 'r2', layout: 'bogus', cells: [['o:b'], []] }],
            'tab-removed': [],
        },
        collapsed: {},
        hidden: ['o:c', 'nope'],
    };
    return env;
}

// Row ids are generated; number them so snapshots show structure.
const shape = (manager) =>
    Object.fromEntries(
        Object.entries(plain(manager.layout.boards)).map(([pane, rows]) => [
            pane,
            rows.map((r) => `${r.layout} ${JSON.stringify(r.cells)}`),
        ]),
    );

describe('layout manager', () => {
    it('is published on window with every member', () => {
        const { manager } = setup();
        expect(Object.keys(manager).sort()).toMatchInlineSnapshot(`
          [
            "addRow",
            "addToolbars",
            "borrow",
            "cards",
            "closePicker",
            "commit",
            "decorate",
            "defaultBoard",
            "deleteRow",
            "enableDrag",
            "hideEmptiedContainers",
            "homeOf",
            "init",
            "isWide",
            "layout",
            "layoutPreview",
            "locate",
            "moveRow",
            "openPicker",
            "panes",
            "parking",
            "pickerOpener",
            "placeInBoard",
            "placeholders",
            "readBoard",
            "ready",
            "refresh",
            "register",
            "removeFromDashboard",
            "removeToken",
            "renderAll",
            "renderPane",
            "resetPane",
            "resizeCharts",
            "restoreDashCard",
            "returnHome",
            "roots",
            "rowBar",
            "sanitize",
            "save",
            "setCollapsed",
            "setRowLayout",
            "slug",
            "step",
            "tabName",
            "titleEl",
            "toggleEdit",
            "tokenEl",
          ]
        `);
    });

    it('loads v2, v1 and blank layouts', () => {
        const load = (saved) => plain(setup(saved).context.loadLayout());
        expect([
            load({}),
            load({
                fire_layout_v2: JSON.stringify({
                    boards: { a: [] },
                    collapsed: { x: 1 },
                    hidden: 'no',
                }),
            }),
            load({
                fire_layout_v1: JSON.stringify({
                    collapsed: { y: true },
                    hidden: ['h'],
                    borrowed: { z: 1 },
                }),
            }),
            load({ fire_layout_v2: '{' }),
        ]).toMatchInlineSnapshot(`
          [
            {
              "boards": {},
              "collapsed": {},
              "hidden": [],
              "legacyBorrowed": [],
            },
            {
              "boards": {
                "a": [],
              },
              "collapsed": {
                "x": 1,
              },
              "hidden": [],
              "legacyBorrowed": [],
            },
            {
              "boards": {},
              "collapsed": {
                "y": true,
              },
              "hidden": [
                "h",
              ],
              "legacyBorrowed": [
                "z",
              ],
            },
            {
              "boards": {},
              "collapsed": {},
              "hidden": [],
              "legacyBorrowed": [],
            },
          ]
        `);
    });

    it('saves in the v2 format and drops the legacy key', () => {
        const { manager, stored } = setup({ fire_layout_v1: '{}' });
        manager.layout = { boards: {}, collapsed: {}, hidden: [], extra: 1 };
        manager.save();
        expect([...stored]).toMatchInlineSnapshot(`
          [
            [
              "fire_layout_v2",
              "{"v":2,"boards":{},"collapsed":{},"hidden":[]}",
            ],
          ]
        `);
    });

    it('slugs titles and builds default boards', () => {
        const { manager } = setup();
        expect({
            slugs: ['Net Worth &amp; Cash!', '', 'x'.repeat(50)].map((t) =>
                manager.slug(t),
            ),
            dashboard: manager
                .defaultBoard('tab-dashboard')
                .map((r) => `${r.layout} ${JSON.stringify(r.cells)}`),
            unknown: plain(manager.defaultBoard('nope')),
        }).toMatchInlineSnapshot(`
          {
            "dashboard": [
              "1 [["quick-start-card"]]",
              "3 [["dash-card-growth"],["dash-card-alloc"],["dash-card-cash"]]",
              "1 [["dash-card-positions"]]",
              "2 [["dash-card-other"],["dash-card-nw-history"]]",
            ],
            "slugs": [
              "net-worth-and-cash",
              "card",
              "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
            ],
            "unknown": [],
          }
        `);
    });

    it('sanitizes saved boards against the real cards', () => {
        const { manager } = board();
        manager.sanitize();
        const kept = shape(manager);
        manager.sanitize({ prune: true });
        expect({
            kept,
            pruned: shape(manager),
            hidden: plain(manager.layout.hidden),
        }).toMatchInlineSnapshot(`
          {
            "hidden": [],
            "kept": {
              "tab-dashboard": [
                "2 [["d:a","o:b"],[]]",
              ],
              "tab-other": [
                "1 [[]]",
                "1 [["ph:o:b"]]",
                "1 [["o:c"]]",
              ],
            },
            "pruned": {
              "tab-dashboard": [
                "2 [["d:a","o:b"],[]]",
              ],
              "tab-other": [
                "1 [["ph:o:b"]]",
                "1 [["o:c"]]",
              ],
            },
          }
        `);
    });

    it('edits rows and moves cards between tabs', () => {
        const { manager } = board();
        manager.sanitize({ prune: true });
        const steps = {};
        const record = (name) => (steps[name] = shape(manager));
        manager.borrow('o:c');
        record('borrow');
        manager.returnHome('o:c');
        record('returnHome');
        manager.removeFromDashboard('d:a');
        record('removeFromDashboard');
        manager.restoreDashCard('d:a');
        record('restoreDashCard');
        manager.addRow('tab-dashboard');
        manager.setRowLayout('tab-dashboard', 0, '1');
        manager.moveRow('tab-dashboard', 0, 1);
        record('rows');
        manager.deleteRow('tab-dashboard', 1);
        record('deleteRow');
        manager.step('d:a', -1);
        record('step');
        expect({ steps, commits: manager.commit.mock.calls.length })
            .toMatchInlineSnapshot(`
              {
                "commits": 9,
                "steps": {
                  "borrow": {
                    "tab-dashboard": [
                      "2 [["d:a","o:b"],["o:c"]]",
                    ],
                    "tab-other": [
                      "1 [["ph:o:b"]]",
                      "1 [["ph:o:c"]]",
                    ],
                  },
                  "deleteRow": {
                    "tab-dashboard": [
                      "2 [[],["o:b","d:a"]]",
                    ],
                    "tab-other": [
                      "1 [["ph:o:b"]]",
                      "1 [["o:c"]]",
                    ],
                  },
                  "removeFromDashboard": {
                    "tab-dashboard": [
                      "2 [["o:b"],[]]",
                    ],
                    "tab-other": [
                      "1 [["ph:o:b"]]",
                      "1 [["o:c"]]",
                    ],
                  },
                  "restoreDashCard": {
                    "tab-dashboard": [
                      "2 [["o:b"],["d:a"]]",
                    ],
                    "tab-other": [
                      "1 [["ph:o:b"]]",
                      "1 [["o:c"]]",
                    ],
                  },
                  "returnHome": {
                    "tab-dashboard": [
                      "2 [["d:a","o:b"],[]]",
                    ],
                    "tab-other": [
                      "1 [["ph:o:b"]]",
                      "1 [["o:c"]]",
                    ],
                  },
                  "rows": {
                    "tab-dashboard": [
                      "2 [[],[]]",
                      "1 [["o:b","d:a"]]",
                    ],
                    "tab-other": [
                      "1 [["ph:o:b"]]",
                      "1 [["o:c"]]",
                    ],
                  },
                  "step": {
                    "tab-dashboard": [
                      "2 [[],["d:a","o:b"]]",
                    ],
                    "tab-other": [
                      "1 [["ph:o:b"]]",
                      "1 [["o:c"]]",
                    ],
                  },
                },
              }
            `);
    });
});
