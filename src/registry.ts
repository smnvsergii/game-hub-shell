/**
 * Registry of available MFE games.
 *
 * Toggle `enabled` to include or exclude a game without touching the rest
 * of the app — the polyrepo / pluggable MFE idea: the shell knows about
 * games abstractly and never imports their code directly.
 */

export interface GameDescriptor {
    /** Must match the MFE's mfeId in postMessage envelopes. */
    id: string;
    name: string;
    description: string;
    /** URL to the MFE's index.html (dev or prod). */
    url: string;
    enabled: boolean;
}

export const games: GameDescriptor[] = [
    {
        id: 'memory-cards',
        name: 'Memory Cards',
        description: 'Flip cards, find pairs, beat your best time.',
        url: 'http://localhost:8001/',
        enabled: true,
    },
    {
        id: 'mfe-2',
        name: 'Coming soon',
        description: 'Reserved slot for the next game.',
        url: 'http://localhost:8002/',
        enabled: false,
    },
    {
        id: 'mfe-3',
        name: 'Coming soon',
        description: 'Reserved slot for the next game.',
        url: 'http://localhost:8003/',
        enabled: false,
    },
];

export const shellConfig = {
    shellId: 'shell',
    /**
     * Origins from which the shell accepts events. Empty = any (dev only).
     * Add the production MFE origins here before deploying.
     */
    allowedMfeOrigins: [] as string[],
};

/** Derive the iframe target origin from a registry url. */
export function originFromUrl(url: string): string {
    return new URL(url).origin;
}
