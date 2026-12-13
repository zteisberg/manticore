import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HAND_SORT_STORAGE_KEY,
  DEFAULT_HAND_SORT,
  loadHandSortSettings,
  saveHandSortSettings,
  sanitizeHandSortSettings,
  cardPrimaryType,
  cardColorInfo,
  sortHandCards,
  orderHandCards,
  applyHandSort,
} from '../src/hand-sort.js'
import { showcase } from '../src/showcase.js'

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map),
  }
}

const META = {
  Forest: { maintype: 'Land', type: 'Basic Land — Forest', colors: '', cmc: 0 },
  'Sol Ring': { maintype: 'Artifact', type: 'Artifact', colors: '', cmc: 1 },
  'Swords to Plowshares': { maintype: 'Instant', type: 'Instant', colors: 'W', cmc: 1 },
  Counterspell: { maintype: 'Instant', type: 'Instant', colors: 'U', cmc: 2 },
  Cultivate: { maintype: 'Sorcery', type: 'Sorcery', colors: 'G', cmc: 3 },
  'Llanowar Elves': { maintype: 'Creature', type: 'Creature — Elf Druid', colors: 'G', cmc: 1 },
  'Birds of Paradise': { maintype: 'Creature', type: 'Creature — Bird', colors: 'G', cmc: 1 },
  'Rhystic Study': { maintype: 'Enchantment', type: 'Enchantment', colors: 'U', cmc: 3 },
  'Jace, the Mind Sculptor': {
    maintype: 'Planeswalker',
    type: 'Legendary Planeswalker — Jace',
    colors: 'U',
    cmc: 4,
  },
  'Invasion of Ikoria': { maintype: 'Battle', type: 'Battle — Siege', colors: 'G', cmc: 2 },
  'Lightning Bolt': { maintype: 'Instant', type: 'Instant', colors: 'R', cmc: 1 },
  'Dark Ritual': { maintype: 'Instant', type: 'Instant', colors: 'B', cmc: 1 },
  'Teferi, Time Raveler': {
    maintype: 'Planeswalker',
    type: 'Legendary Planeswalker — Teferi',
    colors: 'WU',
    cmc: 3,
  },
  'Assassin’s Trophy': { maintype: 'Instant', type: 'Instant', colors: 'BG', cmc: 2 },
  'Atraxa, Praetors’ Voice': {
    maintype: 'Creature',
    type: 'Legendary Creature — Phyrexian Angel',
    colors: 'WUBG',
    cmc: 4,
  },
}
const getMeta = (c) => META[c.name] || null

test('hand sort settings sanitize, load, and save safely', () => {
  assert.deepEqual(sanitizeHandSortSettings(null), DEFAULT_HAND_SORT)
  assert.deepEqual(sanitizeHandSortSettings({ auto: 1, by: 'color' }), { auto: true, by: 'color' })
  assert.deepEqual(sanitizeHandSortSettings({ auto: false, by: 'invalid' }), { auto: false, by: 'type' })

  const store = memoryStorage()
  assert.deepEqual(loadHandSortSettings(store), { auto: false, by: 'type' })
  saveHandSortSettings({ auto: true, by: 'color' }, store)
  assert.deepEqual(loadHandSortSettings(store), { auto: true, by: 'color' })
  assert.equal(store.getItem(HAND_SORT_STORAGE_KEY), JSON.stringify({ auto: true, by: 'color' }))

  const broken = memoryStorage({ [HAND_SORT_STORAGE_KEY]: '{not-json' })
  assert.deepEqual(loadHandSortSettings(broken), DEFAULT_HAND_SORT)
})

test('sortHandCards by card type orders canonical MTG types, mana value, color, and name', () => {
  const hand = [
    { uid: 'c1', name: 'Forest' },
    { uid: 'c2', name: 'Rhystic Study' },
    { uid: 'c3', name: 'Counterspell' },
    { uid: 'c4', name: 'Sol Ring' },
    { uid: 'c5', name: 'Llanowar Elves' },
    { uid: 'c6', name: 'Jace, the Mind Sculptor' },
    { uid: 'c7', name: 'Cultivate' },
    { uid: 'c8', name: 'Invasion of Ikoria' },
    { uid: 'c9', name: 'Birds of Paradise' },
    { uid: 'c10', name: 'Swords to Plowshares' },
    { uid: 'c11', name: 'Forest' },
  ]

  const sorted = sortHandCards(hand, 'type', getMeta)
  assert.deepEqual(
    sorted.map((c) => `${c.uid}:${c.name}`),
    [
      'c9:Birds of Paradise', // Creature (cmc 1, G, B before L)
      'c5:Llanowar Elves', // Creature (cmc 1, G)
      'c6:Jace, the Mind Sculptor', // Planeswalker
      'c10:Swords to Plowshares', // Instant (cmc 1)
      'c3:Counterspell', // Instant (cmc 2)
      'c7:Cultivate', // Sorcery
      'c4:Sol Ring', // Artifact
      'c2:Rhystic Study', // Enchantment
      'c8:Invasion of Ikoria', // Battle
      'c1:Forest', // Land (stable order preserved)
      'c11:Forest', // Land
    ],
  )
})

test('sortHandCards by color orders W U B R G Multicolor Colorless with non-lands before lands', () => {
  const hand = [
    { uid: '1', name: 'Forest' },
    { uid: '2', name: 'Sol Ring' },
    { uid: '3', name: 'Atraxa, Praetors’ Voice' },
    { uid: '4', name: 'Assassin’s Trophy' },
    { uid: '5', name: 'Teferi, Time Raveler' },
    { uid: '6', name: 'Llanowar Elves' },
    { uid: '7', name: 'Lightning Bolt' },
    { uid: '8', name: 'Dark Ritual' },
    { uid: '9', name: 'Counterspell' },
    { uid: '10', name: 'Swords to Plowshares' },
  ]

  const sorted = sortHandCards(hand, 'color', getMeta)
  assert.deepEqual(
    sorted.map((c) => c.name),
    [
      'Swords to Plowshares', // W
      'Counterspell', // U
      'Dark Ritual', // B
      'Lightning Bolt', // R
      'Llanowar Elves', // G
      'Teferi, Time Raveler', // M (2-color WU)
      'Assassin’s Trophy', // M (2-color BG)
      'Atraxa, Praetors’ Voice', // M (4-color WUBG)
      'Sol Ring', // C (non-land Artifact)
      'Forest', // C (Land last)
    ],
  )
})

test('cardPrimaryType and cardColorInfo handle fallbacks and Demo showcase cards cleanly', () => {
  assert.equal(
    cardPrimaryType({ name: 'Custom', type: 'Legendary Artifact Creature — Construct' }, null),
    'Creature',
  )
  assert.equal(
    cardPrimaryType({ name: 'Devoid Spell' }, { type: 'Instant', colors: '', manacost: '{1}{U}' }),
    'Instant',
  )
  assert.deepEqual(
    cardColorInfo({ name: 'Devoid Spell' }, { type: 'Instant', colors: '', manacost: '{1}{U}' }),
    { bucket: 'c', letters: '' },
  )
  assert.deepEqual(cardColorInfo({ name: 'Mana Only' }, { type: 'Sorcery', manacost: '{2}{R}{W}' }), {
    bucket: 'm',
    letters: 'wr',
  })

  const demoGame = showcase(5)
  const demoHand = demoGame.cards.filter((c) => c.side === 0 && c.zone === 'hand')
  const byType = sortHandCards(demoHand, 'type')
  // Creatures (3/4, 4/3, 6/6) come before Lands (Forest, Waterfall, Sanctuary)
  assert.equal(cardPrimaryType(byType[0]), 'Creature')
  assert.equal(cardPrimaryType(byType.at(-1)), 'Land')

  const byColor = sortHandCards(demoHand, 'color')
  assert.equal(byColor.length, demoHand.length)
  assert.notDeepEqual(
    byColor.map((c) => c.uid),
    demoHand.map((c) => c.uid),
  )
})

test('applyHandSort keeps non-hand and opponent cards intact, supports auto-sort and manual sort persistence', () => {
  const baseGame = {
    players: [{ name: 'Me' }, { name: 'Rival' }],
    cards: [
      { uid: 't1', side: 0, zone: 'table', name: 'Sol Ring' },
      { uid: 'h1', side: 0, zone: 'hand', name: 'Forest' },
      { uid: 'opp1', side: 1, zone: 'hand', hidden: true },
      { uid: 'h2', side: 0, zone: 'hand', name: 'Swords to Plowshares' },
      { uid: 'h3', side: 0, zone: 'hand', name: 'Llanowar Elves' },
      { uid: 'g1', side: 0, zone: 'grave', name: 'Cultivate' },
    ],
  }

  // Disabled with no manual order returns the original object untouched
  assert.equal(applyHandSort(baseGame, { auto: false, by: 'type', manualOrder: [], getMeta }), baseGame)

  // Auto-sort ON reorders only seat 0 visible hand slots without mutating baseGame
  const autoSorted = applyHandSort(baseGame, { auto: true, by: 'type', getMeta })
  assert.notEqual(autoSorted, baseGame)
  assert.deepEqual(
    baseGame.cards.map((c) => c.uid),
    ['t1', 'h1', 'opp1', 'h2', 'h3', 'g1'],
  )
  assert.deepEqual(
    autoSorted.cards.map((c) => c.uid),
    ['t1', 'h3', 'opp1', 'h2', 'h1', 'g1'],
  )

  // Manual sort order persists across fresh snapshots and appends newly drawn cards at the right end
  const manualOrder = ['h3', 'h2', 'h1']
  const afterDraw = {
    ...baseGame,
    cards: [...baseGame.cards, { uid: 'h4', side: 0, zone: 'hand', name: 'Birds of Paradise' }],
  }
  const manualView = applyHandSort(afterDraw, { auto: false, by: 'type', manualOrder, getMeta })
  assert.deepEqual(
    manualView.cards.filter((c) => c.side === 0 && c.zone === 'hand').map((c) => c.uid),
    ['h3', 'h2', 'h1', 'h4'],
  )

  // Auto-sort ON immediately slots the newly drawn Birds of Paradise at the front
  const autoAfterDraw = applyHandSort(afterDraw, { auto: true, by: 'type', manualOrder, getMeta })
  assert.deepEqual(
    autoAfterDraw.cards.filter((c) => c.side === 0 && c.zone === 'hand').map((c) => c.uid),
    ['h4', 'h3', 'h2', 'h1'],
  )

  // orderHandCards reorders visible cards while leaving hidden slots in place
  const mixed = [
    { uid: 'h1', name: 'Forest' },
    { uid: 'h-secret', hidden: true },
    { uid: 'h2', name: 'Swords to Plowshares' },
    { uid: 'h3', name: 'Llanowar Elves' },
  ]
  assert.deepEqual(
    orderHandCards(mixed, { auto: true, by: 'type', getMeta }).map((c) => c.uid),
    ['h3', 'h-secret', 'h2', 'h1'],
  )
})
