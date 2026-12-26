import { describe, it, expect } from 'vitest';
import {
    importHmacKey,
    signValue,
    verifyValue,
    b64urlDecode,
} from '../../../relay/signing.mjs';
import { constantTimeEqual } from '../../../relay/session.mjs';
import { HMAC_SECRET } from './helpers.mjs';

describe('signing primitives', () => {
    it('round-trips, and a value for one purpose never verifies as another', async () => {
        const key = await importHmacKey(HMAC_SECRET);
        const v = await signValue(key, 'a', { x: 1 });
        expect(await verifyValue(key, 'a', v)).toEqual({ x: 1 });
        expect(await verifyValue(key, 'b', v)).toBeNull();
    });

    it('rejects tampering, truncation, junk, and a different key', async () => {
        const key = await importHmacKey(HMAC_SECRET);
        const other = await importHmacKey(
            Buffer.alloc(32, 9).toString('base64url'),
        );
        const v = await signValue(key, 'a', { x: 1 });
        const [body, mac] = v.split('.');
        const forgedBody = Buffer.from(JSON.stringify({ x: 2 })).toString(
            'base64url',
        );
        for (const bad of [
            `${forgedBody}.${mac}`,
            `${body}.${mac.slice(1)}A`,
            body,
            '',
            'a.b.c',
            `${body}.`,
        ]) {
            expect(await verifyValue(key, 'a', bad)).toBeNull();
        }
        expect(await verifyValue(other, 'a', v)).toBeNull();
        expect(await verifyValue(key, 'a', 42)).toBeNull();
    });

    it('refuses a missing or short key (fail closed)', async () => {
        expect(await importHmacKey(undefined)).toBeNull();
        expect(await importHmacKey('short')).toBeNull();
        expect(await importHmacKey('!!!')).toBeNull();
        expect(b64urlDecode('a b')).toBeNull();
    });

    it('constantTimeEqual compares whole strings', () => {
        expect(constantTimeEqual('abc', 'abc')).toBe(true);
        expect(constantTimeEqual('abc', 'abd')).toBe(false);
        expect(constantTimeEqual('abc', 'abcd')).toBe(false);
        expect(constantTimeEqual('abc', undefined)).toBe(false);
    });
});
