/* global module */
'use strict';

// Pure merge steps applied to the stored data after a Plaid sync. Split from
// plaid-service.js (#788), which re-exports them: no network, no logging.

// Folds a transaction sync's Item states into the Items stored *now*. Items
// linked while the sync ran are kept, and an Item whose grant or cursor
// changed since the sync read it (re-linked, or synced by a newer request)
// keeps its newer state; only Items still as the sync found them take the
// result. `fetched` is the Item list the sync started from.
function mergeSyncedItems(current, fetched, results) {
    const before = new Map((fetched || []).map((i) => [i.itemId, i]));
    const after = new Map((results || []).map((i) => [i.itemId, i]));
    return (current || []).map((item) => {
        const was = before.get(item.itemId);
        const next = after.get(item.itemId);
        if (!was || !next) return item;
        const unchanged =
            was.accessToken === item.accessToken &&
            (was.transactionsCursor || null) ===
                (item.transactionsCursor || null);
        return unchanged ? next : item;
    });
}

// Applies a sync result to a spendingTransactions array in place, in the
// order Plaid asks for: removals, then additions (deduplicated by id), then
// modifications (upserts). Returns the applied counts.
function applyTransactions(list, transactions) {
    let removed = 0;
    let added = 0;
    let modified = 0;
    const removedIds = new Set(transactions.removedIds);
    if (removedIds.size) {
        for (let i = list.length - 1; i >= 0; i--) {
            if (removedIds.has(list[i].id)) {
                list.splice(i, 1);
                removed++;
            }
        }
    }
    for (const txn of transactions.added) {
        if (!list.some((t) => t.id === txn.id)) {
            list.push(txn);
            added++;
        }
    }
    for (const txn of transactions.modified) {
        const idx = list.findIndex((t) => t.id === txn.id);
        if (idx === -1) list.push(txn);
        else list[idx] = txn;
        modified++;
    }
    return { added, modified, removed };
}

// Merges freshly synced Plaid rows into a list that also holds other sources.
// Rows of a synced Item are replaced; rows saved before Item ids existed are
// replaced by id, or all at once when every Item synced (failedCount 0).
function mergePlaidRows(existing, incoming, syncedItemIds, failedCount, byId) {
    const synced = new Set(syncedItemIds);
    const incomingIds = byId ? new Set(incoming.map((r) => r.id)) : null;
    const retained = (existing || []).filter((row) => {
        if (row.source !== 'plaid') return true;
        if (incomingIds && incomingIds.has(row.id)) return false;
        return row.plaidItemId ? !synced.has(row.plaidItemId) : failedCount > 0;
    });
    return [...retained, ...incoming];
}

module.exports = { mergeSyncedItems, applyTransactions, mergePlaidRows };
