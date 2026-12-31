// Only a page cached from before the app became modules (#568) loads this file.
// Its other script tags are dead, so start the real entry point and replay the
// events the modules wait for.
document.addEventListener(
    'DOMContentLoaded',
    async () => {
        await import('./main.mjs');
        document.dispatchEvent(new Event('DOMContentLoaded'));
        window.dispatchEvent(new Event('load'));
    },
    { once: true },
);
