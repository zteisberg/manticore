# AGENTS.md — Manticore (formerly 3Dtrice)

Guide for AI coding agents working in this repository.

## Start each task in its own worktree

Read `HANDOFF.md` first. Before editing, run `git worktree list`, `git status -sb` and `git fetch origin master`. The integration branch is **`master`**. Keep the primary checkout available for the user.

- **One writer per worktree and branch**, including parallel agents on the same task. Read-only reviews can share a checkout. Never switch, stash, reset, clean or stage files in another writer's checkout.
- Reuse a dedicated worktree assigned by T3 or another runner. Keep its unique task branch. For a fresh detached worktree, create a branch with `git switch -c agent/<unique-task>`. Start independent work at the latest `origin/master` (`git merge --ff-only origin/master` if behind). If the branch includes unrelated commits, start a fresh worktree. Keep the requested base for dependent work.
- If you start in the primary or a shared checkout, create a sibling worktree. Use the following PowerShell commands from the repository root, replacing `<unique-task>` with a short, unique slug. Stop on any error. Use the new path for **all** subsequent edits, commands and builds, including in fresh shells.

```powershell
$task = '<unique-task>'
$primary = Split-Path -Parent (git rev-parse --path-format=absolute --git-common-dir)
$tree = "$primary-worktrees/$task"
git worktree add --no-track -b "agent/$task" $tree origin/master
Set-Location -LiteralPath $tree
git status -sb
```

Read the worktree's `HANDOFF.md` if the base changed. Run `npm ci --prefer-offline` in a fresh worktree. Keep `node_modules` private and leave the primary checkout's junctions alone. Linked development checkouts use their own ignored `.electron/` profile. Choose a free `$env:PORT` for concurrent web servers and set `$env:TRICE_BUILDS` to a worktree-local `builds` directory for test packages.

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

| Command                        | Purpose                                                                   |
| ------------------------------ | ------------------------------------------------------------------------- |
| `npm test`                     | Run all `node:test` suites (`test/*.test.*`)                              |
| `npm run build`                | Bundle Electron renderer and copy static assets to `dist/`                |
| `npm run build:web`            | Build static browser bundle to `dist-web/`                                |
| `npm run dev:web`              | Build and serve the browser app at `http://127.0.0.1:3000`                |
| `npm start`                    | Build and launch Electron dev window                                      |
| `npm run package`              | Build and package Windows folder to `D:\3dtrice\builds\3Dtrice-<version>` |
| `npx prettier --write <files>` | Format using `.prettierrc.json` (`singleQuote`, no semicolons, 110 width) |

### Important Environment & Electron Gotchas

- **`ELECTRON_RUN_AS_NODE`**: Some agent shells set `ELECTRON_RUN_AS_NODE=1`. Always clear it before launching `electron` directly (or use `scripts/start.mjs`), otherwise `require('electron')` resolves to the binary path string and `app` is `undefined`:
  ```powershell
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  npx electron . --check-renderer
  ```
- **Packaging versions** — Use a unique worktree-local `TRICE_BUILDS` directory for review packages. Reserve version increments for the publication step below.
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

## Patch notes and versions

Every push to `master` must include one new release, including maintenance and documentation changes. The lead prepares it once on the merged result, after integrating all task commits. Leave version numbers and release history alone on individual task branches.

- Run `npm run release -- "First note." "Optional second note."` to increment the patch version automatically. Add `--minor` after `--` for a feature or `--major` for a breaking change. The command dates the entry and updates `releases.json`, `package.json` and `package-lock.json` together.
- Write short, concrete sentences for players. The first note is the main menu preview, so lead with the most useful change and aim for 100 characters or fewer. Cover the rest of the push in additional notes. Describe maintenance honestly. Keep internal paths, branch names, test counts and private details out of the public notes.
- Check the preview and **All patch notes** when changing this UI. Pages checks for a new release relative to the merge's first parent. A local rebuild or a redeploy of the same commit needs no new version.

## Before finishing a task

Unless the user says otherwise, **merge and push completed work to `origin/master`**. This triggers GitHub Pages. For a coordinated task, the lead integrates the other agents' commits and publishes once. If the user wants local review first, run the checks and update the handoff on the task branch, then keep its worktree for review.

1. Format modified files with `npx prettier --write <files>`. Review the diff, stage only task files, commit on the task branch and check that the worktree is clean.
2. Prepare the merge **inside your own worktree**. Confirm `$branch` names your task branch and the log contains only the intended commits before detaching. Stop on errors and resolve conflicts before continuing.

   ```powershell
   $branch = git branch --show-current
   git fetch origin master
   git log --oneline origin/master..HEAD
   git switch --detach origin/master
   git merge --no-ff --no-commit $branch
   ```

3. Refresh dependencies with `npm ci` if the task changed the lockfile. Prepare [patch notes and the version](#patch-notes-and-versions) on the merged result, replacing the example text. Run the checks below with `ELECTRON_RUN_AS_NODE` unset. Require all checks and builds to pass, exit code `0` and `Table ready`.

   ```powershell
   npm run release -- "Describe what changed for players."
   npm run release:check
   git add -- releases.json package.json package-lock.json
   npm test
   npm run build
   npm run build:web
   Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
   npx electron . --check-renderer
   ```

4. Add your `HANDOFF.md` entry to the merged version, preserving concurrent entries and plans. Format it, stage it and review `git diff --cached`. Commit and push the verified merge.

   ```powershell
   git commit -m "Merge $branch into master"
   $merged = git rev-parse HEAD
   git push origin HEAD:refs/heads/master
   ```

5. If another push wins, keep `$merged` for reference, switch back to `$branch` and repeat from step 2 against the new tip. Rerun the release command with the same notes so the version follows the new tip. Reapply any resolutions and your log entry, then reverify. Never force-push. On an unresolved conflict or other blocker, preserve your worktree and report the branch and issue.
6. After success, return to the task branch and fast-forward it to `$merged`. Only if the primary checkout is clean, idle and on `master`, fast-forward it with `git -C <primary> merge --ff-only origin/master`. Leave other checkouts alone. Let the runner manage its worktrees. For a worktree you created manually, confirm the commits reached `origin/master`, then remove only your clean worktree and merged branch with `git worktree remove` and `git branch -d` from outside it.
