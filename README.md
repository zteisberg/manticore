<img src="assets/icon.svg" width="64" height="64" alt="">

# 3Dtrice

A Windows 3D tabletop companion for Cockatrice. Open **3Dtrice.exe** in the latest build folder and keep the other files beside it. The opening table is a four-player demo with original art. Pick two through eight seats in the lower left.

## Try a table

- **Demo match** — Space plays or pauses a sequence. The arrows step between moments. Drag a face-up card, right-click to tap it, shift-drag from one card to another to target, and click a deck to draw. Click a card to inspect it and change counters. Each new moment resets your edits.
- **Practice** — Choose the player count first, then **Connect → Open deck**. Select a Cockatrice .cod file. The viewer shuffles the main zone, deals up to seven cards and keeps the other seats as examples. Click your deck to draw or use **Redeal** to start over. Edits are temporary. The viewer does not apply game rules.
- **Live** — Close the regular Cockatrice window before starting. Choose **Connect**, select **Include online games** only if needed, then **Launch Cockatrice**. Start a local game or join a game in the newly launched client. Continue playing in Cockatrice. The viewer is read-only. Use the source menu to switch between open games, practice, and the demo.

### Live capture and privacy

Capture works from the start of the client session launched by the viewer. It cannot attach retroactively to an ordinary client that is already running. Local games use the first local player's perspective. Other hands are shown as counts or backs, including in the zone browser. Use **P** to conceal your own hand when sharing the screen.

Cockatrice diagnostics apply to that launched client until it exits, even if you switch to the demo or close 3Dtrice. Cockatrice writes its own session log in `%LOCALAPPDATA%\Cockatrice\Cockatrice\settings\logs\cockatrice.log`. It may include hands, deck contents, chat, and other private data. Treat that log and related crash reports as private. Exit that client and reopen Cockatrice normally to return to standard logging. Existing logs may remain. The viewer never needs account credentials, a network port, a spectator login, or an install patch.

## Controls

| Action                                  | Input                                             |
| --------------------------------------- | ------------------------------------------------- |
| Focus a seat or leave focus             | Click its portrait or use its number              |
| Inspect a card                          | Click its face                                    |
| Browse visible cards by player and zone | G, book button, or click the hand and deck counts |
| Orbit, pan, zoom                        | Drag empty space, right-drag, scroll              |
| Change camera or reset                  | C or Home                                         |
| Conceal your hand                       | P                                                 |
| Sound, interface, fullscreen            | M, H, F                                           |
| Play, step, restart demo                | Space, left/right arrows, R                       |
| Help or close a dialog                  | ? or Esc                                          |

## Scope of this build

The bridge follows Cockatrice 3.1.2 on Windows using the default Program Files installation and local profile. It reads incoming game messages from the launched process and keeps the match in memory. The main interface reflects seats, life, observed turns and phases, piles, draws, plays, tap state, counters, tokens, attachments and targets. Grid slots and sub-stacks are scaled to each seat. The board shows the last 28 cards of very large hands. The zone browser shows up to 240 cards per zone. Very crowded stacks may overlap. Turn numbers count changes seen since joining.

Testing covered a four-player local start and offline playback of real online game events. Version 0.4.1 accepts numbered fields in server messages so a newer server can add metadata without breaking the join or board snapshot. The diagnostics format is version-dependent. A missed update can require rejoining. Private searches, temporary reveals, continuous effects, commander damage tracking, custom image providers, and replay files are outside this version's coverage.

Faces are resolved locally against the Cockatrice XML database and existing Qt network cache. An exact cached printing is preferred when available. Another cached printing of the same name is used next. Uncached cards use a named fallback. The companion makes no image service requests. The original image masters and prompts are described in ART.md.

## Local development

Use Node.js 24 on Windows. Install dependencies with `npm ci` on a fresh checkout. This workspace already has dependencies on D through a directory junction. The source checkout contains compact runtime artwork, so the large masters are optional.

| Command                        | Purpose                                                                      |
| ------------------------------ | ---------------------------------------------------------------------------- |
| `npm start`                    | Bundle and open a desktop development window                                 |
| `npm test`                     | Test event parsing, hidden information, moves, counters, targets and layouts |
| `npm run build`                | Write renderer assets to dist                                                |
| `npm run package`              | Assemble a versioned Windows folder with Electron and the app icon           |
| `3Dtrice.exe --check-renderer` | Smoke-test the packaged renderer in a hidden window                          |

The default destination on this machine is `D:\3dtrice\builds`. Set `TRICE_BUILDS` to override it. Bump the package version for a new review build. The app keeps an image path index and session data under `D:\3dtrice\profile` when available.

Upstream references include the [Cockatrice release](https://github.com/Cockatrice/Cockatrice/releases/tag/2026-10-25-Release-3.1.2), [game message definitions](https://github.com/Cockatrice/Cockatrice/tree/bbc7e462ff0e9fd5391a0626e6f46fc79223aad5/libcockatrice_protocol/libcockatrice/protocol/pb) and [client logging implementation](https://github.com/Cockatrice/Cockatrice/blob/bbc7e462ff0e9fd5391a0626e6f46fc79223aad5/cockatrice/src/interface/logger.cpp).
