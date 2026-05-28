/**
 * App — wires the catalog, the iframe stage and the control panel.
 *
 * Lifecycle of an MFE inside the shell:
 *   1. User clicks a game in the catalog.
 *   2. App tears down the previous bridge (if any) and removes the iframe.
 *   3. A new iframe is mounted; ShellBridge is created and wired up.
 *   4. The iframe boots, MFEBridge inside it sends `ready`.
 *   5. User commands flow through the bridge.
 */

import './styles.css';
import { games, originFromUrl, shellConfig, type GameDescriptor } from './registry';
import { ShellBridge } from './mfe/shell-bridge';

interface ActiveSession {
    game: GameDescriptor;
    iframe: HTMLIFrameElement;
    bridge: ShellBridge;
    state: { paused: boolean; muted: boolean; volume: number; ready: boolean };
}

const root = document.getElementById('app') as HTMLDivElement;
root.innerHTML = `
    <header class="app-header">
        <h1>Game Hub</h1>
        <span class="meta" id="status">no game loaded</span>
    </header>
    <aside class="catalog">
        <h2>Games</h2>
        <div id="catalog"></div>
    </aside>
    <main class="stage" id="stage">
        <div class="empty-stage">Pick a game from the catalog.</div>
    </main>
    <aside class="panel">
        <section class="controls">
            <h2>Controls</h2>
            <button data-cmd="pause"   disabled>Pause</button>
            <button data-cmd="resume"  disabled>Resume</button>
            <button data-cmd="restart" disabled>Restart</button>
            <button data-cmd="mute"    disabled>Mute</button>
            <label aria-disabled="true">
                <span>Vol</span>
                <input id="volume" type="range" min="0" max="100" value="100" disabled />
            </label>
        </section>
        <section class="event-log">
            <h2>Event log</h2>
            <ul id="log"></ul>
        </section>
    </aside>
`;

const catalogEl = root.querySelector<HTMLDivElement>('#catalog')!;
const stageEl = root.querySelector<HTMLElement>('#stage')!;
const statusEl = root.querySelector<HTMLSpanElement>('#status')!;
const logEl = root.querySelector<HTMLUListElement>('#log')!;
const controlButtons = root.querySelectorAll<HTMLButtonElement>('.controls button[data-cmd]');
const volumeInput = root.querySelector<HTMLInputElement>('#volume')!;
const volumeLabel = volumeInput.parentElement as HTMLLabelElement;

let active: ActiveSession | null = null;

// --- Catalog -------------------------------------------------------------

function renderCatalog(): void {
    catalogEl.innerHTML = '';
    for (const game of games) {
        const btn = document.createElement('button');
        btn.className = 'game-card';
        btn.disabled = !game.enabled;
        btn.dataset.gameId = game.id;
        btn.innerHTML = `
            <div class="title">${escapeHtml(game.name)}</div>
            <div class="desc">${escapeHtml(game.description)}</div>
        `;
        btn.addEventListener('click', () => loadGame(game));
        catalogEl.appendChild(btn);
    }
}

function markActiveCard(id: string | null): void {
    const cards = catalogEl.querySelectorAll<HTMLButtonElement>('.game-card');
    cards.forEach((card) => {
        const isActive = card.dataset.gameId === id;
        if (isActive) card.setAttribute('aria-current', 'true');
        else card.removeAttribute('aria-current');
    });
}

// --- Game lifecycle ------------------------------------------------------

function loadGame(game: GameDescriptor): void {
    if (active?.game.id === game.id) return;
    unloadActive();

    const iframe = document.createElement('iframe');
    iframe.src = game.url;
    iframe.title = game.name;
    iframe.allow = 'autoplay';

    const wrap = document.createElement('div');
    wrap.className = 'iframe-wrap';
    wrap.appendChild(iframe);
    stageEl.replaceChildren(wrap);

    const bridge = new ShellBridge({
        mfeId: game.id,
        iframe,
        targetOrigin: originFromUrl(game.url),
        allowedOrigins: shellConfig.allowedMfeOrigins,
        shellId: shellConfig.shellId,
    });

    active = {
        game,
        iframe,
        bridge,
        state: { paused: false, muted: false, volume: 1, ready: false },
    };
    markActiveCard(game.id);
    statusEl.textContent = `loading ${game.name}…`;
    clearLog();
    wireBridge(active);
}

function unloadActive(): void {
    if (!active) return;
    active.bridge.destroy();
    active = null;
    stageEl.replaceChildren(emptyStage());
    setControlsEnabled(false);
    markActiveCard(null);
    statusEl.textContent = 'no game loaded';
}

function emptyStage(): HTMLDivElement {
    const div = document.createElement('div');
    div.className = 'empty-stage';
    div.textContent = 'Pick a game from the catalog.';
    return div;
}

// --- Bridge wiring -------------------------------------------------------

function wireBridge(session: ActiveSession): void {
    const { bridge } = session;

    bridge.on('ready', (payload) => {
        session.state.ready = true;
        setControlsEnabled(true);
        statusEl.textContent = `${session.game.name} · ready (proto v${payload.version})`;
        log('ready', payload);
    });
    bridge.on('gameStart', (p) => log('gameStart', p));
    bridge.on('match', (p) => log('match', p));
    bridge.on('mismatch', (p) => log('mismatch', p));
    bridge.on('win', (p) => log('win', p, 'event-win'));
    bridge.on('timeout', () => log('timeout', {}, 'event-timeout'));
    bridge.on('bestTimeUpdated', (p) => log('bestTimeUpdated', p));
    bridge.on('paused', () => {
        session.state.paused = true;
        log('paused', {});
    });
    bridge.on('resumed', () => {
        session.state.paused = false;
        log('resumed', {});
    });
    bridge.on('muteChanged', (p) => {
        session.state.muted = p.muted;
        log('muteChanged', p);
    });
    bridge.on('volumeChanged', (p) => {
        session.state.volume = p.volume;
        log('volumeChanged', p);
    });
}

// --- Controls ------------------------------------------------------------

controlButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
        if (!active) return;
        const cmd = btn.dataset.cmd;
        switch (cmd) {
            case 'pause':
                active.bridge.send('pause', {});
                break;
            case 'resume':
                active.bridge.send('resume', {});
                break;
            case 'restart':
                active.bridge.send('restart', {});
                break;
            case 'mute':
                active.bridge.send('mute', { muted: !active.state.muted });
                break;
        }
    });
});

volumeInput.addEventListener('input', () => {
    if (!active) return;
    const volume = Number(volumeInput.value) / 100;
    active.bridge.send('setVolume', { volume });
});

function setControlsEnabled(enabled: boolean): void {
    controlButtons.forEach((btn) => {
        btn.disabled = !enabled;
    });
    volumeInput.disabled = !enabled;
    volumeLabel.setAttribute('aria-disabled', String(!enabled));
}

// --- Log -----------------------------------------------------------------

function log(type: string, payload: unknown, extraClass = ''): void {
    const li = document.createElement('li');
    if (extraClass) li.classList.add(extraClass);
    const time = new Date().toLocaleTimeString();
    li.innerHTML = `
        <span class="time">${time}</span>
        <span class="type">${escapeHtml(String(type))}</span>
        <span class="payload">${escapeHtml(JSON.stringify(payload))}</span>
    `;
    logEl.prepend(li);
    // Keep the log bounded.
    while (logEl.children.length > 200) logEl.lastElementChild?.remove();
}

function clearLog(): void {
    logEl.replaceChildren();
}

// --- Utils ---------------------------------------------------------------

function escapeHtml(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// --- Boot ----------------------------------------------------------------

renderCatalog();
