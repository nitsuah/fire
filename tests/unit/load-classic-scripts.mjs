/* global URL */
// Loads classic browser scripts into one vm context, in the order app/index.html
// lists them, so a test sees the same cross-script globals the page does.
import fs from 'node:fs';
import vm from 'node:vm';

const read = (rel) =>
    fs.readFileSync(new URL(`../../app/${rel}`, import.meta.url), 'utf8');

export function scriptsInPageOrder(pattern) {
    return [...read('index.html').matchAll(/<script defer src="([^"]+)">/g)]
        .map((m) => m[1])
        .filter((src) => pattern.test(src));
}

export function loadClassicScripts(sources, globals) {
    const context = vm.createContext(globals);
    for (const src of sources)
        vm.runInContext(read(src), context, { filename: src });
    return context;
}

// vm objects carry another realm's prototypes; compare plain copies.
export const plain = (value) =>
    value === undefined ? value : JSON.parse(JSON.stringify(value));
