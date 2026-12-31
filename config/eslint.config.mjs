import js from '@eslint/js';
import globals from 'globals';
import prettierPlugin from 'eslint-plugin-prettier';
import prettierConfig from 'eslint-config-prettier';

export default [
    js.configs.recommended,

    // Node.js files (server, routes, CommonJS lib modules, and ESM MCP server)
    {
        files: [
            'app/server.js',
            'app/mcp-server.mjs',
            'app/routes/**/*.js',
            'app/lib/db.js',
            'app/lib/server-utils.js',
            'app/lib/crypto-utils.js',
            'app/lib/node-crypto.js',
            'app/lib/webhook-integration.js',
            'app/lib/yahoo-prices.js',
            'app/lib/finance-core.js',
            'app/lib/finance-parsing.js',
            'app/lib/finance-category-maps.js',
            'app/lib/finance-platforms.js',
            'app/lib/web3-prices.js',
            'app/lib/ebay-connector.js',
            'app/lib/ebay-handlers.js',
            'app/lib/cointracker-connector.js',
            'app/lib/cointracker-error.js',
            'app/lib/cointracker-normalize.js',
            'app/lib/cointracker-mcp.js',
            'app/lib/cointracker-handlers.js',
            'app/lib/etsy-connector.js',
            'app/lib/etsy-handlers.js',
            'app/lib/oauth-nonce.js',
            'app/lib/grant-cookie.js',
            'netlify/**/*.mjs',
            'cloudflare/**/*.mjs',
            'relay/**/*.mjs',
            'functions/**/*.js',
            'app/bridge-protocol.mjs',
            'app/bridge-host.mjs',
            'app/bridge-activity.mjs',
            'app/bridge-constants.mjs',
            'app/bridge-frames.mjs',
            'app/bridge-scope.mjs',
            'app/lib/metals-prices.js',
            'app/lib/live-values.js',
            'app/lib/server-reprice.js',
            'app/lib/local-backup.js',
            'app/lib/gdrive-backup.js',
            'app/lib/gdrive-oauth.js',
            'app/lib/prices-provider.js',
            'app/lib/vehicle-api.js',
            'app/lib/crypto-balance.js',
            'app/lib/multichain-balance.js',
            'app/lib/ens-resolver.js',
            'app/lib/ens-wallet-lookup.js',
        ],
        languageOptions: {
            globals: {
                ...globals.node,
            },
        },
    },

    // Browser-side lib scripts (classic multi-file, cross-script globals)
    {
        files: [
            // Legacy monolithic files (may still exist on older branches)
            'app/lib/charts.js',
            'app/lib/managers.js',
            'app/lib/state.js',
            'app/lib/prices.js',
            'app/lib/csv-import.js',
            'app/lib/spending-parsing.js',
            'app/lib/ebay-report.js',
            'app/lib/marketplace-reports.js',
            'app/lib/expenses.js',
            'app/lib/side-gig.js',
            'app/lib/side-gig-ebay.js',
            'app/lib/side-gig-plaid.js',
            'app/lib/side-gig-calculators.js',
            'app/lib/cointracker.js',
            'app/lib/cointracker-card.js',
            'app/lib/side-gig-plaid-badge.js',
            'app/lib/projection-mitigations.js',
            'app/lib/etsy-sync.js',
            'app/lib/projections.js',
            'app/lib/projections-controls.js',
            'app/lib/tables-assets.js',
            'app/lib/tables-positions.js',
            // Shared browser utilities (loaded as <script> globals)
            'app/lib/fetch-utils.js',
            'app/lib/privacy.js',
            'app/lib/mcp-connect.js',
            'app/lib/mcp-connect-core.mjs',
            'app/lib/notifications.js',
            'app/lib/layout-manager.js',
            'app/lib/layout-config.js',
            'app/lib/layout-render.js',
            'app/lib/layout-drag.js',
            'app/lib/layout-widgets.js',
            'app/lib/service-worker-registration.js',
            'app/lib/close-window.js',
            // Modular components (refactored structure)
            'app/lib/charts/**/*.js',
            'app/lib/managers/**/*.js',
            'app/lib/tables/**/*.js',
        ],
        languageOptions: {
            globals: {
                ...globals.browser,
                Chart: 'readonly',
            },
        },
        rules: {
            'no-undef': 'off',
            'no-unused-vars': 'off',
        },
    },

    // This manager imports fetchJson directly; keep its browser globals from the block above.
    {
        files: ['app/lib/managers/ens-lookup.js'],
        languageOptions: {
            sourceType: 'module',
        },
    },

    // Pure ES-module helpers shared by Node (require(esm)), the MCP tools and
    // the browser MCP host. They only touch `window` behind a typeof guard (the
    // temporary bridge for classic page scripts).
    {
        files: [
            'app/lib/aggregates.mjs',
            'app/lib/daily-snapshot.mjs',
            'app/lib/finance-calcs.mjs',
            'app/lib/side-gig-tax.mjs',
            'app/lib/side-gig-fees.mjs',
            'app/lib/rebalance-sweep.mjs',
            'app/lib/net-worth-history.mjs',
            'app/lib/cointracker-merge.mjs',
            'app/lib/data-freshness.mjs',
            'app/lib/html-utils.mjs',
            'app/lib/deploy-mode.mjs',
            'app/lib/quick-start-facts.mjs',
            'app/lib/quick-start.mjs',
            'app/lib/example-figures.mjs',
            'app/lib/recurring-charges.mjs',
            'app/mcp-tools.mjs',
            'app/lib/mcp-tool-definitions.mjs',
            'app/lib/mcp-net-worth.mjs',
        ],
        languageOptions: {
            globals: {
                ...globals.browser,
            },
        },
    },

    // Test files and scripts (vitest globals are a superset of jest globals)
    {
        files: ['**/*.test.{js,mjs}', 'scripts/**/*.mjs'],
        languageOptions: {
            globals: {
                ...globals.node,
                ...globals.jest,
                ...globals.vitest,
            },
        },
    },

    // Playwright config + specs — node globals for the config/test runner,
    // browser globals too since page.evaluate() callbacks run in-browser
    {
        files: [
            'config/playwright.config.js',
            'config/playwright.journeys.config.js',
            'tests/e2e-ui/**/*.spec.js',
            'tests/journeys/**/*.js',
            'promo/demo-mocks.js',
        ],
        languageOptions: {
            globals: {
                ...globals.node,
                ...globals.browser,
            },
        },
    },

    // Service worker (worker globals: self, caches, fetch, clients, etc.)
    {
        files: ['app/sw.js'],
        languageOptions: {
            globals: {
                ...globals.serviceworker,
            },
        },
    },

    // Browser-side application code
    {
        files: ['app/app.js'],
        languageOptions: {
            globals: {
                ...globals.browser,
                Chart: 'readonly',
            },
        },
    },

    // Browser-side module: unified asset form
    {
        files: ['app/lib/managers/asset-form.js'],
        languageOptions: {
            sourceType: 'module',
            globals: {
                ...globals.browser,
            },
        },
    },

    // GitHub Pages landing page (site/)
    {
        files: ['site/**/*.js'],
        languageOptions: {
            globals: {
                ...globals.browser,
            },
        },
    },

    // Promo video pipeline (Node, with page.evaluate() callbacks in-browser)
    {
        files: ['promo/**/*.{js,mjs}'],
        languageOptions: {
            globals: {
                ...globals.node,
                ...globals.browser,
            },
        },
    },

    // Prettier integration
    {
        plugins: {
            prettier: prettierPlugin,
        },
        rules: {
            'prettier/prettier': 'error',
        },
    },

    prettierConfig,

    {
        ignores: [
            'dist/',
            'node_modules/',
            'build/',
            '.next/',
            'out/',
            '.claude/',
            'promo/out/',
            'journeys-report/',
            'brag-output/',
            'app/app.js',
        ],
    },
];
