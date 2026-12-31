/* Status and button wording shared by both Plaid cards.
   Split from side-gig-plaid.js; loaded as a classic script after it.
*/

// One status vocabulary for both Plaid cards (Financial Overview + Settings).
// Without it a deploy with no credentials, a dead grant and an unlinked
// account all read "Not Linked", and a failed sync leaves a stale
// "Connected" with no hint that anything went wrong (#293).
function plaidStatusBadge(data) {
    const accounts = `${data.itemCount} account${data.itemCount === 1 ? '' : 's'}`;
    if (data.configured === false && data.hosted === true) {
        return {
            label: 'Plaid is not available on the hosted site. Import a CSV instead',
            color: 'var(--text-muted)',
            linkable: false,
        };
    }
    if (data.configured === false) {
        return {
            label: 'Plaid is not configured on this deployment (PLAID_CLIENT_ID / PLAID_SECRET)',
            color: 'var(--color-warning, var(--color-danger))',
            linkable: false,
        };
    }
    if (data.reauthRequired) {
        return {
            label: `Re-link required (${accounts}) — Plaid needs you to sign in at the institution again`,
            color: 'var(--color-warning, var(--color-danger))',
            linkable: true,
        };
    }
    const last = data.lastSync;
    if (data.connected && last && last.ok === false) {
        return {
            label: `Linked (${accounts}) · Last sync failed${last.errorCode ? ` (${last.errorCode})` : ''}`,
            color: 'var(--color-danger)',
            linkable: true,
        };
    }
    if (data.connected) {
        return {
            label: `Linked (${accounts})`,
            color: 'var(--color-success)',
            linkable: true,
        };
    }
    return {
        label: 'Not Linked',
        color: 'var(--text-muted)',
        linkable: true,
    };
}

// The Link button names the step the user is on: first link, re-link a
// dead grant, or add another institution.
function plaidLinkLabel(data) {
    if (data.reauthRequired) return 'Re-link Investment Account via Plaid';
    if (data.connected) return 'Link Another Account via Plaid';
    return 'Link Investment Account via Plaid';
}

export { plaidStatusBadge, plaidLinkLabel };

// window bridges: removed once every reader imports these (#568).
Object.assign(globalThis, { plaidStatusBadge, plaidLinkLabel });
