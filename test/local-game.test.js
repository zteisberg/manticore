import test from 'node:test'
import assert from 'node:assert/strict'
import { allocateTableSlot, createDemoMatch, createPracticeMatch, LocalMatch } from '../src/local-game.js'
import { liveCardMoves } from '../src/card-moves.js'
import { cardAnnotation } from '../src/annotation.js'
import { LAND_ROW } from '../src/land-zone.js'
import { battlefieldExpandTarget, layout, MAX_GRID_COL, seatAt, worldToGrid } from '../src/layout.js'
import { defaultBoard } from '../src/board-layout.js'
import { createMenus } from '../src/menus.js'
import { createOpeningHand } from '../src/opening-hand.js'

const sampleDeck = (name = 'Test Deck') => ({
  name,
  main: [
    { name: 'Forest', count: 12 },
    { name: 'Sol Ring', count: 4 },
    { name: 'Llanowar Elves', count: 4 },
  ],
  side: [{ name: 'Krenko, Mob Boss', count: 1 }],
})

test('allocateTableSlot places auto-plays in open columns, stacks drops up to 3, and expands right', () => {
  const table = []
  for (let col = 0; col < 6; col++) {
    const slot = allocateTableSlot(table, LAND_ROW, -1)
    assert.deepEqual(slot, { gx: col * 3, gy: LAND_ROW })
    table.push({ gx: slot.gx, gy: slot.gy })
  }
  // Explicit drop on occupied col 1 stacks into sub 1, then sub 2, then caps at sub 2
  const s1 = allocateTableSlot(table, LAND_ROW, 3)
  assert.deepEqual(s1, { gx: 4, gy: LAND_ROW })
  table.push({ gx: s1.gx, gy: s1.gy })
  const s2 = allocateTableSlot(table, LAND_ROW, 3)
  assert.deepEqual(s2, { gx: 5, gy: LAND_ROW })
  table.push({ gx: s2.gx, gy: s2.gy })
  const s3 = allocateTableSlot(table, LAND_ROW, 3)
  assert.deepEqual(s3, { gx: 5, gy: LAND_ROW })

  // Attached cards never block grid cells
  const withAttachment = [{ gx: 0, gy: 0, attach: [0, 99] }]
  assert.deepEqual(allocateTableSlot(withAttachment, 0, -1), { gx: 0, gy: 0 })

  // Right-edge drop beyond current width expands cleanly up to MAX_GRID_COL
  assert.deepEqual(allocateTableSlot(table, 0, MAX_GRID_COL * 3), { gx: MAX_GRID_COL * 3, gy: 0 })
})

test('Practice match places lands, spells, drops, and right-edge expansions into designated grid slots', async () => {
  const match = createPracticeMatch([sampleDeck('Goblins')], { seats: 4 })
  let view = match.view()
  assert.equal(view.interactive, true)
  assert.equal(view.started, true)
  assert.equal(view.spectating, false)
  assert.equal(view.players.length, 4)
  assert.equal(view.players[0].life, 40)
  // Standard W/U/B/R/G/X/Commander Tax counters present on every seat
  for (const p of view.players) {
    assert.deepEqual(
      p.counters.map((c) => c.name),
      ['w', 'u', 'b', 'r', 'g', 'x', 'storm'],
    )
  }

  // Play all lands from hand with liveCardMoves into LAND_ROW designated slots
  const metaFor = (c) =>
    c.name === 'Forest'
      ? { maintype: 'Land', type: 'Basic Land — Forest' }
      : { maintype: 'Creature', type: 'Creature — Elf' }
  const seat = seatAt(0, 4)
  const frontPoint = { x: seat.x, z: seat.z - seat.sign * seat.scale * 1.85 }
  const hand = view.cards.filter((c) => c.side === 0 && c.zone === 'hand')
  const handLand = hand.find((c) => c.name === 'Forest')
  assert.ok(handLand, 'opening hand has a Forest or deck has Forests')

  const landMoves = liveCardMoves(
    view,
    [handLand],
    { side: 0, zone: 'table' },
    frontPoint,
    defaultBoard,
    metaFor,
  )
  assert.equal(landMoves.length, 1)
  assert.equal(landMoves[0].y, LAND_ROW)
  await match.api.moveCard(view.gameId, landMoves[0])

  view = match.view()
  const playedLand = view.cards.find((c) => c.uid === handLand.uid)
  assert.equal(playedLand.zone, 'table')
  assert.equal(playedLand.world, undefined)
  assert.equal(playedLand.gy, LAND_ROW)
  assert.equal(playedLand.gx, 0)

  // Fill row 0 across cols 0..4, then expand right edge to col 5 using battlefieldExpandTarget
  for (let col = 0; col < 5; col++) {
    await match.api.createToken(view.gameId, { name: `Goblin ${col}`, pt: '1/1', x: col * 3, y: 0 })
  }
  view = match.view()
  const positions = layout(view, defaultBoard).positions
  const col4Pos = positions.find((p) => p.card.name === 'Goblin 4')
  const rightEdgePoint = { x: col4Pos.x + 1.1 * seat.scale, z: col4Pos.z }
  const expand = battlefieldExpandTarget(view, 0, rightEdgePoint, defaultBoard)
  assert.ok(expand, 'right-edge drag triggers horizontal expansion in Practice')
  assert.equal(expand.gx, 15)
  assert.equal(expand.gy, 0)

  const grid = worldToGrid(view, 0, rightEdgePoint, defaultBoard)
  assert.deepEqual(grid, { gx: 15, gy: 0 })
  await match.api.createToken(view.gameId, { name: 'Goblin 5', pt: '1/1', x: grid.gx, y: grid.gy })
  view = match.view()
  assert.equal(view.cards.find((c) => c.name === 'Goblin 5').gx, 15)
})

test('Demo match uses designated grid slots and supports full live commands & Demo annotations', async () => {
  for (const seats of [2, 4, 8]) {
    const demo = createDemoMatch(0, seats)
    const view = demo.view()
    assert.equal(view.interactive, true)
    assert.equal(view.started, true)
    assert.equal(view.openingId, null)
    const tableCards = view.cards.filter((c) => c.zone === 'table')
    assert.ok(tableCards.length > 0)
    for (const c of tableCards) {
      assert.equal(c.world, undefined, `demo ${seats}p card ${c.uid} uses grid slots, not world floats`)
      assert.ok(Number.isInteger(c.gx) && Number.isInteger(c.gy))
    }
    // Demo flavor text does not render as an on-card annotation pill until explicitly annotated
    const dawnkeeper = view.cards.find((c) => c.uid === 'a')
    assert.equal(cardAnnotation(dawnkeeper), '')
    await demo.api.setCardAttr(view.gameId, {
      zone: 'table',
      cardId: dawnkeeper.cardId,
      attribute: 'AttrAnnotation',
      value: 'Vigilance',
    })
    assert.equal(cardAnnotation(demo.view().cards.find((c) => c.uid === 'a')), 'Vigilance')
    // Cloning a Demo card preserves its artwork and sets the copy annotation
    await demo.api.createToken(view.gameId, {
      name: dawnkeeper.name,
      pt: dawnkeeper.pt,
      annotation: 'Copy',
      art: dawnkeeper.art,
      type: dawnkeeper.type,
      tint: dawnkeeper.tint,
    })
    const clone = demo
      .view()
      .cards.find((c) => c.zone === 'table' && c.name === 'Dawnkeeper' && c.uid !== 'a')
    assert.ok(clone)
    assert.equal(clone.art, dawnkeeper.art)
    assert.equal(cardAnnotation(clone), 'Copy')
  }
})

test('LocalMatch supports library dump/scry, undoDraw, top-card visibility, flip/peek, attach, tokens, counters, dice, turns, and seat rotation', async () => {
  const match = createPracticeMatch([sampleDeck('Seat A'), sampleDeck('Seat B')])
  let view = match.view()

  // Dump full library, top 3, and bottom 2 (reversed)
  const fullDump = await match.api.dumpZone(view.gameId, { playerId: 0, zoneName: 'deck', numberCards: -1 })
  assert.equal(fullDump.ok, true)
  assert.equal(fullDump.zone.cardCount, 13)
  const top3 = await match.api.dumpZone(view.gameId, { playerId: 0, zoneName: 'deck', numberCards: 3 })
  assert.deepEqual(
    top3.zone.cards.map((c) => c.name),
    fullDump.zone.cards.slice(0, 3).map((c) => c.name),
  )
  const bot2 = await match.api.dumpZone(view.gameId, {
    playerId: 0,
    zoneName: 'deck',
    numberCards: 2,
    isReversed: true,
  })
  assert.equal(bot2.zone.cards[0].id, 12)
  assert.equal(bot2.zone.cards[0].name, fullDump.zone.cards[12].name)

  // Draw & Undo Draw round-trips exact top card back to index 0
  const expectedTop = fullDump.zone.cards[0].name
  await match.api.drawCards(view.gameId, 1)
  assert.equal(match.view().players[0].deck, 12)
  assert.equal(match.view().cards.filter((c) => c.side === 0 && c.zone === 'hand').length, 8)
  await match.api.undoDraw(view.gameId)
  assert.equal(match.view().players[0].deck, 13)
  assert.equal(
    (await match.api.dumpZone(view.gameId, { playerId: 0, zoneName: 'deck', numberCards: 1 })).zone.cards[0]
      .name,
    expectedTop,
  )

  // Always look at top card reveals deckTop to Seat 0 and hides it after rotateSeat
  await match.api.changeZoneProperties(view.gameId, { zoneName: 'deck', alwaysLookAtTopCard: true })
  assert.equal(match.view().players[0].deckTop.name, expectedTop)

  // Cast commander from stack to table: increments tax & Commander Tax counter
  const cmd = match.view().cards.find((c) => c.side === 0 && c.zone === 'stack')
  await match.api.moveCard(view.gameId, {
    startPlayerId: 0,
    startZone: 'stack',
    cardId: cmd.cardId,
    targetPlayerId: 0,
    targetZone: 'table',
    x: -1,
    y: 0,
  })
  view = match.view()
  assert.equal(view.players[0].tax[0], 2)
  assert.equal(view.players[0].counters.find((c) => c.name === 'storm').count, 2)

  // Doesn't untap is respected by Untap All
  await match.api.setCardAttr(view.gameId, {
    zone: 'table',
    cardId: cmd.cardId,
    attribute: 'AttrTapped',
    value: '1',
  })
  await match.api.setCardAttr(view.gameId, {
    zone: 'table',
    cardId: cmd.cardId,
    attribute: 'AttrDoesntUntap',
    value: '1',
  })
  await match.api.setCardAttr(view.gameId, { zone: 'table', attribute: 'AttrTapped', value: '0' })
  assert.equal(match.view().cards.find((c) => c.uid === cmd.uid).tapped, true)

  // Flip face down & private peek
  await match.api.flipCard(view.gameId, { zone: 'table', cardId: cmd.cardId, faceDown: true })
  assert.equal(match.view().cards.find((c) => c.uid === cmd.uid).hidden, true)
  await match.api.revealCards(view.gameId, { zoneName: 'table', cardId: cmd.cardId, playerId: 0 })
  const peeked = match.view().cards.find((c) => c.uid === cmd.uid)
  assert.equal(peeked.peeked, true)
  assert.equal(peeked.name, 'Krenko, Mob Boss')

  // Attach token to commander, then transfer commander to opponent battlefield -> attachment follows!
  const auraRes = await match.api.createToken(view.gameId, {
    name: 'Aura Token',
    targetZone: 'table',
    targetCardId: cmd.cardId,
    targetMode: 0,
  })
  assert.equal(match.view().cards.find((c) => c.cardId === auraRes.cardId).parent, cmd.uid)
  await match.api.moveCard(view.gameId, {
    startPlayerId: 0,
    startZone: 'table',
    cardId: cmd.cardId,
    targetPlayerId: 1,
    targetZone: 'table',
    x: 0,
    y: 0,
  })
  assert.equal(match.view().cards.find((c) => c.cardId === auraRes.cardId).parent, cmd.uid)

  // Token with destroyOnZoneChange is destroyed cleanly when leaving battlefield
  const tokRes = await match.api.createToken(view.gameId, {
    name: 'Goblin',
    pt: '1/1',
    destroyOnZoneChange: true,
  })
  await match.api.moveCard(view.gameId, {
    startPlayerId: 0,
    startZone: 'table',
    cardId: tokRes.cardId,
    targetPlayerId: 0,
    targetZone: 'grave',
  })
  assert.equal(
    match.view().cards.some((c) => c.cardId === tokRes.cardId),
    false,
  )

  // Dice roll, chat, concede/unconcede, phase, and nextTurn
  const roll = await match.api.rollDie(view.gameId, 20, 2)
  assert.equal(roll.ok, true)
  assert.equal(roll.values.length, 2)
  await match.api.say(view.gameId, 'GLHF')
  assert.equal(match.view().log.at(-1).text, 'GLHF')
  await match.api.setActivePhase(view.gameId, 5)
  assert.equal(match.view().phase, 5)
  await match.api.concede(view.gameId, false)
  assert.equal(match.view().players[0].conceded, true)
  await match.api.concede(view.gameId, true)
  assert.equal(match.view().players[0].conceded, false)

  // Seat rotation switches viewing seat, hides Seat A's private look, and rotates hands
  match.rotateSeat()
  const rotated = match.view()
  assert.equal(rotated.players[0].name, 'Seat B')
  assert.equal(rotated.players[1].name, 'Seat A')
  assert.equal(rotated.players[1].deckTop, null)
  assert.equal(rotated.cards.filter((c) => c.side === 0 && c.zone === 'hand' && !c.hidden).length, 7)
  assert.equal(rotated.cards.filter((c) => c.side === 1 && c.zone === 'hand' && c.hidden).length, 7)
})

function menuDom(t) {
  const prevWindow = globalThis.window
  const prevDocument = globalThis.document
  const elements = new Map()
  const makeEl = (tag = 'div') => ({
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
    getBoundingClientRect: () => ({ width: 220, height: 260, left: 0, top: 0 }),
    querySelectorAll: () => [],
    append(...items) {
      for (const item of items) {
        if (item?.tagName === 'FRAGMENT') this.children.push(...item.children)
        else this.children.push(item)
      }
    },
    replaceChildren(...items) {
      this.children = []
      this.append(...items)
    },
  })
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl())
    return elements.get(id)
  }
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
    trice: {},
  }
  t.after(() => {
    if (prevWindow === undefined) delete globalThis.window
    else globalThis.window = prevWindow
    if (prevDocument === undefined) delete globalThis.document
    else globalThis.document = prevDocument
  })
  return el
}

test('createMenus exposes full live context menu options in Practice and Demo via LocalMatch', async (t) => {
  const el = menuDom(t)
  for (const match of [createPracticeMatch([sampleDeck()], { seats: 2 }), createDemoMatch(0, 2)]) {
    let current = match.view()
    match.onUpdate = () => {
      current = match.view()
    }
    const menus = createMenus({
      el,
      toast() {},
      getGame: () => current,
      getGameApi: () => match.api,
      canPlay: () => true,
      runGameCmd: (p) => p,
      getTable: () => ({
        inspect() {},
        clearSelection() {},
        setAttachSource() {},
        picture: () => ({ src: '' }),
      }),
      draw() {},
      tap() {},
      moveCards() {},
      playCards() {},
      isLive: () => true,
      browse() {},
      inspect() {},
    })

    const menuLabels = () =>
      el('contextMenu')
        .children.filter((c) => c.tagName === 'BUTTON')
        .map((b) => b.children[0]?.textContent)

    // Deck menu has full live library options
    menus.handleTableContext({ uid: 'deck0', zone: 'deck', side: 0, count: current.players[0].deck }, 50, 50)
    const deckLabels = menuLabels()
    for (const expected of [
      'Draw card',
      'Draw multiple cards…',
      'Undo last draw',
      'Shuffle library',
      'Mulligan…',
      'View library',
      'View top cards…',
      'View bottom cards…',
      'Always reveal top card',
      'Always look at top card',
      'Top card → Battlefield',
      'More library moves… ▸',
    ]) {
      assert.ok(deckLabels.includes(expected), `${match.mode} deck menu includes "${expected}"`)
    }

    // Hand menu has full live hand options
    const handCard = current.cards.find((c) => c.side === 0 && c.zone === 'hand')
    menus.openCardMenu(handCard, 50, 50)
    const handLabels = menuLabels()
    for (const expected of [
      'Play to Battlefield',
      'Play Face Down',
      'Play Tapped',
      'Reveal to… ▸',
      'Reveal hand… ▸',
      'Move to Graveyard',
      'Move to Exile',
      'Move to Top of Library',
      'Move to Bottom of Library',
    ]) {
      assert.ok(handLabels.includes(expected), `${match.mode} hand menu includes "${expected}"`)
    }

    // Play a card onto the battlefield and verify full battlefield context menu
    await match.api.moveCard(current.gameId, {
      startPlayerId: 0,
      startZone: 'hand',
      cardId: handCard.cardId,
      targetPlayerId: 0,
      targetZone: 'table',
      x: 0,
      y: 0,
    })
    const tableCard = current.cards.find((c) => c.uid === handCard.uid)
    menus.openCardMenu(tableCard, 50, 50)
    const tableLabels = menuLabels()
    for (const expected of [
      'Tap',
      'Toggle attacking',
      'Doesn’t untap',
      'Flip face down',
      'Add counter (+1)',
      'Remove counter (−1)',
      'Set counters…',
      'Set P/T…',
      'Set annotation…',
      'Attach to card…',
      'Clone as token',
      'Return to Hand',
      'Move to Graveyard',
      'Move to Exile',
      'Move to Top of Library',
      'Move to Bottom of Library',
    ]) {
      assert.ok(tableLabels.includes(expected), `${match.mode} table menu includes "${expected}"`)
    }
  }
})

test('Transform menu previews and swaps the selected printing, preserving stack and battlefield state', async (t) => {
  const el = menuDom(t)
  const match = new LocalMatch()
  const me = match.addPlayer({ id: 0 })
  const other = match.addPlayer({ id: 1 })
  const front = { name: 'Delver of Secrets', pt: '1/1', attach: 'transform' }
  const back = { name: 'Insectile Aberration', pt: '3/2', attach: 'transform', providerId: 'default' }
  const token = { name: 'Fly Token', pt: '1/1' }
  window.trice.relatedCards = async (name) => {
    if (name === 'Mixed') return [back, token]
    return name === front.name ? [back] : [front]
  }
  let preview
  const menus = createMenus({
    el,
    getGame: () => match.view(),
    getGameApi: () => match.api,
    canPlay: () => true,
    runGameCmd: (p) => p,
    getTable: () => ({
      inspect: (card) => {
        preview = card
      },
    }),
    isLive: () => true,
  })
  const buttons = () => el('contextMenu').children.filter((b) => b.tagName === 'BUTTON')
  const label = (b) => b.children[0].textContent
  const open = async (card) => {
    menus.handleTableContext(card, 10, 10)
    await new Promise((resolve) => setImmediate(resolve))
  }
  const transform = 'Token: Transform into "3/2 Insectile Aberration"'
  for (const zone of ['hand', 'table', 'stack', 'grave', 'rfg']) {
    const source = match._makeCard({
      ...front,
      print: 'selected',
      gx: 6,
      gy: 1,
      tapped: true,
      counters: { 0: 2 },
    })
    me.zones[zone].unshift(source)
    const current = () => match.view().cards.find((c) => c.uid === source.uid)
    await open(current())
    assert.equal(label(buttons().at(-1)), transform)
    buttons()
      .find((b) => label(b).startsWith('View related cards'))
      .onclick()
    buttons()[0].onclick()
    assert.equal(preview.name, back.name)
    assert.equal(preview.print, 'selected')
    assert.equal(current().name, front.name)
    await open(current())
    buttons().at(-1).onclick()
    assert.equal(current().name, back.name)
    assert.equal(current().pt, back.pt)
    assert.equal(current().print, 'selected')
    assert.equal(current().zone, zone === 'stack' ? 'stack' : 'table')
    if (zone === 'table') {
      assert.deepEqual([current().gx, current().gy], [6, 1])
      assert.equal(current().tapped, true)
      assert.equal(current().counters[0], 2)
    }
    await menus.createRelated(current())
    assert.equal(current().name, front.name)
  }

  const opponent = match._makeCard(front)
  opponent.id = me.zones.table[0].id
  other.zones.table.push(opponent)
  const count = me.zones.table.length
  await open(match.view().cards.find((c) => c.uid === opponent.uid))
  buttons().at(-1).onclick()
  assert.equal(me.zones.table.length, count + 1)
  assert.equal(me.zones.table.at(-1).name, back.name)
  assert.equal(opponent.name, front.name)
  assert.equal(me.zones.table[0].name, front.name)

  const mixed = match._makeCard({ name: 'Mixed' })
  me.zones.table.push(mixed)
  await open(match.view().cards.find((c) => c.uid === mixed.uid))
  assert.equal(label(buttons().at(-1)), 'All tokens')
  buttons().at(-1).onclick()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(me.zones.table.at(-1).name, token.name)
  assert.equal(mixed.name, 'Mixed')

  const card = match.view().cards.find((c) => c.uid === mixed.uid)
  await open(card)
  mixed.down = true
  buttons()
    .find((b) => label(b) === transform)
    .onclick()
  assert.equal(mixed.name, 'Mixed')
  await open({ ...card, faceDown: true, hidden: true, peeked: true })
  assert.ok(!buttons().some((b) => label(b) === transform))
})

test('createOpeningHand reviews each seat once in multi-deck Practice via LocalMatch and stays closed in Demo', async () => {
  const prevDocument = globalThis.document
  const elements = new Map()
  const makeEl = (tag = 'div') => ({
    tagName: tag.toUpperCase(),
    textContent: '',
    hidden: false,
    disabled: false,
    open: false,
    value: '',
    valueAsNumber: 7,
    style: { setProperty() {} },
    dataset: {},
    children: [],
    scrollTop: 0,
    setAttribute() {},
    click() {
      if (!this.disabled) this.onclick?.()
    },
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
    querySelectorAll: () => [],
    append(...items) {
      this.children.push(...items)
    },
    replaceChildren(...items) {
      this.children = [...items]
    },
  })
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl())
    return elements.get(id)
  }
  globalThis.document = {
    createElement: (tag) => makeEl(tag),
  }
  globalThis.Image = class {
    constructor() {
      this.dataset = {}
    }
  }

  try {
    const match = createPracticeMatch([sampleDeck('Seat A'), sampleDeck('Seat B')])
    const opening = createOpeningHand({
      el,
      api: match.api,
      picture() {},
      uid: () => 'u',
      refreshPractice() {},
    })
    match.onUpdate = () => opening.sync(match.view(), false, false)

    // Seat A gets opening review, takes a London mulligan, bottoms 1 card, and keeps
    opening.sync(match.view(), false, false)
    assert.equal(el('openingHand').open, true)
    el('openingMulligan').click()
    await new Promise((r) => setTimeout(r, 0))
    el('openingLondon').click()
    await new Promise((r) => setTimeout(r, 0))
    assert.equal(el('openingReady').disabled, true)
    el('openingCards').children[0].click()
    assert.equal(el('openingReady').disabled, false)
    el('openingReady').click()
    await new Promise((r) => setTimeout(r, 0))
    assert.equal(el('openingHand').open, false)
    assert.equal(match.view().cards.filter((c) => c.side === 0 && c.zone === 'hand').length, 6)
    assert.equal(match.view().players[0].deck, 14)

    // Rotate to Seat B: opens once for Seat B
    match.rotateSeat()
    assert.equal(el('openingHand').open, true)
    el('openingReady').click()
    await new Promise((r) => setTimeout(r, 0))
    assert.equal(el('openingHand').open, false)

    // Rotate back to Seat A: already kept, stays closed
    match.rotateSeat()
    assert.equal(el('openingHand').open, false)

    // Demo match never opens the opening-hand modal
    const demo = createDemoMatch(0, 4)
    opening.sync(demo.view(), false, false)
    assert.equal(el('openingHand').open, false)
  } finally {
    if (prevDocument === undefined) delete globalThis.document
    else globalThis.document = prevDocument
    delete globalThis.Image
  }
})
