// HELLO / PROVE handshake of a BridgeSession (design §3), mixed into its
// prototype by session.mjs.
import {
    FrameType,
    Limits,
    checkChallengeFresh,
    createChallenge,
    createEnd,
    createReady,
    generateNonce,
    validateHello,
    validateProve,
    verifyProve,
} from '../app/bridge-protocol.mjs';

export const PING_INTERVAL_MS = 20_000;

function sameKey(a, b) {
    return !!a && !!b && a.x === b.x && a.y === b.y;
}

function sameSet(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    const sa = new Set(a);
    const sb = new Set(b);
    return sa.size === sb.size && [...sa].every((x) => sb.has(x));
}

export const handshake = {
    async _onHello(socket, state, frame) {
        if (frame.type !== FrameType.HELLO || !validateHello(frame).ok) {
            this._dropSocket(socket, 'bad_hello');
            return;
        }
        if (this.status === 'new') {
            const candidate = await this._checkFirstHello(frame);
            // The socket may have closed, or the session ended, while the
            // authorization was being verified.
            if (
                this.status === 'ended' ||
                this._sockets.get(socket) !== state
            ) {
                return;
            }
            if (!candidate) {
                this._dropSocket(socket, 'invalid_hello');
                return;
            }
            state.candidate = candidate;
        } else {
            // Reconnect: same key, and no new policy. Fail closed otherwise
            // (an unknown sid lands in status 'new' and is refused above).
            if (
                frame.pendingAuth !== undefined ||
                !sameKey(frame.pub, this.pub) ||
                (frame.scope !== undefined &&
                    !sameSet(frame.scope, this.scope)) ||
                (frame.expiresAt !== undefined &&
                    frame.expiresAt !== this.expiresAt)
            ) {
                this._dropSocket(socket, 'invalid_hello');
                return;
            }
            state.candidate = null;
        }
        // The HELLO has to carry pendingAuth on a first open; a HELLO that
        // reaches a session with no state and no pendingAuth fails above.
        state.nonce = generateNonce();
        state.stage = 'challenged';
        this.clock.clearTimeout(state.timer);
        const exp = this.clock.now() + Limits.NONCE_EXPIRY_MS;
        state.exp = exp;
        state.timer = this.clock.setTimeout(
            () => this._dropSocket(socket, 'challenge_expired'),
            Limits.NONCE_EXPIRY_MS,
        );
        this._send(socket, createChallenge(this.sid, state.nonce, exp));
    },

    async _checkFirstHello(frame) {
        const { pendingAuth, scope, expiresAt } = frame;
        if (
            typeof pendingAuth !== 'string' ||
            !Array.isArray(scope) ||
            scope.length === 0 ||
            !Number.isInteger(expiresAt)
        ) {
            return null;
        }
        let verified;
        try {
            verified = await this.verifyPendingAuth(pendingAuth);
        } catch {
            return null;
        }
        const requested = verified && verified.requestedScope;
        if (!Array.isArray(requested)) return null;
        // Unique entries only, so the scope the browser signed is the scope
        // that is stored.
        const approved = [...new Set(scope)];
        if (approved.length !== scope.length) return null;
        if (!approved.every((s) => requested.includes(s))) return null;
        const now = this.clock.now();
        if (expiresAt <= now || expiresAt > now + Limits.SESSION_MAX_MS) {
            return null;
        }
        return {
            pub: frame.pub,
            scope: approved,
            expiresAt,
            pending: verified.pending ?? null,
            pendingAuth,
        };
    },

    async _onProve(socket, state, frame) {
        const nonce = state.nonce;
        state.nonce = null; // single use, whatever the outcome
        if (
            frame.type !== FrameType.PROVE ||
            !validateProve(frame).ok ||
            !nonce ||
            !checkChallengeFresh({ exp: state.exp }, this.clock.now()).ok
        ) {
            this._dropSocket(socket, 'bad_proof');
            return;
        }
        const first = state.candidate;
        const pub = first ? first.pub : this.pub;
        const scope = first ? first.scope : this.scope;
        const expiresAt = first ? first.expiresAt : this.expiresAt;
        const ok = await verifyProve(frame.sig, pub, {
            relayOrigin: this.relayOrigin,
            sid: this.sid,
            nonce,
            scope,
            expiresAt,
        });
        // State may have moved while verifying (ended, or another socket won).
        if (!ok || this.status === 'ended' || !this._sockets.has(socket)) {
            this._dropSocket(socket, 'bad_proof');
            return;
        }
        const now = this.clock.now();
        if (
            (first && this.status !== 'new') ||
            expiresAt <= now ||
            (this.status === 'grace' && now >= this._graceDeadline)
        ) {
            this._dropSocket(socket, 'bad_proof');
            return;
        }
        if (first) {
            this.pub = pub;
            this.scope = scope;
            this.pending = first.pending;
            this.pendingAuth = first.pendingAuth;
            this.expiresAt = expiresAt;
            this._timers.hard = this.clock.setTimeout(
                () => this.end('expired'),
                Math.max(0, expiresAt - this.clock.now()),
            );
            this.touch();
            this.log('session_opened');
        }
        this._clearTimer('grace');
        this.clock.clearTimeout(state.timer);
        state.stage = 'live';
        const previous = this._live;
        this._live = socket;
        this.status = 'live';
        if (previous && previous !== socket) {
            this._sockets.delete(previous);
            this._send(previous, createEnd(this.sid, 'replaced'));
            this._safeClose(previous, 1000, 'replaced');
        }
        this._send(
            socket,
            createReady(this.sid, this.expiresAt, Limits.IDLE_TIMEOUT_MS, [
                ...this.scope,
            ]),
        );
        this._clearTimer('ping');
        this._timers.ping = this.clock.setInterval(() => {
            if (this._live && typeof this._live.ping === 'function') {
                try {
                    this._live.ping();
                } catch {
                    /* a dead socket surfaces through its close event */
                }
            }
        }, PING_INTERVAL_MS);
        const queued = this._waiting;
        this._waiting = [];
        for (const entry of queued) this._sendCall(entry);
    },
};
