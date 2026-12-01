/* ==========================================================================
   fetch-utils.js — defensive JSON fetch helper
   Guards callers against the classic "Unexpected token '<' ... is not valid
   JSON" crash: a non-JSON response (an HTML 404/error page, a proxy error
   page, etc.) is turned into a structured {ok:false, status, data:{error}}
   result instead of letting res.json() throw a raw SyntaxError.
   ========================================================================== */

export async function fetchJson(url, options) {
    const res = await fetch(url, options);
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
        const text = await res.text().catch(() => '');
        const isHtmlOrXml =
            contentType.includes('text/html') ||
            contentType.includes('application/xml') ||
            contentType.includes('text/xml');
        return {
            ok: false,
            status: res.status,
            data: {
                error: `Server returned a non-JSON response (HTTP ${res.status}, ${contentType || 'unknown content-type'}).${isHtmlOrXml ? '' : ` ${text.slice(0, 200)}`}`,
            },
        };
    }
    let data;
    try {
        data = await res.json();
    } catch {
        return {
            ok: false,
            status: res.status,
            data: {
                error: `Server returned malformed JSON (HTTP ${res.status}).`,
            },
        };
    }
    return { ok: res.ok, status: res.status, data };
}

// Native ES module. The bridge keeps classic-script callers (accounts.js,
// wallets.js, ...) working until they import this file themselves.
if (typeof window !== 'undefined') window.fetchJson = fetchJson;
