'use strict';

const { pricesCache, refreshYahooCrumb } = require('./yahoo-prices');

const isPrice = (value) => Number.isFinite(value) && value > 0;

function getProvider() {
    const override = process.env.PRICE_PROVIDER;
    if (override) return override.toLowerCase();
    if (process.env.ALPHA_VANTAGE_API_KEY) return 'alphavantage';
    if (process.env.POLYGON_API_KEY) return 'polygon';
    return 'yahoo';
}

async function fetchAlphaVantage(symbols) {
    const apiKey = process.env.ALPHA_VANTAGE_API_KEY;
    const results = {};
    for (const symbol of symbols) {
        try {
            const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(symbol)}&apikey=${apiKey}`;
            const res = await fetch(url, {
                signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) continue;
            const data = await res.json();
            const price = parseFloat(data?.['Global Quote']?.['05. price']);
            if (isPrice(price)) results[symbol] = price;
        } catch {
            // fall through — caller falls back
        }
    }
    return results;
}

async function fetchPolygon(symbols) {
    const apiKey = process.env.POLYGON_API_KEY;
    const results = {};
    for (const symbol of symbols) {
        try {
            const url = `https://api.polygon.io/v2/last/trade/${encodeURIComponent(symbol)}?apiKey=${apiKey}`;
            const res = await fetch(url, {
                signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) continue;
            const data = await res.json();
            const price = data?.results?.p;
            if (isPrice(price)) results[symbol] = price;
        } catch {
            // fall through
        }
    }
    return results;
}

async function fetchYahoo(symbols) {
    if (!pricesCache.crumb) {
        await refreshYahooCrumb();
    }
    if (!pricesCache.crumb) return {};

    const results = {};
    const symbolList = symbols.join(',');
    const params = new URLSearchParams({
        symbols: symbolList,
        crumb: pricesCache.crumb,
        fields: 'regularMarketPrice',
    });
    try {
        const res = await fetch(
            `https://query1.finance.yahoo.com/v7/finance/quote?${params}`,
            {
                headers: {
                    'User-Agent': 'Mozilla/5.0',
                    Cookie: pricesCache.cookie,
                },
                signal: AbortSignal.timeout(10000),
            },
        );
        if (!res.ok) return results;
        const data = await res.json();
        for (const quote of data?.quoteResponse?.result || []) {
            if (quote.symbol && quote.regularMarketPrice != null) {
                results[quote.symbol] = quote.regularMarketPrice;
            }
        }
    } catch {
        // return partial results
    }
    return results;
}

// Yahoo's per-symbol v8 chart endpoint needs no cookie/crumb, so it keeps
// working when the v7 quote API starts answering 401 (the same endpoint
// metals-prices.js uses for gold/silver). Returns
// { SYMBOL: { price, changePercent } } for the symbols that resolved.
async function fetchYahooChart(symbols) {
    const results = {};
    const fetchOne = async (symbol) => {
        try {
            const res = await fetch(
                `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`,
                {
                    headers: { 'User-Agent': 'Mozilla/5.0' },
                    signal: AbortSignal.timeout(10000),
                },
            );
            if (!res.ok) return;
            const data = await res.json();
            const meta = data?.chart?.result?.[0]?.meta;
            const price = meta?.regularMarketPrice;
            if (!Number.isFinite(price)) return;
            const prev = meta.chartPreviousClose ?? meta.previousClose;
            results[symbol] = {
                price,
                changePercent: prev ? ((price - prev) / prev) * 100 : 0,
            };
        } catch {
            // skip this symbol
        }
    };
    // Small batches keep a large portfolio from firing dozens of requests
    // at once.
    for (let i = 0; i < symbols.length; i += 6) {
        await Promise.all(symbols.slice(i, i + 6).map(fetchOne));
    }
    return results;
}

async function fetchPrices(symbols) {
    if (!symbols || symbols.length === 0) return {};
    const provider = getProvider();

    // Unknown PRICE_PROVIDER values also run Yahoo, so only the named
    // non-Yahoo providers can need a Yahoo fallback.
    const usedYahoo = provider !== 'alphavantage' && provider !== 'polygon';

    let results = {};
    if (provider === 'alphavantage') {
        results = await fetchAlphaVantage(symbols);
    } else if (provider === 'polygon') {
        results = await fetchPolygon(symbols);
    } else {
        results = await fetchYahoo(symbols);
    }

    // For any symbols that failed, fall back to Yahoo if we used a different provider
    const missing = symbols.filter((s) => results[s] == null);
    if (missing.length > 0 && !usedYahoo) {
        const fallback = await fetchYahoo(missing);
        Object.assign(results, fallback);
    }

    return results;
}

module.exports = { fetchPrices, fetchYahooChart, getProvider };
