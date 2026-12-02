// side-gig-fees.mjs
// Pure fee calculation functions extracted from side-gig.js

export function calculateMercariFeesTotal(
    price,
    buyerShipping,
    sellerPaysProcessing,
) {
    const base = (price || 0) + (buyerShipping || 0);
    if (base <= 0) return 0;
    const selling = base * 0.1;
    const processing = sellerPaysProcessing ? base * 0.029 + 0.5 : 0;
    return selling + processing;
}

export function calculatePoshmarkFeesTotal(price) {
    const p = price || 0;
    if (p <= 0) return 0;
    return p < 15 ? 2.95 : p * 0.2;
}

export function calculateEtsyFeesTotal(price, shipping, adsRate) {
    const p = price || 0;
    const s = shipping || 0;
    const listing = 0.2;
    const transaction = (p + s) * 0.065;
    const payment = (p + s) * 0.03 + 0.25;
    const ads = (p + s) * ((adsRate || 0) / 100);
    return listing + transaction + payment + ads;
}

export function calculateFBFeesTotal(price, isShipped) {
    if (!isShipped) return 0;
    return Math.max((price || 0) * 0.05, 0.4);
}

// Attach to window for browser usage
if (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.window !== 'undefined'
) {
    globalThis.window.calculateMercariFeesTotal = calculateMercariFeesTotal;
    globalThis.window.calculatePoshmarkFeesTotal = calculatePoshmarkFeesTotal;
    globalThis.window.calculateEtsyFeesTotal = calculateEtsyFeesTotal;
    globalThis.window.calculateFBFeesTotal = calculateFBFeesTotal;
}
