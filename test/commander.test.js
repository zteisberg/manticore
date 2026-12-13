import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDeckText, serializeDeckText, parseCod, serializeCod, deckCounts } from '../src/cod.js'
import {
  checkDeck,
  identity,
  compatible,
  quickSearch,
  odds,
  simulate,
  summarize,
  addPackage,
  differences,
} from '../src/commander.js'
import { startPractice, rotatePractice, castCommander } from '../src/practice.js'
import { createLibrary } from '../src/deck-library.js'
import deckData from '../app/deck-data.cjs'
import cacheModule from '../app/cache.cjs'
import os from 'node:os'
import path from 'node:path'
const list =
  'About\nName Goblins\nCommander\n1 Krenko, Mob Boss\nDeck\n98 Mountain\n1 Sol Ring (C21) 263 *F* #Ramp #Mana\nConsidering\n1 Brainstorm #Draw'
const meta = new Map([
  [
    'krenko, mob boss',
    {
      type: 'Legendary Creature — Goblin',
      identity: 'R',
      legality: 'legal',
      allParts: [{ name: 'Goblin', component: 'token' }],
    },
  ],
  [
    'mountain',
    { type: 'Basic Land — Mountain', maintype: 'Land', identity: 'R', legality: 'legal', produces: 'R' },
  ],
  [
    'sol ring',
    {
      type: 'Artifact',
      maintype: 'Artifact',
      identity: '',
      legality: 'legal',
      manacost: '{1}',
      cmc: 1,
      produces: 'C',
    },
  ],
  ['brainstorm', { identity: 'U', legality: 'legal', manacost: '{U}' }],
])
test('Commander text handles Arena metadata, tags, legacy zones and excludes Considering from .cod', () => {
  const d = parseDeckText(list)
  assert.equal(d.name, 'Goblins')
  assert.deepEqual(deckCounts(d), { main: 99, side: 1, total: 100 })
  assert.deepEqual(d.main[1].tags, ['Ramp', 'Mana'])
  assert.deepEqual(parseDeckText(serializeDeckText(d), d.name), d)
  const xml = serializeCod(d)
  assert.doesNotMatch(xml, /Brainstorm|Considering/)
  assert.equal(parseCod(xml).side[0].name, 'Krenko, Mob Boss')
  assert.equal(parseDeckText('Sideboard\n1 Krenko\nDeck\n1 Mountain').side.length, 1)
  assert.throws(() => parseDeckText('Deck\n0 Forest'), /line 2/)
  assert.equal(parseDeckText('1 Krenko *CMDR*').side.length, 1)
})
test('Commander checks combine identities, ignore candidates, flag duplicates across prints and banned cards', () => {
  const d = parseDeckText(list)
  assert.deepEqual(checkDeck(d, meta), [])
  assert.equal(identity(d, meta), 'R')
  d.main.push(...d.considering, { name: 'Sol Ring', count: 1, set: 'KHC' }, { name: 'Banned', count: 1 })
  const issues = checkDeck(d, new Map([...meta, ['banned', { legality: 'banned', identity: '' }]]))
  assert.match(issues.join('\n'), /outside commander colors/)
  assert.match(issues.join('\n'), /exceeds 1/)
  assert.match(issues.join('\n'), /Banned · banned/)
  assert.equal(compatible({ text: 'Partner' }, { text: 'Partner' }), true)
  assert.equal(
    compatible({ text: 'Choose a Background' }, { type: 'Legendary Enchantment — Background' }),
    true,
  )
  assert.equal(
    compatible({ name: 'A', text: 'Partner with C' }, { name: 'B', text: 'Partner with D' }),
    false,
  )
})
test('quick additions, quantities, packages and revision differences', () => {
  assert.deepEqual(quickSearch('considering: 2 Island', 'main'), {
    zone: 'considering',
    quantity: 2,
    query: 'Island',
  })
  const d = parseDeckText(list),
    old = structuredClone(d)
  addPackage(d, parseDeckText('99 Mountain\n1 Brainstorm\n1 Sol Ring').main, meta)
  assert.deepEqual(differences(old, d), ['Main deck +1 Mountain'])
})
test('curve statistics, production, tokens, simulation and exact opening odds', () => {
  const d = parseDeckText(list),
    stats = summarize([...d.main, ...d.side], meta)
  assert.equal(stats.lands, 98)
  assert.equal(stats.roles.Ramp, 1)
  assert.equal(stats.sources.R, 98)
  assert.ok(stats.tokens.has('Goblin'))
  assert.equal(simulate([d.main[0]], meta, 100)[7], 100)
  assert.ok(Math.abs(odds(99, 1, 7) - 7 / 99) < 1e-10)
  assert.equal(odds(99, 0, 7), 0)
  assert.equal(odds(99, 99, 1), 1)
})
test('local history supports undo, redo, forks and session-only recovery without IndexedDB', async () => {
  const lib = createLibrary(() => {})
  await lib.init()
  const d = lib.start(parseDeckText(list))
  d.main[0].count = 88
  lib.save(d, 'Cut lands')
  assert.equal(lib.undo().main[0].count, 98)
  assert.equal(lib.undo(true).main[0].count, 88)
  const x = lib.undo()
  x.main[0].count = 77
  lib.save(x, 'Fork')
  assert.equal(lib.undo(true), null)
})
test('local library deletes inactive, active and final decks cleanly', async () => {
  const lib = createLibrary(() => {})
  await lib.init()
  const initialId = lib.active.id
  lib.start({ ...parseDeckText(list), name: 'Goblins' })
  const goblinsId = lib.active.id
  lib.start({ ...parseDeckText(list), name: 'Elves' })
  const elvesId = lib.active.id

  // Deleting an inactive deck preserves the active deck.
  assert.equal(lib.remove(initialId), null)
  assert.equal(lib.records.has(initialId), false)
  assert.equal(lib.active.id, elvesId)

  // Deleting the active deck switches to the next remaining deck.
  const next = lib.remove(lib.active)
  assert.equal(next?.name, 'Goblins')
  assert.equal(lib.active.id, goblinsId)
  assert.equal(lib.records.size, 1)

  // Deleting the last deck replaces it with a fresh empty deck.
  const fresh = lib.remove(goblinsId)
  assert.equal(fresh?.name, 'Untitled Deck')
  assert.equal(fresh?.main.length, 0)
  assert.equal(lib.records.size, 1)
  assert.notEqual(lib.active.id, goblinsId)

  // Unknown IDs are ignored.
  assert.equal(lib.remove('missing-id'), null)
  assert.equal(lib.records.size, 1)
})
test('Practice separates commanders, hands, tax, libraries and hidden information through seat changes', () => {
  let id = 0
  for (const n of [1, 2, 4, 8]) {
    const d = parseDeckText(list)
    const game = startPractice(Array(n).fill(d), () => String(id++))
    assert.equal(game.commander, true)
    assert.equal(game.players[0].life, 40)
    assert.equal(game.players[0].stock.length, 92)
    const c = game.cards.find((c) => c.side === 0 && c.zone === 'stack')
    assert.equal(c.name, 'Krenko, Mob Boss')
    assert.ok(!game.cards.some((c) => c.name === 'Brainstorm'))
    castCommander(game, c)
    assert.equal(game.players[0].tax[0], 2)
    if (n === 1) continue
    rotatePractice(game)
    assert.equal(game.players[0].tax[0], 0)
    assert.equal(game.cards.filter((c) => c.zone === 'hand' && !c.hidden).length, 7)
    assert.equal(c.side, n - 1)
  }
})
test('deck URL import only accepts supported HTTPS hosts and maps Archidekt zones', async () => {
  const request = async (url, opts) => {
    assert.equal(url, 'https://archidekt.com/api/decks/42/')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.credentials, 'omit')
    return Response.json({
      name: 'Example',
      categories: [
        { name: 'Commander', isPremier: true },
        { name: 'Maybeboard', includedInDeck: false },
      ],
      cards: ['Commander', 'Maybeboard'].map((name) => ({
        quantity: 1,
        categories: [name],
        card: { oracleCard: { name: 'Mountain' } },
      })),
    })
  }
  const d = parseDeckText(await deckData.importDeckUrl('https://archidekt.com/decks/42/example', request))
  assert.equal(d.side.length, 1)
  assert.equal(d.considering.length, 1)
  for (const url of [
    'https://example.com/decks/42',
    'http://archidekt.com/decks/42',
    'https://archidekt.com@localhost/decks/42',
  ])
    await assert.rejects(deckData.importDeckUrl(url, request), /public Archidekt/)
})
test('desktop deck metadata batches card details and caches Commander fields', async () => {
  let calls = 0
  const cache = new cacheModule.Cache(
    path.join(os.tmpdir(), 'manticore-empty-test-commander'),
    undefined,
    undefined,
    {
      fetcher: async (url, opts) => {
        calls++
        assert.ok(url.endsWith('/cards/collection'))
        const ids = JSON.parse(opts.body).identifiers
        assert.ok(ids.length <= 75)
        return Response.json({
          data: ids.map(({ name }) => ({
            name,
            type_line: 'Basic Land — Forest',
            color_identity: ['G'],
            legalities: { commander: 'legal' },
            produced_mana: ['G'],
          })),
        })
      },
    },
  )
  const names = Array.from({ length: 83 }, (_, i) => 'Card ' + i)
  const data = await cache.getDeckMeta(names)
  assert.equal(data['Card 1'].identity, 'G')
  assert.equal(data['Card 1'].produces, 'G')
  await cache.getDeckMeta(names)
  assert.equal(calls, 2)
})
