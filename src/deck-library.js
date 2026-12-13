import { createEmptyDeck } from './cod.js'

// One database per app profile. A save rewrites only the active deck and its bounded undo stack.
export function createLibrary(status) {
  const records = new Map()
  const shelf = { packages: [], collection: [] }
  let db,
    active,
    sequence = 0
  const copy = (x) => structuredClone(x)
  function persist(record, removedId) {
    const revision = ++sequence
    const fail = () => {
      if (sequence === revision) status('Session only · export to keep changes')
    }
    if (!db) return fail()
    try {
      const tx = db.transaction('library', 'readwrite')
      const store = tx.objectStore('library')
      if (removedId) store.delete(removedId)
      if (record) store.put(record, record.id)
      store.put({ active: active?.id, ...shelf }, 'settings')
      status('Saving…')
      tx.oncomplete = () => {
        if (sequence === revision) status('Saved locally')
      }
      tx.onabort = fail
    } catch {
      fail()
    }
  }
  async function init() {
    try {
      const values = await new Promise((resolve, reject) => {
        const request = indexedDB.open('manticore-decks', 1)
        request.onupgradeneeded = () => request.result.createObjectStore('library')
        request.onerror = request.onblocked = () => reject()
        request.onsuccess = () => {
          db = request.result
          const all = db.transaction('library').objectStore('library').getAll()
          all.onsuccess = () => resolve(all.result)
          all.onerror = () => reject()
        }
      })
      for (const item of values) if (item.id) records.set(item.id, item)
      const settings = values.find((x) => !x.id)
      if (settings) {
        shelf.packages = settings.packages
        shelf.collection = settings.collection
        active = records.get(settings.active)
      }
    } catch {
      db = null
    }
    if (!active) return start(createEmptyDeck())
    status('Saved locally')
    return copy(active.deck)
  }
  function start(deck) {
    const record = {
      id: crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(4)).join('-'),
      deck: copy(deck),
      history: [],
      redo: [],
      updated: Date.now(),
    }
    records.set(record.id, record)
    active = record
    persist(active)
    return deck
  }
  function select(record) {
    active = record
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
    active.deck = copy(deck)
    active.updated = now
    persist(active)
  }
  function undo(redo = false) {
    const [from, to] = redo ? [active.redo, active.history] : [active.history, active.redo]
    const step = from.shift()
    if (!step) return null
    to.unshift({ ...step, deck: active.deck })
    active.deck = step.deck
    active.label = ''
    return select(active)
  }
  function remove(record) {
    const id = typeof record === 'string' ? record : record?.id
    if (!id || !records.has(id)) return null
    records.delete(id)
    if (active?.id !== id) {
      persist(null, id)
      return null
    }
    const next = [...records.values()].sort((a, b) => b.updated - a.updated)[0]
    if (next) {
      active = next
      persist(null, id)
      return copy(active.deck)
    }
    const fresh = {
      id: crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(4)).join('-'),
      deck: copy(createEmptyDeck()),
      history: [],
      redo: [],
      updated: Date.now(),
    }
    records.set(fresh.id, fresh)
    active = fresh
    persist(fresh, id)
    return copy(active.deck)
  }
  return {
    init,
    select,
    start,
    save,
    undo,
    remove,
    shelf,
    records,
    get active() {
      return active
    },
    persist,
  }
}
