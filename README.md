<img src="assets/icon.svg" width="64" height="64" alt="">

# Manticore

Manticore is a Commander tabletop and deck builder for Cockatrice, available on Windows and the web.

## Build a Commander deck

Open **Deck editor** and choose a commander or pair. The 100-card count includes the commanders. **Considering** keeps candidates out of your library, sample hands, Cockatrice file and server submission. **Deck check** warns about size, duplicate copies, commander pairing, color identity and format legality. Checks depend on available card data and do not prevent play.

- Use **Import / Edit** to paste text from Moxfield, Arena or MTGO. Preview the result, check unrecognized names and confirm the commander when the list has no Commander heading. Choose **Apply edits** or **Import as new**. Public Archidekt links work on desktop. Browser imports depend on the source's cross-origin policy. Public raw GitHub text links are also accepted.
- Search with a quantity or destination such as `4 Forest` or `considering: 2 Island`. Press **/** to focus search, use the arrow keys to select a result and press **Enter** to add it. **Shift+Enter** adds the first result. **+M**, **+C** and **+?** add to the main deck, Commander and Considering.
- Click a card name or right-click a row to change tags, copies, section, cover or printing. Group by tag and use **Isolate** with `#Ramp` to review a role. Click a mana curve bar to isolate its cards.
- **My decks** (from the main menu, deck editor, **Practice with a deck**, or **Load deck** in a pre-game lobby) stores decks, favorites, and folders in your desktop profile (`decks.json`, preserved across app updates) or browser storage. Use **Import folder** or drag a folder onto the dialog to bulk-import `.cod`, `.txt`, and `.dec` decks recursively while preserving subfolder organization; re-importing the same folder updates changed decks (keeping undo history and favorites) and skips unchanged ones. **History & compare** keeps up to 24 previous edits per deck. Use **Undo** and **Redo** to step through them. There is no cloud sync. Keep text exports for tags and Considering. **Save .cod** writes playable cards and deck notes using Cockatrice's side zone for commanders.
- **Analysis** includes a 500-hand simulation, mana sources, draw odds and related tokens. **Sample hands** compares two lists and supports a free first mulligan. **Packages & collection** accepts quantities and card names. The collection matches by name across printings. **Primer** supports headings, bold and card links such as `[[Sol Ring]]`.

### Practice and live play

**Practice** shuffles the main deck, deals up to seven and places commanders in the command zone. **Edit deck** returns to the editor. Select **Practice** again to restart with changes. **Practice pod** loads two to eight saved lists for local play. **Switch seat** rotates the table and hides other hands. **Life & tax** adjusts life and tax for each commander. Moving a commander from the command zone onto the battlefield counts as a cast. Adjust tax manually for exceptions.

When a live game starts, Manticore moves a single sideboard card to your command zone and draws up to seven if your hand is empty. With multiple sideboard cards, use **Ctrl+F3** to review your private reserve and **Place in command zone** to move them. Reconnecting to a game in progress skips automatic setup.

In live games and Practice, the opening hand stays on screen until you choose **Starting Hand Ready**. Use **Free mulligan** as often as your group allows to draw another seven without a penalty. After the first redraw, **London mulligan** also becomes available. Only London mulligans add cards to put on the bottom when you keep. Select them in order, with the last card deepest. **Redraw to** lets you draw a specific hand size directly.

## Try a table

- **Demo match** — Space plays or pauses a sequence. The arrows step between moments. Drag a face-up card, right-click for actions, shift-drag from one card to another to target, and click a deck to draw. Middle-click a card to inspect it and change counters. Each new moment resets your edits.
- **Practice with a deck** lets you pick any stored deck (or import files / an entire folder) to play solo on the 3D table. Click the library to draw or use **Redeal** to start over.
- **Watch Cockatrice** — Close the regular Cockatrice window before starting. Choose **Connect**, select **Include online games** only if needed, then **Launch Cockatrice**. Start a local game or join a game in the newly launched client. Continue playing in Cockatrice. The viewer is read-only. Use the source menu to switch between open games, practice, and the demo.

### Sharing a table

Open **Sharing** in the table header. The public view frames the battlefield and shows hand counts beside each life total. Hand cards, private library tops, face-down peeks and player dialogs stay private. Use **Camera** to change the viewing angle independently.

**Table chat is visible to viewers.** The match feed includes up to 100 recent chat messages and public events. Use **Aa** to enlarge the text, **Latest** to catch up after scrolling back, or **Feed** to hide or restore the panel.

Face-up cards played to the battlefield appear for five seconds each. Up to three appear side by side, with additional plays waiting for a spot. Select a play in the feed to see it again or tap the preview to dismiss it.

- **Pop out table** on desktop opens a second window for the same game. Move it to a second display or share only that window. Keep playing in the original window. This works in Practice and Demo and needs no spectator account.
- **AirPlay** on iPhone, iPad or Mac opens a read-only public view on this device. Once it appears, choose **Control Center → Screen Mirroring → Apple TV**. Both screens show the same view. Stop mirroring before leaving the view, switching apps or returning to your hand.
- **AirPlay from another device** lets you keep playing privately. In a live Rooster Ranges or Tetrarch match, enable **Allow spectators** and leave **Spectators see all hands** off. Scan the QR code with another iPhone or iPad. Sign in with a separate spectator account and enter the game password if required. The link includes only the server preset, room and game IDs. The viewer joins as a spectator and can remember its login separately. Once the public table appears, start Screen Mirroring on that device.

### Live capture and privacy

Capture works from the start of the client session launched by the viewer. It cannot attach retroactively to an ordinary client that is already running. Local games use the first local player's perspective. Other hands are shown as counts or backs, including in the zone browser. Use **P** to conceal your own hand when sharing the screen.

Cockatrice diagnostics apply to that launched client until it exits, even if you switch to the demo or close 3Dtrice. Cockatrice writes its own session log in `%LOCALAPPDATA%\Cockatrice\Cockatrice\settings\logs\cockatrice.log`. It may include hands, deck contents, chat, and other private data. Treat that log and related crash reports as private. Exit that client and reopen Cockatrice normally to return to standard logging. Existing logs may remain. The viewer never needs account credentials, a network port, a spectator login, or an install patch.

## Controls

### Playmats

Open **Settings** from the main menu or table and pick a playmat. The choice takes effect immediately for your view and is saved in the current browser or desktop profile. Astrolabe is the original candlelit table.

Each illustrated playmat has an animated sky. Watch the stars twinkle over Astrolabe, mist drift through Ghostlight’s cloisters or sunlight glint on the sea around Corsair’s Chart. Summer Mill has shifting afternoon light, Caldera has rising embers and Frostfall has a shimmering aurora.

Press **C** to cycle to Cinematic and zoom out to see more of the horizon. The sky and scenery pause when your system requests reduced motion. For a simpler table, choose Slate, Navy, Pine or Wine felt. The playmat grid and board layout work with every option.

Click or tap the scenery around the edges. Tap the windmill again to build speed. On Ghostlight, tap a wandering spirit to see it scatter into lights and reform, or tap the bronze bell above the spiral stair to send bats flying. On Caldera, tap either volcano three times to make it erupt, or tap a smaller pit or either bubbling spot in the western lava lake for a splash. On Corsair’s Chart, rock the ship, spin its compass or tap the kraken’s head or arms to make its tentacles swing. Try the butterflies, candles, coins, floating gems and ice crystals too. These effects stay local to your view and leave your selected cards alone.

On Frostfall, tap the glowing snowflake on the right three times to build a snowman. Tap the snowman again to scatter the snow. On the left, tap the hanging icicle four times to shake it loose. It starts growing back two seconds after it shatters.

### Board layout

Open **Settings → Board layout** from the menu or table. Drag the Deck, Graveyard, Exile or Command Zone to an empty slot, or drop it on another zone to swap them. You can also select a zone and then its destination by tapping or using Tab and Enter.

Drag the Battlefield across a column to move all three rows together. You can put all three columns on one side or split them between sides. **Save layout** applies the arrangement to your seat and remembers it in this browser or desktop profile. To undo a saved layout, choose **Reset to default** and save again.

### Landscape iPad

Use **F** or the fullscreen button for a single row of phases and controls. If the browser declines fullscreen, fit mode uses the available window. Use the same button or **F** to exit. Tap a portrait or press **1–4** to focus a seat at a four-player table.

Tap your library to draw. Hold a card or pile for half a second to open its actions. Choose **Inspect card** for a closer look. Double-tap to play a card or tap a permanent. Drag a card to move it.

Drag empty space with one finger to pan. Turn on **Select** beside the camera to drag a box around cards. Turn it off to pan again without losing your selection. Tap empty space to clear the selection. Two fingers always pan and pinch to zoom. Lift both before moving a card.

In the editor, **⌘Z** undoes a deck edit and **⇧⌘Z** redoes it. Text fields keep their own undo history. **⌘F3** opens the command zone in Practice or a live game. During live play, **⌘U** untaps all, **⌘Return** passes the turn and **⌘Delete** sends selected or hovered cards you own to the graveyard. Browser shortcuts such as **⌘D**, **⌘L** and **⌘R** remain available. Use **Ctrl+D** to draw or tap the library.

### Keyboard and mouse

Drag a card or selection onto another player’s battlefield to give them control. The highlighted board and player name show where it will go. Drop on their portrait for automatic placement, or right-click a card and choose the receiving battlefield. Cockatrice limits transfers between players to the battlefield.

On small screens or when you have more than 15 cards, select **Hand** to browse your full hand.

When zooming or panning cuts off part of the board, all players move into a compact summary in the upper right, with the currently viewed seat highlighted by a border. Click a portrait to focus that seat and click the same portrait again to reset. Click the hand and library counts to browse zones. Zoom back out or press **Home** to restore the full table.

Left-click your life total to gain 1 life or right-click it to lose 1. Hold **Shift** to change life by 5, or middle-click to open the life editor. In Practice, you can adjust every seat.

In the web version, browsers reserve **Ctrl+T** for opening a new tab while windowed. Press **Alt+T** in any browser window to create a token, or enter fullscreen (**F**) in a Chromium browser to capture **Ctrl+T** with Keyboard Lock.

| Action                                  | Input                                             |
| --------------------------------------- | ------------------------------------------------- |
| Focus a seat or leave focus             | Click its portrait or use its number              |
| Inspect a card                          | Middle-click or right-click → Inspect card        |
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
