import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultBoard } from '../src/board-layout.js'
import { isHandDrop, seatAt, worldToGrid } from '../src/layout.js'
import { pod } from '../src/pods.js'
import { rotatePractice } from '../src/practice.js'
import { showcase } from '../src/showcase.js'
import { createMenus } from '../src/menus.js'
import {
  LAND_ROW,
  isLandCard,
  liveTableCoordsForPlay,
  practiceLandSpot,
  practiceTablePointForPlay,
  shouldAutoPlaceLand,
} from '../src/land-zone.js'

test('isLandCard classifies MTG lands, multi-type lands, MDFCs, basic fallbacks, and demo lands', () => {
  const handCard = (name, extra = {}) => ({ uid: 'c1', zone: 'hand', side: 0, name, ...extra })

  // Standard and non-basic lands
  assert.equal(isLandCard(handCard('Forest'), { maintype: 'Land', type: 'Basic Land — Forest' }), true)
  assert.equal(
    isLandCard(handCard('Snow-Covered Island'), { maintype: 'Land', type: 'Basic Snow Land — Island' }),
    true,
  )
  assert.equal(isLandCard(handCard('Command Tower'), { maintype: 'Land', type: 'Land' }), true)
  assert.equal(isLandCard(handCard('Gaea’s Cradle'), { maintype: 'Land', type: 'Legendary Land' }), true)

  // Multi-type lands even when Scryfall primaryType picks Artifact / Enchantment / Creature
  assert.equal(
    isLandCard(handCard('Seat of the Synod'), { maintype: 'Artifact', type: 'Artifact Land' }),
    true,
  )
  assert.equal(
    isLandCard(handCard("Urza's Saga"), { maintype: 'Enchantment', type: "Enchantment Land — Urza's Saga" }),
    true,
  )
  assert.equal(
    isLandCard(handCard('Dryad Arbor'), { maintype: 'Creature', type: 'Land Creature — Forest Dryad' }),
    true,
  )

  // Modal double-faced cards: only front-face lands count as lands
  assert.equal(
    isLandCard(handCard('Branchloft Pathway // Boulderloft Pathway'), {
      maintype: 'Land',
      type: 'Land // Land',
    }),
    true,
  )
  assert.equal(
    isLandCard(handCard('Bala Ged Recovery // Bala Ged Sanctuary'), {
      maintype: 'Sorcery',
      type: 'Sorcery // Land',
    }),
    false,
  )

  // Non-lands
  assert.equal(
    isLandCard(handCard('Llanowar Elves'), { maintype: 'Creature', type: 'Creature — Elf Druid' }),
    false,
  )
  assert.equal(isLandCard(handCard('Sol Ring'), { maintype: 'Artifact', type: 'Artifact' }), false)

  // Minimal meta fallback (maintype only)
  assert.equal(isLandCard(handCard('Command Tower'), { maintype: 'Land' }), true)
  assert.equal(isLandCard(handCard('Sol Ring'), { maintype: 'Artifact' }), false)

  // Uncached basic land name fallback does not false-positive on non-lands
  assert.equal(isLandCard(handCard('Forest'), null), true)
  assert.equal(isLandCard(handCard('Snow-Covered Plains'), null), true)
  assert.equal(isLandCard(handCard('Wastes'), null), true)
  assert.equal(isLandCard(handCard('Forest Bear'), null), false)
  assert.equal(isLandCard(handCard('Island Sanctuary'), null), false)
  assert.equal(isLandCard(handCard('Mountain Goat'), null), false)

  // Hidden / face-down cards are never auto-classified as lands
  assert.equal(
    isLandCard(handCard('Forest', { hidden: true }), { maintype: 'Land', type: 'Basic Land — Forest' }),
    false,
  )
  assert.equal(
    isLandCard(handCard('Forest', { faceDown: true }), { maintype: 'Land', type: 'Basic Land — Forest' }),
    false,
  )

  // Demo match cards
  const demo = showcase(0)
  const elderwood = demo.cards.find((c) => c.zone === 'hand' && c.name === 'Elderwood')
  const moonwell = demo.cards.find((c) => c.zone === 'hand' && c.name === 'Moonwell')
  const dawnkeeper = demo.cards.find((c) => c.zone === 'hand' && c.name === 'Dawnkeeper')
  assert.equal(isLandCard(elderwood), true)
  assert.equal(isLandCard(moonwell), true)
  assert.equal(isLandCard(dawnkeeper), false)
})

test('liveTableCoordsForPlay routes hand lands to LAND_ROW while preserving face-down, non-hand, and board moves', () => {
  const landMeta = { maintype: 'Land', type: 'Basic Land — Forest' }
  const creatureMeta = { maintype: 'Creature', type: 'Creature — Elf' }
  const handLand = { uid: 'l1', zone: 'hand', side: 0, name: 'Forest' }
  const handCreature = { uid: 'c1', zone: 'hand', side: 0, name: 'Llanowar Elves' }
  const tableLand = { uid: 'l2', zone: 'table', side: 0, name: 'Forest' }
  const graveLand = { uid: 'l3', zone: 'grave', side: 0, name: 'Forest' }

  // Direct play (double-click / Hand screen Play / Play to Battlefield / Play Tapped)
  assert.deepEqual(liveTableCoordsForPlay(handLand, { meta: landMeta }), { x: -1, y: LAND_ROW })
  assert.deepEqual(liveTableCoordsForPlay(handCreature, { meta: creatureMeta }), { x: -1, y: 0 })

  // Face-down play never reveals land identity by jumping to LAND_ROW
  assert.deepEqual(liveTableCoordsForPlay(handLand, { meta: landMeta, faceDown: true }), { x: -1, y: 0 })
  assert.equal(shouldAutoPlaceLand(handLand, 'table', { meta: landMeta, faceDown: true }), false)

  // Non-hand zones (graveyard / battlefield rearrangements) are not auto-rerouted
  assert.deepEqual(liveTableCoordsForPlay(graveLand, { meta: landMeta }), { x: -1, y: 0 })
  assert.deepEqual(liveTableCoordsForPlay(tableLand, { meta: landMeta, drop: { gx: 6, gy: 0 } }), {
    x: 6,
    y: 0,
  })

  // Dragging a land from hand onto Frontline or Permanents snaps cleanly to next open slot in LAND_ROW
  assert.deepEqual(liveTableCoordsForPlay(handLand, { meta: landMeta, drop: { gx: 6, gy: 0 } }), {
    x: -1,
    y: LAND_ROW,
  })
  assert.deepEqual(liveTableCoordsForPlay(handLand, { meta: landMeta, drop: { gx: 3, gy: 1 } }), {
    x: -1,
    y: LAND_ROW,
  })

  // Dragging a land from hand directly into LAND_ROW honors the chosen column
  assert.deepEqual(liveTableCoordsForPlay(handLand, { meta: landMeta, drop: { gx: 9, gy: LAND_ROW } }), {
    x: 9,
    y: LAND_ROW,
  })

  // Non-land dragged from hand stays where dropped
  assert.deepEqual(liveTableCoordsForPlay(handCreature, { meta: creatureMeta, drop: { gx: 3, gy: 1 } }), {
    x: 3,
    y: 1,
  })

  // Moving to non-table zones never triggers auto land placement
  assert.equal(shouldAutoPlaceLand(handLand, 'grave', { meta: landMeta }), false)
  assert.equal(shouldAutoPlaceLand(handLand, 'rfg', { meta: landMeta }), false)
  assert.equal(shouldAutoPlaceLand(handLand, 'deck', { meta: landMeta }), false)
})

test('practiceLandSpot places lands cleanly in the LANDS row across 2–8 seats, custom layouts, and multi-land plays', () => {
  const landMeta = { maintype: 'Land', type: 'Land' }

  for (let seats = 2; seats <= 8; seats++) {
    for (const left of [0, 2, 3]) {
      const board = { ...defaultBoard, left }
      const game = {
        players: Array.from({ length: seats }, (_, i) => ({ name: 'P' + i, deck: 60 })),
        cards: [],
      }
      const spot = practiceLandSpot(game, 0, board)
      assert.equal(
        isHandDrop(game, spot),
        false,
        `seat 0 land stays above hand drop line (${seats}p, left=${left})`,
      )
      assert.equal(
        worldToGrid(game, 0, spot, board).gy,
        LAND_ROW,
        `seat 0 land maps to LAND_ROW (${seats}p, left=${left})`,
      )
    }
  }

  // Sequential and batch lands spread across all 5 primary columns before fanning into sub-slots
  const game = {
    players: [
      { name: 'P0', deck: 60 },
      { name: 'P1', deck: 60 },
    ],
    cards: [],
  }
  const spots = []
  for (let i = 0; i < 6; i++) {
    const spot = practiceLandSpot(game, 0, defaultBoard, { extraOccupied: spots })
    spots.push(spot)
    assert.equal(worldToGrid(game, 0, spot, defaultBoard).gy, LAND_ROW)
  }
  // First 5 lands occupy 5 strictly increasing columns along the same land row Z
  for (let i = 1; i < 5; i++) {
    assert.ok(spots[i].x > spots[i - 1].x, 'primary land slots progress left-to-right')
    assert.equal(spots[i].z, spots[0].z, 'primary land slots share the LANDS row centerline')
  }
  // 6th land fans into sub-slot 1 near column 0 without sitting on top of column 0
  assert.ok(spots[5].x > spots[0].x && spots[5].x < spots[1].x)
  assert.ok(spots[5].z > spots[0].z)

  // Dropping a land in Frontline snaps to LANDS; dropping inside LANDS keeps user position; table lands move freely
  const handLand = { uid: 'hl', side: 0, zone: 'hand', name: 'Command Tower' }
  const tableLand = { uid: 'tl', side: 0, zone: 'table', name: 'Command Tower' }
  const seat = seatAt(0, 2)
  const frontPoint = { x: seat.x, z: seat.z - 1.85 }
  const customLandPoint = { x: seat.x + 2.5, z: seat.z + 1.85 }

  const snapped = practiceTablePointForPlay(game, handLand, frontPoint, {
    meta: landMeta,
    board: defaultBoard,
    isDrop: true,
  })
  assert.equal(worldToGrid(game, 0, snapped, defaultBoard).gy, LAND_ROW)

  const keptInLands = practiceTablePointForPlay(game, handLand, customLandPoint, {
    meta: landMeta,
    board: defaultBoard,
    isDrop: true,
  })
  assert.deepEqual(keptInLands, customLandPoint)

  const movedTableLand = practiceTablePointForPlay(game, tableLand, frontPoint, {
    meta: landMeta,
    board: defaultBoard,
    isDrop: true,
  })
  assert.deepEqual(movedTableLand, frontPoint)
})

test('lands placed in Practice LANDS row remain aligned on the new seat after seat rotation', () => {
  const game = pod(0, 4)
  game.cards = []
  const spot = practiceLandSpot(game, 0, defaultBoard)
  const land = {
    uid: 'p-land',
    side: 0,
    zone: 'table',
    world: true,
    scale: seatAt(0, 4).scale,
    x: spot.x,
    z: spot.z,
    name: 'Forest',
  }
  game.cards.push(land)
  rotatePractice(game)
  const rotatedSeat = seatAt(land.side, 4)
  const expectedZ = rotatedSeat.z + rotatedSeat.sign * 1.85 * rotatedSeat.scale
  assert.ok(
    Math.abs(land.z - expectedZ) < 1e-6,
    'rotated land stays centered on the destination seat LANDS row',
  )
})

test('createMenus sends y=LAND_ROW for hand lands on Play to Battlefield and Play Tapped, but y=0 for Play Face Down', async () => {
  const prevWindow = globalThis.window
  const prevDocument = globalThis.document
  const elements = new Map()
  const makeEl = (tag = 'div') => {
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      hidden: false,
      disabled: false,
      open: false,
      value: '',
      checked: false,
      style: {},
      dataset: {},
      children: [],
      addEventListener() {},
      removeEventListener() {},
      matches: () => false,
      showPopover() {
        this.open = true
      },
      hidePopover() {
        this.open = false
      },
      showModal() {
        this.open = true
      },
      close() {
        this.open = false
      },
      getBoundingClientRect: () => ({ width: 200, height: 220, left: 0, top: 0 }),
      querySelectorAll: () => [],
      append(...items) {
        for (const item of items) {
          if (item && item.tagName === 'FRAGMENT') {
            this.children.push(...item.children)
          } else {
            this.children.push(item)
            if (item && typeof item === 'object' && item.textContent) {
              this.textContent += item.textContent
            }
          }
        }
      },
      replaceChildren(...items) {
        this.children = []
        this.textContent = ''
        this.append(...items)
      },
    }
    return node
  }
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl())
    return elements.get(id)
  }

  const moveCalls = []
  const metaByName = new Map([
    ['Command Tower', { maintype: 'Land', type: 'Land' }],
    ['Sol Ring', { maintype: 'Artifact', type: 'Artifact' }],
  ])

  globalThis.document = {
    body: makeEl('body'),
    createElement: (tag) => makeEl(tag),
    createTextNode: (text) => ({ tagName: '#TEXT', textContent: String(text) }),
    createDocumentFragment: () => makeEl('fragment'),
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.window = {
    innerWidth: 1280,
    innerHeight: 720,
    addEventListener() {},
    removeEventListener() {},
    trice: {
      game: {
        moveCard: async (gameId, opts) => {
          moveCalls.push({ gameId, ...opts })
          return { ok: true }
        },
      },
    },
  }

  try {
    const handLand = { uid: 'h1', cardId: 11, ownerId: 7, side: 0, zone: 'hand', name: 'Command Tower' }
    const handArtifact = { uid: 'h2', cardId: 12, ownerId: 7, side: 0, zone: 'hand', name: 'Sol Ring' }
    const game = {
      gameId: 42,
      meId: 7,
      interactive: true,
      commander: true,
      players: [{ name: 'Me' }, { name: 'Opp' }],
      cards: [handLand, handArtifact],
    }

    const menus = createMenus({
      el,
      toast() {},
      getGame: () => game,
      canPlay: () => true,
      runGameCmd: (p) => p,
      getTable: () => ({ inspect() {}, clearSelection() {} }),
      draw() {},
      tap() {},
      move() {},
      getCardMeta: (card) => metaByName.get(card?.name) || null,
      browse() {},
      inspect() {},
    })

    const clickMenuItem = (label) => {
      const btn = el('contextMenu').children.find(
        (child) => child.tagName === 'BUTTON' && child.children[0]?.textContent === label,
      )
      assert.ok(btn, `expected context menu button "${label}"`)
      btn.onclick()
    }

    menus.openCardMenu(handLand, 100, 100)
    clickMenuItem('Play to Battlefield')
    menus.openCardMenu(handLand, 100, 100)
    clickMenuItem('Play Tapped')
    menus.openCardMenu(handLand, 100, 100)
    clickMenuItem('Play Face Down')
    menus.openCardMenu(handArtifact, 100, 100)
    clickMenuItem('Play to Battlefield')

    assert.equal(moveCalls.length, 4)
    assert.deepEqual(
      { cardId: moveCalls[0].cardId, x: moveCalls[0].x, y: moveCalls[0].y, tapped: moveCalls[0].tapped },
      { cardId: 11, x: -1, y: LAND_ROW, tapped: undefined },
    )
    assert.deepEqual(
      { cardId: moveCalls[1].cardId, x: moveCalls[1].x, y: moveCalls[1].y, tapped: moveCalls[1].tapped },
      { cardId: 11, x: -1, y: LAND_ROW, tapped: true },
    )
    assert.deepEqual(
      { cardId: moveCalls[2].cardId, x: moveCalls[2].x, y: moveCalls[2].y, faceDown: moveCalls[2].faceDown },
      { cardId: 11, x: -1, y: 0, faceDown: true },
    )
    assert.deepEqual(
      { cardId: moveCalls[3].cardId, x: moveCalls[3].x, y: moveCalls[3].y },
      { cardId: 12, x: -1, y: 0 },
    )
  } finally {
    if (prevWindow === undefined) delete globalThis.window
    else globalThis.window = prevWindow
    if (prevDocument === undefined) delete globalThis.document
    else globalThis.document = prevDocument
  }
})
