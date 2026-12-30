// Result-size fitting and the local activity log of the bridge host. Split
// from bridge-host.mjs.
import { Limits } from './bridge-protocol.mjs';

export const ACTIVITY_KEY = 'fire_bridge_activity';
export const ACTIVITY_MAX = 200;

const FRAME_OVERHEAD = 2048; // headroom for the RESULT envelope
const MAX_CATEGORIES = 50;

export const enc = new TextEncoder();
export const bytesOf = (value) => enc.encode(JSON.stringify(value)).length;

/** Thrown when a result cannot be made to fit the frame cap. */
export class ResultTooLarge extends Error {
    constructor() {
        super('result_too_large');
        this.name = 'ResultTooLarge';
    }
}

/**
 * Keep a tool result under the cap (design §4). Only get_transactions can be
 * paged; every other tool must already fit or fails with result_too_large.
 * Rows are dropped from the end of the page and nextOffset points at the first
 * dropped row; byCategory is bounded only when not even one row fits next to it.
 */
export function fitResult(
    tool,
    result,
    offset = 0,
    cap = Limits.MAX_RESULT_BYTES - FRAME_OVERHEAD,
) {
    if (bytesOf(result) <= cap) return result;
    if (tool !== 'get_transactions' || !Array.isArray(result.transactions)) {
        throw new ResultTooLarge();
    }
    const rows = result.transactions;
    const build = (base, n) => {
        const out = { ...base, transactions: rows.slice(0, n), count: n };
        if (n < rows.length) {
            out.truncated = true;
            out.nextOffset = offset + n;
        }
        return out;
    };
    const largest = (base) => {
        // Binary search the most rows (at least one) that still fit.
        let lo = 0;
        let hi = rows.length;
        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (bytesOf(build(base, mid)) <= cap) lo = mid;
            else hi = mid - 1;
        }
        return lo;
    };
    let base = result;
    let n = largest(base);
    if (n === 0 && rows.length > 0) {
        const entries = Object.entries(result.byCategory || {}).sort(
            (a, b) => Math.abs(b[1]) - Math.abs(a[1]),
        );
        const rest = entries.slice(MAX_CATEGORIES);
        base = {
            ...result,
            byCategory: Object.fromEntries(entries.slice(0, MAX_CATEGORIES)),
            byCategoryTruncated: true,
            otherCategories: {
                count: rest.length,
                total:
                    Math.round(rest.reduce((s, [, v]) => s + v, 0) * 100) / 100,
            },
        };
        n = largest(base);
        if (n === 0) throw new ResultTooLarge();
    }
    const out = build(base, n);
    if (bytesOf(out) > cap) throw new ResultTooLarge();
    return out;
}

/** Metadata-only activity log: timestamp, tool, bytes, outcome. */
export class ActivityLog {
    constructor(storage) {
        this.storage = storage;
    }
    read() {
        try {
            const v = JSON.parse(this.storage.getItem(ACTIVITY_KEY) || '[]');
            return Array.isArray(v) ? v : [];
        } catch {
            return [];
        }
    }
    add(ts, tool, bytes, outcome) {
        try {
            const list = this.read();
            list.push({ ts, tool, bytes, outcome });
            this.storage.setItem(
                ACTIVITY_KEY,
                JSON.stringify(list.slice(-ACTIVITY_MAX)),
            );
        } catch {
            /* storage unavailable: the log is best effort */
        }
    }
}
