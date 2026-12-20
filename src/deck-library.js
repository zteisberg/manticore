import { createEmptyDeck } from './cod.js'
import { cardsSignature, deckSignature, normalizeFolder } from './deck-import.js'

function makeId() {
  return crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(4)).join('-')
}

function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id || !raw.deck) return null
  const deck = {
    ...createEmptyDeck(),
    ...raw.deck,
    main: Array.isArray(raw.deck.main) ? raw.deck.main : [],
    side: Array.isArray(raw.deck.side) ? raw.deck.side : [],
    considering: Array.isArray(raw.deck.considering) ? raw.deck.considering : [],
    tags: Array.isArray(raw.deck.tags) ? raw.deck.tags : [],
    folder: normalizeFolder(raw.deck.folder),
    favorite: Boolean(raw.deck.favorite),
  }
  return {
    id: String(raw.id),
    deck,
    sourcePath: typeof raw.sourcePath === 'string' ? raw.sourcePath : '',
    label: typeof raw.label === 'string' ? raw.label : '',
    history: Array.isArray(raw.history) ? raw.history.slice(0, 24) : [],
    redo: Array.isArray(raw.redo) ? raw.redo.slice(0, 24) : [],
    updated: Number(raw.updated) || Date.now(),
  }
}

export function isUntouchedBlank(record) {
  if (!record?.deck) return false
  const d = record.deck
  return (
    (!d.name || d.name === 'Untitled Deck') &&
    !d.comments &&
    !d.folder &&
    !d.favorite &&
    !d.main?.length &&
    !d.side?.length &&
    !d.considering?.length &&
    !record.history?.length &&
    !record.sourcePath
  )
}

// One database per app profile. On desktop, mirrors to <profile>/decks.json so decks survive version upgrades.
export function createLibrary(status = () => {}, options = {}) {
  const records = new Map()
  const shelf = { packages: [], collection: [] }
  const listeners = new Set()
  const fileStore = options.store !== undefined ? options.store : globalThis.window?.trice?.deckStore || null
  let db = null,
    active = null,
    sequence = 0,
    fileSaveTimer = null
  const copy = (x) => structuredClone(x)
  const notify = () => {
    for (const fn of listeners) {
      try {
        fn()
      } catch {}
    }
  }

  function snapshotForFileStore() {
    return {
      records: [...records.values()],
      settings: {
        active: active?.id || '',
        packages: shelf.packages,
        collection: shelf.collection,
      },
    }
  }

  function flushFileStore(revision, immediate = false) {
    if (!fileStore?.save) return null
    const run = () => {
      fileSaveTimer = null
      return Promise.resolve(fileStore.save(snapshotForFileStore()))
        .then((res) => {
          if (res?.ok !== false) {
            if (sequence === revision) status('Saved locally')
            return true
          }
          if (sequence === revision && !db) status('Session only · export to keep changes')
          return false
        })
        .catch(() => {
          if (sequence === revision && !db) status('Session only · export to keep changes')
          return false
        })
    }
    if (fileSaveTimer) {
      clearTimeout(fileSaveTimer)
      fileSaveTimer = null
    }
    if (immediate) return run()
    return new Promise((resolve) => {
      fileSaveTimer = setTimeout(() => {
        run().then(resolve)
      }, 120)
    })
  }

  function persistBatch(changedRecords = [], removedIds = [], { immediate = false } = {}) {
    const revision = ++sequence
    const fail = () => {
      if (sequence === revision && !fileStore?.save) status('Session only · export to keep changes')
    }
    if (!db && !fileStore?.save) {
      status('Session only · export to keep changes')
      notify()
      return
    }
    status('Saving…')
    if (db) {
      try {
        const tx = db.transaction('library', 'readwrite')
        const store = tx.objectStore('library')
        for (const id of removedIds) if (id) store.delete(id)
        for (const rec of changedRecords) if (rec?.id) store.put(rec, rec.id)
        store.put({ active: active?.id, ...shelf }, 'settings')
        tx.oncomplete = () => {
          if (sequence === revision && !fileStore?.save) status('Saved locally')
        }
        tx.onabort = fail
      } catch {
        fail()
      }
    }
    if (fileStore?.save) {
      flushFileStore(revision, immediate || changedRecords.length > 1 || removedIds.length > 0)
    }
    notify()
  }

  function persist(record, removedId) {
    persistBatch(record ? [record] : [], removedId ? [removedId] : [])
  }

  async function init() {
    let idbValues = []
    let fileData = null

    if (fileStore?.load) {
      try {
        fileData = await fileStore.load()
      } catch {
        fileData = null
      }
    }

    try {
      idbValues = await new Promise((resolve, reject) => {
        const request = indexedDB.open('manticore-decks', 1)
        request.onupgradeneeded = () => request.result.createObjectStore('library')
        request.onerror = request.onblocked = () => reject()
        request.onsuccess = () => {
          db = request.result
          const all = db.transaction('library').objectStore('library').getAll()
          all.onsuccess = () => resolve(all.result || [])
          all.onerror = () => reject()
        }
      })
    } catch {
      db = null
    }

    let migratedFromIdb = false
    let activeId = ''

    if (fileData) {
      for (const item of fileData.records || []) {
        const norm = normalizeRecord(item)
        if (norm) records.set(norm.id, norm)
      }
      if (fileData.settings) {
        if (Array.isArray(fileData.settings.packages)) shelf.packages = fileData.settings.packages
        if (Array.isArray(fileData.settings.collection)) shelf.collection = fileData.settings.collection
        activeId = fileData.settings.active || ''
      }
    }

    for (const item of idbValues) {
      if (item?.id) {
        if (!records.has(item.id)) {
          const norm = normalizeRecord(item)
          if (norm) {
            records.set(norm.id, norm)
            if (fileStore?.save) migratedFromIdb = true
          }
        }
      } else if (item && !fileData?.settings) {
        if (Array.isArray(item.packages)) shelf.packages = item.packages
        if (Array.isArray(item.collection)) shelf.collection = item.collection
        if (!activeId && item.active) activeId = item.active
        if (fileStore?.save) migratedFromIdb = true
      }
    }

    active =
      (activeId && records.get(activeId)) ||
      [...records.values()].sort((a, b) => b.updated - a.updated)[0] ||
      null

    if (!active) return start(createEmptyDeck())
    if (migratedFromIdb) {
      persistBatch([...records.values()], [], { immediate: true })
    } else if (db || fileStore?.save) {
      status('Saved locally')
    } else {
      status('Session only · export to keep changes')
    }
    notify()
    return copy(active.deck)
  }

  function start(deck, sourcePath = '') {
    const deckCopy = copy({ ...createEmptyDeck(), ...deck })
    deckCopy.folder = normalizeFolder(deckCopy.folder)
    deckCopy.favorite = Boolean(deckCopy.favorite)
    const record = {
      id: makeId(),
      deck: deckCopy,
      sourcePath: String(sourcePath || ''),
      history: [],
      redo: [],
      updated: Date.now(),
    }
    records.set(record.id, record)
    active = record
    persist(active)
    return copy(active.deck)
  }

  function select(record) {
    const target = typeof record === 'string' ? records.get(record) : record
    if (!target) return null
    active = target
    active.updated = Date.now()
    persist(active)
    return copy(active.deck)
  }

  function save(deck, label) {
    if (!active) return
    const now = Date.now()
    if (!(label === 'Notes and title' && active.label === label && now - active.updated < 1000)) {
      active.history.unshift({ deck: active.deck, label, at: now })
      active.history.length = Math.min(24, active.history.length)
    }
    active.redo = []
    active.label = label
    const deckCopy = copy(deck)
    deckCopy.folder = normalizeFolder(deckCopy.folder)
    active.deck = deckCopy
    active.updated = now
    persist(active)
  }

  function undo(redo = false) {
    if (!active) return null
    const [from, to] = redo ? [active.redo, active.history] : [active.history, active.redo]
    const step = from.shift()
    if (!step) return null
    to.unshift({ ...step, deck: active.deck })
    active.deck = step.deck
    active.label = ''
    return select(active)
  }

  function removeMany(ids) {
    const toRemove = [
      ...new Set(
        (ids || []).map((x) => (typeof x === 'string' ? x : x?.id)).filter((id) => id && records.has(id)),
      ),
    ]
    if (!toRemove.length) return null
    const activeRemoved = Boolean(active && toRemove.includes(active.id))
    for (const id of toRemove) records.delete(id)
    if (!activeRemoved) {
      persistBatch([], toRemove, { immediate: true })
      return null
    }
    const next = [...records.values()].sort((a, b) => b.updated - a.updated)[0]
    if (next) {
      active = next
      persistBatch([], toRemove, { immediate: true })
      return copy(active.deck)
    }
    const fresh = {
      id: makeId(),
      deck: copy(createEmptyDeck()),
      sourcePath: '',
      history: [],
      redo: [],
      updated: Date.now(),
    }
    records.set(fresh.id, fresh)
    active = fresh
    persistBatch([fresh], toRemove, { immediate: true })
    return copy(active.deck)
  }

  function remove(record) {
    const id = typeof record === 'string' ? record : record?.id
    if (!id || !records.has(id)) return null
    return removeMany([id])
  }

  function importMany(entries, { selectFirst = false, replaceEmpty = true } = {}) {
    const list = Array.isArray(entries) ? entries : []
    if (!list.length) {
      return { added: 0, updated: 0, unchanged: 0, records: [], firstRecord: null }
    }

    const nowBase = Date.now()
    const changed = []
    const removedIds = []
    const affected = []
    let added = 0
    let updated = 0
    let unchanged = 0

    // Index existing records by sourcePath and by (folder + name) for fast duplicate detection.
    const bySource = new Map()
    const byFolderName = new Map()
    for (const rec of records.values()) {
      if (rec.sourcePath) bySource.set(rec.sourcePath.toLowerCase(), rec)
      const fnKey = `${normalizeFolder(rec.deck?.folder).toLowerCase()}|${String(rec.deck?.name || '')
        .trim()
        .toLowerCase()}`
      if (!byFolderName.has(fnKey)) byFolderName.set(fnKey, [])
      byFolderName.get(fnKey).push(rec)
    }

    // If the library currently holds only a single untouched blank placeholder, replace it once real decks arrive.
    const solePlaceholder =
      replaceEmpty && records.size === 1 && active && isUntouchedBlank(active) ? active : null

    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      if (!item?.deck) continue
      const deckCopy = copy({ ...createEmptyDeck(), ...item.deck })
      deckCopy.folder = normalizeFolder(deckCopy.folder)
      deckCopy.favorite = Boolean(deckCopy.favorite)
      const sourcePath = String(item.sourcePath || '')
        .trim()
        .toLowerCase()
      const stamp = nowBase + (list.length - i)

      const sourceHit = sourcePath ? bySource.get(sourcePath) : null
      if (sourceHit) {
        deckCopy.favorite = Boolean(sourceHit.deck.favorite)
        if (deckSignature(sourceHit.deck) === deckSignature(deckCopy)) {
          unchanged++
          affected.push(sourceHit)
          continue
        }
        sourceHit.history.unshift({ deck: sourceHit.deck, label: 'Folder re-import', at: stamp })
        sourceHit.history.length = Math.min(24, sourceHit.history.length)
        sourceHit.redo = []
        sourceHit.label = 'Folder re-import'
        sourceHit.deck = deckCopy
        sourceHit.updated = stamp
        changed.push(sourceHit)
        affected.push(sourceHit)
        updated++
        continue
      }

      const fnKey = `${deckCopy.folder.toLowerCase()}|${String(deckCopy.name || '')
        .trim()
        .toLowerCase()}`
      const sameNameList = byFolderName.get(fnKey) || []
      const incomingCardsSig = cardsSignature(deckCopy)
      const exactDup = sameNameList.find((r) => cardsSignature(r.deck) === incomingCardsSig)
      if (exactDup) {
        if (sourcePath && !exactDup.sourcePath) {
          exactDup.sourcePath = sourcePath
          bySource.set(sourcePath, exactDup)
          changed.push(exactDup)
        }
        unchanged++
        affected.push(exactDup)
        continue
      }

      const rec = {
        id: makeId(),
        deck: deckCopy,
        sourcePath,
        label: 'Imported',
        history: [],
        redo: [],
        updated: stamp,
      }
      records.set(rec.id, rec)
      if (sourcePath) bySource.set(sourcePath, rec)
      if (!byFolderName.has(fnKey)) byFolderName.set(fnKey, [])
      byFolderName.get(fnKey).push(rec)
      changed.push(rec)
      affected.push(rec)
      added++
    }

    if (solePlaceholder && affected.length > 0 && records.has(solePlaceholder.id)) {
      records.delete(solePlaceholder.id)
      removedIds.push(solePlaceholder.id)
      if (active?.id === solePlaceholder.id) active = affected[0]
    }
    if (selectFirst && affected[0]) {
      active = affected[0]
    }
    if (changed.length || removedIds.length || selectFirst) {
      persistBatch(changed, removedIds, { immediate: true })
    }

    return {
      added,
      updated,
      unchanged,
      records: affected,
      firstRecord: affected[0] || null,
    }
  }

  function listFolders() {
    const counts = new Map()
    let unfiledCount = 0
    let favoriteCount = 0
    let totalCount = 0
    for (const rec of records.values()) {
      if (isUntouchedBlank(rec) && records.size === 1) continue
      totalCount++
      if (rec.deck?.favorite) favoriteCount++
      const folder = normalizeFolder(rec.deck?.folder)
      if (folder) counts.set(folder, (counts.get(folder) || 0) + 1)
      else unfiledCount++
    }
    const folders = [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
      .map(([name, count]) => ({ name, count }))
    return { folders, unfiledCount, favoriteCount, totalCount }
  }

  function playableRecords() {
    return [...records.values()]
      .filter((r) => r.deck?.main?.length > 0)
      .sort((a, b) => Number(!!b.deck.favorite) - Number(!!a.deck.favorite) || b.updated - a.updated)
  }

  function onChange(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  return {
    init,
    select,
    start,
    save,
    undo,
    remove,
    removeMany,
    importMany,
    listFolders,
    playableRecords,
    onChange,
    shelf,
    records,
    get active() {
      return active
    },
    persist,
    persistBatch,
  }
}
