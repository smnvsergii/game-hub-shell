/**
 * Wire protocol shared by the shell and every MFE game.
 *
 * The shell sends commands to MFEs and receives events back. All messages
 * use the same envelope, so adding a new game means: register it and
 * subscribe to the event types you care about.
 *
 * Versioning: bump `PROTOCOL_VERSION` on breaking changes. The bridge
 * already carries `version` in every envelope, so the receiver can decide
 * how to react to a mismatch.
 */

export const PROTOCOL_VERSION = 1;

export interface MFEEnvelope<TType extends string = string, TPayload = unknown> {
    /** Sender id (mfeId for an MFE, "shell" for the shell). */
    source: string;
    /** Optional recipient id. Used by the shell to address one MFE. */
    target?: string;
    version: number;
    type: TType;
    payload: TPayload;
}

// --- Commands: shell -> MFE ----------------------------------------------

export type ShellCommand =
    | MFEEnvelope<'pause', Record<string, never>>
    | MFEEnvelope<'resume', Record<string, never>>
    | MFEEnvelope<'restart', Record<string, never>>
    | MFEEnvelope<'mute', { muted: boolean }>
    | MFEEnvelope<'setVolume', { volume: number }>;

export type ShellCommandType = ShellCommand['type'];

// --- Events: MFE -> shell ------------------------------------------------

export type MFEEvent =
    | MFEEnvelope<
          'ready',
          { mfeId: string; version: number; bestTime: number | null; timeout: number }
      >
    | MFEEnvelope<'gameStart', { timeout: number }>
    | MFEEnvelope<'match', { value: number; matched: number; total: number }>
    | MFEEnvelope<'mismatch', { values: [number, number] }>
    | MFEEnvelope<'win', { time: number }>
    | MFEEnvelope<'timeout', Record<string, never>>
    | MFEEnvelope<'bestTimeUpdated', { bestTime: number }>
    | MFEEnvelope<'paused', Record<string, never>>
    | MFEEnvelope<'resumed', Record<string, never>>
    | MFEEnvelope<'muteChanged', { muted: boolean }>
    | MFEEnvelope<'volumeChanged', { volume: number }>;

export type MFEEventType = MFEEvent['type'];

/** Narrow event payload by type. */
export type EventPayload<T extends MFEEventType> = Extract<MFEEvent, { type: T }>['payload'];
