# Game Hub

Shell application that hosts Phaser games as MFE iframes and talks to them
via `postMessage`. Acts as a tiny "arcade catalog" — you pick a game, the
shell mounts it in an iframe, and a control panel drives it through a
typed protocol.

The MFE side lives in each game's repo (e.g.
[memory-cards](https://github.com/smnvs/memory-cards)). Both sides agree
on the envelope shape; either can be reimplemented in any stack as long
as it speaks the protocol.

## Stack

- TypeScript 5
- Vite 8 (Rolldown)
- Plain DOM, no UI framework (the shell is intentionally tiny)
- ESLint v9 (flat config) + Prettier
- Husky + lint-staged (pre-commit hook)

## Requirements

- Node >= 22 (see `.nvmrc`)

## Scripts

```bash
npm install
npm run dev          # start dev server on http://localhost:3000
npm run build        # type-check + production build (dist/)
npm run preview      # serve the production build locally
npm run typecheck    # tsc, no emit
npm run lint         # ESLint
npm run lint:fix
npm run format       # Prettier
npm run format:check
```

## Tooling & config files

| File                       | Purpose                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| `package.json`             | manifest, scripts, dependencies                                                             |
| `package-lock.json`        | exact versions of installed deps (commit it)                                                |
| `tsconfig.json`            | TypeScript compiler options (target, strict, paths)                                         |
| `vite.config.ts`           | Vite dev/build config (port, server settings)                                               |
| `eslint.config.js`         | ESLint v9 flat config (type-aware rules for `src/`)                                         |
| `.prettierrc.json`         | Prettier formatting rules (quotes, indent, line width)                                      |
| `.prettierignore`          | files Prettier skips (`dist`, `node_modules`)                                               |
| `.editorconfig`            | per-editor defaults (charset, EOL, indent) — picked up by VS Code, JetBrains, Sublime, etc. |
| `.nvmrc`                   | Node version pin — `nvm use` reads it                                                       |
| `.gitignore`               | files git doesn't track (`node_modules`, `dist`, env, IDE caches)                           |
| `.env.example`             | template for `.env` (real `.env` is gitignored)                                             |
| `.husky/pre-commit`        | git hook that runs `lint-staged` before each commit                                         |
| `.lintstagedrc.json`       | tells `lint-staged` to run `eslint --fix` + Prettier on staged files only                   |
| `.github/workflows/ci.yml` | GitHub Actions: lint → format check → typecheck → build on every push/PR                    |
| `LICENSE`                  | MIT                                                                                         |

### How they interact at commit time

```
git commit
  └─> .husky/pre-commit
        └─> npx lint-staged          # reads .lintstagedrc.json
              ├─> eslint --fix       # uses eslint.config.js
              └─> prettier --write   # uses .prettierrc.json + .prettierignore
```

If any step fails, the commit is blocked.

### How they interact in CI

```
push / PR
  └─> .github/workflows/ci.yml
        ├─> npm ci                   # uses package-lock.json
        ├─> npm run lint             # eslint.config.js
        ├─> npm run format:check     # .prettierrc.json
        ├─> npm run typecheck        # tsconfig.json
        └─> npm run build            # tsconfig.json + vite.config.ts
```

## How to run locally with a game

The hub expects MFEs to be running on their own ports. Start them in
separate terminals.

```bash
# terminal 1 — the shell
cd game-hub
npm install
npm run dev          # http://localhost:3000

# terminal 2 — a game
cd ../memory-cards
npm install
npm run dev          # http://localhost:8001
```

Open the hub, click **Memory Cards** in the catalog. The shell mounts the
game in an iframe and the bridges start exchanging messages. Watch the
**Event log** panel on the right to see what flows in.

## Architecture

```
[ Shell (3000) ]                   [ MFE: Memory Cards (8001) ]
   ShellBridge  -- postMessage -->  MFEBridge
              <-- postMessage ---
```

### Project layout

```
game-hub/
├── src/
│   ├── main.ts              # entry point: registers Phaser game runtime
│   ├── app.ts               # UI: catalog, iframe stage, controls, log
│   ├── registry.ts          # catalog of available games
│   ├── styles.css
│   └── mfe/
│       ├── protocol.ts      # typed wire protocol shared with MFEs
│       └── shell-bridge.ts  # one bridge per active iframe
├── index.html
├── tsconfig.json
├── vite.config.ts
└── eslint.config.js
```

### Wire protocol

```ts
interface MFEEnvelope<T extends string, P> {
    source: string; // sender id ("shell", "memory-cards", ...)
    target?: string; // optional recipient id (used by the shell)
    version: number;
    type: T;
    payload: P;
}
```

Commands the shell sends to MFEs:

| type        | payload              |
| ----------- | -------------------- |
| `pause`     | —                    |
| `resume`    | —                    |
| `restart`   | —                    |
| `mute`      | `{ muted: boolean }` |
| `setVolume` | `{ volume: 0..1 }`   |

Events MFEs send back: `ready`, `gameStart`, `match`, `mismatch`, `win`,
`timeout`, `bestTimeUpdated`, `paused`, `resumed`, `muteChanged`,
`volumeChanged`. Full schema in
[`src/mfe/protocol.ts`](src/mfe/protocol.ts).

## Adding a new game

1. Build a Phaser MFE that hosts an `MFEBridge` (see `memory-cards`).
2. Run it on its own port.
3. Append a `GameDescriptor` to `src/registry.ts` and set `enabled: true`.

The shell never imports MFE code — it only knows the URL and the protocol.

## Origin policy

`shellConfig.allowedMfeOrigins` in `src/registry.ts` controls which
origins the shell trusts. Empty (default) accepts any origin and logs a
warning — fine for dev, never for production. In prod, list the exact
MFE origins.
