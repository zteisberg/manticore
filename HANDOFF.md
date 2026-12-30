# 3Dtrice — Living Handoff & Run Log

> **For agents:** Read this file at the start of a run and update it before finishing whenever code, plans, or builds change. Keep it high-level and scannable: track what changed, why, verification status, and what is planned next.

**Last Updated:** 2026-12-30
**Last Git Tag:** `v0.2` (`eeb6068`; `v0.1` at `f0e3d9c` is the read-only companion baseline)
**Integration branch:** `master` (see [package.json](package.json) for the current version). Use a separate [worktree and branch per task](AGENTS.md#start-each-task-in-its-own-worktree).
**Latest Packaged Build:** `builds/Manticore-0.5.1/Manticore.exe` in the `t3/manticore-logo-concepts` worktree. The shared 0.5.0 build is unchanged.

---

## Run Log (Newest First)

### 2026-12-30 — Cockatrice Transform actions

- Matched Cockatrice 3.1.2's Transform labels, previews and zone handling in `91df0be`. Kept Transform visible in scrollable menus and let desktop card lookups run during the first image scan.
- Verified v0.6.1 on `12cea02` with 276 passing tests, both builds, release checks and Electron `Table ready` (exit 0). Tested Delver of Secrets and Esika in Electron Practice, including cold startup, previews, keyboard activation, reverse transforms and patch notes. Mock TCP only. No new Windows package.

### 2026-12-30 — Main menu patch notes and release workflow

- Added a latest update panel and dated history to desktop and web in `61df081`. The first new release is v0.6.0, with highlights from v0.5.1 and v0.5.0. Electron continues using the v0.5.1 session directory to preserve preferences.
- Verified the release command and merged result against `17385b8` with 274 passing tests, both builds and Electron `Table ready` (exit 0). Checked the web menu and history at seven viewport sizes from 320×568 through 1440×900. Small screens allow vertical scrolling to the footer. No new Windows package.

### 2026-12-22 — Manticore gameplay trailer

- Captured the editor, playmat picker, scenery interactions and Ghalta’s first cast on `2efd696`. Local Servatrice games used eight imported decks across two, four and eight seats. The phone and tablet shots use the web client at emulated viewport sizes. Physical iOS testing remains open.
- The 57.6-second trailer, short arrangement of The Hollow Crown and editable footage are local in `D:/music-studio/output/Manticore/Crown/`. Decoded and checked all 1,728 frames and stereo audio in the 1080p and 720p exports. All 271 tests, both builds and Electron `Table ready` passed. No game or package changes.

### 2026-12-22 — Commander glass and landing

- Reworked first casts in seven commits from `4c786ae` through `03869c9`. Beveled glass reflects the playmat and refracts the captured table. Light follows the cracks, the reveal frames the original illustration and the landing follows the projected card. Fixed queued playback and skipping.
- Verified on `2b4bfe0` with 271 passing tests, both builds and Electron `Table ready` (exit 0). Checked first cast and recast in a local match, both Settings previews, skipping, reduced motion and emulated phone layouts. The task worktree has 30 matched frame pairs and two clips in `builds/qa/commander/Gallery.html`. No physical phone, live server or packaged build check.

### 2026-12-22 — Live-parity local game engine for Practice and Demo matches

- Added an in-memory live-parity game engine (`src/local-game.js` with `LocalMatch`, `createPracticeMatch`, `createDemoMatch`, and `allocateTableSlot`) emitting the exact `Match.view()` state shape and implementing the full `window.trice.game` command surface (`moveCard`, `drawCards`, `undoDraw`, `shuffle`, `mulligan`, `rollDie`, `setCardAttr`, `flipCard`, `incCardCounter`, `setCardCounter`, `attachCard`, `createToken`, `createArrow`, `deleteArrow`, `incCounter`, `setCounter`, `setActivePhase`, `nextTurn`, `concede`, `dumpZone`, `changeZoneProperties`, `revealCards`, `revealRandomCards`, `say`).
- Moved Demo showcase/pod battlefield cards (`src/showcase.js`, `src/pods.js`) onto designated `(gx, gy)` grid slots and wired Practice and Demo across `src/ui.js`, `src/menus.js`, `src/opening-hand.js`, `src/annotation.js`, and `src/style.css` to run through the unified live command, grid-slot/right-edge-expansion, context-menu, library-viewer, mana-counter, phase/turn, and match-log pipeline (keeping Demo flavor text separate from explicit annotations and forwarding Demo card artwork into Library Viewer and Revealed Cards).
- Verified `dace6f2` merged onto `dc359f0` on `0.5.1`: 268/268 tests (including 6 new suites in `test/local-game.test.js`), desktop & web builds, Electron `Table ready` (exit 0), and an interactive Electron verification pass capturing Demo and Practice at `1536×900` and `1280×800` with zero footer overflow, zero console errors, aligned grid slots, all 20 battlefield context-menu actions, Library Viewer with artwork, Opening Hand modal, and token creation. No new Windows package.

### 2026-12-22 — Cursor-tracking arrow for card attach interaction

- Added `cursorArrowCurve` and `drawArrowOriginGlow` in `src/arrows.js` and wired live attach-targeting feedback across `src/table.js`, `src/menus.js`, and `src/ui.js`: clicking **Attach to card…** now immediately stretches an animated glowing gold arrow from the source card to the cursor on `#arrowOverlay`, switches to a `crosshair` cursor, keeps a steady gold aura on the source card, and highlights both the arrow and hovered card in mint-teal (`#67e5ca`) when aiming at a valid battlefield target (including opponents’ face-down permanents).
- Hardened attach targeting and cancellation: `Esc`, right-clicking, or left-clicking empty playmat cancels attach cleanly (without resetting the camera, deleting arrows, opening context menus, or triggering scenery props), camera orbit/pan stays available while aiming, and leaving the game, opening the menu, or losing the source card clears attach state automatically.
- Verified `d7f6f33` merged onto `d0168d0` on `0.5.1`: 262/262 tests (including `cursorArrowCurve` coverage in `test/board.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and an interactive simulated live-table Electron verification capturing immediate arrow appearance, aiming over empty space, valid target & face-down permanent lock-on highlights, `Esc`/right-click/empty-click cancellation, and completed attachment. No live public server test or new Windows package.

### 2026-12-22 — F2 concede shortcut and confirmation popup

- Added an `F2` live-match shortcut (`isConcedeShortcut`, `concedeDialogCopy` in `src/shortcuts.js`, wired in `src/ui.js`) and a shared `#concedeDialog` confirmation popup (`src/index.html`, `src/style.css`, `src/ui.js`) used by both `F2` and **More commands → Concede game / Unconcede** (`#actConcede`), focusing **Cancel** by default, guarding against stale game/concede state transitions and async dialog-close races, and documenting `F2` in the Shortcuts dialog and button tooltip.
- Verified `d150113` merged onto `e722fe8` on `0.5.1`: 261/261 tests (`test/shortcuts.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and a simulated-Servatrice Electron check confirming Demo `F2` no-op, `F2` and menu warning popup + Cancel + Confirm (`Command_Concede`), and post-concede `F2` unconcede confirmation (`Command_Unconcede`) with visual captures of both dialogs. No live public server test or new Windows package.

### 2026-12-22 — Add creator credit label to the main screen

- Added a **Created by Zach Teisberg** credit (`#menuCredit` inside `.menu-meta` in `src/index.html` and `src/style.css`) alongside the version indicator (`#menuVersion`) in the main menu footer (`.menu-foot`), keeping it right-aligned on desktop/compact viewports with a subtle gold separator dot and centered below the footer links on mobile/portrait screens.
- Verified `8895f01` merged onto `366c520` on `0.5.1`: 259/259 tests, desktop and web builds, Electron `Table ready` (exit 0), and Electron screenshots across `1536×900` (default and in-game dismissible), `960×620`, `840×555`, and `390×844` portrait. No new Windows package.

### 2026-12-22 — Scenery depth, tabletop feedback and audio

- Added reduced-motion-aware combat and commander impacts, depth-faded mist and smoke, height fog, baked ground lighting, stack contact shadows, beveled scenery and spatial foley. Enhanced scenery adds desktop GTAO, mirrored water and a corner vignette. Playmat ambience is a separate opt-in. The eleven commits run from `872eb97` through `380af2f`.
- Verified with `2c1642c` on 0.5.1. All 259 tests, both builds and Electron `Table ready` passed. Checked the browser build at four and eight seats and two emulated touch sizes with two seats. A top-card crop matched the original pixel for pixel. The task worktree has 145 matched comparisons, clips and audio in `builds/qa/Compare2.html`. No new Windows package.

### 2026-12-22 — Table lighting, materials and card motion

- Added per-mat HDR reflection probes and AgX (`0fa259f`), baked normals and packed roughness/AO (`f825d65`), selective bloom (`822a967`), hover and drag sheen (`8c48310`), eased deals, drag tilt and spring taps (`2367d66`), then landing sparks (`4fe97b6`).
- Verified on `4577d5c` with all 246 tests, both builds and Electron `Table ready`. Checked all six illustrated mats and Slate on an RTX 3080, plus the browser build at 2, 4 and 8 seats with emulated touch and reduced motion. The task worktree’s `builds/qa/Compare.html` has 58 matched PNG comparisons and a half-speed clip. No new package.

### 2026-12-21 — Ghostlight’s outer courtyard

- Replaced the matching near towers and central stairs with a spiral belfry, a crooked approach through an iron gate, a flooded grave garden and a winged fountain. Tap the bell to set it swinging and send bats flying. Moved it clear of the two-player panel and adjusted the Pilgrim’s route and wide camera.
- Verified `824870a` on `69da8dd` with all 238 tests, desktop and web builds and Electron `Table ready`. Checked two, four and eight seats and clicked the bell in Demo. Flyover saved to `builds/qa/Ghostlight-Outer-Court.mp4`. Physical phone testing remains open. No new 0.5.1 package.

### 2026-12-21 — Ghostlight’s haunted castle

- Rebuilt Ghostlight around a flat courtyard with eight towers, a chapel, overgrown cloisters and stained glass reflected in the water. Tap the Queen, Warden or Pilgrim to scatter it into a distinct pattern of lights before it reforms.
- Verified `affa4cd` against `4d901a2` on `0.5.1`. All 237 tests, both builds and the Electron smoke check passed. Checked two, four and eight seats, clicked a moving ghost in Demo and captured all three reactions in `builds/qa/Ghostlight.mp4`. Physical phone checks remain open. No new package.

### 2026-12-21 — Rework server lobby and connect screen for mobile portrait and landscape

- Reworked the Server Lobby (`#lobby` in `src/index.html`, `src/lobby.js`, `src/style.css`, `src/ui.js`) on mobile and short viewports (`max-width: 860px` or `max-height: 560px`) into a full-viewport (`100dvh`) single-pane menu showing the **Games** list by default, collapsing Rooms, Chat (with live unread count badge), Players, and Server details/MOTD/Disconnect into a 5-section navigation menu (`#lobbyNav`) plus a quick room-switcher chip in the compact header.
- Adapted navigation to both orientations: portrait uses a compact top tab bar with full-width stacked game cards and touch-sized Join/Spectate buttons, while mobile landscape (`max-height: 560px` and `min-width: 540px`) switches `#lobbyNav` to a slim left navigation rail with a single-row games toolbar and horizontal game cards so ~75% of screen height stays dedicated to the games list. Picking a room from the Rooms tab automatically returns to Games.
- Made the Connect, Create Game, and Join Password dialogs mobile-friendly in both orientations, collapsing Connection details (Host/Port/Transport) into a disclosure on compact viewports when a preset or saved profile is selected (auto-expanding for Custom server) and using 16px touch inputs to prevent mobile browser zoom while preserving the multi-pane desktop layout.
- Verified `f75e92d` merged onto `37ca8a2` on `0.5.1`: 236/236 tests (including new mobile lobby & connect coverage in `test/lobby.test.js`), desktop & web builds, Electron `Table ready` (exit 0), and Electron visual captures across `390×844` portrait, `844×390` & `667×375` landscape, and `1280×800` desktop. No live public server test or new Windows package.

### 2026-12-19 — Make shared matches easier to follow

- Shared tables show five-second previews of face-up battlefield plays, with three side by side and overflow queued. Commander entrances pause the previews. The built-in feed shows table chat and public events, with larger text, scrollback and replay controls. Desktop and web filter events separately from the private player log.
- Verified `2aac03e` merged onto `8b8ae8c` with 234/234 tests, both builds and Electron `Table ready` (exit 0). Checked the pop-out and simulated browser feed, including portrait and landscape layouts, chat escaping, scrollback, replay and commander transitions. No new Windows package.

### 2026-12-19 — Refresh fantasy tabletop sound effects and add SFX audit page

- Added a standalone `file://`-ready audio & overlap audit tool (`sfx-audit.html`) mirroring `src/sfx.js` (indexed cues `#01`–`#27` and variant sub-indices, raw MP3 auditioning with durations, Overlap Lab preset scenarios, custom overlap stack, burst tester, live active-voice/choke/steal/cooldown event monitor, and feedback note export).
- Replaced 14 cues in `assets/sfx/` with CC0 real studio-recorded instruments (VSCO 2 CE concert harp, glockenspiel, bell tree, marimba) and fantasy/tabletop foley, updating gains in `src/sfx.js` and sources in `assets/sfx/LICENSE.txt`: swapped `untapAll` and `shuffle` (with a tightened card-sweep for `untapAll`), made `arrow` a playful cartoon bullseye thwack-twang and `arrowClear` a cartoon magic-trick plop-poof, made `coin` a brighter exaggerated metallic flip/ring, unified `lifeUp`/`lifeDown` on the soft organic `life-down` timbre with rising/falling pitch glides, replaced electronic `myTurn`/`turn`/`phase`/`chat` chimes with real concert harp and marimba cues, replaced `gameStart` with a short CC0 orchestral fantasy fanfare, and replaced `join`/`leave` with creaky wooden door opening/closing sounds.
- Verified `d701a86` merged onto `f0330c2` on `0.5.1`: 227/227 tests, desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-19 — Shatter the live battlefield viewport for commander entrances

- Replaced the smoked rectangular glass frame in the Commander first-cast entrance animation (`src/commander-entrance.js`, `src/commander-overlay.js`, `src/commander-sfx.js`, `src/table.js`, `src/style.css`, `src/ui.js`, `src/display.js`) with a direct live-viewport shatter aligned 1:1 over `#world` (`table.captureFrame()`).
- Organic glass cracks now form gradually directly across the battlefield (tapering cleanly out into the untouched board with subtle per-chunk refraction), followed by 7 interlocking chunks of the captured battlefield breaking loose in a staggered cascade and tumbling off-screen to reveal the ballooned upper card art behind them before gliding seamlessly back into the commander card on the live 3D table.
- Positioned the **Skip (`Esc`)** pill in the top-right corner of the battlefield viewport clear of `#handSortBar` and portraits, and synced secondary chunk-breakaway snaps into the procedural Web Audio foley.
- Verified `9740317` merged onto `29ed552` on `0.5.1`: 227/227 tests (`test/commander-entrance.test.js`), desktop & web builds, Electron `Table ready` (exit 0), and Electron visual captures inspecting gradual battlefield cracking, staggered battlefield-textured falling chunks revealing ballooned art, seamless card-glide healing, and Escape/Skip-button dismissal. No live public server test or new Windows package.

### 2026-12-19 — Commander first-cast cracking-glass entrance animation

- Added a full-viewport cracking-glass Commander entrance animation (`src/commander-entrance.js`, `src/commander-overlay.js`, `src/commander-sfx.js`, `#commanderEntrance` in `src/index.html`, `src/style.css`) that triggers the first time each commander (including partner commanders and mirror-match commanders) is cast from the Command Zone (`stack`) onto the battlefield (`table`) in each game across Live, Companion, Practice, and shared Public Display (`src/display.js`).
- Rendered a smoked obsidian glass pane covering ~88% of the screen with propagating spiderweb fractures and crystalline glints, a central jagged chunk that breaks loose and tumbles off-screen with glittering shards to reveal the cropped commander artwork and Cinzel nameplate behind the opening, and a seamless exit transition that parts the remaining glass wedges while gliding the artwork toward the card's projected battlefield position (`table.projectCard()` in `src/table.js`), with `prefers-reduced-motion` support and hot art swapping on late Scryfall loads.
- Added a synchronized procedural Web Audio foley engine (`src/commander-sfx.js`) matching the impact, cracking cascade, slab breakaway, tumbling shard tinkles, heroic reveal swell, and dissolve while respecting Manticore's audio settings (`enabled`, `volume`, `foley`) and fading out cleanly on skip.
- Added a persisted **Commander entrance animation** toggle (`manticore:commanderEntrance`, default on) and **Preview** button in **Settings**, plus instant skipping via click/tap, the **Skip (`Esc`)** pill, or `Esc` / `Space` / `Enter`.
- Verified `ca91fb4` merged onto `0d5d3f5` on `0.5.1`: 227/227 tests (including new `test/commander-entrance.test.js`), desktop & web builds, Electron `Table ready` (exit 0), and an interactive Electron capture inspecting Settings, spreading cracks, falling glass chunk, revealed card art + nameplate, Escape/Skip-button dismissal, and persisted toggle state. No live public server test or new Windows package.

### 2026-12-19 — Persistent deck storage and folder import

- Added a unified **My decks** storage & picker modal (`src/deck-storage.js`, `src/deck-import.js`, `#deckLibraryDialog`) shared across the Main Menu, Deck Editor, **Practice with a deck**, Connect modal, and pre-game **Load deck** so stored decks launch or submit in one click without browsing disk every time.
- Added recursive **Import folder** and multi-file **Import files** (plus drag-and-drop of files/folders) across both desktop (`app/deck-store.cjs`, `app/bridge.cjs`, `app/preload.cjs`) and browser (`src/web/bridge.js` via `webkitdirectory`), supporting `.cod`, `.txt`, `.dec`, and Cockatrice `.xml` files, preserving subfolder structure as deck folders, deduplicating/updating re-imported folders with undo history & favorites preserved, and persisting desktop libraries atomically to `<profile>/decks.json` (with automatic IndexedDB migration) so decks survive Electron version upgrades.
- Verified `a55f37e` merged onto `d41ad28` on `0.5.1`: 218/218 tests (including `test/deck-library.test.js`), desktop & web builds, Electron `Table ready` (exit 0), and an E2E Electron visual/functional pass covering empty state, recursive folder import, `decks.json` persistence, folder filtering, compact `960×650` layout, Practice launch, Practice→Edit continuity, and unchanged folder re-import. No new Windows package.

### 2026-12-19 — Local custom card sleeves (with animated GIF/WebP/APNG support)

- Added a local-only **Card sleeve** section in **Settings** (`src/sleeves.js`, `src/gif-decoder.js`, `app/sleeve.cjs`, `src/index.html`, `src/style.css`, `src/ui.js`) letting players set custom card backs by linking a direct image URL, pasting an image/file/URL (via button or `Ctrl+V`), dragging and dropping, or uploading a local file, with recommended dimensions (`750 × 1050 px`, 5:7 portrait, min `500 × 700 px`) and automatic center-crop framing.
- Added animated sleeve playback (`WebCodecs ImageDecoder` for animated GIF, WebP, and APNG, plus a zero-dependency pure-JS GIF87a/GIF89a decoder fallback for Safari/WebKit) that ticks on the 3D table clock, freezes cleanly on frame 0 under `prefers-reduced-motion`, persists locally (`profile/sleeve.bin` + `sleeve.json` on Electron, IndexedDB on Web), syncs to pop-out public displays (`src/display.js`), and defaults to the local player's own cards with an **Apply to all seats** toggle.
- Kept Electron's renderer CSP strict by proxying URL downloads, local disk persistence, and native clipboard reads (`FileNameW`, bitmaps, URLs) through main-process IPC (`app/bridge.cjs`, `app/preload.cjs`, `app/display-preload.cjs`), and updated web `connect-src` (`scripts/build-web.mjs`) with CORS fallback guidance.
- Verified `8abc71e` merged onto `ec9d2c4` on `0.5.1`: 212/212 tests (including new `test/sleeves.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and an interactive Electron capture checking Settings default & animated GIF states, 4-player Demo seat-0 vs all-seats animated sleeve frames, and reset cleanup. No new Windows package.

### 2026-12-19 — Show hand counts on shared tables

- Replaced all public hand meshes with counts, removed the hand drop guide and tightened the camera. Draws show a count moving toward the seat. New plays can animate from the seat using changes in hand size.
- Verified `e42dd59` against `aeed5cc` on `0.5.1`. All 203 tests, both builds and Electron `Table ready` passed. Checked pop-outs, a simulated Apple view, mock spectator login, draw counts, three cameras and 2/4/8 seats. No new package.

### 2026-12-19 — Share a public table

- Added desktop pop-outs, a public view for Apple screen mirroring and QR spectator links for Rooster Ranges and Tetrarch. Private card data is filtered before local sharing. TV login stays separate from player profiles.
- Verified `29f9579` with a tooltip fix against `34b62ee` on `0.5.1`. All 202 tests, both builds and Electron `Table ready` passed. Checked desktop and web pop-outs, simulated iPad mirroring UI and mock spectator join. No new package.

### 2026-12-19 — Caldera’s western lava lake

- Opened the western river into an irregular lake with cooling plates, a central basalt outcrop and two tap-responsive vents. Kept the eastern cascades and all four rim spills.
- Verified `c5f259f` against `a0b2780` on `0.5.1`. All 196 tests, both builds and Electron `Table ready` passed. Checked both taps, the flyover and 2/4/8-seat desktop layouts. No new package.

### 2026-12-19 — Caldera’s lava falls and rim

- Connected the summits and pits with continuous basalt gorges. Animated lava flows over two side and two front outlets, separates into drops and fades below the board. The crater glow, smoke, bubbling crust and spray follow the scene clock.
- Verified `541a5e2` against `1a7aa87` on `0.5.1`. All 195 tests, both builds and Electron `Table ready` passed. Checked the flyover, actual three-click eruption, pool splash and 2/4/8-seat desktop layouts. No new package.

### 2026-12-19 — Caldera’s twin volcanoes

- Sculpted two volcanic cones and three low pits with moving lava, fissures and reflected firelight. Each summit builds heat independently over three taps, erupts, then cools. Pits retain single-tap splashes. Next pass connects the vents to flows over the rim.
- Verified `b8bd49a` against `948c92d` on `0.5.1`. All 194 tests, both builds and Electron `Table ready` passed. Checked close-ups, reduced motion, charge progression and projected card clearance through the eruption. No new package.

### 2026-12-19 — Sculpt the Corsair kraken’s mantle

- Shaped the fins, eye sockets and brows as one continuous skin with ruby and plum folds, ink hatching and amber eyes. The eight arms and repeat taps use the existing animation clock.
- Verified `4953515` against `17a6f11` on `0.5.1`. All 193 tests, both builds and Electron `Table ready` passed. Reviewed two-, four- and eight-seat demos and captured a 23-second tour with repeat taps. Physical phone performance still needs a check. No new package.

### 2026-12-19 — Detail Corsair’s harbors

- Gave the two ports separate layouts, open arcades, balconies, domes, striped canvas and stepped quays. Cut back sand beneath the piers and replaced round flowers with folded hibiscus petals, stamens and leaves.
- Verified `76c4143` against `80b720d` on `0.5.1`. All 193 tests, both builds and Electron `Table ready` passed. Reviewed both harbors and the frayed edge up close. No new package.

### 2026-12-19 — Sculpt the sea arch and cliffs

- Replaced overlapping boulders with continuous profiles for the arch, treasure cave, waterfall cliffs and spires. The pennant flutters above the open passage. Added a regression test for the arch.
- Verified `f5bb596` against `596fac1` on `0.5.1`. All 193 tests, both builds and Electron `Table ready` passed. Checked close views of the arch, grotto and waterfall. No new package.

### 2026-12-19 — Fray the parchment on Corsair’s Chart

- Removed the rolls and gave the thin sheet a lightly curled, torn outline with loose fibers and nautical scale marks. The next pass replaces the segmented sea arch and cliffs.
- Verified `d125bee` against `408a64a` on `0.5.1`. All 192 tests, both builds and Electron `Table ready` passed. Inspected the corner and overhead renders. No new package.

### 2026-12-19 — Bring back Corsair’s painted coastline

- Registered the original chart art with the modeled shoreline, reduced the outlying islands and added warm washes and ink edges to the terrain. Next focus is finer architecture and the kraken’s character.
- Verified `0979f99` against `f8c0b33` on `0.5.1`. All 192 tests, both builds and Electron `Table ready` passed. Checked the map and close views in Electron. No new package.

### 2026-12-19 — Model Corsair’s Chart

- Added curled parchment, island ports, a treasure cave, waterfalls, surf and a clickable eight-armed kraken. Kept the ship, brass compass and vent interactive. Next pass will restore more of the painting’s ink and coastal detail.
- Verified `4f1f4b5` against `1c794e6` on `0.5.1`. All 192 tests, both builds and Electron `Table ready` passed. Reviewed all three cameras, prop taps and two-, four- and eight-seat demos. No new package.

### 2026-12-19 — Cockatrice top-card visibility, face-down peek, and card reveal options

- Added Cockatrice v14 `Command_ChangeZoneProperties` (`1031`), `Command_RevealCards` (`1026`), `Command_RevealRandomCards` (`1036`), `Event_RevealCards` (`2006`), `Event_DumpZone` (`2018`), and `Event_ChangeZoneProperties` (`2020`) across both desktop (`app/proto.cjs`, `app/client.cjs`, `app/bridge.cjs`, `app/preload.cjs`, `app/feed.cjs`) and browser (`src/web/proto.js`, `src/web/client.js`, `src/web/bridge.js`, `src/web/feed.js`) runtimes.
- Added **Always reveal top card** (`Ctrl+N` on desktop) and **Always look at top card** toggles to the library context menu and **More commands** dialog (rendering revealed/private top cards face-up on the 3D library pile with `REVEALED`/`PRIVATE` pills, previewing them in the card drawer, and inspecting them on middle-click or menu action), plus library **Reveal…** (top cards, library, lend library) and bottom-of-library move submenus.
- Added **Peek at card face** on face-down permanents (context menu, multi-select, Card Inspector, and Practice), keeping the 3D card face-down with a `PEEKED` badge while revealing its face in the Card Inspector, Card Preview drawer, and Zone Browser, plus **Reveal to…** / **Reveal hand…** hand actions and a **Revealed cards** dialog (`#revealDialog`) for incoming opponent/writable reveals.
- Verified `ba750c4` merged onto `fe9a856` on `0.5.1`: 191/191 tests (`test/client.test.cjs`, `test/feed.test.cjs`, `test/web.test.js`, `test/board.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and an interactive simulated-Servatrice Electron check inspecting screenshots of More Commands, `REVEALED`/`PRIVATE` library top cards, `PEEKED` face-down inspector, and the Revealed Cards dialog. No live public server test or new Windows package.

### 2026-12-19 — Animated skies for all six illustrated playmats

- Added original panoramic skies with theme-specific light and weather. Camera rotation reveals the horizon. Felt keeps its plain background and reduced motion freezes the sky.
- Verified `3de3a4a` against `e365e01` on `0.5.1`. All 187 tests, both builds and Electron `Table ready` passed. Checked all six scenes, three camera presets and two-, four- and eight-seat layouts. Compared rendered frames for motion, pause and wrap continuity. No new package.

### 2026-12-19 — Mute main menu music by default

- Fresh profiles and older settings without a music preference start muted. Saved choices and tabletop effects are unchanged.
- Verified `bc39479` against `310c8a8` on `0.5.1`. All 186 tests, both builds and Electron `Table ready` passed. No new package.

### 2026-12-18 — Expand Frostfall’s mountain range

- Extended the rim behind the peaks, sculpted overlapping slopes and saddles, and added small fir groves. The waterline, cameras and playable plane remain fixed. Added regression coverage for slope depth and the shorter bank behind the far hand.
- Verified `3c78cc5` against `0635042` on `0.5.1`. All 186 tests, both builds and Electron `Table ready` passed. Checked side, overhead and rear profiles, two-, four- and eight-seat demos and both Frostfall interactions. No new package.

### 2026-12-18 — Fix the exposed lake behind Frostfall’s snowbanks and reshape the cliffs

- Kept the water at lake level beneath one connected shoreline. Replaced stacked cliff pieces with snow-covered ridges, rocky slopes and a spur supporting the clickable icicle. Added tests for the water height, shoreline triangles, rim seam and rear snowbank.
- Verified `520aa2c` against `74ecc40` on `0.5.1`. All 186 tests, both builds and Electron `Table ready` passed. Checked the two reported areas up close, all three cameras, two-, four- and eight-seat demos and both Frostfall interactions. No new package.

### 2026-12-18 — Animate the water beneath Frostfall’s ice and raise the rim

- Added a winding current with refracted light and drifting bubbles beneath stationary cracks. The lake stays flat. Snow-capped cliffs rise along the back, sides and front corners, leaving room for hands and card zones.
- Verified `765d145` against `71d0e41` on `0.5.1`. All 185 tests passed, including reduced motion and camera clearance. Both builds and Electron `Table ready` passed. Reviewed all three views, two-, four- and eight-seat demos and both clickable props. No new package.

### 2026-12-18 — Model Frostfall’s shores and add two repeatable interactions

- Sculpted the full perimeter with fractured ice shelves, glowing crevasses, snowdrifts and snow-laden spruces. The card surface stays flat.
- Three taps on the right snow patch build a snowman. The fourth scatters it. Each tap shakes the left icicle until the fourth breaks it loose. Regrowth begins two seconds after impact.
- Verified `4060bb2` against `e454877` on `0.5.1`. All 184 tests, desktop and web builds and Electron `Table ready` passed. Checked both interactions with mouse clicks, all three camera views and two-, four- and eight-seat demos. No new package.

### 2026-12-18 — Diorama scenery lighting, rim highlights, foliage translucency, and filmic tone mapping

- Enabled `ACESFilmicToneMapping` in `src/table.js` while keeping all unlit card faces, card backs, badges, seat frames, grid, and targeting arrows `toneMapped: false` so cards stay crisp and color-accurate.
- Replaced the single global light rig in `src/setting.js` with per-theme key/hemisphere/rim directional lighting profiles and an expanded `2048×2048` shadow frustum (e.g., low-angle golden-hour raking sun against cool shadow fill for Summer Mill, moonlit emerald fill for Ghostlight, volcanic under-bounce for Caldera, and balanced neutral lighting for felt).
- Upgraded scenery shaders and Summer Mill props (`src/model-materials.js`, `src/terrain.js`, `src/scenery.js`, `src/mill-plants.js`, `src/mill-stream.js`): added key-synced silhouette Fresnel rim highlights, backlit foliage/plant translucency with spherical apple-tree crown normals, HDR stream reflections with golden sun glints and a shaded water pocket beneath the wooden footbridge, warm flickering hearth/lantern point lights on the cottage and windmill, batched perimeter contact AO decals, refined dappled meadow border grading, and overhead-fading golden-hour corner sunbeams.
- Verified `cb09fc5` integrated with `752c28a` on `0.5.1`: 182/182 tests (`test/playmats.test.js` covering per-theme lighting, practical lights, contact AO/sunbeam disposal, reduced-motion freeze, and 3-camera card-slot clearance), desktop and web builds, Electron `Table ready` (exit 0), and Electron visual captures across Summer Mill (Table & Cinematic), Astrolabe, Ghostlight, Corsair’s Chart, Caldera, Frostfall, and Slate felt. No new Windows package.

### 2026-12-18 — Model the Summer Mill perimeter

- Replaced Summer Mill’s painted border with sculpted banks, a flowing stream, a timber footbridge, orchard fruit, a cottage garden and windblown flowers and grass on all four edges. Kept the card plane flat and the other themes unchanged.
- Verified `8801522` with `ba65574` on `0.5.1`. All 181 tests passed, including scenery clearance, reduced motion and disposal. Both builds passed and Electron reported `Table ready` with exit 0. Inspected close-ups and two-, four- and eight-seat Demo captures. No physical phone check or new Windows package.

### 2026-12-18 — Fix z-fighting on stacked and overlapping battlefield cards

- Fixed battlefield grid stacking in `src/layout.js` where out-of-order subposition arrivals (`sub = 1` before `sub = 0`, triggered when earlier `Feed.move()` splices shift cards in `zones.table`) produced identical `(sub + level)` heights and severe z-fighting across stacked tapped lands and permanents; grid cells now sort deterministically by `(sub, ownerId, cardId)` and assign strictly monotonic `level` heights (`0.085 * s` step).
- Added a post-placement `separateBattlefield()` pass in `src/layout.js` that enforces minimum physical vertical clearance (`0.082 * maxScale`) between any two battlefield cards (or host+attachment bundles) whose rotated 2D footprints overlap—preventing z-fighting across adjacent columns, adjacent rows, attachments, and tapped Practice cards—and improved depth-buffer precision in `src/table.js` (`camera.near = 0.5`, card face offset `0.031`).
- Verified `b53341a` integrated with `5567f55` on `0.5.1` with 180/180 tests (`test/board.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and an Electron 4-player Seat 0 capture reproducing out-of-order tapped land stacks and 3-card permanent stacks. No new Windows package.

### 2026-12-14 — Drag top card of the deck to the field

- Enabled dragging the top card of a library pile directly onto the battlefield (or onto an opponent’s battlefield/portrait, hand, graveyard, exile, or command zone) across live, Practice, and Demo modes (`canDragTableCard` and deck handling in `src/card-moves.js`, `src/table.js`, `src/ui.js`, and `src/index.html`) while keeping click-to-draw, right-click/long-press deck menus, opponent-deck protection in live games, and drop-back-on-deck cancellation intact.
- Added a dedicated single-card `deckDrag` mesh in `src/table.js` so dragging off the deck lifts a single face-down card with a gold rim and shadow while the rest of the library stack remains grounded (hiding the stack only when dragging the last card), and lands the newly revealed card smoothly from the release position.
- Verified `a3f68bf` integrated with `3509764` on `0.5.1` with 179/179 tests (`test/board.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and interactive 4-player Electron checks covering Demo click-to-draw, deck-to-field, deck-to-deck cancel, deck-to-graveyard, and simulated live `Command_MoveCard` (`startZone: 'deck'`, `cardId: 0`) / `drawCards` commands. No live public server test or new Windows package.

### 2026-12-14 — Expand battlefield horizontally on right-edge drag

- Added right-edge horizontal grid expansion (`battlefieldExpandTarget`, `fieldGridWidth`, `MAX_GRID_COL` in `src/layout.js`, wired into `dropTargetAt`, `worldToGrid`, and `src/card-moves.js`) so dragging a card onto the right edge (and slight outer margin clear of adjacent piles) of a row whose rightmost column is occupied expands the battlefield to a new column (`col = width`, up to 25 columns) instead of forcing a stack on column `width - 1`, while keeping center drops stacking, avoiding self-drag runaway when dragging the sole card in the rightmost column, allowing unstacking out of a stacked rightmost column, and respecting auto-placed hand lands.
- Added an animated right-edge glow border (`expandEdgeGlow`) and row-aligned outward chevron cue (`expandRowCue`) in `src/table.js` while drag-hovering an expandable right edge in live games, and updated the optional playmat grid column tick marks to follow each seat's live column width.
- Verified `f94d2dd` integrated with `f381cf0` on `0.5.1` with 177/177 tests (`test/board.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and simulated 2-player and 4-player live Electron captures checking stack hover, expand edge glow, outgoing `x = 15, y = 0` commands, and 6-column expansion. No new Windows package.

### 2026-12-14 — Capture Ctrl+T in web fullscreen and add Alt+T token shortcut

- Added `src/shortcuts.js` (`createTokenKeyboardLock`, `resolveTokenLockCode`, `isCtrlTokenShortcut`, `isAltTokenShortcut`, `tokenButtonShortcut`) and wired `src/web/bridge.js` to acquire the W3C Keyboard Lock API for the layout-mapped `T` key (`KeyT`) upon entering JS fullscreen and release it on fullscreen exit (`fullscreen()` / `fullscreenchange`), allowing `Ctrl+T` to open Create Token instead of a new tab in Chromium fullscreen without locking `Esc` or other browser keys.
- Moved `Ctrl+T` handling to the capture-phase `keydown` listener in `src/ui.js` (matching `Ctrl+R` and leaving `Ctrl+Shift+T` untouched), added `Alt+T` as a non-reserved token shortcut that works in windowed tabs across all browsers (including macOS `Option+T`), synced `#tokenBtn`'s badge/tooltip with active Keyboard Lock state, and updated the Shortcuts dialog (`src/index.html`) and `README.md`.
- Verified `fdaa109` integrated with `201e5cc` on `0.5.1` with 175/175 tests (`test/shortcuts.test.js`, `test/web.test.js`), desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-14 — Default playmat grid to on

- Enabled the playmat grid overlay by default (`loadPlaymatGrid` / `savePlaymatGrid` in `src/playmats.js`, wired into `src/ui.js`, `src/table.js`, and `src/index.html`) whenever `manticore:playmatGrid` is unset or storage is unavailable, while preserving saved `'0'` opt-outs.
- Added unit tests in `test/playmats.test.js` covering default-on behavior, saved opt-out/opt-in persistence, and blocked storage fallback.
- Verified `0c6cc62` integrated with `3cd13af` on `0.5.1` with 169/169 tests, desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-14 — Lower desktop hand screen threshold to 15 cards

- Lowered the desktop `needsHandScreen()` cutoff in `src/layout.js` from 28 to 15 cards (`handFanLimit = 15`), switching to the dedicated Hand submenu at 16+ cards while keeping the 28-card `handRenderLimit` for opponent hands and preserving the small-viewport trigger (`<= 720px` wide or `<= 500px` high).
- Updated `test/phone-hand.test.js` and documented the 15-card threshold in `README.md`.
- Verified `bde9b29` integrated with `8642828` on `0.5.1` with 168/168 tests, desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-14 — Codify Commander Brackets ruleset (December 14, 2026 update)

- Codified the December 14, 2026 Commander Brackets Beta Update (Brackets 1–5 definitions, policy clarifications, 2027 check-in dates, unban/changelog notes, and the complete 59-card Game Changers list by category and color) in `docs/commander-brackets.md`.
- Added a zero-dependency machine-readable module (`src/commander-brackets.js`) exporting `BRACKETS`, `GAME_CHANGERS`, `PERMANENT_FAST_MANA`, `lookupGameChanger()` (supporting split/DFC faces), `findGameChangers()`, and `evaluateBracket()`, with unit tests in `test/commander-brackets.test.js`.
- Verified `efed068` integrated with `5e1ec6a` on `0.5.1` with 168/168 tests, desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-14 — Reallow passing turn on other players’ turns

- Separated turn-passing permission (`canPassTurn`, `passTurnTitle` in `src/turn-notice.js`) from active-turn phase control (`canControlTurn`) so **Pass turn** (`#nextTurnBtn` and `Ctrl+Enter`) remains enabled during other players’ turns to rectify turn-order mistakes while staying disabled after conceding (`src/ui.js`).
- Kept individual phase buttons (`F5`–`F10`) and **Next phase** (`Tab` / `Ctrl+Space`) guarded off-turn with clear tooltips and toasts, and labeled off-turn **Pass turn** tooltips as `Pass <Player>’s turn (Ctrl+Enter)`.
- Verified `5ca4bbb` integrated with `39541c9` on `0.5.1` with 165/165 tests (`test/turn-notice.test.js`), desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-14 — Fix collapsed lobby players list

- Disabled flex shrinking (`flex: 0 0 auto`) on `.user-row` (plus `.room-btn` and `.game-row`) in `src/style.css` so `overflow: hidden` rows in the flex-column `#roomUsers` list no longer collapse to padding-only slivers when rooms have many players, and laid out Rooms and Players side-by-side in the `<= 820px` sidebar.
- Updated `src/lobby.js` to render the full room roster without the 200-player cutoff, highlight the signed-in player (`.user-row.self`), and skip redundant `#roomUsers` DOM rebuilds on unrelated chat/game updates while preserving scroll position.
- Verified `eb311c5` integrated with `ac478c2` on `0.5.1` with 165/165 tests (`test/lobby.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and live Rooster Ranges Electron captures across `1440×900`, `1024×650`, and `760×700`. No new Windows package.

### 2026-12-13 — Keep the inspector closed on single card clicks

- Removed automatic inspection on tabletop clicks and taps. Middle-click opens the inspector directly. Right-click or hold for **Inspect card**. The zone browser and separate Hand screen still open card details on click.
- Verified `7aef6fa` integrated with `65e4855` on `0.5.1` with 163/163 tests, desktop and web builds, and Electron `Table ready` (exit 0). Four-seat Electron Demo checked single clicks on local, opponent and hand cards, double-click tapping and both mouse inspection paths. No physical touch device or public match test.

### 2026-12-13 — Keep attachments under their host

- Auras and equipment fan out beneath the host in a consistent order across viewers. Hover and selection highlight them in place. Attached cards no longer change grid width or drop coordinates.
- Verified `a6a028a` integrated with `b7074f7` on `0.5.1` with 163/163 tests, desktop and web builds, and Electron `Table ready` (exit 0). Simulated Electron matches covered two and four seats, tapped hosts, multiple attachments, hover and selection. No public match or new Windows package.

### 2026-12-13 — White-on-black card annotations

- Added on-card labels for public annotations and enabled **Set annotation** in Practice. Notes wrap to four lines, with an ellipsis for overflow. Extra counters move clear of the label. Face-down tokens keep their identity out of the creation log.
- Verified `8994f2f` merged with `d38cabb` on `0.5.1` with 160/160 tests, desktop and web builds, and Electron `Table ready` (exit 0). Checked edits, clears, tapped cards, face-down cards, counters and P/T in simulated two- and four-player matches. No public server test or new Windows package.

### 2026-12-13 — Active turn border

- Added a steady glow and inset corner marks around the current player’s board in their portrait color. The shared frame textures follow turn changes independently of the optional grid. Widened the outer edges to include the command zones.
- Verified `14db42c` with `b913b3d` on `0.5.1` with 154/154 tests, desktop and web builds, and Electron `Table ready` (exit 0). Checked Demo turns across 2–6 and 8 seats on illustrated and felt mats with the grid on and off. No live server test or new Windows package.

### 2026-12-13 — Click life totals without changing the camera

- Left-click gains 1 life and right-click loses 1. Shift changes the amount to 5. Only the avatar focuses the seat, including in the compact summary. Counter clicks take priority over overlapping arrows.
- Verified `aa05fde` integrated with `8b5221e` on `0.5.1` with 153/153 tests, desktop and web builds and Electron `Table ready` (exit 0). Electron checks covered Demo, Practice, both layouts and simulated live commands, opponent and spectator restrictions. No public match or new Windows package.

### 2026-12-13 — Transfer cards to another player’s battlefield

- Added single and group transfers by dragging to a highlighted battlefield or portrait, with right-click and inspector actions. Desktop and web use the receiving player’s grid and preserve card identity, counters, and attached cards across controller changes.
- Verified `8bb955a` integrated with `7126556` on `0.5.1` with 150/150 tests, desktop and web builds, and Electron `Table ready` (exit 0). A simulated four-player Electron match confirmed the outgoing commands for direct, portrait, group, menu and inspector transfers and rejected an opponent’s library drop. No public match or new Windows package.

### 2026-12-13 — Printed power and toughness on the table

- Added P/T badges for visible battlefield and command zone or stack cards using the shared card metadata cache. The inspector, preview, P/T editor and cloning use the same values. Manual overrides and token stats take priority, and double-faced cards use the visible face.
- Verified `25068b3` on `46e8977` with 146/146 tests, desktop and web builds and Electron `Table ready` (exit 0). Checked badges and an annotation-only edit in a simulated Electron match. No live server test or new Windows package.

### 2026-12-13 — Interactive playmat scenery

- Added local click and tap reactions on all six animated mats. Repeated taps accelerate the Summer Mill sails, lava sprays in a fresh direction from each crater, and ships, compasses, butterflies, candles, coins, gems and ice react independently. Card hits take priority and prop taps preserve selection.
- Verified `005a642` merged with `bd617a2` on `0.5.1` with 140/140 tests, desktop and web builds and Electron `Table ready` (exit 0). Checked the windmill, lava spray and right-click arrow deletion in Electron Demo. No new Windows package.

### 2026-12-13 — Show all players’ mana counters across every seat

- Removed the opponent/spectator zero-counter filter in `src/ui.js` via `describePlayerCounter` and `playerCounterRows` (`src/mana.js`), so every player’s mana counters (`W`, `U`, `B`, `R`, `G`, `C`, `Commander Tax` / `S`, plus custom counters) remain visible on all seats (and in Spectator/Companion modes and cropped `.seat-summary`), while keeping only seat 0 interactive when playable and highlighting non-zero values cleanly.
- Hardened `SetCounter` / `CreateCounter` / snapshot counter defaults in both desktop (`app/feed.cjs`) and web (`src/web/feed.js`) `Feed` so omitted zero values stay `0` rather than `undefined`/`NaN`, and fixed compact-viewport `.player-counters` symmetry/clipping (`src/style.css`) by removing asymmetric `.player:not(.right)` overrides, expanding `max-height` slightly for 2-player bars, and disabling nested scrollbars inside `.seat-summary`.
- Verified `bb6f342` merged with `32dcc9b` on `0.5.1`: 137/137 tests (`test/mana.test.js`, `test/feed.test.cjs`, `test/web.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and visual Electron captures across 2p, 4p, 8p, cropped `.seat-summary`, and compact `1024×696` layouts. No new Windows package.

### 2026-12-13 — Right-click arrows to delete them like Cockatrice

- Added direct right-click arrow deletion across both 3D card-to-card arcs (`src/setting.js`, `src/table.js`) and 2D player-targeted overlay arrows (`src/arrows.js`, `src/table.js`, `src/ui.js`) via screen-space curve/arrowhead hit-testing (`hitTestPolyline`, `hitTestPlayerArrow`), hover glow highlighting + pointer cursor feedback, foreground hand occlusion checks, and `#players` overlay pointer tracking so right-clicking a player arrow near or over a portrait deletes it without interfering with right-drag arrow creation, camera panning, card context menus, or mana-pill right-clicks.
- Guarded live arrow deletion in `src/ui.js` (`canDeleteArrow`, `deleteArrow`, `pendingArrowDeletes`) so players only hit-test and delete their own arrows (`ownerId === meId`, sending `Command_DeleteArrow` once per in-flight ID) while Practice/Demo delete local arrows directly and Companion/Spectator stay read-only; updated the Shortcuts dialog in `src/index.html`.
- Verified `46d2d7c` merged with `a081f07` on `0.5.1`: 134/134 tests (including `hitTestPolyline` / `hitTestPlayerArrow` coverage in `test/board.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and an interactive Electron check covering 2D shaft/tip right-click deletion, 3D arc right-click deletion, right-drag arrow creation, and card context menu preservation. No new Windows package.

### 2026-12-13 — Automatically place lands played from hand into the Lands row

- Added `src/land-zone.js` (`isLandCard`, `shouldAutoPlaceLand`, `liveTableCoordsForPlay`, `practiceLandSpot`, `practiceTablePointForPlay`) to detect front-face lands (including basic/non-basic lands, `Artifact Land`, `Enchantment Land`, `Land Creature`, `Land // Land` pathways, Demo lands, and uncached basic-land names without misclassifying `Spell // Land` MDFCs or face-down plays) and compute Lands-row (`y = 2`) placement across live, Practice, and Demo modes.
- Wired automatic Lands-row placement across every play-from-hand path in `src/ui.js` and `src/menus.js` (double-click single/multi, Dedicated Hand Screen **Play**, right-click **Play to Battlefield** / **Play Tapped**, Card Inspector **Play to table**, and dragging lands from hand onto Creatures/Permanents while preserving deliberate drops inside the Lands row, face-down plays, non-table zone drops, and rearranging lands already on the battlefield).
- Proactively hydrated hand card metadata even when auto-sort is off (plus deck prewarm cache population and a bounded 250 ms fallback lookup before play) so non-basic lands resolve reliably on first play.
- Verified `31a304b` merged with `ae1e1dc` on `0.5.1`: 133/133 tests (including new `test/land-zone.test.js`), desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-13 — Rename playmat grid row label from Frontline to Creatures

- Renamed the top battlefield row caption on the optional playmat grid overlay (`src/table.js`) from `FRONTLINE` to `CREATURES` (alongside `PERMANENTS` and `LANDS`).
- Verified `9d8e0a2` merged with `0cc31bd` on `0.5.1`: 128/128 tests, desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-13 — Cache-bust web CSS/JS assets on static deploys

- Updated `scripts/build-web.mjs` to append 8-character SHA-256 content hashes (`?v=<hash>`) to `style.css` and `scene.js` in `dist-web/index.html`, preventing browsers from mixing fresh HTML with cached older CSS/JS after GitHub Pages deploys (which previously left new drawer chat markup unstyled and unwired until a hard refresh).
- Added a regression test in `test/web.test.js` verifying `buildWeb()` injects matching content hashes for both `style.css` and `scene.js`.
- Verified `5d2a2fa` merged with `fa9f874` on `0.5.1`: 128/128 tests, desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-13 — Clear off-turn phase/turn feedback instead of context mismatch error

- Guarded phase buttons, **Next phase**, **Pass turn**, and phase/turn keyboard shortcuts (`F5`–`F10`, `Tab`, `Ctrl+Space`, `Ctrl+Enter`) in `src/ui.js` via `canControlTurn`, `turnWaitReason`, and `notYourTurnToast` (`src/turn-notice.js`) when it is not your turn (or after conceding), marking off-turn controls `aria-disabled="true"` with updated styles (`src/style.css`) and contextual tooltips (`<Phase> · <Player>’s turn`) while showing a clear `It’s not your turn · <Player>’s turn` toast instead of sending doomed server commands.
- Translated `ResponseCode.RespContextError` on `set_active_phase` and `next_turn` commands to `It’s not your turn.` in both desktop (`app/client.cjs`) and browser (`src/web/client.js`) standalone clients so race-condition rejections also report a clear message while preserving `Game or room context mismatch.` for other commands.
- Verified `29ac7ac` merged with `e4b5f00` on `0.5.1`: 127/127 tests (`test/turn-notice.test.js`, `test/client.test.cjs`, `test/web.test.js`), desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-13 — Optional table chat in card preview drawer

- Added a persisted **Chat** toggle to `#cardDrawer` (`src/drawer.js`, `src/index.html`, `src/style.css`, `src/ui.js`) so players can dock the live Table Chat & Match Log below the hovered card preview (`Both` / `Art` / `Text`), drag or keyboard-adjust the vertical split (`#drawerSplitter`, double-click to reset), or expand chat to fill the full drawer (`#drawerChatExpand`, restoring the split automatically when clicking `Both`, `Art`, or `Text`).
- Synced unread chat badges across `#gameChatBtn` and `#drawerChatBtn`, avoided marking messages unread while docked chat is visible on the tabletop, routed `Shift+Enter` directly to `#drawerChatInput` when docked chat is open, preserved scroll position when reading earlier log lines, and showed a clean live-match placeholder in Demo/Practice/Companion modes.
- Verified `8ff40a8` merged with `6a8b359` on `0.5.1`: 126/126 tests (including new `test/drawer.test.js`), desktop and web builds, Electron `Table ready` (exit 0), and visual/interactive Electron captures across desktop (`1440×900`) and compact (`1024×695`) layouts. No new Windows package.

### 2026-12-13 — Clockwise turn-order seat rotation

- Fixed live match seat ordering in both desktop and web `Feed` (`app/feed.cjs`, `src/web/feed.js`) to sort non-spectator players by ascending `player_id` (matching Servatrice turn order) and cyclically rotate the ring (`seats.push(...seats.splice(0, me))`) instead of extracting `me` to index 0, keeping the viewing player at seat 0 (bottom-left in 4/6/8p pods, bottom-center in 2/3/5/7p) while remaining seats follow turn order strictly clockwise around the table.
- Added unit tests in `test/feed.test.cjs`, `test/web.test.js`, and `test/board.test.js` covering clockwise turn-order rotation across viewer positions, out-of-order joins, spectator perspective, and 2–8 seat geometry.
- Verified `eb99d9c` merged with `5823516` on `0.5.1`: 122/122 tests, desktop and web builds, and Electron `Table ready` (exit 0). No new Windows package.

### 2026-12-13 — Fix Firefox/WebCrypto OperationError during web scrypt login

- Replaced WebCrypto `PBKDF2` (`deriveBits` at 8192 bits / 1024-byte scrypt block), `HMAC-SHA256`, and `SHA-1` in `src/web/auth.js` with pure-JS SHA-1, SHA-256, HMAC-SHA256, and single-iteration PBKDF2-HMAC-SHA256 (RFC 8018 §5.2), eliminating `DOMException: OperationError ("The operation failed for an operation-specific reason")` thrown by Firefox/NSS (and WebKit) during Cockatrice 3.1.2 scrypt challenge-response login.
- Added regression coverage in `test/web.test.js` verifying `deriveScryptKey`, `computeChallengeResponse`, and `computeClientId` match Node OpenSSL byte-for-byte across edge-case key/salt/cost inputs even when `crypto.subtle` rejects PBKDF2/HMAC/SHA-1 with `OperationError`.
- Verified `ff8f76a` merged with `9e7acd3` on `0.5.1`: 119/119 tests, desktop and web builds, and Electron `Table ready` (exit 0). Live Firefox/Safari sign-in check remains open.

### 2026-12-13 — Partner commanders in the command zone

- Extended live game opening setup (`src/opening-hand.js`) to automatically move both partner commanders (1 or 2 cards in reserve `sb`, leaving 3+ card sideboards untouched) into the command zone (`stack`) before dealing the opening hand.
- Fixed Servatrice `HiddenZone` (`sb`) position indexing in both desktop and web `Feed` (`app/feed.cjs`, `src/web/feed.js`) and descending sequential deployment in the Zone Browser's **Place in command zone** button (`src/ui.js`) so moving two partner commanders from reserve never fails on shifted indices.
- Separated partner commanders cleanly without overlap in open command zone columns across 2–8 seats (`src/layout.js`), expanded command zone drop detection to cover both partner slots, fixed upward-fanning Y-order on top-row seats, and cleared lower-left Astrolabe scenery when Seat 0 has multiple commanders in column 0 (`src/table.js`).
- Verified `c5445e9` merged with `1357663` on `0.5.1`: 118/118 tests, desktop and web builds, Electron `Table ready`, and visual captures of Tymna + Thrasios in 4-player Practice with and without the playmat grid. Live public server test and Windows package remain open.

### 2026-12-13 - Dedicated hand screen

- Replaced phone paging with a Hand count button on tables up to 720 px wide or 500 px high and for hands over 28 cards. The hand screen reuses zone inspection, sorting and Play without the zone list cap.
- Verified 580cc0c with 115 tests, both builds and Electron Table ready. Checked 874x402 and 390x844 web renders, demo Play and simulated 28/29/241-card hands. Physical phone and live server testing remain open.

### 2026-12-13 — Playmat grid contrast

- Brightened the optional grid and gave the row guides, zone frames and labels a dark edge for contrast across all ten mats. The overlay still uses one cached texture. The default and off state are unchanged.
- Verified `b928a5b` on `9dc2387` with 115 tests, both builds and Electron `Table ready`. Checked all ten environments, 2/4/8 seats, the grid toggle and phone-sized web layouts.

### 2026-12-13 — Detailed playmat models

- Rebuilt key scenery across all six animated mats with textured geometry, bump detail, cutout foliage and local reflection lighting. Fixed pieces share batches by material. The illustrated card surfaces and plain felt choices are unchanged.
- Verified `c2eaafb` on `23a3649` with 115 tests, desktop and web builds and Electron `Table ready`. Checked model close-ups, four- and eight-seat Demo views, phone-sized web layouts, keyboard switching and texture disposal. No new Windows package.

### 2026-12-13 — Sculpted playmats and 3D scenery

- Replaced the rectangular plane with rounded shoulders and layered side walls. The illustrated themes add modeled terrain around the level playing area, batched into one static mesh per scene. Felt keeps a shallow binding and no scenery.
- Verified `000df78` on `a7ea9c3` with 114 tests, both builds and Electron `Table ready`. Checked the edge seams, animated mesh clearance in three camera angles and Demo renders. No new Windows package.

### 2026-12-13 — Playmat picker

- Added five animated Three.js scenes and four static felt colors to Settings on desktop and web. Astrolabe remains the default. The picker loads full-size art on demand and preserves the current table and camera.
- Verified `0e86c29` on `a2bdba1` with 112 tests, both builds and Electron `Table ready`. Checked all ten mats in Demo, 2/4/8 seats, camera angles, grid, rapid changes, reload, keyboard and phone-sized web layouts. No physical device test or Windows package.

### 2026-12-13 - Phone hand layout

- Sized upright local cards for touch, added horizontal swipes and paging buttons for overflow, and reframed short screens. Desktop keeps the fan.
- Verified 05b75d6 with 109 tests, both builds and Electron Table ready. Inspected 390x844 and 844x390 web renders and simulated a horizontal drag through a crowded hand. Physical phone testing remains open.

### 2026-12-13 — Prevent phone double-tap zoom across UI

- Applied `touch-action: manipulation` globally (`*` and `::backdrop`) in `src/style.css` so double-tapping any menu, HUD control, life/mana counter, phase button, dialog, or backdrop on phones no longer triggers browser double-tap-to-zoom while keeping scrolling and accessibility pinch-zoom intact.
- Preserved direct `touch-action: none` handling on `#world` and `#boardGrid` (including `#boardGrid *`), removed redundant per-control `touch-action: manipulation` rules, and added regression coverage in `test/table-input.test.js`.
- Verified `34c08ef` merged with `2a88438` on `0.5.1`. All 107 tests, desktop and web builds, and Electron `Table ready` passed. No physical phone test or new Windows package.

### 2026-12-13 — Include viewed player in compact player summary

- Kept all seats (including the currently viewed seat) inside the upper-right `.seat-summary` whenever the camera crops the table (`src/ui.js`, `src/style.css`, `src/layout.js`, `README.md`, `test/board.test.js`), removing the full-size left-side portrait in cropped views and highlighting the currently viewed row with a 2 px gold inset border (`.viewed`, combined with the active-turn `--tint` accent stripe when both apply) while preserving scroll position and row width across seat switches.
- Verified `5af56a7` merged with `062c1fa` on `0.5.1`. All 106 tests, desktop and web builds, Electron `Table ready`, and visual/interactive checks across 4p/8p Demo, Card Preview drawer, reset-on-reclick, and Practice mode (with live life controls) passed. No new Windows package.

### 2026-12-13 — Hand visibility

- Anchored the local 3D fan to the viewport through camera changes, exposed right edges and made the visible hand a drop target. Opponent layout and the 28-card display cap remain unchanged.
- Verified 6468322 with 106 tests, both builds and Electron (Table ready, exit 0). Manual camera and drag checks remain open.

### 2026-12-13 — Hand sorting controls in mulligan dialog

- Added the shared hand sorting pill (`Sort`, `Type | Color`, `Auto`) to `#openingHand`'s heading (`src/index.html`, `src/style.css`, `src/opening-hand.js`, `src/ui.js`) plus a right-click **Hand sorting** context menu on `#openingCards` (`src/menus.js`), backed by `orderHandCards()` in `src/hand-sort.js`.
- Kept sorting state synced across the mulligan dialog, tabletop `#handSortBar`, Settings, and `localStorage` while preserving London bottom selections by card UID, respecting private-hand hiding (revealing & hydrating on `Show hand` without leaking hidden table order), and avoiding Practice mutation regressions.
- Verified `69167e8` merged with `658fc4d` on `0.5.1`. All 105 tests, desktop and web builds, Electron `Table ready`, and visual/interactive checks at desktop (1440×900) and mobile (390×844) passed. No new Windows package.

### 2026-12-12 — Compact player summary

- Cropping the board groups other seats in the upper right. The centered battlefield keeps a full portrait on the left. The summary follows custom layouts and retains seat focus, life controls, counters, zone browsing and arrow targets.
- Verified `03364c7` merged with `031606c` on 0.5.1. All 104 tests, both builds and Electron `Table ready` passed. Checked Demo and Practice, seat switching, wheel zoom, pan, reset, the preview drawer, life changes, zones and player arrows. No public match or new package.

### 2026-12-12 — Custom board layout

- Added **Settings → Board layout** for moving the battlefield and arranging four zones in three side columns. The editor supports drag, tap, keyboard, swaps, reset and cancel. Cards, playmat guides and drop targets use the same local layout.
- Verified `83b61b7` merged with `2ca06bb` on 0.5.1. All 101 tests, both builds and Electron `Table ready` passed. Checked 2–8 seat geometry, mouse, simulated touch, keyboard, reload, reset and drawing from the relocated deck. No public match or new package.

### 2026-12-12 — Commander setup and opening hands

- New live games move the local player's lone sideboard card to the command zone and deal up to seven if the hand is empty. Reconnects and spectators skip setup. Live games and Practice seats review the full hand until **Starting Hand Ready**, with unlimited free redraws, London bottom selection and custom sizes.
- Verified `df1da6a` merged with `72407db` on 0.5.1. All 96 tests, both builds and Electron `Table ready` passed. Checked 12 free redraws, delayed simulated server updates, rematches, Escape and backdrop clicks, and desktop through phone layouts. No public match or new package.

### 2026-12-12 — Phase and turn announcements

- Added a gold-trimmed tabletop notice with phase icons and a crown for the active player's turn. Rapid changes replace the animation and chime immediately. Demo and Practice seat rotation use the same notices. Added original phase and turn chimes and retained the existing personal turn alert and audio preferences.
- Verified `612e964` merged with `7814702` on 0.5.1. All 89 tests, both builds and Electron `Table ready` passed. Checked Demo and simulated live updates in Electron, including rapid changes, long names, preview drawer sizing and menu dismissal. No public match or new Windows package.

### 2026-12-12 — Styled tooltip system and UI-wide button tooltip sweep

- Added an Astrolabe-styled top-layer tooltip controller (`src/tooltips.js`, `src/style.css`) wired into `src/ui.js` that replaces slow native OS `title` popups with responsive hover and `:focus-visible` tooltips (warm sibling handoff, viewport clamping, disabled-button detection, modal `<dialog>` top-layer reparenting, live `title` mutation syncing, ancestor native-title suppression, and touch pointer suppression).
- Swept buttons across the Main Menu, Tabletop HUD header/footer, Player HUD hand/library counts, Card Preview drawer, Practice bar, Deck Editor, Brew sub-dialogs, Server Lobby, Connect dialog, Card Inspector, Zone Browser, Library Viewer, and More Commands (`src/index.html`, `src/ui.js`, `src/deck.js`, `src/brew.js`, `src/lobby.js`, `src/menus.js`), ensuring all icon-only controls have descriptive tooltips and `aria-label`s, dynamic toggles update their tooltips with current state, and `brew.js`'s `button()` helper no longer duplicates labels as `title`.
- Verified `5970546` merged with `796d994` on `0.5.1`. All 85 tests (`test/tooltips.test.js`), desktop and web builds, and Electron `Table ready` passed. No new Windows package.

### 2026-12-12 — Persistent browser login, auto-reconnect on reload, and password autofill

- Enabled verifier-only remembered logins in the browser runtime (`src/web/client.js`, `src/web/bridge.js`): `WebStandaloneClient` now emits derived Cockatrice scrypt challenge-response verifiers (`$scrypt$...`) on successful login, `WebServerStore` persists only validated scrypt verifiers (never plaintext passwords) plus `autoReconnectProfileId`, clears stale verifiers on auth rejection, and clears auto-reconnect on explicit disconnect while keeping the saved verifier for one-click sign-in.
- Improved `#authForm` password-manager autofill and credential retention (`src/index.html`, `src/lobby.js`, `src/ui.js`): added `method="post"`, `name`/`autocomplete`/`autocapitalize`/`autocorrect` attributes, dynamic `new-password`/`current-password` mode switching, optional `navigator.credentials` (`PasswordCredential`) store/silent-get/preventSilentAccess integration, non-blocking background auto-reconnect on reload with Main Menu status text, and stopped clearing `#serverPass` on `init()`, `openConnect()`, or form submit (only clearing when switching to a different server/account or deleting a profile).
- Verified `4898ae0` merged with `a07418c` on `0.5.1`. All 81 tests (`test/web.test.js`, `test/lobby.test.js`), desktop and web builds, and Electron `Table ready` passed. No new Windows package.

### 2026-12-12 — Touch pan and Select toggle

- One finger pans from empty space by default. The touch-only Select button beside the camera enables box selection. Switching back to pan retains the group. Fixed the live multi-card menu so a hold or right-click opens group actions.
- Verified `db3690a` merged with `fb0c49f` on 0.5.1. All 78 tests, both builds and Electron `Table ready` passed. Checked the toolbar at three landscape tablet sizes and exercised pan, selection, pinch takeover, mouse drag and an eight-card menu in a simulated four-player game in Chromium. No physical iPad or new package.

### 2026-12-12 — Landscape iPad Commander controls

- Enlarged deck quantity and removal controls to 44 CSS pixels, added touch menus, pinch zoom and two-finger pan, and enabled selected Command shortcuts. Landscape tablet fullscreen and fit mode share a compact toolbar and leave room for four command zones beside the player controls.
- Verified `6d73153` merged with `dc44cf3` on 0.5.1. All 76 tests, both builds and Electron `Table ready` passed. Chromium emulation covered 1024 × 695, 1180 × 740 and 1366 × 960, Practice, a simulated live pod, touch, mouse, keyboard, native fullscreen and fallback. Also checked desktop and phone layouts. No physical iPad or new Windows package.

### 2026-12-12 — Remove specular glare overlay on tabletop cards

- Removed the additive `MeshPhongMaterial` `gloss` overlay mesh from card nodes in `src/table.js`, which caught direct key-light and candle point-light specular reflections and washed out cards lying flat on the battlefield. Cards now render with their clean unlit `front` texture while keeping 3D beveled edges, drop shadows, auras, and badges.
- Verified `cf42d3f` on `0.5.1` with 71 passing tests, desktop and web builds, Electron `Table ready`, and before/after visual checks across Table, Overhead, and Cinematic camera angles. No new Windows package.

### 2026-12-12 — Hand auto-sort toggle and manual sort (Card type / Color)

- Added client-side hand sorting (`src/hand-sort.js`) supporting **Card type** (canonical MTG primary type order → mana value → color → name) and **Color** (WUBRG → Multicolor → Colorless with non-lands before lands → type → mana value → name), hydrated from local XML / Scryfall `cardMeta` with fallback for Demo cards.
- Added a tabletop `#handSortBar` pill dock above the footer (`src/index.html`, `src/style.css`, `src/ui.js`) with a manual **Sort** button, **Type | Color** selector, and **Auto** toggle persisted under `manticore:handSort`, synced with a new **Hand** section in `#settingsDialog` and hand-card right-click context menu shortcuts (`src/menus.js`). Auto-sort keeps newly drawn/returned cards ordered automatically; manual sort preserves the sorted order across server updates while appending new draws to the right edge.
- Verified `4e8f255` on `0.5.1` with 71 passing tests (`test/hand-sort.test.js`), desktop & web builds, Electron `Table ready`, and visual layout checks across 2p, 4p, 8p, card drawer open, and Settings. No new Windows package.

### 2026-12-12 — Deck deletion in local library

- Added `remove(record)` to `src/deck-library.js` (deleting the IndexedDB entry atomically, switching to the most recently updated remaining deck when deleting the active deck, or creating a fresh `Untitled Deck` if the last deck is removed) and added a `Delete` button with inline `Confirm delete` / `Cancel` confirmation on each tile in **My decks** (`src/brew.js`), along with a `Current` label on the active deck.
- Verified `87dc63c` on `0.5.1` with all 66 tests (`test/commander.test.js` deletion coverage), desktop and web builds, and Electron `Table ready`. No new Windows package.

### 2026-12-12 — Commander deck builder and Practice pods

- Added a Commander, main deck and Considering workflow, a local deck library with history, text import preview, search filters, tags, card views, packages, collection, primers, analysis and sample hands. Practice supports local seat rotation, 40 life, automatic command zone setup and per-commander tax. Live games use Commander labels even without a server format tag.
- Verified `c50ca50` merged with `1cf206f` on 0.5.1. All 65 tests, desktop and web builds and Electron `Table ready` passed. Checked editor layouts, import, undo/redo, reload, practice and seat switching in Electron. Tested a public Archidekt deck on desktop. No new Windows package.

### 2026-12-12 — Fanged M logo

- Replaced the star crest with the selected gold M and scorpion tail. Switched the web build to Node 24's `import.meta.main` so a Windows junction cannot silently skip the bundle.
- Verified `9bc0d19` on 0.5.1 with 57 passing tests, both builds and Electron `Table ready`. Checked both bundles at desktop and narrow menu sizes, the game and deck editor headers, and all seven embedded Windows icon sizes from 16 to 256 px.

### 2026-12-12 — Parallel agent worktrees

- Set this T3 project's new threads to use worktrees. [AGENTS.md](AGENTS.md) covers manual setup, merging against the latest `origin/master`, verifying, pushing and retrying a competing push. Linked Electron checkouts keep their own development profiles.
- Verified `a53645f` on `0.5.0` in two worktrees. Both passed 57 tests and both builds. Concurrent Electron checks returned `Table ready` with separate profiles. A local Git race test preserved both merges, both log entries and a staged primary checkout change. No new package.

### 2026-12-12 — Start menu music by default

- Start The Hollow Crown as soon as the saved settings are available. Electron allows autoplay in the app window. When a browser requires interaction, retry on the first menu gesture while keeping the mute button and M available before playback.
- Verified 57 tests, both builds and Electron `Table ready` on 0.5.0 from `bd2bf33`. Checked automatic startup, simulated mouse, touch and keyboard activation under restricted autoplay, mute as the first action, reload and demo transitions in Chromium. No new Windows package.

### 2026-12-12 — Main menu music

- Bundled the approved third arrangement of The Hollow Crown for Electron and web. The top-right button, M on the menu and Settings share a saved music preference. Tabletop effects stay independent. Music pauses during games and when the page is hidden.
- Verified 55 tests, both builds and Electron `Table ready` on 0.5.0 from `4e1ee74`. Checked the bundled MP3 against the studio master, looping, demo pause/resume, muted reload and full restart, blocked autoplay and layouts from 360 × 640 to 1440 × 900 in Chromium. No new Windows package.

### 2026-12-12 — Main menu hair animation

- Added a gentle breeze to six locks and eight fine strands on the existing elf portrait. The overlay pauses behind dialogs and stops when the menu is hidden or reduced motion is enabled. The covered tabletop skips rendering.
- Verified all 52 tests, both builds and Electron `Table ready`. Checked both bundles in Electron from 390 × 844 to 1920 × 800, including still face and jewelry with zoom disabled, pause, reduced motion and demo resume. The user approved `513a67e` after local review. No new Windows package.

### 2026-12-12 — Remember Last Create-Game Defaults (Electron + Browser)

- **Persisted create-game settings (`src/lobby.js`, `test/lobby.test.js`):**
  - Saved the last successfully created game's settings (`maxPlayers`, `startingLife`, `password`, `spectatorsAllowed`, `spectatorsCanTalk`, `spectatorsSeeEverything`, `onlyRegistered`, and selected `gameTypeNames`/`gameTypeIds`) to `localStorage` under `manticore:createGameDefaults` (with an in-memory fallback when `localStorage` is restricted), so defaults carry over across sessions in both Electron and static browser builds.
  - Explicitly reset `#cgDesc` (the game name/description field) to blank on every dialog open and never persist it; match saved game types by name first across rooms/servers (avoiding numeric ID collisions) while preserving saved game types when hosting in a room with no game types.
- **Verified:** `npm test` (52/52 passing, including new `test/lobby.test.js`), `npm run build`, `npm run build:web`, and `electron . --check-renderer` (`Table ready`).

### 2026-12-12 — Player-Targeted Arrow Overlay & Portrait Rim Alignment

- **Root cause:** Player-targeted arrows (`to: 'player<side>'`) previously resolved to hardcoded 3D coordinates (`s.x + s.edge * 6 * s.scale, 0.46, s.z`), which landed on top of the battlefield/graveyard instead of pointing to the player's HUD portrait, and card raycasts won over `playerSideAt()` during arrow drag-and-drop.
- **Fix (`src/arrows.js`, `src/table.js`, `src/index.html`, `src/style.css`, `app/feed.cjs`, `src/web/feed.js`, `src/ui.js`):**
  - Added a HiDPI `#arrowOverlay` canvas above `#players` (sharing the exact `#world`/`#players` bounds) that projects each source card's live 3D position and arcs a glowing beam (matching `targeting()`'s multi-layer additive beam, radiance halos, and 7 traveling sparks) directly to the target `.portrait`'s outer gold ring across 2–8 players, drawer open/closed states, resizes, and all camera angles.
  - Prioritized player portrait/name/counts hit-testing (`playerSideAt`) before 3D card raycasts during arrow drag preview and drop, added `.player.arrow-target` rim highlight feedback while hovering a player target, hardened `Feed` for `target_card_id === -1` player arrows, and matched Practice arrow color-replacement behavior to live games.
- **Verified:** `npm test` (48/48 passing, including `playerArrowCurve` rim/tangent geometry and `Feed` player-arrow tests), `npm run build`, `npm run build:web`, `electron . --check-renderer` (`Table ready`), and Electron screenshots across 2p (drawer closed/open, Cinematic camera) and 4p right-side portrait targeting.

### 2026-12-12 — Coalesced Scryfall Art Batching, 429/5xx Retries & Deck Pre-Warming

- **Root cause:** Drawing many cards sequentially (clicking Deck / `Ctrl+D`) bypassed Scryfall batching and stranded cards on placeholders:
  - In `src/web/art.js`, `flushNameBatch` drained `pendingNameLookups` every 40ms even while a `/cards/collection` request was already in flight, turning rapid draws into N single-card POSTs; HTTP 429/5xx responses were never retried and fell through into per-card `/cards/named` calls, then cached failures for 5 minutes (`failedAt`) with no retry in `src/table.js`.
  - In `app/cache.cjs`, UUID-less cards missing from local XML had no `/cards/collection` batching at all, firing individual `/cards/named` requests across a shared 3-concurrent / 75ms queue with no 429 backoff or retry.
- **Fix (`src/web/art.js`, `app/cache.cjs`, `src/table.js`, `src/ui.js`):**
  - Added in-flight coalescing + debounce/max-wait (`100ms`/`300ms`) `/cards/collection` batching (up to 75 cards/call), split CDN/API queues (`6` concurrent CDN vs `1` concurrent / `110ms` API), `Retry-After`/exponential backoff retries on `429`/`408`/`5xx`/network errors, diacritic-tolerant name matching, and transient vs permanent failure TTLs (`15s` vs `5m`) across both Web and Electron desktop.
  - Prevented `/cards/collection` transient failures from fanning out into per-card `/cards/named` calls, and deduplicated queued collection slices against already-resolved cache entries.
  - Added web deck pre-warming (`prewarmCardNames` / `prewarmDeckXml` in `src/ui.js`) on Practice and server deck load to resolve all unique deck cards in 1–2 batched `/cards/collection` calls up front, plus gentle delayed retries for unresolved textures in `src/table.js`.
- **Verified:** `npm test` (48/48 passing, including new sequential-draw coalescing, 429 retry, transient-cooldown, and desktop batching tests), `npm run build`, `npm run build:web`, and `electron . --check-renderer` (`Table ready`).

### 2026-12-12 — Playmat Centerline & Multi-Seat Board Alignment (2–8 Players)

- **Root causes:**
  - `assets/board.webp` (`1672 × 941`) places its horizontal gold centerline at `y ≈ 448.38` (`z = -0.4184` on the `17.8`-tall plane), while seat rows centered around `-0.525` (2p), `-0.588` (3p tiles), `-0.55` (4p), and `-0.65` (5–8p), and the pulsing teal `heart` sprite sat at `z = 0`.
  - In 2-player mode (`src/layout.js`), `seat 0`/`seat 1` battlefields slightly overlapped across the center (`2.15` / `-3.20` with `halfH = 2.78`), and `grave`/`command` piles used `upperZ = sign * 1.25` (midpoint `0.00`), pushing the opponent's Command Zone and Graveyard across the center line.
  - In 5–8 player mode (`src/table.js`), seat tile heights (`10.92 / rows`) exceeded row pitch (`10.6 / rows`), causing adjacent row frames to overlap.
- **Fix (`src/layout.js`, `src/setting.js`, `src/table.js`, `test/board.test.js`):**
  - Exported `BOARD_CENTER_Z` (`-0.55`) and `boardCenterZ(total)` from `src/layout.js`, unifying the vertical center of 2–8 player layouts around `-0.55`, separating 2p battlefields (`+2.30` / `-3.40`, `halfH = 2.75`) and making 2p `grave`/`command`/`rfg`/`deck` piles strictly symmetric around `-0.55`, adjusting 3p solo seat (`+2.225`) so the tile gap centers on `-0.55`, and tightening 5–8p tile height (`10.2 / rows`) so rows have clean gaps.
  - Grouped the playmat mesh, compass `heart` radiance (anchored at `PLAYMAT_LINE_Z`), candles, coins, and crystals in `src/setting.js` with `update.align(centerZ)` called from `src/table.js` so the playmat's gold centerline and teal gem stay locked to `boardCenterZ(total)` across all player counts.
- **Verified:** `npm test` (45/45 passing, including new 2–8p centerline symmetry & non-overlap test in `test/board.test.js`), `npm run build`, `npm run build:web`, `electron . --check-renderer` (`Table ready`), and visual screenshot inspection across 2–8 players on the `3160480` baseline at `0.5.0`.

### 2026-12-12 — Real Recorded CC0 Tabletop Sound Effects (`assets/sfx/*.mp3`)

- **Recorded CC0 Audio Assets (`assets/sfx/*.mp3`, `assets/sfx/LICENSE.txt`):**
  - Replaced procedural Web Audio synthesis in `src/sfx.js` with 38 trimmed, peak-normalized mono 96 kbps MP3 clips (~180 KB total) curated from Kenney's CC0 1.0 Public Domain packs (_Casino Audio_, _RPG Audio_, and _Interface Sounds_): real card slides, placements, shoves, fan sweep (`untapAll`), deck riffle (`shuffle`), ceramic chip tokens & counter clicks, polyhedral dice throws, metal coins, steel draw (`combat`), paper flips, and clean UI/turn chimes.
- **Pooled Sample Playback & Builds (`src/sfx.js`, `src/index.html`, `scripts/build.mjs`, `scripts/build-web.mjs`, `scripts/serve-web.mjs`):**
  - Switched `createSfx()` to pooled `HTMLAudioElement` playback (`CUE_BANK` with non-repeating variation selection, subtle pitch jitter via `preservesPitch = false`, staggered multi-draw/play hits, and preloading on first interaction) so playback works identically under Electron `file://` and static web builds.
  - Added `media-src 'self'` to both Electron and Web CSPs, copied `assets/sfx/` into `dist/sfx/` and `dist-web/sfx/`, and registered `.mp3` MIME in `scripts/serve-web.mjs`.
- **Verified:** `npm test` (45/45 passing, including `test/sfx.test.js` asserting all 38 MP3 assets exist on disk and play cleanly), `npm run build`, `npm run build:web`, and `electron . --check-renderer` (`Table ready`) on the `2d73e90` baseline at `0.5.0`.

### 2026-12-12 — Procedural Tabletop Sound Effects & Audio Settings

- **Procedural Web Audio Engine (`src/sfx.js`):**
  - Replaced the single sine-wave `chime(hz)` placeholder in `src/ui.js` with a zero-dependency Web Audio foley and alert synthesizer (`createSfx`, `deriveMatchCues`, `zoneCue`) backed by cached white/pink noise buffers, pitch/cutoff micro-randomization, a master compressor, per-cue cooldowns, and local-echo deduplication (`recentLocal` with `echoCount`) so direct tabletop gestures feel instant while opponent actions and server-originated events still play without doubling.
  - Added **Table foley** cues (`draw` with multi-card stagger, `play` card snap + felt thump, `tap`/`untap`/`untapAll` cascade, `shuffle` riffle + pat, `grave`, `exile` shimmer, `tuck`, `flip`, `token`, `counter`, `arrow`/`arrowClear`, `dice` bounce rattle, `coin` metallic ping, `lifeUp`/`lifeDown`) and **Turn & chat alerts** (`myTurn` brass motif, `turn`, `phase` tick, `combat`, `chat`, `gameStart`, `join`, `leave`) across Standalone, Practice, Demo, and Companion modes.
- **Audio Controls (`src/index.html`, `src/style.css`, `src/ui.js`):**
  - Persisted audio preferences under `manticore:audio` in `localStorage` (synced with the HUD `#sound` button and `M` shortcut) and added an **Audio** section to `#settingsDialog` with Sound effects toggle, Master volume slider + preview **Test** button, Table foley toggle, Turn & chat alerts toggle, and **Alert on my turn when muted** override.
- **Verified:** `npm test` (42/42 passing, including new `test/sfx.test.js` covering synthesis, gating, echo deduplication, and `deriveMatchCues`), `npm run build`, `npm run build:web`, and `electron . --check-renderer` (`Table ready`) on the `1a54d68` baseline at `0.5.0`.

### 2026-12-12 — Match Cockatrice `tokens.xml` Token Naming for Cross-Client Art

- **Root cause:** Cockatrice looks up token artwork in `tokens.xml` by `card_name` first (where subtype-named tokens end in `" Token"`, e.g. `Salamander Warrior Token`, `Treasure Token`, while named tokens like `Boo` and emblems omit it). Scryfall omits `" Token"`, causing Cockatrice desktop players to see blank colored rectangles for tokens spawned from Manticore Web or Scryfall fallback.
- **Fix (`src/web/art.js`, `app/cache.cjs`, `src/menus.js`, `app/client.cjs`, `src/web/client.js`):**
  - Added `cockatriceTokenName(name, typeLine)` matching the exact `tokens.xml` rule (`" Token"` appended when `typeLine` starts with `Token` and `name` equals the subtype line after `—`), applied to Scryfall `relatedCards`, `searchTokens`, and `STAPLE_TOKENS` (while aliasing stripped names in `stapleByName`).
  - Preserved exact raw XML `wireName` (including trailing-space disambiguators in `tokens.xml`) when creating related tokens on Electron desktop.
- **Verified:** `npm test` (42/42 passing), `npm run build`, `npm run build:web`, and `electron . --check-renderer` (`Table ready`) on the `8a19bd5` baseline at `0.5.0`.

### 2026-12-12 — Main menu background motion

- Added a slow zoom, shifting forest light, drifting gold specks, and reflections on the crown and earring. The menu controls and frame stay still. CSS pauses the effects behind dialogs and honors reduced motion.
- Verified 36 tests, both builds, and Electron `Table ready` on the `d8c1fd8` baseline at `0.5.0`. Checked both bundles in Electron at sizes from 390 × 844 to 1920 × 800, including still frames with reduced motion, dialog pause, and demo resume by button and backdrop. No new package.

### 2026-12-12 — Related Card & Token Context Menu Actions (Desktop XML + Web Scryfall)

- **Related card/token resolution (`app/cache.cjs`, `app/bridge.cjs`, `app/preload.cjs`, `src/web/art.js`, `src/web/bridge.js`):**
  - Parsed `<related>` and `<reverse-related>` tags (`count`, `count="x"`, `attach="attach"`, `attach="transform"`, `exclude`, `persistent`, plus trailing-space token disambiguation) across `cards.xml`, `tokens.xml`, and `customsets/*.xml`, with Scryfall `all_parts` + DFC fallback for cards absent from local XML.
  - Added browser `relatedCards(name)` in `src/web/art.js` using Scryfall `all_parts` (batched `/cards/collection` part-UUID lookups cached in IndexedDB) and DFC `card_faces` transform support (including `/back/` CDN art resolution).
  - Extended `createToken` in `app/client.cjs` and `src/web/client.js` with optional `targetZone`, `targetCardId`, and `targetMode` (`0` = `ATTACH_TO`, `1` = `TRANSFORM_INTO`).
- **Context menus (`src/menus.js`, `src/ui.js`, `src/style.css`):**
  - Added card-specific related token, emblem, attach-token, variable-count (`X×`), multi-count (`N×`), and DFC transform actions directly to the right-click context menu for both own cards and opponents' visible cards (e.g. `Token: 4/3 Salamander Warrior Token` on `Gor Muldrak, Amphinologist`), plus `Clone as token` (`Ctrl+J`) on visible opponent permanents and local token spawning in Practice mode.
- **Verified:** `npm test` (36/36 passing, including XML/Scryfall `relatedCards` and `formatRelatedLabel` tests), `npm run build`, `npm run build:web`, and `electron . --check-renderer` (`Table ready`) on the `e7f0538` baseline at `0.5.0`.

### 2026-12-12 — Intercept `Ctrl+R` arrow clear & web reload guard

- Moved `Ctrl+R` handling in `src/ui.js` to a capture-phase `keydown` listener when an active tabletop session is open (`!inMenu && activeSession`), preventing browser reloads across live, Practice, and Demo tables (as well as pre-game, spectating, and open dialogs) and clearing local arrows in Practice/Demo alongside live server matches.
- Added a web-only (`window.trice.isWeb`) `beforeunload` confirmation guard in `src/ui.js` while connected and seated in a server match so accidental reloads or tab closes prompt before dropping a live game.
- Verified `npm test` (33/33 passing), `npm run build`, `npm run build:web`, and `electron . --check-renderer` (`Table ready`) on the `937e93f` baseline at `0.5.0`.

### 2026-12-12 — High-resolution menu and tabletop scaling

- Restored the 627 px elf avatar as a dedicated 1254 px menu portrait with built-in imagegen and adjusted the crop. Kept menu typography and player avatars unchanged. The WebGL drawing buffer now follows zoom and display density changes, retaining its existing 2× cap.
- Verified all 33 tests, both builds, and Electron `Table ready` on the `22aab5e` baseline at `0.5.0`. In the local web build, checked 90–200% zoom, emulated 1×/1.5×/2× display changes at fixed window size, the preview drawer, and menus up to 3840 px wide. Menu label pixels matched the baseline at 2000 × 1004. No new package.

### 2026-12-12 — Astrolabe interface

- Applied the approved Astrolabe styling with Vector's labeled phase controls and shortcut hints to the menu, tabletop, deck editor, lobby, and dialogs. The table now resizes around the preview drawer, with picking and box selection using the same canvas bounds.
- Added deck zone tabs, gallery and list views, collapsible type groups, and mana symbols. Visible thumbnails share artwork requests with the preview and printing picker.
- Verified all 33 tests, both builds, and the Electron smoke check (`Table ready`). Checked the offline web demo with 2–8 seats and exercised deck editing, shortcuts, and box selection in Electron with simulated match data. Checked layouts from 840 × 555 to 2560 × 1440. Built from `75071d6` at `0.5.0` without creating a new Windows package.

### 2026-12-12 — Manticore UI theme studies

- Added a [local comparison gallery](docs/theme-study/index.html) with Astrolabe, Vector, and Vellum mockups of the main menu, two-player table, and deck editor. The studies use Manticore's own artwork and demo board. The app remains at `0.5.0` with no runtime changes.
- Checked all nine images, screen selection, zoom, and Escape in Electron at 390, 728, and 1440 pixels. All 31 tests, both builds, and the renderer smoke check (`Table ready`) passed on the `2fea1d7` app baseline.

### 2026-12-12 — Specific Card Printings (Deck Editor + `.cod`/Text) & In-Game Marquee Multi-Select

- **Specific Card Printings (`src/cod.js`, `src/deck.js`, `src/web/art.js`, `src/web/bridge.js`, `app/cache.cjs`, `app/bridge.cjs`, `app/preload.cjs`, `src/index.html`, `src/style.css`):**
  - Preserved `setShortName`, `collectorNumber`, and `uuid`/`providerId` in `.cod` XML and `(SET) 123` / `[SET]` in plain-text import/export (`src/cod.js`), keying deck entries by `(name, print, set, collectorNumber)` so multiple distinct printings of the same card (e.g. mixed basic land arts) stay separate.
  - Added `cardPrints(name)` and batched `resolvePrints(entries)` across both Electron desktop (`app/cache.cjs` reading `<set uuid="..." num="..." picURL="...">SET</set>` from `cards.xml` with Scryfall fallback) and browser (`src/web/art.js` querying Scryfall `unique=prints` & `/cards/collection`).
  - Added a visual **Printing Picker** modal (`#printingDialog`) in the Deck Editor (`#deChangePrintBtn` in the preview pane and per-row `.de-set-badge` buttons) with filter input, thumbnail grid, current-printing highlight, **Apply to 1 copy only** splitting for multi-copy rows, and automatic `(SET) 123` → UUID resolution on deck load and text import.
- **In-Game Marquee Multi-Select & Batch Actions (`src/table.js`, `src/menus.js`, `src/ui.js`, `src/index.html`, `src/style.css`):**
  - Left-click dragging on empty board space when editable draws a translucent marquee box (`#selectionBox`) and highlights all enclosed seat-0 cards (`table`, `hand`, `stack`) with a cyan selection aura; `Shift+click` toggles individual cards, `Shift+drag` adds to selection, `Esc` or clicking empty space clears selection, and `Alt+left-drag` orbits the camera when editable (Demo/Spectator keeps plain left-drag orbit).
  - Enabled batch operations across selected cards: group drag-and-drop (fans onto battlefield columns or drops the entire selection into Graveyard/Exile/Hand/Library/Command Zone), double-click to tap/untap all selected permanents (or play all selected hand cards), multi-card right-click context menu (`openMultiCardMenu` in `src/menus.js`), and multi-card hotkeys (`Ctrl+Del`, `Ctrl+B`, `Ctrl+.`, `Ctrl+,`, `Alt+.`, `Alt+,`, `Esc`).
- **Verified:** `npm test` (31/31 passing, including `.cod`/text printing round-trips and `cardPrints`/`resolvePrints` unit tests), `npm run build`, `npm run build:web`, and `electron . --check-renderer` (`Table ready`).

### 2026-12-11 — Browser Build Support (`dist-web/`) with Desktop-Only Settings Hidden

- **Browser Runtime (`src/web/`):**
  - Created a zero-dependency browser-native Cockatrice v14 stack mirroring the Electron main process behind `window.trice` (`isWeb: true`):
    - `src/web/proto.js` — `Uint8Array`/`DataView`/`TextEncoder` protobuf wire codec matching `app/proto.cjs`.
    - `src/web/auth.js` — Web Crypto (`crypto.subtle` SHA-512, SHA-1, HMAC-SHA256, PBKDF2-HMAC-SHA256) + pure-JS async RFC 7914 `scrypt` verified byte-for-byte against Node OpenSSL at `N=32768, r=8, p=1`.
    - `src/web/feed.js` — ESM port of `Match`/`Feed`.
    - `src/web/client.js` — `WebStandaloneClient` over native browser `WebSocket` (`wss://` / `ws://`), rejecting raw TCP (`4747`) with a browser-friendly message.
    - `src/web/art.js` — Scryfall art/metadata resolver with split queues (`cards.scryfall.io` static CDN 8-way concurrent vs `api.scryfall.com` strict ≤10 req/s with 429 backoff), 40ms micro-batched `/cards/collection` (75 cards/call) for UUID-less cards, persistent browser storage (`Cache` API for image blobs + `IndexedDB` for Oracle text & name→CDN mapping), same-origin `blob:` URLs, and dev-server `/__profile` call telemetry (`dist-web/scryfall-profile.jsonl`).
    - `src/web/bridge.js`, `src/web/bootstrap.js`, `src/web/entry.js` — Installs `window.trice` (`isWeb: true`, `localStorage` server profiles without secret storage, `<input type="file">` `.cod` deck picker, browser fullscreen) before importing `src/ui.js`.
- **Desktop-Only UI Hidden in Browser Mode (`src/ui.js`, `src/lobby.js`):**
  - When `window.trice.isWeb` is true, hides `#menuCompanion` (Watch Cockatrice button), the Connect dialog `.segmented` tab bar & `#paneCompanion`, the `TCP (4747)` option in `#serverTransport`, and `#rememberSecretWrap` (`canSaveSecrets: false`), and defaults custom server ports to `443`.
  - Added capture-phase global `contextmenu` prevention in `src/ui.js` (preserving native menu inside `input`/`textarea`) so the browser's right-click menu never pops up over `#contextMenu` or tabletop overlays.
  - Added double-click / double-tap phase shortcuts in `src/ui.js` (`onPhaseClick`) and made `#phaseButtons` / `#progress` DOM elements persistent across `render()` calls (updating attributes/classes in place instead of `replaceChildren()`) so switching phases mid-double-click never detaches the button between click 1 and click 2.
  - Added bulk Modify Life modal (`#lifeDialog` in `src/index.html`, `src/ui.js`) triggered by middle-clicking seat 0's life portrait (or `Ctrl+L`), with quick `±1/5/10/20` presets, synced exact-total & relative-change inputs, and `Command_SetCounter`.
  - Added Sideboard (`sb`) zone tracking (with opponent privacy + automatic `Command_DumpZone` reveal when opening your own sideboard, since Servatrice treats `sb` as a `HiddenZone`), `Ctrl+F3` hotkey, Table Zones tab, Practice `.cod` `<zone name="side">` loading, and context-menu moves across `app/client.cjs`, `src/web/client.js`, `app/feed.cjs`, `src/web/feed.js`, `src/ui.js`, and `src/menus.js`.
  - Added Commander game detection (`gameTypeNames` / description → `game.commander`) and updated 3D board pile layout (`src/layout.js`): Graveyard moved to upper-left (old Exile spot), Exile placed directly below Graveyard, and Commander games place `stack` ("Command Zone" in Table Zones & menus) on the far left with drag-drop and double-click support.
  - Added full Cockatrice-style game action logging (`app/feed.cjs`, `src/web/feed.js`, `src/ui.js`, `src/style.css`): draws, card moves, taps/untaps, attacks, flips, P/T & annotations, counters, life deltas, tokens, attachments, turns, phases, joins/leaves, and concedes appear in the Table Chat / Game Log without toast-spamming routine actions.
  - Added always-visible **Suggestions** feedback button (`#feedbackBtn` in top HUD nav + `#menuFeedback` on Main Menu) opening the shared Google Doc via `window.trice.openExternal`.
  - Added Cockatrice mana & player counter trackers (`W`, `U`, `B`, `R`, `G`, `C`, `Storm` — relabeled as a wider full-row **Commander Tax** pill in Commander games, plus custom counters) under player portraits (`app/feed.cjs`, `src/web/feed.js`, `src/ui.js`, `src/style.css`): Left-click `+1`, Right-click `−1` (Shift `±5`), Middle-click opens the generalized Modify Counter modal (`#lifeDialog`).
  - Added server profile avatar support (`ServerInfo_User.avatar_bmp` field `7` in `app/proto.cjs` / `src/web/proto.js`, magic-byte sniffed to safe `data:image/*` URIs in `app/feed.cjs` / `src/web/feed.js`), automatically falling back to placeholder portraits when unset.
  - Added Cockatrice right-click drag arrows with live 3D preview arc (`src/table.js`, `src/ui.js`) targeting cards or player portraits: Red default, Green (`Shift`), Blue (`Alt`), Yellow (`Ctrl`), plus `Ctrl+R` to clear all your arrows.
  - Rebranded user-facing UI, window titles, package metadata, and build outputs from **3Dtrice** to **Manticore** (preserving local storage/profile paths so existing saved profiles and cached art remain intact).
  - Made the in-game **Menu** button open `#mainMenu` as a dismissible overlay (`openMenu` / `resumeGame`) without wiping the active game: clicking anywhere outside `.menu-card`, clicking **Return to game**, or pressing `Esc` returns straight to the active table.
  - Added GitHub Pages deployment workflow (`.github/workflows/pages.yml`, `.nojekyll` in `scripts/build-web.mjs`, synced `package-lock.json` to `manticore@0.5.0`) that runs `npm ci` (with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`), `npm test`, `npm run build:web`, and deploys `dist-web/` on push to `master`/`main`.
  - Added Settings modal (`#settingsDialog`, accessible from Main Menu `Settings` & HUD top-nav gear button) with an **Appearance → Playmat grid** toggle (`manticore:playmatGrid` persisted in `localStorage`) rendering a single-draw-call translucent stylized 3D playmat overlay (`src/table.js`) aligned with `src/layout.js` (battlefield rows, corner brackets, Library/Graveyard/Exile/Command Zone frames, 2p centerline, and Hand Zone drop boundary across 2–8 players).
  - Added **Deck Editor** (`src/cod.js`, `src/deck.js`, `#deckEditorDialog`, `#deckTextDialog`) handling Cockatrice `.cod` XML open/save (`window.trice.saveDeck`), plain-text import/export (Moxfield/Archidekt/MTGO/Arena syntax), live card search (`window.trice.searchCards` — local `cards.xml` on Electron desktop with Scryfall fallback, Scryfall `/cards/search` on browser), Mainboard/Sideboard management grouped by type, live art/Oracle preview, mana curve chart, and direct launch into Practice or active pre-game server matches.
- **Web Build & Dev Server (`scripts/build-web.mjs`, `scripts/serve-web.mjs`, `package.json`, `.gitignore`):**
  - Added `npm run build:web` (static bundle in `dist-web/` with web CSP allowing `wss:`/`ws:` + Scryfall) and `npm run dev:web` (local static server at `http://127.0.0.1:3000`). Electron `src/index.html` keeps its strict `default-src 'none'` CSP untouched.
- **Verified:** `npm test` (27/27 passing, including new `test/web.test.js` byte-for-byte scrypt/proto/WSS/art/bridge suite), `npm run build`, `npm run build:web`, `electron . --check-renderer` (`Table ready`), and a preload-free Chromium HTTP verification of `dist-web/` confirming zero console errors and all desktop settings hidden.

### 2026-12-11 — Toggleable Hovered Card Preview Drawer + Library Sort/Filter + Drag-to-Pile + Modal Menu Fix

- **Left-side phase & turn rail (`src/index.html`, `src/style.css`, `src/ui.js`):**
  - Moved phase switching and pass-turn controls to a basic vertical left-edge rail (`#phaseRail`: all 11 Cockatrice phases `Untap`–`End` + `Next` and `Pass` buttons) and offset left-side seat portraits (`#hud.has-phase-rail`) so they don't overlap. Styled simply for a later visual pass.
- **Repeating hover animation fix (`src/ui.js`, `src/table.js`):**
  - Root cause: background room/lobby `server:state` updates triggered `onStateChange` → `render(true)` → `table.set(..., true)`, which snapped every hovered/dragged card back to its rest pose multiple times per second on busy servers, causing the hover lift/scale animation to replay continuously even with a stationary mouse.
  - Fixed by only refreshing HUD in `onStateChange` during pre-game (`!game.started`, with `instant = false`) and preserving the current animated pose in `table.set()` for any hovered/dragged card whose destination didn't change.
- **Hovered Card Preview Drawer (`app/cache.cjs`, `src/index.html`, `src/style.css`, `src/ui.js`):**
  - Extended `cardMeta` IPC with `manacost` and full Oracle `text` from `cards.xml` / `tokens.xml` / `customsets/*.xml`.
  - Added a toggleable right-side `#cardDrawer` (top-nav icon or `I` shortcut, open state & mode persisted in `localStorage`) with **Both / Art / Text** display modes showing the last hovered visible card's high-res art, mana cost, type line, P/T, live board status (tapped, attacking, counters, annotation), and Oracle rules text without blocking tabletop interactions.
- **Modal context menu inertness fix (`src/menus.js`):**
  - Reparented `#contextMenu` (`popover="manual"`) inside the topmost open modal `<dialog>` before calling `showPopover()` (returning it to `document.body` on close) so modal inertness never blocks clicks inside `#deckViewDialog` or `#library`.
- **Cockatrice-style Library Viewer (`app/cache.cjs`, `app/bridge.cjs`, `app/preload.cjs`, `src/index.html`, `src/style.css`, `src/menus.js`):**
  - Exposed `cardMeta(names)` IPC returning `maintype`, `type`, `cmc`, and `colors` from `cards.xml` / `tokens.xml` / `customsets/*.xml`.
  - Added Sort (`Library order`, `Name`, `Type`, `Mana value`, `Color`), Type filter, Color filter pills (`All`, `W`, `U`, `B`, `R`, `G`, `M`, `C`), **Group** section headers, and **Shuffle on close** (auto-checked for full library views, off for top/bottom N).
- **Drag onto Deck / Graveyard / Exile (`src/layout.js`, `src/table.js`, `src/ui.js`):**
  - Added `seatPileSpots()` + `dropZoneAt()` combining raycast hit detection (excluding the dragged card) and pile-slot bounds so dragging a card over seat 0's Graveyard, Exile, or Deck moves it to Graveyard, Exile, or **Top of Library** (`x: 0`), even when a pile is currently empty.
- **Verified:** `npm test` (21/21 passing, with new `dropZoneAt` 2–8p and `getCardMeta` assertions), `npm run build`, and `electron . --check-renderer` (`Table ready`).

### 2026-12-11 — On-Demand Scryfall Art & Token DB + Full Right-Click Context Menus + Library Viewer

- **Card & Token Art Upgrade (`app/cache.cjs`, `app/bridge.cjs`, `app/preload.cjs`, `app/client.cjs`):**
  - Merged all printings (`uuid` + `picURL`) across `cards.xml`, `tokens.xml`, `customsets/*.xml`, and local `pics/CUSTOM` + `pics/downloadedPics`.
  - Added token name aliasing (e.g., `"Treasure"` ↔ `"Treasure Token"`), searchable `tokens` IPC (`window.trice.tokens`), and `card_provider_id` support in `Command_CreateToken`.
  - Added politely rate-limited on-demand Scryfall image downloading in the main-process cache worker (saving to `<profile>/art-cache`, keeping renderer CSP strict).
- **Token Picker, Library Viewer & Right-Click Context Menus (`src/menus.js`, `src/index.html`, `src/style.css`, `src/table.js`, `src/ui.js`, `app/proto.cjs`):**
  - Added `Response_DumpZone` + `dumpZone()` IPC and searchable `#deckViewDialog` (`View library` `F3`, `View top N` `Ctrl+W`, `View bottom N` `Ctrl+Shift+W`, shuffle, and move cards directly out of the library).
  - Upgraded `#tokenDialog` with live searchable autocomplete from `tokens.xml` + `customsets/*.xml` (auto-filling name, P/T, color, and `providerId`).
  - Added Top-Layer (`popover="manual"`) right-click context menus (`#contextMenu`) across the **Deck**, **Hand cards**, **Battlefield cards** (including Tap/Untap, Attack, Doesn't untap, Flip, ±/Set counters, Set P/T with ±1 helpers, Set annotation, Attach/Unattach, Clone as token `Ctrl+J`, zone moves), **Graveyard & Exile piles**, **Zone Browser cards** (`#library`), and **Library Viewer cards** (`#deckViewDialog`).
- **Verified:** `npm test` (21/21 passing), `npm run build`, and `electron . --check-renderer` (`Table ready`).

### 2026-12-11 — Hand Zone Ergonomics, Hover Fix, Roll Dice Modal & Cockatrice Hotkeys

- **Hand zone & hover fix (`src/layout.js`, `src/table.js`, `src/ui.js`):**
  - Widened separation between seat 0's battlefield back row (`z ≈ 4.0`) and hand arc (`z = 6.72`), pulled default camera framing back slightly (`26.2`), and removed the `-0.84` z-shift on hovered hand cards that caused a raycast hover/unhover oscillation loop.
  - Added `isHandDrop()` so dragging a card from the battlefield down to the hand area moves it into `hand` (`Command_MoveCard`), and releasing a dragged hand card inside the hand area cancels cleanly instead of accidentally playing it. Bumped drag threshold to `10px`.
- **Cockatrice-aligned controls (`src/table.js`, `src/ui.js`, `src/index.html`, `src/style.css`):**
  - Added double-click to tap/untap permanents on the battlefield and double-click to play cards from hand (while preserving single-click card inspection and right-click tap).
  - Replaced the hardcoded `d20` button with a **Roll dice** modal (`#rollDialog`) with quick presets (`Coin d2`, `d4`–`d100`) plus custom sides and dice count.
  - Added Cockatrice default hotkeys: `F5`–`F10` phases, `Tab`/`Ctrl+Space` next phase, `Ctrl+Enter` pass turn, `F11`/`F12` life `−1`/`+1`, `F4` graveyard, `Shift+Enter` table chat, `Ctrl+U/D/E/Shift+D/S/M/T/I`, and hovered-card shortcuts (`Ctrl+Del` graveyard, `Ctrl+B` bottom of library, `Ctrl+.`/`Ctrl+,` counters, `Ctrl+P`/`Alt+N` inspect/edit).
- **Verified:** `npm test` (20/20 passing, including hand/battlefield drop separation across 2–8 seats), `npm run build`, and `electron . --check-renderer` (`Table ready`).

### 2026-12-11 — Phase 2: Two-Way Basic Gameplay Commands Live

- **Protocol & Feed (`app/proto.cjs`, `app/feed.cjs`):**
  - Added full protobuf schemas for basic gameplay commands (`shuffle`, `mulligan`, `roll_die`, `undo_draw`, `flip_card`, `attach_card`, `create_token`, `create_arrow`, `delete_arrow`, `set_card_counter`, `inc_card_counter`, `inc_counter`, `set_counter`, `dump_zone`, `unconcede`) plus `Event_RollDie` and `Event_Shuffle`.
  - Exposed Cockatrice IDs (`meId`, `cardId`, `ownerId`, `lifeId`, `faceDown`, `locked`, arrow `id`/`ownerId`) and an in-game `log` (`Event_GameSay`, `Event_RollDie`, `Event_Shuffle`) in `Match.view()` for standalone matches.
- **Client & IPC (`app/client.cjs`, `app/bridge.cjs`, `app/preload.cjs`):**
  - Added typed command methods on `StandaloneClient` and exposed them under `window.trice.game.*`.
- **3D Tabletop & HUD (`src/layout.js`, `src/table.js`, `src/ui.js`, `src/index.html`, `src/style.css`):**
  - Enabled interactive standalone play (`editable: () => !live || canPlay()`) with `worldToGrid()` mapping 3D card drops to Cockatrice `(gx, gy)` slots, plus own face-down permanent interaction.
  - Wired direct 3D actions (click deck to draw, right-click to tap/untap, drag to play/reposition, Shift+drag to toggle arrows), full Card Inspector actions (tap, attack, flip, lock untap, +/- counters, inline P/T & annotation editor, zone moves to hand/grave/exile/top or bottom of deck), clickable phase diamonds + Next Phase / Pass Turn buttons, +/-1 (±5 with Shift) life controls on seat 0, footer action bar (Untap, Draw, Shuffle, Token, d20, Chat, More → draw N / mulligan / custom die / undo draw / concede), and Cockatrice-style `Ctrl+U/D/S/I/Space/Enter` shortcuts.
- **Verified:** `npm test` (19/19 passing), `npm run build`, and `electron . --check-renderer` (`Table ready`).

### 2026-12-11 — Host Force-Start (`Start now`) & Pre-Game Seat Ready Indicators

- **Root cause:** Servatrice (`Server_Game::doStartGameIfReady`) only auto-starts on `ready: true` once `player_count === max_players`. Creating a 4-player game with 2 players required the host to send `Command_ReadyStart { ready: true, force_start: true }`.
- **Implemented:**
  - Added `forceStart` support to `readyStart(gameId, ready, forceStart)` across `app/client.cjs`, `app/bridge.cjs`, `app/preload.cjs`, and `src/lobby.js`, plus a host-only **Start now** button (`#forceStartBtn`) in the pre-game bar (`src/index.html`, `src/style.css`, `src/ui.js`).
  - Tracked per-player `ready_start` and `deck_hash` in `Match` (`app/feed.cjs`) so seat HUD labels show `No deck` / `Deck` / `Ready` and the top banner displays `<seats>/<maxPlayers> seats · <n> ready` before game start.
- **Verified:** `npm test` (17/17 passing, including `force_start` wire assertion), `npm run build`, and `electron . --check-renderer` (`Table ready`).

### 2026-12-11 — Fix `Command_DeckSelect` `RespNameNotFound` Bug

- **Root cause:** `app/client.cjs` serialized `deck_id: -1` inside `Command_DeckSelect`. In Servatrice (`Server_Player::cmdDeckSelect`), `cmd.has_deck_id()` is checked before `cmd.deck()`, causing the server to look up remote deck ID `-1` and return `RespNameNotFound` ("User or target not found").
- **Fix:** Omitted `deck_id` when submitting local `.cod` XML in `selectDeck()` (`app/client.cjs`) and added a regression check in `test/client.test.cjs`.
- **Verified:** `npm test` (17/17 passing), `npm run build`, `electron . --check-renderer` (`Table ready`).

### 2026-12-11 — Functional Main Menu Default + Safe HTML MOTD + Port 443 Default

- **Live verification:** Successfully connected to Rooster Ranges (`server.cockatrice.us:443` via WSS, protocol v14, server `3.2.0`), authenticated, auto-joined Magic room (203 players / 70 games), and measured live latency.
- **UI & Startup Fixes:**
  - Replaced auto-starting into the Demo match with a functional **Main Menu** landing screen (`#mainMenu` in `src/index.html`, `src/style.css`, `src/ui.js`) offering Connect to Server (or Open Server Lobby / Disconnect once connected), Open Deck (Practice), Watch Cockatrice, Demo Match, Controls, and Fullscreen. Updated `--check-renderer` in `app/main.cjs` accordingly.
  - Sanitized and rendered Cockatrice HTML MOTD (`Event_ServerMessage`) in the lobby banner (`src/lobby.js`, `src/style.css`) with allowlisted formatting tags and external `http(s)` link opening via `shell.openExternal` (`openExternal` IPC in `app/bridge.cjs` / `app/preload.cjs`).
  - Changed the Rooster Ranges server preset default port to `443` (`app/auth.cjs`, `src/index.html`) so `auto` transport connects over WSS out of the box.
- **Verified:** `npm test` (17/17 passing), `npm run build`, and `electron . --check-renderer` (`Table ready`).
- **Note:** Main Menu styling is intentionally minimal/functional for a later visual redesign pass.

### 2026-12-11 — Standalone Client Phase 1 (Protocol, Auth, Lobby) + `v0.1` Tag + `0.5.0` Build

- **Baseline:** Committed and tagged existing read-only companion state as `v0.1` (`f0e3d9c`).
- **Direction:** Pivoted from read-only Qt-stderr log tailing toward a standalone Cockatrice v14 client supporting two-way play, starting with networking, authentication, server menus, and lobby management.
- **Implemented:** Zero-dep protobuf wire codec (`app/proto.cjs`), Cockatrice 3.1.2 auth/scrypt crypto (`app/auth.cjs`), TCP/WebSocket client (`app/client.cjs`), DPAPI-encrypted server profile store (`app/store.cjs`), IPC bridge + shared `Feed.packet()` integration, Connect/Auth & Server Lobby UI (`src/lobby.js`, `src/index.html`, `src/style.css`, `src/ui.js`), and pre-game controls (`Load deck`, `Ready`, `Leave`).
- **Verified:** `npm test` (17/17 passing, including mock TCP Servatrice E2E tests), `npm run build`, `electron . --check-renderer`, and packaged `D:\3dtrice\builds\3Dtrice-0.5.0\3Dtrice.exe --check-renderer`.
- **Docs:** Added `AGENTS.md` and `HANDOFF.md` for cross-run continuity.
- **Next:** Test `3Dtrice-0.5.0` against a live Cockatrice server, commit/tag `v0.2` once happy, then start Phase 2 (two-way in-game tabletop commands).

---

## 1. Current State Summary

[Card menus](src/menus.js) offer **View related cards** and **Token: Transform into** with the other face's printed stats. Owned cards stay on the battlefield or stack, or enter the battlefield from hand, graveyard or exile. Opponents' visible cards produce an untargeted copy. Desktop Ctrl+Shift+T runs the single relation or **All tokens**.

Follow [Patch notes and versions](AGENTS.md#patch-notes-and-versions) for each push to master. Run `npm run release` with player-facing notes on the merged result before verification. Both menus bundle [the same history](releases.json). The Pages workflow checks the version increment against the merge's first parent.

[Commander entrances](src/commander-overlay.js) use a separate WebGL2 canvas for the glass, capped at 2.4 MP. Canvas 2D handles the fallback. Reduced motion skips the capture and 3D pass and fades the artwork in place. Use the preview in Settings to replay the effect.

[Scenery](src/model-materials.js) shares one HDR probe per illustrated mat and two data atlases. See [ART.md](ART.md) for the optional offline bake. [Bloom](src/bloom.js) uses a separate HDR buffer capped at half resolution and 1024 px on its long side. Coarse pointers and devices without stencil or float render targets use the direct path. Card faces stay unlit, with an additive sleeve reflection only on visible hovered or dragged fronts. Reduced motion skips deal flights, tap springs, drag tilt, landing sparks and camera impacts.

Enhanced scenery is off by default and available on the desktop bloom path. It reuses opaque depth for GTAO and mirrors only the shores of Ghostlight and Corsair’s Chart. The [frame budget](src/frame-budget.js) samples GPU time when available and adapts effects before reducing canvas supersampling. Card faces stay on the antialiased canvas. [Spatial foley](src/sound-field.js) follows projected positions after audio unlock. Playmat ambience defaults off and follows the effects mute, master volume and table visibility.

[Sharing](README.md#sharing-a-table) sends a public table to a local display over BroadcastChannel. The QR viewer signs in to Cockatrice as a separate spectator. All shared views show hand counts, five-second card previews and a feed of up to 100 recent table chat messages and public events. Individual hand cards stay out of the display model. Apple screen mirroring starts in Control Center.

[Tabletop card controls](src/table.js) leave single clicks and taps free of popups. Double-click or double-tap to play or tap a card. Use middle-click or choose **Inspect card** from the context menu for details.

[Battlefield layout](src/layout.js) groups attached cards across seats before placing the host. Nested attachments stay below their parent, with exposed edges for inspection and selection.

The [seat frame](src/layout.js) highlights the active player’s board in their portrait color across 2–8 seats. It clears when there is no active turn and stays visible after the turn notice fades.

[Card stats](src/card-stats.js) fall back to printed P/T when the game supplies no explicit value. Clearing a manual override restores printed stats. Hidden cards omit stats, and Demo faces retain their painted stats.

[Annotations](src/annotation.js) appear in white on black on battlefield and visible command zone or stack cards. Face-down permanents can show public notes. Demo flavor text stays off the labels.

[Playmats](README.md#playmats) use `manticore:playmat` in local storage. The optional [grid](src/table.js) uses outlined gold guides across all themes and follows the seat layout. The [prop targets and effects](src/playmat-effects.js) share the scene clock and follow the models. Reduced motion freezes decorative animation and disables prop hits. The [rim](src/playmat-geometry.js), [terrain](src/terrain.js) and [animated props](src/scenery.js) surround the same flat card plane. [Scenery materials](src/model-materials.js) share local texture sheets and a reflection map. Summer Mill uses a [shared channel profile](src/mill-stream.js) for the water and banks. Its [instanced plants](src/mill-plants.js) and their shadows sway on the same clock as the stream. Frostfall’s [continuous mountain shoreline](src/frost-shore.js) follows an asymmetric rim that extends behind the rear peaks. The lake stays level out to the wall. Its [surface shader](src/scenery.js) moves refracted light and bubbles under fixed ice fissures. The [snowman and icicle](src/frostfall.js) use elapsed time for their interaction sequences even when the renderer caps its animation step. Each illustrated mat loads one [panoramic sky](src/skybox.js) with a 120° repeating landscape and weather driven by the scene clock. Corsair’s Chart uses frayed parchment under [islands and harbor towns](src/corsair.js), [sculpted cliffs](src/chart-cliffs.js), [animated breakers and falls](src/chart-water.js) and a [kraken](src/kraken.js) with a sculpted mantle and tap targets along its arms. Caldera’s [volcanoes](src/caldera.js) erupt on the third tap. Its [lava falls](src/caldera-flows.js) follow the same cross sections as their banks and spill over four low points in the rim. The [western lava lake](src/caldera-lake.js) has two independently tappable upwellings. Ghostlight’s [castle](src/ghostlight-castle.js) surrounds a flat court with [three roaming ghosts](src/ghostlight-spirits.js). Its [bell tower](src/ghostlight-belfry.js), [iron gate and tomb](src/ghostlight-approach.js) and [winged fountain](src/ghostlight-fountain.js) frame the near edge. The wide table camera leaves room for the bell and gatehouse. Switching to felt releases the sky and texture sheets. [ART.md](ART.md#playmats) records the original texture prompts.

The camera checks battlefield corners and pile centers against the visible table. A cropped view groups every seat when centered between battlefields. Zoom out or press Home to restore the usual portraits.

[Seat controls](src/life-controls.js) separate avatar focus from life adjustments. Life totals support left, right and middle clicks for your own seat in live play and all seats in Practice.

The [board layout](README.md#board-layout) is stored in `manticore:boardLayout` for the viewing seat only. Practice keeps original mat coordinates across seat rotations. Live commands use the existing Cockatrice grid. [Card transfers](src/card-moves.js) use the destination seat’s player ID. Servatrice restricts ordinary changes of control to a public zone with coordinates (the battlefield).

The [turn notice](src/turn-notice.js) and [match sounds](src/sfx.js) share turn and phase detection. A combined change prioritizes the player's name and shows the phase above it. The notice respects reduced motion and leaves the table clickable.

The [landscape iPad controls](README.md#landscape-ipad) use touch capability even when a trackpad is attached. F toggles fullscreen or fit mode when the browser cannot enter fullscreen. One finger pans empty space unless Select is on. Mouse and trackpad drags still box-select. A half-second hold opens the tabletop menu. Two fingers take over camera control until both lift.

Commander is the only supported deck format. See [the deck guide](README.md#build-a-commander-deck). The [library](src/deck-library.js) persists decks in `<profile>/decks.json` on desktop (surviving version updates, with automatic IndexedDB migration) and IndexedDB on web, supporting recursive folder imports (`.cod`, `.txt`, `.dec`) and direct deck picking from the main menu, Practice, pre-game lobby, and editor. Cockatrice files and server submissions keep the main and side zones for playable cards and commanders. Card tags and Considering stay in local storage and text exports. [Opening hands](src/opening-hand.js) handle single-commander placement and mulligans. Use Ctrl+F3 for multiple reserved cards in live play.

Each agent works in its own checkout, installs its own dependencies and adds the handoff entry when merging. A successful push to `master` starts the Pages deployment.

The main menu, game header and deck editor share the transparent [Fanged M](assets/icon.svg). The Windows executable, Electron window and browser favicon use the same artwork on a rounded navy tile generated by [the icon renderer](scripts/windows.mjs).

Main menu music defaults off. The menu button, M and Settings toggle [The Hollow Crown](assets/music/the-hollow-crown.mp3) and save the choice in `manticore:audio`. At the table, M controls sound effects.

The Electron and web builds use Astrolabe with Vector's labeled phase strip and shortcut hints. Both animate the [menu portrait](assets/menu-portrait.webp) when motion is allowed and adapt board rendering to the current display density. The [hair animation](src/menu-hair.js) uses a transparent WebGL layer over the original portrait, which stays visible if the layer is unavailable. The [original design studies](docs/theme-study/index.html) remain available for reference.

We pivoted from the read-only Qt-stderr log companion (`v0.1`) toward a **standalone Cockatrice v14 client** capable of full two-way interactions.

### Completed (Phase 1 — Protocol, Auth, Menus & Lobby)

1. **Binary Protobuf Codec (`app/proto.cjs`)**
   - Zero-dependency Protobuf wire encoder/decoder matching Cockatrice 3.1.2 (`libcockatrice_protocol/pb`).
   - Supports varints, negative 32-bit enums (e.g. `RespNotConnected = -1`), ZigZag `sint32`, proto2 extensions, repeated fields, and graceful skipping of unknown wire tags.
   - Includes schemas for session/auth, rooms, lobby games, room chat, all mirrored `GameEvent` types, and foundational `GameCommand` types (`deck_select`, `ready_start`, `leave_game`, `game_say`, `concede`, `draw_cards`, `move_card`, `set_card_attr`, `next_turn`, `set_active_phase`).

2. **Cockatrice Auth & Crypto (`app/auth.cjs`)**
   - Exact match for `passwordhasher.cpp` / `remote_client.cpp` / `featureset.cpp`:
     - Guest / unregistered login
     - Legacy 1000-round SHA-512 (`salt + base64(sha512^1000(salt + password))`)
     - Scrypt (64-byte verifier, `N=32768, r=8, p=1` defaults, parameter sanity bounds) + HMAC-SHA256 challenge-response (`$challenge$<nonce>$<mac>`)
     - Automatic legacy-to-scrypt migration (`Command_SubmitPasswordVerifier`) with downgrade protection
     - SHA-1 per-host `clientid` and Cockatrice's 14 default `clientfeatures`
   - Presets for Rooster Ranges (`server.cockatrice.us`), Tetrarch (`mtg.tetrarch.co`), Chickatrice (`mtg.chickatrice.net`), and Local Servatrice (`127.0.0.1`).

3. **Standalone Network Client (`app/client.cjs`)**
   - Supports both **TCP** (4-byte big-endian framing, v14 empty handshake frame, 60-byte `<?xm` banner skip) and **WebSocket** (`ws://` / `wss://` to `/servatrice`).
   - Full connection/auth/register/activate state machine, `cmd_id` request-response tracking with timeouts, 15s keepalive pings with latency measurement, room auto-join, room chat, game list updates, create/join/spectate games, and pre-game `selectDeck` / `readyStart` / `leaveGame`.
   - Emits `game-packet` events directly into `Feed.packet()` (`app/feed.cjs`), reusing the existing `Match` board-state engine.

4. **Encrypted Saved Profiles (`app/store.cjs`) & IPC Bridge (`app/bridge.cjs`, `app/preload.cjs`, `app/main.cjs`)**
   - Persists `baseClientId` and server profiles in `<profile>/servers.json`.
   - Encrypts remembered passwords / scrypt verifiers via Electron `safeStorage` (Windows DPAPI).
   - Preserves existing Watch-Cockatrice companion, Practice, and Demo modes alongside the new `window.trice.server.*` API.

5. **Auth Menus & Server Lobby UI (`src/index.html`, `src/style.css`, `src/lobby.js`, `src/ui.js`)**
   - **Connect modal**: tabbed between **Server client** (presets, saved profiles, host/port/transport, sign-in/register/activate, remember login) and **Watch Cockatrice**.
   - **Server Lobby modal**: server info, MOTD, ping, rooms sidebar, online users list, filterable games list, Create Game dialog (with room game types), Password dialog, live room chat, and active-game jump/leave bar.
   - **Pre-game footer bar**: when seated in a standalone match before game start, shows `Load deck` (`.cod` picker → `Command_DeckSelect`), `Ready` toggle (`Command_ReadyStart`), and `Leave` (`Command_LeaveGame`).

6. **Verification**
   - `npm test`: **17/17 passing** (including `test/client.test.cjs` with a real local TCP mock Servatrice server covering v14 banner handshake, scrypt challenge-response auth, auto-join room, chat, game join, deck select, ready, leave, and `Feed` board sync).
   - `npm run build`: succeeds cleanly.
   - `electron . --check-renderer` and `D:\3dtrice\builds\3Dtrice-0.5.0\3Dtrice.exe --check-renderer`: both exit `0` (`Table ready`).

---

## 2. Known Gaps & Things to Verify Live

- Verify Transform with two connected clients, including an attached permanent with counters and a nondefault printing.
- Check first-cast latency, frame pacing and adaptive resolution on integrated GPUs and physical phones. Verify stereo direction, the ambience toggle, sleeve reflections and card movement on touch hardware. Touch checks so far used Chromium emulation.
- Test AirPlay on a physical iPhone or iPad and Apple TV, including switching out of public view. Check QR login, a password-protected game and spectator reconnect against a live server. Check feed and card readability on a TV and over a compressed Discord stream.

- Cross-player control changes have simulated coverage. During the next live Cockatrice match, compare both clients’ stacking order when giving away and returning a permanent with multiple attachments. Check hover and selection on each client.
- Check prop tap accuracy, frame pacing and battery use on physical phones, especially with Ghostlight’s bats, fountain and translucent robes, Caldera’s falls, the sky visible behind Frostfall’s lake and mountains or Summer Mill’s vegetation in eight-seat games.
- Physical iPad Safari still needs a pass with an attached keyboard, with and without a trackpad. Check browser-reserved shortcuts, the system touch callout and fullscreen transitions.
- With music enabled, browsers can require interaction before playback starts. The menu retries automatically on a click, tap or keypress. Physical mobile devices still need a check.
- Very large displays still enlarge the 1254 px portrait. Display changes were emulated in Chromium. Check menu motion and portrait sharpness on physical mixed-DPI monitors.
- Deck checks depend on available card metadata and cover common pairing and copy rules. Verify unusual cards and cold-cache imports. Browser cross-origin restrictions can prevent Archidekt fetches. Paste exported lists for Moxfield or if a URL fails. The library is local to the app profile.
- Practice pods are local hot-seat sessions. Tax assumes a move from the command zone to the battlefield is a cast, with manual corrections. Automatic commander placement and opening draws have been tested with simulated server events only.
- **Live public server verification**: Rooster Ranges (`server.cockatrice.us:443` WSS) login, auto-join room, and game list verified live. Joining/creating a match and playing a full round live is next to exercise.
- **WebSocket automated test**: `openWebSocket()` is now verified live against Rooster Ranges over WSS, though `test/client.test.cjs` still tests TCP only.
- T3's worktree default is project-local. Agents in other environments follow the manual setup in [AGENTS.md](AGENTS.md). A busy or dirty primary checkout can lag behind `origin/master`.
- **Electron 45 deprecation log**: `safeStorage.isEncryptionAvailable()` prints a deprecation warning in stderr (Electron 45 recommends `isAsyncEncryptionAvailable` in future versions); harmless right now.
- **Two-way gameplay live testing**: All Phase 2 basic gameplay commands are implemented and verified against the mock Servatrice server, ready for live playtesting between 3Dtrice and Cockatrice.
- **Advanced tabletop commands (Phase 3 candidates)**: Library search / scry (`Command_DumpZone` + reveal/top-of-deck view), attaching auras/equipment (`Command_AttachCard` drag/UI), multiple counter colors/types on cards, commander damage / custom player counters, commander reserve and game reset, and card right-click context menu.

---

## 3. Next Steps (Phase 2 — Two-Way In-Game Tabletop Actions)

Repeat the eight-seat captures on integrated graphics. On an RTX 3080 at 1984 × 1116, five warmed batches of 16 frames each gave median frame times of about 6.7 ms on Ghostlight and 6.6 ms on Caldera at default settings. With GTAO and reflections the medians were 9.6 and 7.1 ms, respectively, before the final vignette. These are offscreen throughput measurements. Keep the printed faces sharp.

During the next mobile table check, cast a commander and check the landing after rotating the screen. Tap the windmill, each moving ghost, the bell above the spiral stair, a lava pit, both lake vents, each Caldera summit three times, the kraken’s head and arms and both Frostfall props, then pan and pinch from the same spots to check gesture handling. Check the larger rear range and the far hand at different zoom levels and confirm reduced motion freezes the lake and sky. Switch between Summer Mill, Frostfall and felt with the grid enabled and confirm that card annotations and zone guides stay legible.

Prioritize Commander playtesting with real partner decks, battlefield transfers, long names and 2–8 seats. Exercise solo and partner reserves, free redraws and London bottom order with another Cockatrice client, including a four-player game on iPad. Pricing is deferred.

For the next independent task, fetch `origin/master` before editing and reuse the worktree assigned to that task.

During the next live playtest, check first-tap playback and volume on mobile, confirm music pauses when joining a live table, and check the timing of turn and phase notices when passing quickly.

**UI playtest** — Check a live multiplayer table with the preview open, including readable seat labels, phase changes, and card selection after moving between displays. Reopen the menu and resume the live game on the second display. Try the editor with a large deck containing several printings of one card.

The transport, auth, lobby, and generic `client.sendGameCommand(gameId, cmd)` pipeline are already in place. To make live standalone games fully playable on the 3D table:

1. **Expose Cockatrice IDs in `Match.view()` (`app/feed.cjs`)**
   - Add `cardId: c.id` and `ownerId: p.id` on each card object returned by `Match.view()`, plus `meId: this.me` on the match view. (Currently only synthetic `uid` and seat index `side` are exposed.)
   - Track `deck_hash` / `ready_start` per player in `Match` so the pre-game table can display who has loaded a deck and who is ready.

2. **Add remaining outbound GameCommand schemas (`app/proto.cjs`) & IPC (`app/client.cjs`, `app/bridge.cjs`, `app/preload.cjs`)**
   - Already defined in `proto.cjs`: `draw_cards` (1006), `set_card_attr` (1013), `ready_start` (1016), `concede` (1017), `next_turn` (1022), `set_active_phase` (1023), `move_card` (1027), `deck_select` (1029), `leave_game` (1001), `game_say` (1002).
   - Add schemas for: `shuffle` (1003), `mulligan` (1004), `roll_die` (1005), `undo_draw` (1007), `flip_card` (1008), `attach_card` (1009), `create_token` (1010), `create_arrow` (1011), `delete_arrow` (1012), `set_card_counter` (1014), `inc_card_counter` (1015), `inc_counter` (1018), `set_counter` (1020), `dump_zone` (1024).
   - Expose a clean IPC surface under `window.trice.game` (or `window.trice.server.gameCommand(...)`).

3. **Wire 3D tabletop interactions (`src/ui.js`, `src/table.js`, `src/layout.js`)**
   - Enable `editable: () => !live || Boolean(game.interactive && game.started && !game.spectating)`.
   - Route interactions when `live && game.interactive` instead of mutating local state directly (let the server broadcast the authoritative `Event_*` back):
     - Right-click card → `set_card_attr` (`AttrTapped`)
     - Click own deck → `draw_cards` (`number: 1`)
     - Drag card (hand → battlefield, battlefield → battlefield, or inspector → grave/exile/hand/deck) → `move_card` (converting 3D drop coordinates to Cockatrice grid `(x, y)` coordinates)
     - Shift+drag between cards/players → `create_arrow` / `delete_arrow`
     - Card inspector buttons → tap/untap, `+1/-1` counter (`inc_card_counter`), flip (`flip_card`), move to graveyard / exile / hand / top or bottom of library
     - HUD controls → phase bar clicks (`set_active_phase`), next turn button (`next_turn`), untap all (`set_card_attr` without `card_id`), shuffle, mulligan, roll die, concede, and an in-game chat/log drawer (`game_say` + `Event_GameSay`).
