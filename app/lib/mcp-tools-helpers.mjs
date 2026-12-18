/* ==========================================================================
   mcp-tools-helpers.mjs — Shared helpers for MCP tools.
   Native ES module, no Node built-ins — browser-safe.
   ========================================================================== */

export const MAX_PAGE_SIZE = 1000;

const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;
const U64 = 0xffffffffffffffffn;

/**
 * Paging fingerprint: a pagingKey only has to notice that the matched list
 * changed between pages. It is not a security boundary (the data is the
 * caller's own), so a synchronous 64-bit FNV-1a works the same in Node and in
 * a browser, where Web Crypto would make every tool call async.
 */
export function pagingFingerprint(text) {
    let h = FNV64_OFFSET;
    for (let i = 0; i < text.length; i++) {
        h ^= BigInt(text.charCodeAt(i));
        h = (h * FNV64_PRIME) & U64;
    }
    return h.toString(16).padStart(16, '0');
}
