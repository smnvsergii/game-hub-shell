/**
 * ShellBridge — the shell-side counterpart of MFEBridge.
 *
 * One instance per active iframe. Responsibilities:
 *  - send commands to the MFE (post into iframe.contentWindow);
 *  - listen for events from the MFE (window message, filtered by source);
 *  - validate event origin against a whitelist.
 *
 * Why per-iframe and not a singleton:
 *  Each MFE has its own origin and lifecycle. Per-iframe instances let us
 *  unsubscribe cleanly when a game is unloaded and avoid leaking handlers.
 */

import type { EventPayload, MFEEventType, ShellCommand } from './protocol';
import { PROTOCOL_VERSION } from './protocol';

export interface ShellBridgeOptions {
    /** id of the MFE this bridge talks to (matches the MFE's mfeId). */
    mfeId: string;
    /** Element rendering the MFE. */
    iframe: HTMLIFrameElement;
    /** Origin of the MFE — required for secure postMessage. */
    targetOrigin: string;
    /**
     * Origins from which we accept incoming events. Empty = accept any
     * (dev only). The bridge will warn in that case.
     */
    allowedOrigins?: string[];
    /** Sender id used in outgoing envelopes. Defaults to "shell". */
    shellId?: string;
}

type EventHandler<T extends MFEEventType> = (payload: EventPayload<T>, raw: MessageEvent) => void;

export class ShellBridge {
    private readonly mfeId: string;
    private readonly iframe: HTMLIFrameElement;
    private readonly targetOrigin: string;
    private readonly allowedOrigins: string[];
    private readonly shellId: string;
    private readonly handlers = new Map<MFEEventType, Set<EventHandler<MFEEventType>>>();
    private readonly onMessage = (e: MessageEvent) => this.handleMessage(e);
    private destroyed = false;

    constructor(options: ShellBridgeOptions) {
        this.mfeId = options.mfeId;
        this.iframe = options.iframe;
        this.targetOrigin = options.targetOrigin;
        this.allowedOrigins = options.allowedOrigins ?? [];
        this.shellId = options.shellId ?? 'shell';

        if (this.allowedOrigins.length === 0) {
            console.warn(
                `[ShellBridge:${this.mfeId}] allowedOrigins is empty — accepting any origin. ` +
                    `Set it before deploying.`,
            );
        }
        window.addEventListener('message', this.onMessage);
    }

    /** Send a command to the MFE. */
    send<T extends ShellCommand['type']>(
        type: T,
        payload: Extract<ShellCommand, { type: T }>['payload'],
    ): void {
        if (this.destroyed) return;
        const win = this.iframe.contentWindow;
        if (!win) return;
        const envelope = {
            source: this.shellId,
            target: this.mfeId,
            version: PROTOCOL_VERSION,
            type,
            payload,
        };
        win.postMessage(envelope, this.targetOrigin);
    }

    /** Subscribe to events of a given type. Returns unsubscribe. */
    on<T extends MFEEventType>(type: T, handler: EventHandler<T>): () => void {
        let set = this.handlers.get(type);
        if (!set) {
            set = new Set();
            this.handlers.set(type, set);
        }
        // Cast is safe: we look up handlers by the same key on dispatch.
        const generic = handler as unknown as EventHandler<MFEEventType>;
        const bucket = set;
        bucket.add(generic);
        return () => bucket.delete(generic);
    }

    destroy(): void {
        this.destroyed = true;
        window.removeEventListener('message', this.onMessage);
        this.handlers.clear();
    }

    // --- private ---

    private isOriginAllowed(origin: string): boolean {
        if (this.allowedOrigins.length === 0) return true;
        return this.allowedOrigins.includes(origin);
    }

    private handleMessage(event: MessageEvent): void {
        if (this.destroyed) return;
        if (!this.isOriginAllowed(event.origin)) return;

        const data: unknown = event.data;
        if (!isEnvelope(data)) return;
        if (data.source !== this.mfeId) return;
        if (!isMFEEventType(data.type)) return;

        const set = this.handlers.get(data.type);
        if (!set || set.size === 0) return;

        const payload = (data.payload ?? {}) as EventPayload<MFEEventType>;
        for (const handler of set) {
            try {
                handler(payload, event);
            } catch (err) {
                console.error(`[ShellBridge:${this.mfeId}] handler for "${data.type}" threw:`, err);
            }
        }
    }
}

// --- module-private guards -------------------------------------------------

interface IncomingEnvelope {
    type: string;
    source?: unknown;
    payload?: unknown;
}

function isEnvelope(value: unknown): value is IncomingEnvelope {
    if (typeof value !== 'object' || value === null) return false;
    const v = value as Record<string, unknown>;
    return typeof v.type === 'string';
}

const MFE_EVENT_TYPES = new Set<MFEEventType>([
    'ready',
    'gameStart',
    'match',
    'mismatch',
    'win',
    'timeout',
    'bestTimeUpdated',
    'paused',
    'resumed',
    'muteChanged',
    'volumeChanged',
]);

function isMFEEventType(t: string): t is MFEEventType {
    return MFE_EVENT_TYPES.has(t as MFEEventType);
}
