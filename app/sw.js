/* fire — Service Worker
   Caches shell assets for offline load. API calls always go to network.
   Shell assets are network-first: the cache is only an offline fallback.
   (Cache-first under a fixed CACHE_NAME kept serving old JS after every
   deploy, so fixes never reached browsers that had the worker installed.)
   Matched-shell rule: when navigation falls back to cached HTML, subsequent
   same-origin .js/.css requests from that client are served cache-first so the
   old HTML runs the JS it was cached with.
*/
const CACHE_NAME = 'fire-tracker-v4';
const staleClients = new Set();

// Assets that make up the app shell
const SHELL_ASSETS = [
    '/',
    '/index.html',
    '/manifest.json',
    '/icon.svg',
    '/app.js',
    '/main.mjs',
    '/lib/html-utils.mjs',
    '/lib/fetch-utils.js',
    '/lib/mcp-connect.js',
    '/lib/aggregates.mjs',
    '/lib/daily-snapshot.mjs',
    '/lib/deploy-mode.mjs',
    '/lib/state.js',
    '/lib/prices.js',
    '/lib/ebay-report.js',
    '/lib/marketplace-reports.js',
    '/lib/side-gig-tax.mjs',
    '/lib/side-gig-fees.mjs',
    '/lib/csv-import.js',
    '/lib/spending-parsing.js',
    '/lib/expenses.js',
    '/lib/ebay-status.js',
    '/lib/finance-platforms.js',
    '/lib/side-gig.js',
    '/lib/side-gig-ebay.js',
    '/lib/side-gig-plaid.js',
    '/lib/side-gig-plaid-badge.js',
    '/lib/side-gig-calculators.js',
    '/lib/etsy-sync.js',
    '/lib/stripe-status.js',
    '/lib/managers/stripe-card.js',
    '/lib/cointracker-merge.mjs',
    '/lib/cointracker.js',
    '/lib/cointracker-card.js',
    '/lib/chaos-catalog-life.js',
    '/lib/chaos-mitigations.js',
    '/lib/chaos-catalog.js',
    '/lib/chaos-simulate.js',
    '/lib/chaos-events.js',
    '/lib/projections.js',
    '/lib/projections-controls.js',
    '/lib/projection-mitigations.js',
    '/lib/charts/cd-ladder.js',
    '/lib/charts/projections.js',
    '/lib/charts/projection-annotations.js',
    '/lib/charts/allocation.js',
    '/lib/charts/net-worth-history.js',
    '/lib/tables/real-estate.js',
    '/lib/tables/vehicles.js',
    '/lib/tables/projections-table.js',
    '/lib/tables/diversification-state.js',
    '/lib/tables/dashboard.js',
    '/lib/tables/diversification-tips.js',
    '/lib/tables/compact-fire-bar.js',
    '/lib/tables/positions.js',
    '/lib/tables/liquid.js',
    '/lib/tables/fixed-income.js',
    '/lib/tables/side-gig-table.js',
    '/lib/managers/navigation.js',
    '/lib/managers/accounts.js',
    '/lib/managers/cds.js',
    '/lib/managers/real-estate.js',
    '/lib/managers/vehicles.js',
    '/lib/managers/asset-form.js',
    '/lib/managers/ens-lookup.js',
    '/lib/managers/wallets.js',
    '/lib/managers/gdrive-backup.js',
    '/lib/managers/spending-upload.js',
    '/lib/managers/hustle-accelerators.js',
    '/lib/layout-manager.js',
    '/lib/layout-config.js',
    '/lib/layout-render.js',
    '/lib/layout-drag.js',
    '/lib/layout-widgets.js',
    '/lib/quick-start.mjs',
    '/lib/quick-start-facts.mjs',
    '/lib/example-figures.mjs',
    '/lib/managers/quick-start.js',
    '/lib/managers/settings.js',
    '/app-main.mjs',
    '/lib/tables/tax-harvest.js',
    '/lib/tables/rebalancing.js',
    '/lib/notifications.js',
    '/lib/privacy.js',
    '/lib/service-worker-registration.js',
    '/bridge-host.mjs',
    '/lib/mcp-connect-core.mjs',
    '/bridge-scope.mjs',
    '/bridge-protocol.mjs',
    '/bridge-activity.mjs',
    '/bridge-constants.mjs',
    '/bridge-frames.mjs',
    '/lib/css/base.css',
    '/lib/css/components.css',
    '/lib/css/charts.css',
    '/lib/css/layout.css',
    '/lib/css/widgets.css',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then((cache) => cache.addAll(SHELL_ASSETS))
            .then(() => self.skipWaiting())
            .catch((err) => {
                console.error('[SW] Precache failed, install aborted:', err);
                throw err;
            }),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((k) => k !== CACHE_NAME)
                        .map((k) => caches.delete(k)),
                ),
            ),
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Always go to network for API calls and cross-origin requests
    if (url.pathname.startsWith('/api/') || url.origin !== location.origin) {
        return;
    }

    // Matched-shell rule: if this client got cached HTML on navigation,
    // serve its .js/.css requests cache-first so old HTML runs its JS.
    const isStaleClient = staleClients.has(event.clientId);
    const isScriptOrStyle =
        event.request.method === 'GET' &&
        (url.pathname.endsWith('.js') ||
            url.pathname.endsWith('.mjs') ||
            url.pathname.endsWith('.css'));

    if (isStaleClient && isScriptOrStyle) {
        event.respondWith(
            caches
                .match(event.request)
                .then((cached) => cached || fetch(event.request)),
        );
        return;
    }

    // Network-first for shell assets, refreshing the offline copy; fall
    // back to the cache only when the network is unavailable.
    if (event.request.method !== 'GET') return;

    // Navigation handling: track clients that fall back to cached HTML
    if (event.request.mode === 'navigate') {
        event.respondWith(
            fetch(event.request)
                .then((res) => {
                    if (res.ok) {
                        const copy = res.clone();
                        caches
                            .open(CACHE_NAME)
                            .then((cache) => cache.put(event.request, copy))
                            .catch(() => {});
                        if (event.resultingClientId) {
                            staleClients.delete(event.resultingClientId);
                        }
                    }
                    return res;
                })
                .catch(() =>
                    caches.match(event.request).then((cached) => {
                        if (cached && event.resultingClientId) {
                            staleClients.add(event.resultingClientId);
                        }
                        return cached || Response.error();
                    }),
                ),
        );
        return;
    }

    // Skip API and cross-origin requests
    if (url.pathname.startsWith('/api/') || url.origin !== location.origin) {
        return;
    }

    // Non-navigation GET (images, fonts, etc.)
    event.respondWith(
        fetch(event.request)
            .then((res) => {
                if (res.ok) {
                    const copy = res.clone();
                    caches
                        .open(CACHE_NAME)
                        .then((cache) => cache.put(event.request, copy))
                        .catch(() => {});
                }
                return res;
            })
            .catch(() =>
                caches
                    .match(event.request)
                    .then((cached) => cached || Response.error()),
            ),
    );
});

// Push notification handler
self.addEventListener('push', (event) => {
    if (!event.data) return;
    const data = event.data.json();
    event.waitUntil(
        self.registration.showNotification(data.title || 'fire', {
            body: data.body || '',
            icon: data.icon || '/icon.svg',
            badge: '/icon.svg',
            tag: data.tag || 'fire-alert',
            data: data.url ? { url: data.url } : {},
        }),
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const rawUrl = event.notification.data?.url || '/';
    const url = new URL(rawUrl, self.registration.scope).href;
    event.waitUntil(
        clients.matchAll({ type: 'window' }).then((wins) => {
            const existing = wins.find((w) => w.url === url && 'focus' in w);
            if (existing) return existing.focus();
            return clients.openWindow(url);
        }),
    );
});
