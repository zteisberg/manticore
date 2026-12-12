# AGENTS.md — Manticore (formerly 3Dtrice)

Guide for AI coding agents working in this repository.

## Overview

**Manticore** (repo directory `3dtrice`) is a Windows Electron + Three.js + static-browser 3D tabletop client for Cockatrice (protocol v14, aligned with Cockatrice 3.1.2).

It currently supports four table modes:
1. **Standalone server client** (two-way Cockatrice v14 TCP/WebSocket client: auth, rooms, game lobby, chat, create/join/spectate, deck submission, ready-up, live state sync; in-game card actions are Phase 2).
2. **Watch Cockatrice companion** (spawns stock `cockatrice.exe` with Qt debug logging on `stderr` and mirrors board state read-only).
3. **Practice** (loads a local `.cod` deck against example seats).
4. **Demo match** (2–8 seat animated showcase).

## Repository Layout

- `app/` — Electron main process (CommonJS, zero runtime npm dependencies; Node built-ins only):
  - `main.cjs` — BrowserWindow creation (strict sandbox, `contextIsolation: true`, `nodeIntegration: false`), profile path setup (`D:/3dtrice/profile`), `--check-renderer` smoke check.
  - `preload.cjs` — Exposes `window.trice` and `window.trice.server` via `contextBridge`.
  - `bridge.cjs` — IPC handlers bridging renderer, companion Cockatrice process, `StandaloneClient`, `ServerStore`, `Feed`, and card image cache worker.
  - `proto.cjs` — Zero-dependency Protobuf binary wire encoder/decoder + Cockatrice v14 schemas (session, room, game commands/events, responses).
  - `auth.cjs` — Cockatrice 3.1.2 crypto (`computeLegacyHash`, scrypt verifier derivation/parsing, HMAC-SHA256 challenge-response, `computeClientId`, `DEFAULT_FEATURES`, `PUBLIC_SERVERS`).
  - `client.cjs` — `StandaloneClient` (TCP + WebSocket transport, v14 handshake, auth/register/activate state machine, keepalive pings, rooms/games/chat, game command sender).
  - `store.cjs` — `ServerStore` persisting `baseClientId` and saved server profiles in `<profile>/servers.json` using Electron `safeStorage` for encrypted credentials.
  - `feed.cjs` — `Match` state engine and `Feed` multiplexer. Consumes both binary standalone packets via `Feed.packet()` and TextFormat stderr lines via `Feed.line()`.
  - `cache.cjs` — Worker thread resolving card/token faces from Cockatrice's XML databases (`cards.xml`, `tokens.xml`, `customsets/*.xml`), local `pics/`, Qt network cache, and politely rate-limited on-demand Scryfall downloads cached under `<profile>/art-cache` (keeping renderer CSP strict). Also serves token search for the Create Token picker.
- `src/` — Renderer source (ESM, bundled to `dist/scene.js` via esbuild):
  - `index.html`, `style.css` — Dark obsidian/gold UI (Cinzel + DM Sans), HUD, Connect/Auth modal, Server Lobby modal, Create Game / Join Password modals, Zone Browser, Card Inspector.
  - `ui.js` — Main HUD & tabletop controller; wires `tabletop()`, `createLobby()`, and `createMenus()`.
  - `lobby.js` — Standalone auth menus and server lobby controller.
  - `menus.js` — Right-click top-layer context menus (deck, hand, battlefield, grave, exile, library), Library Viewer (`Command_DumpZone`), Token picker, and prompt modals.
  - `table.js`, `layout.js`, `paint.js`, `pods.js`, `setting.js`, `showcase.js` — Three.js 3D board, card meshes, seat layouts, animations, demo beats.
  - `web/` — Browser-only runtime (`proto.js`, `auth.js`, `feed.js`, `client.js`, `art.js`, `bridge.js`, `bootstrap.js`, `entry.js`) implementing `window.trice` (`isWeb: true`) over WebSockets + Web Crypto/scrypt + Scryfall for static web deployment (`dist-web/`).
- `scripts/` — `build.mjs` (Electron bundle + `--package`), `build-web.mjs` (browser bundle to `dist-web/`), `serve-web.mjs` (local web dev server), `start.mjs` (Electron dev launcher), `windows.mjs` (icon/exe patching), `check.cjs` (QA screenshot runner).
- `test/` — Node built-in test runner (`node:test`): `board.test.js`, `feed.test.cjs`, `client.test.cjs`, `web.test.js`.
- `assets/` — Runtime `.webp` atlases and `icon.svg`.
- Ignored junctions/outputs (`.gitignore`): `node_modules/` (junction → `D:\3dtrice\dev\node_modules`), `art/` (junction → `D:\3dtrice\art`), `dist/`, `dist-web/`, `builds/`.

## Commands

Use PowerShell on Windows (Node.js 24):

| Command | Purpose |
| --- | --- |
| `npm test` | Run all `node:test` suites (`test/*.test.*`) |
| `npm run build` | Bundle Electron renderer and copy static assets to `dist/` |
| `npm run build:web` | Build static browser bundle to `dist-web/` |
| `npm run dev:web` | Build and serve the browser app at `http://127.0.0.1:3000` |
| `npm start` | Build and launch Electron dev window |
| `npm run package` | Build and package Windows folder to `D:\3dtrice\builds\3Dtrice-<version>` |
| `npx prettier --write <files>` | Format using `.prettierrc.json` (`singleQuote`, no semicolons, 110 width) |

### Important Environment & Electron Gotchas
- **`ELECTRON_RUN_AS_NODE`**: Some agent shells set `ELECTRON_RUN_AS_NODE=1`. Always clear it before launching `electron` directly (or use `scripts/start.mjs`), otherwise `require('electron')` resolves to the binary path string and `app` is `undefined`:
  ```powershell
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  npx electron . --check-renderer
  ```
- **Packaging versions**: `scripts/build.mjs --package` writes to `D:\3dtrice\builds\3Dtrice-<version>`. Bump `version` in `package.json` when creating a new review build so older builds are preserved.
- **No `window.prompt()` / `window.alert()`**: Electron does not support `window.prompt()`. Use `<dialog>` modals as in `src/index.html`.
- **Text selection in inputs**: `src/style.css` sets `* { user-select: none; }` for tabletop dragging; keep `input, textarea { user-select: text; }` intact.

## Protocol & Architecture Invariants

- **Cockatrice v14 TCP quirks** (`app/client.cjs`):
  - Immediately upon TCP connect, send a 4-byte zero-length header (`00 00 00 00`) and start real `cmd_id` at `1`.
  - On first TCP data, if the stream starts with `<?xm`, discard the 60-byte legacy XML banner before reading 4-byte big-endian length-prefixed protobuf frames.
  - WebSocket transport (`ws://` or `wss://` to `/servatrice` on ports `80`, `443`, `4748`, `8080`) sends raw protobuf binary frames without length prefixes and without the TCP handshake quirk.
- **Auth crypto** (`app/auth.cjs`):
  - Scrypt verifier key length (`SCRYPT_VERIFIER_LENGTH`) is **64 bytes** (not 32), matching `libcockatrice_utility/passwordhasher.h`.
  - Always validate server-supplied scrypt `(n, r, p)` via `costParamsAreSane()` before calling `crypto.scryptSync`.
  - Never persist plaintext passwords to disk; only store secrets when `safeStorage.isEncryptionAvailable()` is true.
- **Shared game state engine** (`app/feed.cjs`):
  - `proto.cjs` decodes `GameEvent` extensions using the exact key names `Match.apply()` expects (e.g. `[Event_MoveCard.ext]`, `AttrTapped`, `USER_DISCONNECTED`). Keep `proto.cjs` and `feed.cjs` aligned when adding new game events.
- **Security**:
  - Keep renderer CSP strict (`default-src 'none'`, no remote network calls from renderer). All server networking stays in the Electron main process behind IPC.

## Cross-Run Continuity (`HANDOFF.md`)

**`HANDOFF.md` is the shared living log across agent runs.** Every agent working in this repo MUST:
1. **Read `HANDOFF.md` first** before planning or making changes, to understand the latest state, active roadmap, and open gaps.
2. **Update `HANDOFF.md` before finishing** any run that changes code, architecture, builds, or plans:
   - Append a concise entry to the **Run Log** (date, high-level summary of changes/decisions, verification status, build/commit reference).
   - Keep **Current State**, **Active Plan / Roadmap**, and **Known Gaps** up to date so the next agent starts with an accurate picture.

Keep entries high-level and scannable (general idea of changes, decisions, and next plans — not a line-by-line diff).

## Before Finishing a Task

1. Run `npm test` — all tests must pass.
2. Run `npm run build` and `npm run build:web` — verify clean Electron and browser bundles.
3. Run `electron . --check-renderer` (with `ELECTRON_RUN_AS_NODE` unset) — verify exit code `0` and `Table ready`.
4. Format modified files with Prettier (`npx prettier --write ...`).
5. Update `HANDOFF.md` with what changed, what was verified, and what is planned next.
6. Commit and push verified changes to `master` (which triggers automatic GitHub Pages deployment), unless the user says otherwise.
