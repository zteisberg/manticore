import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import deckStoreModule from '../app/deck-store.cjs'
import { parseDeckText, serializeCod } from '../src/cod.js'
import {
  deckNameFromFilename,
  folderFromRelativePath,
  formatImportSummary,
  parseDeckBatch,
  parseImportedDeckFile,
} from '../src/deck-import.js'
import { createLibrary } from '../src/deck-library.js'
import { collectWebDeckFiles, createWebBridge } from '../src/web/bridge.js'

const { DeckStore, readDeckFiles, readDeckFolder } = deckStoreModule

const sampleCod = (name = 'Krenko Goblins', count = 98) =>
  serializeCod({
    name,
    comments: 'Mono-red goblins',
    main: [
      { name: 'Mountain', count },
      { name: 'Sol Ring', count: 1, set: 'C21', collectorNumber: '263' },
    ],
    side: [{ name: 'Krenko, Mob Boss', count: 1 }],
  })

test('folderFromRelativePath maps generic roots vs named roots cleanly', () => {
  assert.equal(folderFromRelativePath('decks', 'Krenko.cod'), '')
  assert.equal(folderFromRelativePath('decks', 'Tribal/Krenko.cod'), 'Tribal')
  assert.equal(folderFromRelativePath('My Decks', 'EDH/Bracket 3/Krenko.cod'), 'EDH/Bracket 3')
  assert.equal(folderFromRelativePath('Precons', 'Explorers.cod'), 'Precons')
  assert.equal(folderFromRelativePath('Precons', '2025/Explorers.cod'), 'Precons/2025')
  assert.equal(folderFromRelativePath('', 'MonoRed/Burn.cod'), 'MonoRed')
  assert.equal(deckNameFromFilename('Tribal\\Krenko Mob Boss.cod'), 'Krenko Mob Boss')
})

test('parseImportedDeckFile handles .cod, .txt, .dec leading [SET], and rejects non-deck XML', () => {
  const cod = parseImportedDeckFile({
    name: 'fallback.cod',
    relativePath: 'Tribal/fallback.cod',
    rootName: 'decks',
    content: sampleCod(''),
  })
  assert.equal(cod.ok, true)
  assert.equal(cod.deck.name, 'fallback')
  assert.equal(cod.deck.folder, 'Tribal')
  assert.equal(cod.sourcePath, 'decks/tribal/fallback.cod')

  const dec = parseImportedDeckFile({
    name: 'Burn.dec',
    relativePath: 'Burn.dec',
    rootName: 'Modern',
    content: '// Mono red\n4 [M11] Lightning Bolt\n20 Mountain\nSB: 1 Roiling Vortex',
  })
  assert.equal(dec.ok, true)
  assert.equal(dec.deck.name, 'Burn')
  assert.equal(dec.deck.folder, 'Modern')
  assert.equal(dec.deck.main[0].name, 'Lightning Bolt')
  assert.equal(dec.deck.main[0].set, 'M11')
  assert.equal(dec.deck.side[0].name, 'Roiling Vortex')

  const badXml = parseImportedDeckFile({
    name: 'cards.xml',
    content: '<cockatrice_carddatabase version="4"></cockatrice_carddatabase>',
  })
  assert.equal(badXml.ok, false)
  assert.match(badXml.reason, /Not a Cockatrice/)

  const empty = parseImportedDeckFile({ name: 'empty.txt', content: '// only comments\n' })
  assert.equal(empty.ok, false)

  const leading = parseDeckText('4 [LEA] Dark Ritual')
  assert.equal(leading.main[0].name, 'Dark Ritual')
  assert.equal(leading.main[0].set, 'LEA')
})

test('readDeckFolder scans nested subfolders, skips hidden/ignored files, and enforces caps', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'manticore-folder-'))
  try {
    const root = path.join(tmp, 'decks')
    await fs.mkdir(path.join(root, 'Tribal', 'Goblins'), { recursive: true })
    await fs.mkdir(path.join(root, '.git'), { recursive: true })
    await fs.mkdir(path.join(root, 'node_modules'), { recursive: true })

    await fs.writeFile(path.join(root, 'Sol.cod'), sampleCod('Sol'), 'utf8')
    await fs.writeFile(
      path.join(root, 'Tribal', 'Elves.txt'),
      'Commander\n1 Marwyn\nDeck\n99 Forest\n',
      'utf8',
    )
    await fs.writeFile(path.join(root, 'Tribal', 'Goblins', 'Krenko.cod'), sampleCod('Krenko'), 'utf8')
    await fs.writeFile(path.join(root, '.git', 'secret.cod'), sampleCod('Hidden'), 'utf8')
    await fs.writeFile(path.join(root, 'node_modules', 'pkg.txt'), '1 Forest', 'utf8')
    await fs.writeFile(path.join(root, 'cover.png'), 'not-a-deck', 'utf8')
    await fs.writeFile(path.join(root, 'huge.txt'), '1 Forest\n'.repeat(200), 'utf8')

    const res = await readDeckFolder(root, { maxFileBytes: 512 })
    assert.equal(res.rootName, 'decks')
    assert.equal(res.truncated, false)
    assert.deepEqual(
      res.files.map((f) => f.relativePath),
      ['Sol.cod', 'Tribal/Elves.txt', 'Tribal/Goblins/Krenko.cod'],
    )
    assert.equal(res.skippedCount, 1)
    assert.equal(res.skipped[0].name, 'huge.txt')

    const capped = await readDeckFolder(root, { maxFiles: 2 })
    assert.equal(capped.files.length, 2)
    assert.equal(capped.truncated, true)

    const multi = await readDeckFiles([path.join(root, 'Sol.cod'), path.join(root, 'cover.png')])
    assert.equal(multi.files.length, 1)
    assert.equal(multi.skippedCount, 1)
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
})

test('DeckStore saves atomically, serializes writes, and reloads across sessions', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'manticore-store-'))
  try {
    const file = path.join(tmp, 'decks.json')
    const store = new DeckStore(file)
    assert.equal(await store.load(), null)

    const p1 = store.save({ records: [{ id: 'a', deck: { name: 'First' } }], settings: { active: 'a' } })
    const p2 = store.save({
      records: [
        { id: 'a', deck: { name: 'First' } },
        { id: 'b', deck: { name: 'Second' } },
      ],
      settings: { active: 'b' },
    })
    const [r1, r2] = await Promise.all([p1, p2])
    assert.equal(r1.ok, true)
    assert.equal(r2.ok, true)

    const reloaded = await new DeckStore(file).load()
    assert.equal(reloaded.records.length, 2)
    assert.equal(reloaded.settings.active, 'b')
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
})

test('createLibrary batch imports a folder, deduplicates, updates with history, and persists to desktop store', async () => {
  let savedPayload = null
  let saveCalls = 0
  const memoryStore = {
    async load() {
      return savedPayload
    },
    async save(payload) {
      saveCalls++
      savedPayload = structuredClone(payload)
      return { ok: true }
    },
  }

  const statuses = []
  const lib = createLibrary((s) => statuses.push(s), { store: memoryStore })
  await lib.init()
  assert.equal(lib.records.size, 1)

  const batch1 = parseDeckBatch({
    rootName: 'decks',
    files: [
      { name: 'Krenko.cod', relativePath: 'Tribal/Krenko.cod', content: sampleCod('Krenko', 98) },
      {
        name: 'Elves.txt',
        relativePath: 'Tribal/Elves.txt',
        content: 'Commander\n1 Marwyn, the Nurturer\nDeck\n99 Forest',
      },
      { name: 'Solo.cod', relativePath: 'Solo.cod', content: sampleCod('Solo', 98) },
      { name: 'notes.txt', relativePath: 'notes.txt', content: '// nothing here' },
    ],
  })
  assert.equal(batch1.entries.length, 3)
  assert.equal(batch1.skipped.length, 1)

  const beforeCalls = saveCalls
  const res1 = lib.importMany(batch1.entries)
  assert.equal(res1.added, 3)
  assert.equal(res1.updated, 0)
  assert.equal(res1.unchanged, 0)
  // Untouched blank placeholder deck was automatically cleaned up.
  assert.equal(lib.records.size, 3)
  assert.equal(saveCalls, beforeCalls + 1)

  // Star Krenko and re-import the same folder with Krenko modified and a 4th deck added.
  const krenkoRec = [...lib.records.values()].find((r) => r.deck.name === 'Krenko')
  krenkoRec.deck.favorite = true
  lib.persist(krenkoRec)

  const batch2 = parseDeckBatch({
    rootName: 'decks',
    files: [
      { name: 'Krenko.cod', relativePath: 'Tribal/Krenko.cod', content: sampleCod('Krenko', 97) },
      {
        name: 'Elves.txt',
        relativePath: 'Tribal/Elves.txt',
        content: 'Commander\n1 Marwyn, the Nurturer\nDeck\n99 Forest',
      },
      { name: 'Dragons.cod', relativePath: 'Big/Dragons.cod', content: sampleCod('Dragons', 98) },
    ],
  })
  const res2 = lib.importMany(batch2.entries)
  assert.equal(res2.added, 1)
  assert.equal(res2.updated, 1)
  assert.equal(res2.unchanged, 1)
  assert.equal(lib.records.size, 4)

  // Favorite preserved and previous version pushed to undo history.
  const updatedKrenko = lib.records.get(krenkoRec.id)
  assert.equal(updatedKrenko.deck.favorite, true)
  assert.equal(updatedKrenko.deck.main[0].count, 97)
  assert.equal(updatedKrenko.history.length, 1)
  assert.equal(updatedKrenko.history[0].deck.main[0].count, 98)

  const folders = lib.listFolders()
  assert.equal(folders.totalCount, 4)
  assert.equal(folders.favoriteCount, 1)
  assert.equal(folders.unfiledCount, 1)
  assert.deepEqual(folders.folders, [
    { name: 'Big', count: 1 },
    { name: 'Tribal', count: 2 },
  ])

  const summary = formatImportSummary({ ...res2, rootName: 'decks', skipped: batch2.skipped })
  assert.match(summary, /1 added, 1 updated, 1 unchanged/)

  // Reloading in a fresh library instance restores every deck, folder, and favorite.
  const lib2 = createLibrary(() => {}, { store: memoryStore })
  await lib2.init()
  assert.equal(lib2.records.size, 4)
  assert.equal(lib2.records.get(krenkoRec.id).deck.favorite, true)

  // Removing an entire folder deletes all its decks in one batch.
  const tribalIds = [...lib2.records.values()].filter((r) => r.deck.folder === 'Tribal').map((r) => r.id)
  lib2.removeMany(tribalIds)
  assert.equal(lib2.records.size, 2)
})

test('web bridge collects webkitRelativePath folder trees and exposes deckFiles / deckFolder', async () => {
  const makeFile = (name, webkitRelativePath, content) => ({
    name,
    webkitRelativePath,
    size: Buffer.byteLength(content, 'utf8'),
    text: async () => content,
  })
  const batch = await collectWebDeckFiles(
    [
      makeFile('Krenko.cod', 'MyCommanderDecks/Tribal/Krenko.cod', sampleCod('Krenko')),
      makeFile('ignored.png', 'MyCommanderDecks/Tribal/ignored.png', 'png'),
      makeFile('hidden.cod', 'MyCommanderDecks/.git/hidden.cod', sampleCod('Hidden')),
      makeFile('Sol.txt', 'MyCommanderDecks/Sol.txt', '1 Sol Ring'),
    ],
    true,
  )
  assert.equal(batch.rootName, 'MyCommanderDecks')
  assert.deepEqual(
    batch.files.map((f) => f.relativePath),
    ['Sol.txt', 'Tribal/Krenko.cod'],
  )
  assert.equal(batch.skippedCount, 0)

  const bridge = createWebBridge({
    storage: { getItem: () => null, setItem: () => {} },
    pickDeckFiles: async () => ({ rootName: '', files: [], skipped: [] }),
    pickDeckFolder: async () => batch,
  })
  const folder = await bridge.deckFolder()
  assert.equal(folder.rootName, 'MyCommanderDecks')
  assert.equal(folder.files.length, 2)
  const files = await bridge.deckFiles()
  assert.deepEqual(files.files, [])
})
