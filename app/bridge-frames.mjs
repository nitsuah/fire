// Frame constructors of the browser bridge protocol (re-exported by
// bridge-protocol.mjs).
import { PROTOCOL_VERSION, FrameType } from './bridge-constants.mjs';

/**
 * Creates a HELLO frame.
 */
export function createHello(pub, pendingAuth, scope, expiresAt) {
    return {
        v: PROTOCOL_VERSION,
        type: FrameType.HELLO,
        sid: '', // filled by caller
        pub,
        pendingAuth,
        scope,
        expiresAt,
    };
}

/**
 * Creates a CHALLENGE frame.
 */
export function createChallenge(sid, nonce, exp) {
    return {
        v: PROTOCOL_VERSION,
        type: FrameType.CHALLENGE,
        sid,
        nonce,
        exp,
    };
}

/**
 * Creates a PROVE frame.
 */
export function createProve(sid, sig) {
    return {
        v: PROTOCOL_VERSION,
        type: FrameType.PROVE,
        sid,
        sig,
    };
}

/**
 * Creates a READY frame.
 */
export function createReady(sid, expiresAt, idleTimeout, scope) {
    return {
        v: PROTOCOL_VERSION,
        type: FrameType.READY,
        sid,
        expiresAt,
        idleTimeout,
        scope,
    };
}

/**
 * Creates a CALL frame.
 */
export function createCall(sid, seq, id, deadline, tool, args) {
    return {
        v: PROTOCOL_VERSION,
        type: FrameType.CALL,
        sid,
        seq,
        id,
        deadline,
        tool,
        args,
    };
}

/**
 * Creates a RESULT frame.
 */
export function createResult(sid, id, ok, contentOrError) {
    return {
        v: PROTOCOL_VERSION,
        type: FrameType.RESULT,
        sid,
        id,
        ok,
        ...(ok ? { content: contentOrError } : { error: contentOrError }),
    };
}

/**
 * Creates an END frame.
 */
export function createEnd(sid, reason) {
    return {
        v: PROTOCOL_VERSION,
        type: FrameType.END,
        sid,
        reason,
    };
}
