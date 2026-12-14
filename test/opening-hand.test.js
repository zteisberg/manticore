import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'
import { Match } from '../app/feed.cjs'
import { Match as WebMatch } from '../src/web/feed.js'
import { createOpeningHand, liveOpening, startOpening } from '../src/opening-hand.js'
import { orderHandCards, sortHandCards } from '../src/hand-sort.js'
import { startPractice, rotatePractice } from '../src/practice.js'

function match(Type = Match, join = {}) {
  return new Type({ key: 'standalone-9', id: 9, client: 'standalone', join: { player_id: 3, ...join } })
}

function start(m, sb = 1, hand = []) {
  m.snapshot({
    game_started: true,
    player_list: [
      {
        properties: { player_id: 1 },
        zone_list: [
          { name: 'hand', card_count: 7 },
          { name: 'sb', card_count: 1 },
        ],
      },
      {
        properties: { player_id: 3 },
        zone_list: [
          { name: 'sb', card_count: sb },
          { name: 'deck', card_count: 99 - hand.length },
          { name: 'hand', card_list: hand },
        ],
      },
    ],
  })
  return m.view()
}

for (const [label, Type] of [
  ['desktop', Match],
  ['web', WebMatch],
]) {
  test(label + ' identifies fresh starts and rematches, skipping resumed games and spectators', () => {
    const m = match(Type)
    const id = liveOpening(start(m))
    assert.ok(id)
    assert.equal(liveOpening(start(m)), id)
    m.snapshot({ game_started: false })
    assert.equal(liveOpening(m.view()), null)
    assert.notEqual(liveOpening(start(m)), id)
    for (const join of [{ resuming: true }, { game_info: { started: true } }, { spectator: true }]) {
      assert.equal(liveOpening(start(match(Type, join))), null)
    }
    const resumed = match(Type, { resuming: true })
    start(resumed)
    resumed.snapshot({ game_started: false })
    assert.ok(liveOpening(start(resumed)))
    for (const flags of [{ commander: false }, { interactive: false }, { meId: 1 }]) {
      assert.equal(liveOpening({ ...m.view(), ...flags }), null)
    }
  })
}

function commands() {
  const calls = []
  const record =
    (name) =>
    (...args) => {
      calls.push([name, ...args])
      return { ok: true }
    }
  return { calls, moveCard: record('move'), drawCards: record('draw'), mulligan: record('mulligan') }
}

test('one or two reserve cards move as commanders, larger sideboards stay put, and existing hands never re-deal', async () => {
  for (const sb of [0, 1, 2, 3, 15]) {
    const game = start(match(), sb, [{ name: 'Island', id: 23 }])
    const api = commands()
    await startOpening(game, api, () => game, assert.fail)
    const expected = sb === 1 || sb === 2 ? sb : 0
    assert.equal(api.calls.length, expected)
    for (const call of api.calls) {
      assert.equal(call[0], 'move')
      assert.equal(call[2].startZone, 'sb')
      assert.equal(call[2].cardId, 0)
      assert.equal(call[2].targetZone, 'stack')
    }
  }
})

test('partner commanders both move to the command zone before the opening deal and stop cleanly on change or error', async () => {
  const game = start(match(), 2)
  const api = commands()
  const count = await startOpening(game, api, () => game, assert.fail)
  assert.equal(count, 7)
  assert.deepEqual(api.calls, [
    [
      'move',
      9,
      { startPlayerId: 3, startZone: 'sb', cardId: 0, targetPlayerId: 3, targetZone: 'stack', x: 0, y: 0 },
    ],
    [
      'move',
      9,
      { startPlayerId: 3, startZone: 'sb', cardId: 0, targetPlayerId: 3, targetZone: 'stack', x: 0, y: 0 },
    ],
    ['draw', 9, 7],
  ])

  // If the game changes after moving the first partner, cancel the second move and deal.
  const apiCancelled = commands()
  await startOpening(game, apiCancelled, () => start(match(), 2), assert.fail)
  assert.equal(apiCancelled.calls.length, 1)

  // If moving the first partner fails, warn with plural copy and still deal the opening hand.
  let warning
  const apiFailed = commands()
  apiFailed.moveCard = () => ({ ok: false, error: 'Rejected' })
  await startOpening(
    game,
    apiFailed,
    () => game,
    (msg) => (warning = msg),
  )
  assert.match(warning, /Commanders still in reserve.*Rejected/)
  assert.deepEqual(apiFailed.calls, [['draw', 9, 7]])
})

test('failed placement still deals, but a game change cancels the pending deal', async () => {
  const game = start(match())
  const api = commands()
  await startOpening(game, api, () => start(match()), assert.fail)
  assert.equal(api.calls.length, 1)
  let warning
  api.moveCard = () => ({ ok: false, error: 'Rejected' })
  await startOpening(
    game,
    api,
    () => game,
    (msg) => (warning = msg),
  )
  assert.match(warning, /Rejected/)
  assert.deepEqual(api.calls.at(-1), ['draw', 9, 7])
})

function dialog(t, api, practice, handSort = null) {
  class Element {
    dataset = {}
    attrs = {}
    style = { setProperty() {} }
    children = []
    append(...items) {
      this.children.push(...items)
    }
    replaceChildren(...items) {
      this.children = items
    }
    querySelectorAll() {
      return this.children
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v)
    }
    getAttribute(k) {
      return this.attrs[k]
    }
    closest() {
      return this
    }
    showModal() {
      this.open = true
    }
    close() {
      this.open = false
    }
    click() {
      if (!this.disabled) this.onclick?.()
    }
  }
  globalThis.document = { createElement: () => new Element() }
  globalThis.Image = Element
  t.after(() => {
    delete globalThis.document
    delete globalThis.Image
  })
  const nodes = {}
  const el = (id) => (nodes[id] ??= new Element())
  const typeBtn = new Element()
  typeBtn.dataset.sort = 'type'
  const colorBtn = new Element()
  colorBtn.dataset.sort = 'color'
  el('openingSortBy').append(typeBtn, colorBtn)
  let serial = 0
  const opening = createOpeningHand({
    el,
    api,
    picture() {},
    uid: () => 'new' + serial++,
    refreshPractice: () => opening.sync(practice, true, false),
    handSort,
  })
  return { el, opening, sync: opening.sync, typeBtn, colorBtn }
}

test('modal waits for the local deal and same-size redraws, then stays closed until a rematch', async (t) => {
  const m = match()
  const api = commands()
  const { el, sync } = dialog(t, api)
  const modal = el('openingHand'),
    cards = el('openingCards'),
    ready = el('openingReady'),
    mull = el('openingMulligan')
  sync(start(m))
  sync(m.view())
  await tick()
  assert.equal(modal.open, true)
  assert.equal(cards.children.length, 0)
  assert.equal(ready.disabled, true)
  assert.deepEqual(api.calls, [
    [
      'move',
      9,
      { startPlayerId: 3, startZone: 'sb', cardId: 0, targetPlayerId: 3, targetZone: 'stack', x: 0, y: 0 },
    ],
    ['draw', 9, 7],
  ])
  for (let i = 0; i < 3; i++) {
    if (i) {
      const action = i === 1 ? mull : el('openingLondon')
      action.click()
      action.click()
      await tick()
      sync(m.view())
      assert.equal(mull.disabled, true)
      assert.equal(api.calls.length, 2 + i)
    }
    sync(
      start(
        m,
        0,
        Array.from({ length: 7 }, (_, j) => ({ id: j, name: 'Card ' + j })),
      ),
    )
    await tick()
    assert.equal(cards.children.length, 7)
    assert.equal(modal.open, true)
    assert.equal(ready.disabled, i === 2)
  }
  cards.children[3].click()
  assert.equal(ready.disabled, false)
  ready.click()
  await tick()
  assert.deepEqual(api.calls.at(-1), [
    'move',
    9,
    { startPlayerId: 3, startZone: 'hand', cardId: 3, targetPlayerId: 3, targetZone: 'deck', x: -1, y: 0 },
  ])
  sync(m.view())
  assert.equal(modal.open, false)
  m.snapshot({ game_started: false })
  sync(start(m, 2, [{ id: 4, name: 'Island' }]))
  assert.equal(modal.open, true)
  sync(null)
  assert.equal(modal.open, false)
})

test('unlimited free redraws always keep seven and never increase the London penalty', async (t) => {
  const m = match()
  const api = commands()
  const { el, sync } = dialog(t, api)
  const deal = () =>
    sync(
      start(
        m,
        0,
        Array.from({ length: 7 }, (_, id) => ({ id, name: 'Island' })),
      ),
    )
  deal()
  await tick()
  for (let i = 0; i < 12; i++) {
    el('openingMulligan').click()
    deal()
    await tick()
    assert.equal(el('openingReady').disabled, false)
    assert.equal(el('openingCards').children.length, 7)
    assert.equal(el('openingHand').open, true)
  }
  assert.deepEqual(api.calls, Array(12).fill(['mulligan', 9, 7]))
  el('openingLondon').click()
  deal()
  await tick()
  assert.equal(el('openingReady').disabled, true)
  el('openingCards').children[0].click()
  assert.equal(el('openingReady').disabled, false)
  el('openingMulligan').click()
  deal()
  await tick()
  el('openingReady').click()
  assert.equal(el('openingHand').open, false)
  assert.ok(api.calls.every(([name]) => name === 'mulligan'))
})

test('Practice redraws preserve the library, commanders and other seats, with one review per seat', async (t) => {
  let serial = 0
  const deck = {
    main: [{ name: 'Island', count: 20 }],
    side: [
      { name: 'Tymna the Weaver', count: 1 },
      { name: 'Thrasios, Triton Hero', count: 1 },
    ],
  }
  const game = startPractice([deck, deck], () => String(serial++))
  assert.equal(game.cards.filter((c) => c.side === 0 && c.zone === 'stack').length, 2)
  assert.equal(game.cards.filter((c) => c.side === 1 && c.zone === 'stack').length, 2)
  const fixed = game.cards.filter((c) => c.side === 1 || c.zone === 'stack')
  const { el, sync } = dialog(t, {}, game)
  const update = () => sync(game, true, false)
  update()
  for (let i = 0; i < 3; i++) {
    el(i === 0 ? 'openingMulligan' : 'openingLondon').click()
    await tick()
    assert.equal(game.players[0].deck, 13)
  }
  const tiles = el('openingCards').children
  tiles[4].click()
  tiles[1].click()
  const selected = [1, 4].map((i) => tiles[i].children[0].dataset.uid)
  el('openingReady').click()
  const p = game.players[0]
  assert.deepEqual(
    p.stock.slice(0, 2).map((c) => c.uid),
    selected,
  )
  assert.equal(p.deck, 15)
  assert.ok(fixed.every((c) => game.cards.includes(c)))
  assert.equal(el('openingHand').open, false)
  rotatePractice(game)
  update()
  assert.equal(el('openingHand').open, true)
  el('openingLess').click()
  await tick()
  assert.equal(el('openingCards').children.length, 6)
  el('openingReady').click()
  rotatePractice(game)
  update()
  assert.equal(el('openingHand').open, false)
})

test('mulligan dialog sorting bar and context menu stay synced, preserve London picks, and respect privacy', async (t) => {
  const META = {
    Forest: { maintype: 'Land', type: 'Basic Land — Forest', colors: '', cmc: 0 },
    Island: { maintype: 'Land', type: 'Basic Land — Island', colors: '', cmc: 0 },
    Plains: { maintype: 'Land', type: 'Basic Land — Plains', colors: '', cmc: 0 },
    'Sol Ring': { maintype: 'Artifact', type: 'Artifact', colors: '', cmc: 1 },
    'Swords to Plowshares': { maintype: 'Instant', type: 'Instant', colors: 'W', cmc: 1 },
    Counterspell: { maintype: 'Instant', type: 'Instant', colors: 'U', cmc: 2 },
    'Llanowar Elves': { maintype: 'Creature', type: 'Creature — Elf Druid', colors: 'G', cmc: 1 },
  }
  const getMeta = (c) => META[c.name] || null
  const sortState = { auto: false, by: 'type' }
  let manualOrder = []
  let hydrated = 0
  let menuCalls = []
  const m = match()
  const api = commands()
  let currentGame = null
  const { el, opening, sync, typeBtn, colorBtn } = dialog(t, api, null, {
    getState: () => ({ ...sortState }),
    orderHand: (cards) =>
      orderHandCards(cards, { auto: sortState.auto, by: sortState.by, manualOrder, getMeta }),
    sortNow: () => {
      const hand = currentGame.cards.filter((c) => c.side === 0 && c.zone === 'hand')
      manualOrder = sortHandCards(hand, sortState.by, getMeta).map((c) => c.uid)
      opening.refreshSort()
    },
    setBy: (by) => {
      sortState.by = by === 'color' ? 'color' : 'type'
      opening.refreshSort()
    },
    toggleAuto: () => {
      sortState.auto = !sortState.auto
      opening.refreshSort()
    },
    hydrate: () => {
      hydrated++
    },
    contextMenu: (x, y, opts) => {
      menuCalls.push({ x, y, opts })
    },
  })

  const rawHand = [
    { id: 0, name: 'Forest' },
    { id: 1, name: 'Sol Ring' },
    { id: 2, name: 'Swords to Plowshares' },
    { id: 3, name: 'Llanowar Elves' },
    { id: 4, name: 'Island' },
    { id: 5, name: 'Counterspell' },
    { id: 6, name: 'Plains' },
  ]
  const byType = [
    'Llanowar Elves',
    'Swords to Plowshares',
    'Counterspell',
    'Sol Ring',
    'Forest',
    'Island',
    'Plains',
  ]
  const byColor = [
    'Swords to Plowshares',
    'Counterspell',
    'Llanowar Elves',
    'Sol Ring',
    'Forest',
    'Island',
    'Plains',
  ]
  currentGame = start(m, 0, rawHand)
  sync(currentGame, false, false)
  await tick()

  const names = () => el('openingCards').children.map((tile) => tile.children[1].textContent)
  assert.equal(el('openingSortBar').hidden, false)
  assert.equal(el('openingSortBtn').disabled, false)
  assert.equal(typeBtn.getAttribute('aria-pressed'), 'true')
  assert.equal(colorBtn.getAttribute('aria-pressed'), 'false')
  assert.equal(el('openingAutoSortBtn').getAttribute('aria-pressed'), 'false')
  assert.deepEqual(
    names(),
    rawHand.map((c) => c.name),
  )

  // Manual sort by type reorders the mulligan cards immediately
  el('openingSortBtn').click()
  assert.deepEqual(names(), byType)

  // Switch to Color and enable Auto-sort -> immediately reorders W, U, G, C(Artifact), C(Lands)
  el('openingSortBy').onclick({ target: colorBtn })
  assert.equal(colorBtn.getAttribute('aria-pressed'), 'true')
  el('openingAutoSortBtn').click()
  assert.equal(el('openingAutoSortBtn').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(names(), byColor)

  // Right-clicking #openingCards triggers the sorting context menu
  let prevented = false
  let stopped = false
  el('openingCards').oncontextmenu({
    clientX: 120,
    clientY: 240,
    preventDefault: () => (prevented = true),
    stopPropagation: () => (stopped = true),
  })
  assert.equal(prevented, true)
  assert.equal(stopped, true)
  assert.deepEqual(menuCalls, [{ x: 120, y: 240, opts: { canSort: true } }])

  // Take a London mulligan, select a card to bottom, switch sort mode, and confirm selection stays on the same card
  el('openingMulligan').click()
  currentGame = start(m, 0, rawHand)
  sync(currentGame, false, false)
  await tick()
  el('openingLondon').click()
  currentGame = start(m, 0, rawHand)
  sync(currentGame, false, false)
  await tick()
  assert.deepEqual(names(), byColor)
  // Pick 'Llanowar Elves' (index 2 in color sort, cardId 3) for bottom
  el('openingCards').children[2].click()
  assert.equal(el('openingCards').children[2].getAttribute('aria-pressed'), 'true')
  assert.equal(el('openingReady').disabled, false)
  // Switch back to Type sort: 'Llanowar Elves' moves from index 2 to index 0 and stays selected
  el('openingSortBy').onclick({ target: typeBtn })
  assert.deepEqual(names(), byType)
  assert.equal(el('openingCards').children[0].getAttribute('aria-pressed'), 'true')
  assert.equal(el('openingCards').children[2].getAttribute('aria-pressed'), 'false')
  el('openingReady').click()
  await tick()
  assert.deepEqual(api.calls.at(-1), [
    'move',
    9,
    { startPlayerId: 3, startZone: 'hand', cardId: 3, targetPlayerId: 3, targetZone: 'deck', x: -1, y: 0 },
  ])

  // Private hand starts hidden: cards stay unsorted (face-down), Sort disabled, right-click suppressed; Show hand reveals & hydrates
  m.snapshot({ game_started: false })
  currentGame = start(m, 0, rawHand)
  sync(currentGame, false, true)
  await tick()
  assert.equal(opening.isRevealed(), false)
  assert.equal(el('openingSortBtn').disabled, true)
  assert.deepEqual(
    el('openingCards').children.map((tile) => tile.children[0].dataset.uid),
    currentGame.cards.filter((c) => c.side === 0 && c.zone === 'hand').map((c) => c.uid),
  )
  menuCalls = []
  el('openingCards').oncontextmenu({ clientX: 10, clientY: 10, preventDefault() {}, stopPropagation() {} })
  assert.equal(menuCalls.length, 0)

  el('openingPrivacy').click()
  assert.equal(opening.isRevealed(), true)
  assert.equal(hydrated, 1)
  assert.equal(el('openingSortBtn').disabled, false)
  assert.deepEqual(names(), byType)
})
