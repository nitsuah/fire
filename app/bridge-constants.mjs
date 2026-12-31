// Wire constants of the browser bridge protocol (re-exported by bridge-protocol.mjs).

// Protocol version
export const PROTOCOL_VERSION = 1;

// Frame types
export const FrameType = {
    HELLO: 'HELLO',
    CHALLENGE: 'CHALLENGE',
    PROVE: 'PROVE',
    READY: 'READY',
    CALL: 'CALL',
    RESULT: 'RESULT',
    END: 'END',
};

// Default limits
export const Limits = {
    MAX_RESULT_BYTES: 256 * 1024, // 256 KB
    MAX_CALLS_IN_FLIGHT: 4,
    CALL_DEADLINE_MS: 15_000,
    RATE_LIMIT_CALLS_PER_MIN: 30,
    NONCE_EXPIRY_MS: 10_000,
    RECONNECT_GRACE_MS: 30_000,
    IDLE_TIMEOUT_MS: 10 * 60 * 1000,
    SESSION_MAX_MS: 60 * 60 * 1000, // 60 min absolute max
};

// Signing string prefix
export const SIGNING_PREFIX = 'fire-bridge/v1';
