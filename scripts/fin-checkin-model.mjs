/* The optional model call of fin-checkin.mjs: find the local router, build
   the prompt, make one chat completion and check that the rewrite adds no
   numbers. Split from fin-checkin.mjs (#788), which re-exports these. */

import fs from 'fs';
import os from 'os';
import path from 'path';

const DEFAULT_BASE_URL = 'http://localhost:20128/v1';

/* ---------- model (one optional call) ---------- */

export function resolveRouter(env = process.env, home = os.homedir()) {
    let settingsEnv = {};
    try {
        settingsEnv =
            JSON.parse(
                fs.readFileSync(
                    // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal -- home is os.homedir() (the operator's own home folder) unless a caller passes one, and '.claude' and 'settings.json' are literals
                    path.join(home, '.claude', 'settings.json'),
                    'utf8',
                ),
            ).env || {};
    } catch {
        // no settings file: env vars only
    }
    return {
        baseUrl: (
            env.ANTHROPIC_BASE_URL ||
            settingsEnv.ANTHROPIC_BASE_URL ||
            DEFAULT_BASE_URL
        ).replace(/\/$/, ''),
        key: env.NINEROUTER_KEY || settingsEnv.NINEROUTER_KEY || null,
    };
}

// One plain chat completion through 9router (OpenAI format). Never throws,
// never includes the key in its result.
export async function chat({
    prompt,
    router,
    model = 'MAX',
    maxTokens = 900,
    timeoutMs = 90_000,
    fetchFn = fetch,
}) {
    if (!router?.key) return { ok: false, reason: 'no router key' };
    try {
        const res = await fetchFn(`${router.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${router.key}`,
            },
            body: JSON.stringify({
                model,
                messages: [{ role: 'user', content: prompt }],
                max_tokens: maxTokens,
                stream: false,
            }),
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) return { ok: false, reason: `http-${res.status}` };
        const body = await res.json();
        const choice = body.choices?.[0];
        const text = (choice?.message?.content || '').trim();
        if (!text) return { ok: false, reason: 'empty reply' };
        if (choice.finish_reason === 'length')
            return { ok: false, reason: 'truncated reply' };
        return { ok: true, text };
    } catch (e) {
        return { ok: false, reason: e?.name || 'request failed' };
    }
}

export function buildPrompt(facts, comparison, action, body) {
    return [
        'You write the weekly financial check-in for Austin, who is in a wealth-preservation phase and recovering from burnout.',
        'Rewrite the DRAFT below as 5 to 8 calm, plain sentences in one short paragraph. Tone: steady, kind, unhurried, no hype, no alarm.',
        'Rules: use only facts and numbers that appear in the DRAFT or FACTS; do not round, convert or add any number; keep dates as written; keep the single action item clear; end with one sentence reminding him to stay mindful of spending. Output only the paragraph, no headings or lists.',
        '',
        'DRAFT:',
        body.join(' '),
        '',
        'FACTS (JSON):',
        JSON.stringify({ facts, comparison, action }),
    ].join('\n');
}

const numTokens = (text) =>
    (String(text).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((t) =>
        t.replace(/,/g, ''),
    );

// A rewrite may reorder and soften wording but must not introduce numbers.
export function numbersPreserved(reply, allowedText) {
    const allowed = new Set(numTokens(allowedText));
    return numTokens(reply).every((t) => allowed.has(t));
}
