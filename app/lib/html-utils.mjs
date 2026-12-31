/* ==========================================================================
   html-utils.mjs — Shared browser-side HTML encoding utility
   ========================================================================== */

export function escHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;');
}

// Returns an inline color style on a continuous red→neutral→green scale.
export function pnlColorStyle(pnlPct, maxAbsPct) {
    if (maxAbsPct < 0.01 || pnlPct === 0) return 'color: var(--text-muted);';
    const norm = Math.max(-1, Math.min(1, pnlPct / maxAbsPct));
    if (norm > 0) {
        const l = Math.round(65 - norm * 18);
        const s = Math.round(50 + norm * 21);
        return `color: hsl(142,${s}%,${l}%);`;
    }
    const absN = -norm;
    const l = Math.round(65 - absN * 18);
    const s = Math.round(50 + absN * 21);
    return `color: hsl(0,${s}%,${l}%);`;
}

/* --------------------------------------------------------------------------
   OAuth return binding. Each connect attempt gets its own random nonce, kept
   in sessionStorage and sent to the authorize route, which seals it into the
   pending cookie and echoes it back in the result fragment
   (#<prefix>-connected=<value>&n=<nonce>). A result is accepted only when
   the echoed nonce equals the one this tab stored for this attempt.
   -------------------------------------------------------------------------- */

export function oauthNewNonce() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Stores a fresh nonce under pendingKey and navigates to the authorize URL.
// If the nonce cannot be kept, tells the user and returns false without
// navigating: the result could not be accepted on return anyway.
export function oauthStartFlow(pendingKey, authorizeUrl) {
    const nonce = oauthNewNonce();
    try {
        sessionStorage.setItem(pendingKey, nonce);
    } catch {
        alert(
            'Connecting needs session storage, which this browser is blocking. Allow site data for this page (or leave private mode) and try again.',
        );
        return false;
    }
    window.location.assign(`${authorizeUrl}?n=${nonce}`);
    return true;
}

// Parses '#<prefix>-(connected|error)=<value>&n=<32 lowercase hex>' with
// string methods only. Returns { kind, value, nonce } or null.
export function oauthParseHash(hash, prefix) {
    const head = `#${prefix}-`;
    if (!hash.startsWith(head)) return null;
    const rest = hash.slice(head.length);
    const eq = rest.indexOf('=');
    if (eq < 0) return null;
    const kind = rest.slice(0, eq);
    if (kind !== 'connected' && kind !== 'error') return null;
    const body = rest.slice(eq + 1);
    const amp = body.indexOf('&');
    if (amp < 0 || !body.startsWith('&n=', amp)) return null;
    const nonce = body.slice(amp + 3);
    if (!/^[0-9a-f]{32}$/.test(nonce)) return null;
    return { kind, value: body.slice(0, amp), nonce };
}

// Consumes the result fragment for `prefix` (e.g. 'etsy'). Returns null when
// the hash is not an OAuth result for that prefix; otherwise clears the hash
// and the stored nonce and returns { ok, kind, value }. ok is true only when
// the echoed nonce matches the stored one.
export function oauthTakeResult(prefix, pendingKey) {
    const hash = window.location.hash || '';
    const match = oauthParseHash(hash, prefix);
    const anyResult =
        hash.startsWith(`#${prefix}-connected=`) ||
        hash.startsWith(`#${prefix}-error=`);
    if (!match && !anyResult) return null;
    history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search,
    );
    let expected;
    try {
        expected = sessionStorage.getItem(pendingKey);
        sessionStorage.removeItem(pendingKey);
    } catch {
        expected = null;
    }
    if (!match || !expected || expected.length !== match.nonce.length) {
        return { ok: false };
    }
    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
        diff |= expected.charCodeAt(i) ^ match.nonce.charCodeAt(i);
    }
    if (diff !== 0) return { ok: false };
    let value;
    try {
        value = decodeURIComponent(match.value);
    } catch {
        return { ok: false };
    }
    return { ok: true, kind: match.kind, value };
}

// Temporary bridge for the classic page scripts (#568).
if (typeof window !== 'undefined') {
    Object.assign(window, {
        escHtml,
        pnlColorStyle,
        oauthNewNonce,
        oauthStartFlow,
        oauthParseHash,
        oauthTakeResult,
    });
}
