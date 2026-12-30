import deckData from '../../app/deck-data.cjs'
// Browser Scryfall art, card metadata, and token resolver.
// - Separate queues: fast concurrent queue for static CDN (cards.scryfall.io) vs strict <=10 req/s for api.scryfall.com.
// - Micro-batched /cards/collection lookup for cards missing UUIDs (up to 75 per API call) capturing both CDN URLs & Oracle text.
// - Persistent browser storage via Cache API (image blobs) + IndexedDB (Oracle metadata & name->CDN URL mapping).
// - Uses same-origin blob: URLs so WebGL textures never hit CORS taint.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CDN_CONCURRENT = 6
const CDN_GAP_MS = 0
const API_CONCURRENT = 1
const API_GAP_MS = 110
const BATCH_WINDOW_MS = 100
const BATCH_MAX_WAIT_MS = 300
const MAX_RETRIES = 3
const RETRY_BASE_MS = 1000
const FAIL_TTL_MS = 5 * 60 * 1000
const TRANSIENT_FAIL_TTL_MS = 15 * 1000
const SEARCH_TTL_MS = 10 * 60 * 1000
const META_TTL_MS = 30 * 24 * 60 * 60 * 1000
const ART_CACHE_NAME = '3dtrice-art-v1'
const IDB_NAME = '3dtrice-meta-v2'
const IDB_STORE = 'cards'

function foldName(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .trim()
    .toLowerCase()
}

function isRetryableStatus(status) {
  return (
    status === 429 || status === 408 || status === 500 || status === 502 || status === 503 || status === 504
  )
}

function parseRetryAfterMs(resp, fallbackMs) {
  try {
    const raw = resp?.headers?.get?.('retry-after')
    if (raw) {
      const secs = Number(raw)
      if (Number.isFinite(secs) && secs >= 0) return Math.min(15000, Math.max(fallbackMs, secs * 1000))
    }
  } catch {}
  return fallbackMs
}

const waitMs = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve())

const MAIN_TYPES = [
  'Land',
  'Creature',
  'Artifact',
  'Enchantment',
  'Planeswalker',
  'Instant',
  'Sorcery',
  'Battle',
]

// Cockatrice's tokens.xml appends " Token" whenever a token's name equals its subtype line (after "—").
// Named tokens (e.g. "Boo", "Blue Horror"), emblems, and "Copy" keep their exact name.
export function cockatriceTokenName(name, typeLine = '') {
  const clean = String(name || '').trim()
  if (!clean) return ''
  if (/\s+token$/i.test(clean) || /\(token\)$/i.test(clean) || /\bemblem\b/i.test(clean)) return clean
  const tl = String(typeLine || '').trim()
  if (!/^token\b/i.test(tl)) return clean
  const dashIdx = tl.indexOf('—')
  if (dashIdx < 0) return clean
  const subtypes = tl.slice(dashIdx + 1).trim()
  if (subtypes && subtypes.toLowerCase() === clean.toLowerCase()) return `${clean} Token`
  return clean
}

// Common MTG tokens with verified Scryfall UUIDs and Cockatrice tokens.xml names.
export const STAPLE_TOKENS = [
  {
    name: 'Treasure Token',
    pt: '',
    color: 'C',
    type: 'Token Artifact — Treasure',
    providerId: 'a3a684b7-27e0-4d9e-a064-9e03c6e50c89',
  },
  {
    name: 'Food Token',
    pt: '',
    color: 'C',
    type: 'Token Artifact — Food',
    providerId: 'bf36408d-ed85-497f-8e68-d3a922c388a0',
  },
  {
    name: 'Clue Token',
    pt: '',
    color: 'C',
    type: 'Token Artifact — Clue',
    providerId: '637c132d-4c88-4643-9566-1d829f15a9a7',
  },
  {
    name: 'Blood Token',
    pt: '',
    color: 'C',
    type: 'Token Artifact — Blood',
    providerId: '4e6879c3-8f30-4272-b1a3-253297a0d2f0',
  },
  {
    name: 'Map Token',
    pt: '',
    color: 'C',
    type: 'Token Artifact — Map',
    providerId: '4b590892-123e-4df8-b55c-86d78a6a1ef9',
  },
  {
    name: 'Powerstone Token',
    pt: '',
    color: 'C',
    type: 'Token Artifact — Powerstone',
    providerId: 'd45fe4b6-aeaf-4f84-b660-c7b482ed8512',
  },
  {
    name: 'Soldier Token',
    pt: '1/1',
    color: 'W',
    type: 'Token Creature — Soldier',
    providerId: 'f49e8a87-2494-4d30-a316-0f45f97e6e68',
  },
  {
    name: 'Spirit Token',
    pt: '1/1',
    color: 'W',
    type: 'Token Creature — Spirit',
    providerId: 'b74540cb-7e39-4737-a870-e185b0c01552',
  },
  {
    name: 'Angel Token',
    pt: '4/4',
    color: 'W',
    type: 'Token Creature — Angel',
    providerId: 'c3658a47-46c0-4a1a-b2d1-6f3c07d25f34',
  },
  {
    name: 'Goblin Token',
    pt: '1/1',
    color: 'R',
    type: 'Token Creature — Goblin',
    providerId: 'd5659348-8499-4134-8d1d-8d8a22f30f9e',
  },
  {
    name: 'Zombie Token',
    pt: '2/2',
    color: 'B',
    type: 'Token Creature — Zombie',
    providerId: '4c878868-971b-4449-9072-7325bc499807',
  },
  {
    name: 'Vampire Token',
    pt: '1/1',
    color: 'B',
    type: 'Token Creature — Vampire',
    providerId: '078c9684-9b7a-498c-823a-0b29b4158b1f',
  },
  {
    name: 'Saproling Token',
    pt: '1/1',
    color: 'G',
    type: 'Token Creature — Saproling',
    providerId: 'c8f59326-858e-43e1-93e4-9859e0138632',
  },
  {
    name: 'Elf Warrior Token',
    pt: '1/1',
    color: 'G',
    type: 'Token Creature — Elf Warrior',
    providerId: 'e81f47c7-a6a4-4f6b-a3b5-b5a25b789c71',
  },
  {
    name: 'Beast Token',
    pt: '3/3',
    color: 'G',
    type: 'Token Creature — Beast',
    providerId: 'f4f32056-1636-46d2-bd3a-09a09f6c39c4',
  },
  {
    name: 'Squirrel Token',
    pt: '1/1',
    color: 'G',
    type: 'Token Creature — Squirrel',
    providerId: '2c60448f-378a-4e28-b983-f5760072009e',
  },
  {
    name: 'Thopter Token',
    pt: '1/1',
    color: 'C',
    type: 'Token Artifact Creature — Thopter',
    providerId: '29a77e16-1d82-47d6-898b-d8b2f81b391a',
  },
  {
    name: 'Construct Token',
    pt: '1/1',
    color: 'C',
    type: 'Token Artifact Creature — Construct',
    providerId: '74f82d88-3f24-403e-bb80-08e447551ef9',
  },
  {
    name: 'Bird Token',
    pt: '1/1',
    color: 'U',
    type: 'Token Creature — Bird',
    providerId: '9524831a-846d-40f6-a72f-10c2155a95d1',
  },
  {
    name: 'Dragon Token',
    pt: '5/5',
    color: 'R',
    type: 'Token Creature — Dragon',
    providerId: '97b81031-d58c-46a2-991a-9a43d57b98f0',
  },
  { name: 'Copy', pt: '', color: 'C', type: 'Token', providerId: '9868913a-8284-4411-947b-910e5801723a' },
]

function primaryType(typeLine) {
  const s = String(typeLine || '')
  for (const t of MAIN_TYPES) if (s.includes(t)) return t
  return s.split('—')[0].trim() || 'Other'
}

const DFC_LAYOUTS = new Set(['transform', 'modal_dfc', 'reversible_card', 'double_faced_token'])

// Both face names can point at the same record, including in older IndexedDB caches.
function metaForFace(name, meta) {
  const back = meta.transformFaces?.[1]
  if (!back?.name || foldName(name) !== foldName(back.name)) return meta
  const type = back.type || meta.type
  return { ...meta, type, maintype: primaryType(type), pt: back.pt || '' }
}

function mapScryfallCard(card) {
  const faces = Array.isArray(card.card_faces) && card.card_faces.length ? card.card_faces : null
  const face = faces ? faces[0] : card
  const type = card.type_line || face.type_line || ''
  const colors = Array.isArray(card.colors)
    ? card.colors.join('')
    : Array.isArray(face.colors)
      ? face.colors.join('')
      : ''
  const pt =
    card.power != null && card.toughness != null
      ? `${card.power}/${card.toughness}`
      : face.power != null && face.toughness != null
        ? `${face.power}/${face.toughness}`
        : ''
  const text =
    faces && faces.length > 1
      ? faces.map((f) => `${f.name}: ${f.oracle_text || ''}`.trim()).join('\n//\n')
      : card.oracle_text || face.oracle_text || ''
  const imageUrl =
    card.image_uris?.normal ||
    faces?.[0]?.image_uris?.normal ||
    (UUID_RE.test(String(card.id || ''))
      ? `https://cards.scryfall.io/normal/front/${card.id[0]}/${card.id[1]}/${card.id}.jpg`
      : '')

  const selfFull = String(card.name || '')
    .trim()
    .toLowerCase()
  const selfFront = selfFull.split(' // ')[0].trim()
  const allParts = (Array.isArray(card.all_parts) ? card.all_parts : [])
    .filter((p) => {
      if (!p || !p.id || p.id === card.id) return false
      const pn = String(p.name || '')
        .trim()
        .toLowerCase()
      if (!pn || pn === selfFull || pn === selfFront) return false
      const comp = String(p.component || '').toLowerCase()
      const tl = String(p.type_line || '').toLowerCase()
      return comp === 'token' || comp === 'meld_result' || tl.startsWith('token') || tl.includes('emblem')
    })
    .map((p) => ({
      id: String(p.id),
      component: String(p.component || ''),
      name: String(p.name || ''),
      type: String(p.type_line || ''),
    }))

  let transformFaces = null
  if (faces && faces.length >= 2 && DFC_LAYOUTS.has(card.layout)) {
    transformFaces = faces.slice(0, 2).map((f, idx) => ({
      name: f.name || '',
      pt: f.power != null && f.toughness != null ? `${f.power}/${f.toughness}` : '',
      colors: Array.isArray(f.colors) ? f.colors.join('').toLowerCase() : '',
      type: f.type_line || '',
      providerId: card.id || '',
      side: idx === 1 ? 'back' : 'front',
      imageUrl:
        f.image_uris?.normal ||
        (UUID_RE.test(String(card.id || ''))
          ? `https://cards.scryfall.io/normal/${idx === 1 ? 'back' : 'front'}/${card.id[0]}/${card.id[1]}/${card.id}.jpg`
          : ''),
    }))
  }

  return {
    meta: {
      ...deckData.commanderFields(card),
      maintype: primaryType(type),
      type,
      manacost: card.mana_cost || face.mana_cost || '',
      text,
      colors,
      cmc: Number(card.cmc || 0),
      pt,
      allParts,
      transformFaces,
      relatedChecked: true,
    },
    imageUrl,
  }
}

function createQueue(maxConcurrent, minGapMs) {
  const pending = []
  let active = 0
  let lastStart = 0
  let pauseUntil = 0
  let pumpTimer = null

  function pump() {
    pumpTimer = null
    while (active < maxConcurrent && pending.length) {
      const now = Date.now()
      const wait = Math.max(0, Math.max(lastStart + minGapMs, pauseUntil) - now)
      if (wait > 0) {
        if (!pumpTimer) pumpTimer = setTimeout(pump, wait)
        return
      }
      const next = pending.shift()
      active++
      lastStart = Date.now()
      const queueWaitMs = Math.max(0, lastStart - next.enqueuedAt)
      const concurrency = active
      Promise.resolve()
        .then(() => next.task({ queueWaitMs, concurrency }))
        .then(
          (res) => next.resolve(res),
          () => next.resolve(null),
        )
        .finally(() => {
          active--
          pump()
        })
    }
  }

  return {
    run(task) {
      const enqueuedAt = Date.now()
      return new Promise((resolve) => {
        pending.push({ task, resolve, enqueuedAt })
        pump()
      })
    },
    backoff(ms) {
      if (ms > 0) pauseUntil = Math.max(pauseUntil, Date.now() + ms)
    },
  }
}

function createBrowserMetaStore() {
  if (typeof globalThis.indexedDB === 'undefined') return null
  let dbPromise = null
  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve) => {
        try {
          const req = globalThis.indexedDB.open(IDB_NAME, 1)
          req.onupgradeneeded = () => {
            const db = req.result
            if (!db.objectStoreNames.contains(IDB_STORE)) {
              db.createObjectStore(IDB_STORE, { keyPath: 'key' })
            }
          }
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => resolve(null)
        } catch {
          resolve(null)
        }
      })
    }
    return dbPromise
  }

  return {
    async getMany(keys) {
      const db = await openDb()
      if (!db || !keys.length) return new Map()
      return new Promise((resolve) => {
        const out = new Map()
        try {
          const tx = db.transaction(IDB_STORE, 'readonly')
          const store = tx.objectStore(IDB_STORE)
          const now = Date.now()
          for (const key of keys) {
            const req = store.get(key)
            req.onsuccess = () => {
              const row = req.result
              if (row && now - (row.updatedAt || 0) < META_TTL_MS) out.set(key, row)
            }
          }
          tx.oncomplete = () => resolve(out)
          tx.onerror = () => resolve(out)
        } catch {
          resolve(out)
        }
      })
    },
    async putMany(entries) {
      const db = await openDb()
      if (!db || !entries.length) return
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite')
          const store = tx.objectStore(IDB_STORE)
          const now = Date.now()
          for (const entry of entries) store.put({ ...entry, updatedAt: now })
          tx.oncomplete = () => resolve()
          tx.onerror = () => resolve()
        } catch {
          resolve()
        }
      })
    },
  }
}

function createBrowserArtCache() {
  if (typeof globalThis.caches === 'undefined' || typeof globalThis.Response === 'undefined') return null
  let cachePromise = null
  const openCache = () => {
    if (!cachePromise) cachePromise = globalThis.caches.open(ART_CACHE_NAME).catch(() => null)
    return cachePromise
  }
  const cacheUrl = (key) => `https://art-cache.local/${encodeURIComponent(key)}`
  return {
    async get(key) {
      try {
        const c = await openCache()
        if (!c) return null
        const hit = await c.match(cacheUrl(key))
        if (!hit) return null
        const blob = await hit.blob()
        return blob && blob.size ? blob : null
      } catch {
        return null
      }
    },
    async put(key, blob) {
      try {
        const c = await openCache()
        if (!c || !blob) return
        await c.put(
          cacheUrl(key),
          new globalThis.Response(blob, {
            headers: { 'Content-Type': blob.type || 'image/jpeg' },
          }),
        )
      } catch {}
    },
  }
}

export function createWebArtResolver(options = {}) {
  const fetcher = options.fetcher || ((...args) => globalThis.fetch(...args))
  const createObjectURL = options.createObjectURL || ((blob) => globalThis.URL.createObjectURL(blob))
  const cdnGapMs = options.cdnGapMs ?? CDN_GAP_MS
  const apiGapMs = options.apiGapMs ?? options.minGapMs ?? API_GAP_MS
  const batchWindowMs = options.batchWindowMs ?? BATCH_WINDOW_MS
  const batchMaxWaitMs =
    options.batchMaxWaitMs ??
    Math.max(batchWindowMs * 3, BATCH_MAX_WAIT_MS * (batchWindowMs / BATCH_WINDOW_MS))
  const maxRetries = options.maxRetries ?? MAX_RETRIES
  const retryBaseMs = options.retryBaseMs ?? RETRY_BASE_MS
  const failTtlMs = options.failTtlMs ?? FAIL_TTL_MS
  const transientFailTtlMs = options.transientFailTtlMs ?? TRANSIENT_FAIL_TTL_MS
  const artDisk = options.artCache !== undefined ? options.artCache : createBrowserArtCache()
  const metaDisk = options.metaStore !== undefined ? options.metaStore : createBrowserMetaStore()

  const isLocalDev =
    typeof globalThis.location !== 'undefined' &&
    (globalThis.location.hostname === '127.0.0.1' || globalThis.location.hostname === 'localhost')

  const profileEvents = []
  let profileBuffer = []
  let profileFlushTimer = null
  const onMetric = options.onMetric || null

  function flushProfile() {
    profileFlushTimer = null
    if (!profileBuffer.length || !isLocalDev) {
      profileBuffer = []
      return
    }
    const batch = profileBuffer
    profileBuffer = []
    try {
      const payload = JSON.stringify({ events: batch })
      if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
        navigator.sendBeacon('/__profile', new Blob([payload], { type: 'application/json' }))
      } else {
        globalThis
          .fetch?.('/__profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            keepalive: true,
          })
          ?.catch?.(() => {})
      }
    } catch {}
  }

  function record(entry) {
    const ev = { ts: Date.now(), ...entry }
    profileEvents.push(ev)
    if (profileEvents.length > 4000) profileEvents.splice(0, profileEvents.length - 4000)
    onMetric?.(ev)
    if (isLocalDev && !options.fetcher) {
      profileBuffer.push(ev)
      if (profileBuffer.length >= 20) flushProfile()
      else if (!profileFlushTimer) profileFlushTimer = setTimeout(flushProfile, 350)
    }
  }

  const artCache = new Map()
  const inFlight = new Map()
  const failedAt = new Map()
  const metaCache = new Map()
  const imageUrlCache = new Map()
  const backFaceNames = new Set()
  const relatedCache = new Map()
  const partDetailCache = new Map()
  const tokenSearchCache = new Map()
  const cardSearchCache = new Map()
  const printsCache = new Map()
  const stapleByName = new Map()
  for (const t of STAPLE_TOKENS) {
    const low = t.name.toLowerCase()
    stapleByName.set(low, t)
    if (low.endsWith(' token')) stapleByName.set(low.slice(0, -6).trim(), t)
  }

  const cdnQueue = createQueue(CDN_CONCURRENT, cdnGapMs)
  const apiQueue = createQueue(API_CONCURRENT, apiGapMs)

  // Coalescing micro-batcher for cards missing UUIDs (and single-card metadata lookups):
  // accumulates names across a debounce window (up to batchMaxWaitMs) AND across any in-flight
  // /cards/collection request so rapid sequential draws coalesce into far fewer API calls (up to 75/call).
  const pendingNameLookups = new Map() // lowName -> { name, resolvers: [] }
  let nameBatchTimer = null
  let nameBatchFirstAt = 0
  let nameBatchRunning = false

  function storeCardData(card, entriesToPersist) {
    const { meta, imageUrl } = mapScryfallCard(card)
    const keys = new Set()
    const addKey = (raw) => {
      if (!raw) return
      const low = String(raw).trim().toLowerCase()
      const folded = foldName(raw)
      if (low) keys.add(low)
      if (folded) keys.add(folded)
    }
    addKey(card.name)
    if (Array.isArray(card.card_faces) && card.card_faces[0]?.name) {
      addKey(card.card_faces[0].name)
    }
    for (const k of keys) {
      metaCache.set(k, meta)
      if (imageUrl) imageUrlCache.set(k, imageUrl)
      entriesToPersist.push({ key: k, meta, imageUrl })
    }
    if (meta.transformFaces?.[1]?.name) {
      const back = meta.transformFaces[1]
      const backLow = back.name.trim().toLowerCase()
      const backFolded = foldName(back.name)
      backFaceNames.add(backLow)
      if (backFolded) backFaceNames.add(backFolded)
      metaCache.set(backLow, meta)
      if (backFolded) metaCache.set(backFolded, meta)
      if (back.imageUrl) {
        imageUrlCache.set(backLow, back.imageUrl)
        if (backFolded) imageUrlCache.set(backFolded, back.imageUrl)
      }
      entriesToPersist.push({ key: backLow, meta, imageUrl: back.imageUrl || imageUrl })
    }
  }

  async function fetchCollectionChunk(chunk, kind) {
    const entriesToPersist = []
    let succeeded = false
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const outcome = await apiQueue.run(async (ctx) => {
        const remaining =
          kind === 'api-collection-art'
            ? chunk.filter((n) => {
                const front = n.split(' // ')[0].trim()
                return !imageUrlCache.has(front.toLowerCase()) && !imageUrlCache.has(foldName(front))
              })
            : kind === 'api-collection-meta'
              ? chunk.filter((n) => {
                  const front = n.split(' // ')[0].trim()
                  return !metaCache.has(front.toLowerCase()) && !metaCache.has(foldName(front))
                })
              : chunk
        if (!remaining.length) return { ok: true, retry: false, retryDelayMs: 0 }
        const started = Date.now()
        let status = 0
        let ok = false
        let returned = 0
        let retryDelayMs = 0
        try {
          const resp = await fetcher('https://api.scryfall.com/cards/collection', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifiers: remaining.map((n) => ({ name: n.split(' // ')[0].trim() })),
            }),
          })
          status = resp?.status ?? (resp?.ok ? 200 : 0)
          if (status === 429) {
            retryDelayMs = parseRetryAfterMs(resp, retryBaseMs * Math.pow(2, attempt))
            apiQueue.backoff(retryDelayMs)
          } else if (isRetryableStatus(status)) {
            retryDelayMs = retryBaseMs * Math.pow(2, attempt)
          }
          if (!resp || !resp.ok) return { ok: false, retry: isRetryableStatus(status), retryDelayMs }
          const json = await resp.json()
          ok = true
          returned = (json.data || []).length
          for (const card of json.data || []) storeCardData(card, entriesToPersist)
          return { ok: true, retry: false, retryDelayMs: 0 }
        } catch {
          retryDelayMs = retryBaseMs * Math.pow(2, attempt)
          return { ok: false, retry: true, retryDelayMs }
        } finally {
          record({
            op: kind === 'api-collection-art' ? 'picture' : 'cardMeta',
            kind,
            host: 'api.scryfall.com',
            count: remaining.length,
            returned,
            status,
            ok,
            attempt,
            queueWaitMs: ctx.queueWaitMs,
            fetchMs: Math.max(0, Date.now() - started),
            active: ctx.concurrency,
          })
        }
      })
      if (outcome?.ok) {
        succeeded = true
        break
      }
      if (!outcome?.retry || attempt >= maxRetries) break
      if (outcome.retryDelayMs > 0) await waitMs(outcome.retryDelayMs)
    }
    if (entriesToPersist.length && metaDisk) {
      metaDisk.putMany(entriesToPersist).catch(() => {})
    }
    return { ok: succeeded }
  }

  function scheduleNameBatch() {
    if (nameBatchRunning || !pendingNameLookups.size) return
    if (pendingNameLookups.size >= 75) {
      clearTimeout(nameBatchTimer)
      nameBatchTimer = null
      nameBatchFirstAt = 0
      flushNameBatch()
      return
    }
    const now = Date.now()
    if (!nameBatchFirstAt) nameBatchFirstAt = now
    const remaining = Math.max(0, batchMaxWaitMs - (now - nameBatchFirstAt))
    const delay = Math.min(batchWindowMs, remaining)
    clearTimeout(nameBatchTimer)
    nameBatchTimer = setTimeout(() => {
      nameBatchTimer = null
      nameBatchFirstAt = 0
      flushNameBatch()
    }, delay)
  }

  function flushNameBatch() {
    if (nameBatchRunning) return
    if (!pendingNameLookups.size) return
    nameBatchRunning = true
    clearTimeout(nameBatchTimer)
    nameBatchTimer = null
    nameBatchFirstAt = 0

    ;(async () => {
      try {
        // Take up to 75 queued entries for this pass; any new draws arriving during IDB/network
        // remain in pendingNameLookups and coalesce into the next scheduled batch.
        const all = [...pendingNameLookups.entries()]
        const items = all.slice(0, 75)
        for (const [low] of items) pendingNameLookups.delete(low)

        const keys = [...new Set(items.flatMap(([low, e]) => [low, foldName(e.name)].filter(Boolean)))]
        if (metaDisk && keys.length) {
          const diskHits = await metaDisk.getMany(keys)
          for (const [k, row] of diskHits.entries()) {
            if (row.meta) metaCache.set(k, row.meta)
            if (row.imageUrl) imageUrlCache.set(k, row.imageUrl)
          }
        }

        const unresolved = []
        for (const [low, entry] of items) {
          const folded = foldName(entry.name)
          const hit = imageUrlCache.get(low) || imageUrlCache.get(folded)
          const metaHit = metaCache.get(low) || metaCache.get(folded)
          if (hit && (!entry.needMeta || metaHit)) {
            record({ op: 'picture', kind: 'idb-hit', host: 'local', name: entry.name, ok: true, fetchMs: 0 })
            for (const res of entry.resolvers) res({ url: hit, lookupOk: true })
          } else {
            unresolved.push([low, entry])
          }
        }

        if (unresolved.length) {
          // If more cards arrived while checking IndexedDB, top up this slice to 75 before calling Scryfall.
          while (unresolved.length < 75 && pendingNameLookups.size) {
            const nextEntry = pendingNameLookups.entries().next().value
            if (!nextEntry) break
            const [low, entry] = nextEntry
            pendingNameLookups.delete(low)
            const folded = foldName(entry.name)
            const hit = imageUrlCache.get(low) || imageUrlCache.get(folded)
            const metaHit = metaCache.get(low) || metaCache.get(folded)
            if (hit && (!entry.needMeta || metaHit)) {
              for (const res of entry.resolvers) res({ url: hit, lookupOk: true })
            } else {
              unresolved.push([low, entry])
            }
          }

          const { ok: lookupOk } = await fetchCollectionChunk(
            unresolved.map(([, e]) => e.name),
            'api-collection-art',
          )
          for (const [low, entry] of unresolved) {
            const folded = foldName(entry.name)
            const hit = imageUrlCache.get(low) || imageUrlCache.get(folded) || null
            for (const res of entry.resolvers) res({ url: hit, lookupOk })
          }
        }
      } finally {
        nameBatchRunning = false
        if (pendingNameLookups.size) scheduleNameBatch()
      }
    })()
  }

  function resolveNameImageUrl(cleanName, needMeta = false) {
    const low = cleanName.toLowerCase()
    const folded = foldName(cleanName)
    const cached = imageUrlCache.get(low) || imageUrlCache.get(folded)
    const cachedMeta = metaCache.get(low) || metaCache.get(folded)
    if (cached && (!needMeta || cachedMeta)) return Promise.resolve({ url: cached, lookupOk: true })
    return new Promise((resolve) => {
      let entry = pendingNameLookups.get(low)
      if (!entry) {
        entry = { name: cleanName, needMeta, resolvers: [] }
        pendingNameLookups.set(low, entry)
      } else if (needMeta) {
        entry.needMeta = true
      }
      entry.resolvers.push(resolve)
      scheduleNameBatch()
    })
  }

  async function fetchBlobUrl(url, queue, meta) {
    let lastTransient = false
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const outcome = await queue.run(async (ctx) => {
        const started = Date.now()
        let status = 0
        let bytes = 0
        let ok = false
        let retryDelayMs = 0
        try {
          const resp = await fetcher(url)
          status = resp?.status ?? (resp?.ok ? 200 : 0)
          if (status === 429) {
            retryDelayMs = parseRetryAfterMs(resp, retryBaseMs * Math.pow(2, attempt))
            queue.backoff(retryDelayMs)
          } else if (isRetryableStatus(status)) {
            retryDelayMs = retryBaseMs * Math.pow(2, attempt)
          }
          if (!resp || !resp.ok) {
            return { url: null, retry: isRetryableStatus(status), retryDelayMs }
          }
          const blob = await resp.blob()
          bytes = blob?.size || 0
          if (!blob || !bytes) return { url: null, retry: false, retryDelayMs: 0 }
          ok = true
          if (artDisk) artDisk.put(meta.cacheKey, blob).catch(() => {})
          return { url: createObjectURL(blob), retry: false, retryDelayMs: 0 }
        } catch {
          retryDelayMs = retryBaseMs * Math.pow(2, attempt)
          return { url: null, retry: true, retryDelayMs }
        } finally {
          record({
            op: 'picture',
            kind: meta.kind,
            host: meta.host,
            name: meta.name,
            hasPrint: meta.hasPrint,
            status,
            ok,
            attempt,
            bytes,
            queueWaitMs: ctx.queueWaitMs,
            fetchMs: Math.max(0, Date.now() - started),
            active: ctx.concurrency,
          })
        }
      })
      if (outcome?.url) return { url: outcome.url, transient: false }
      lastTransient = Boolean(outcome?.retry)
      if (!lastTransient || attempt >= maxRetries) break
      if (outcome.retryDelayMs > 0) await waitMs(outcome.retryDelayMs)
    }
    return { url: null, transient: lastTransient }
  }

  async function resolveArt(key, name, print) {
    // 1. Check persistent browser Cache API first (0 network calls).
    if (artDisk) {
      const started = Date.now()
      const cachedBlob = await artDisk.get(key)
      if (cachedBlob) {
        record({
          op: 'picture',
          kind: 'disk-cache-hit',
          host: 'local',
          name,
          ok: true,
          bytes: cachedBlob.size || 0,
          queueWaitMs: 0,
          fetchMs: Math.max(0, Date.now() - started),
        })
        return { url: createObjectURL(cachedBlob), transient: false }
      }
    }

    // 2. Direct static CDN fetch when we have a Scryfall UUID.
    const cleanPrint = String(print || '')
      .trim()
      .toLowerCase()
    const hasPrint = UUID_RE.test(cleanPrint)
    if (hasPrint) {
      const lowName = String(name || '')
        .trim()
        .toLowerCase()
      const side = backFaceNames.has(lowName) || backFaceNames.has(foldName(name)) ? 'back' : 'front'
      const cdn = `https://cards.scryfall.io/normal/${side}/${cleanPrint[0]}/${cleanPrint[1]}/${cleanPrint}.jpg`
      const res = await fetchBlobUrl(cdn, cdnQueue, {
        cacheKey: key,
        kind: 'cdn-uuid',
        host: 'cards.scryfall.io',
        name,
        hasPrint: true,
      })
      if (res.url) return res
      // If the CDN failed transiently (429/5xx/network) after retries, don't hammer the API endpoint too.
      if (res.transient) return res
    }

    const cleanName = String(name || '')
      .split(' // ')[0]
      .trim()
    if (!cleanName) return { url: null, transient: false }

    // 3. Curated staple token UUID -> static CDN directly.
    const staple = stapleByName.get(cleanName.toLowerCase())
    if (staple && UUID_RE.test(staple.providerId)) {
      const id = staple.providerId
      const cdn = `https://cards.scryfall.io/normal/front/${id[0]}/${id[1]}/${id}.jpg`
      const res = await fetchBlobUrl(cdn, cdnQueue, {
        cacheKey: key,
        kind: 'cdn-staple',
        host: 'cards.scryfall.io',
        name: cleanName,
        hasPrint: false,
      })
      if (res.url || res.transient) return res
    }

    // 4. Coalescing micro-batched /cards/collection lookup (up to 75 names per call) -> static CDN fetch.
    const { url: resolvedCdn, lookupOk } = await resolveNameImageUrl(cleanName)
    if (resolvedCdn) {
      const res = await fetchBlobUrl(resolvedCdn, cdnQueue, {
        cacheKey: key,
        kind: 'cdn-resolved',
        host: 'cards.scryfall.io',
        name: cleanName,
        hasPrint: false,
      })
      if (res.url || res.transient) return res
    }

    // If /cards/collection failed due to 429/5xx/network error, do NOT fan out into N /cards/named calls.
    if (!lookupOk) return { url: null, transient: true }

    // 5. Final fallback only for unusual names/tokens genuinely not matched by /cards/collection.
    const namedUrl = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(cleanName)}&format=image&version=normal`
    return fetchBlobUrl(namedUrl, apiQueue, {
      cacheKey: key,
      kind: 'api-named',
      host: 'api.scryfall.com',
      name: cleanName,
      hasPrint,
    })
  }

  function picture(name, print = '') {
    const key = `${String(name || '').toLowerCase()}|${String(print || '').toLowerCase()}`
    if (!name && !print) return Promise.resolve(null)
    if (artCache.has(key)) {
      record({ op: 'picture', kind: 'memory-hit', host: 'local', name, ok: true, fetchMs: 0, queueWaitMs: 0 })
      return Promise.resolve(artCache.get(key))
    }
    const failed = failedAt.get(key)
    if (failed && Date.now() < failed) {
      record({
        op: 'picture',
        kind: 'fail-cache-hit',
        host: 'local',
        name,
        ok: false,
        fetchMs: 0,
        queueWaitMs: 0,
      })
      return Promise.resolve(null)
    }
    if (inFlight.has(key)) {
      record({ op: 'picture', kind: 'dedup-hit', host: 'local', name, ok: true, fetchMs: 0, queueWaitMs: 0 })
      return inFlight.get(key)
    }

    const promise = resolveArt(key, name, print).then((res) => {
      inFlight.delete(key)
      const url = res?.url || null
      if (url) {
        artCache.set(key, url)
        failedAt.delete(key)
      } else {
        failedAt.set(key, Date.now() + (res?.transient ? transientFailTtlMs : failTtlMs))
      }
      return url
    })
    inFlight.set(key, promise)
    return promise
  }

  async function cardMeta(names = []) {
    const out = {}
    const needDisk = []
    const seen = new Set()
    let memHits = 0
    for (const raw of Array.isArray(names) ? names : []) {
      const name = String(raw || '').trim()
      if (!name) continue
      const low = name.toLowerCase()
      const front = name.split(' // ')[0].trim()
      const frontLow = front.toLowerCase()
      const hit =
        metaCache.get(low) ||
        metaCache.get(frontLow) ||
        metaCache.get(foldName(name)) ||
        metaCache.get(foldName(front))
      if (hit) {
        out[name] = metaForFace(name, hit)
        memHits++
        continue
      }
      if (!seen.has(frontLow)) {
        seen.add(frontLow)
        needDisk.push({ name, low, frontLow })
      }
    }

    // Check IndexedDB before hitting Scryfall API.
    const missing = []
    let diskHitsCount = 0
    if (needDisk.length && metaDisk) {
      const lookupKeys = [...new Set(needDisk.flatMap((x) => [x.low, x.frontLow]))]
      const diskHits = await metaDisk.getMany(lookupKeys)
      for (const item of needDisk) {
        const row = diskHits.get(item.low) || diskHits.get(item.frontLow)
        if (row?.meta) {
          metaCache.set(item.low, row.meta)
          metaCache.set(item.frontLow, row.meta)
          if (row.imageUrl) {
            imageUrlCache.set(item.low, row.imageUrl)
            imageUrlCache.set(item.frontLow, row.imageUrl)
          }
          diskHitsCount++
        } else {
          missing.push(item.name)
        }
      }
    } else {
      for (const item of needDisk) missing.push(item.name)
    }

    if (memHits && !diskHitsCount && !missing.length) {
      record({
        op: 'cardMeta',
        kind: 'memory-hit',
        host: 'local',
        count: memHits,
        ok: true,
        fetchMs: 0,
        queueWaitMs: 0,
      })
    } else if (diskHitsCount) {
      record({
        op: 'cardMeta',
        kind: 'idb-hit',
        host: 'local',
        count: diskHitsCount,
        ok: true,
        fetchMs: 0,
        queueWaitMs: 0,
      })
    }

    if (missing.length > 0 && missing.length < 16) {
      await Promise.all(missing.map((n) => resolveNameImageUrl(n.split(' // ')[0].trim(), true)))
    } else {
      for (let i = 0; i < missing.length; i += 75) {
        const chunk = missing.slice(i, i + 75)
        try {
          await fetchCollectionChunk(chunk, 'api-collection-meta')
        } catch {}
      }
    }

    for (const raw of Array.isArray(names) ? names : []) {
      const name = String(raw || '').trim()
      if (!name || out[name]) continue
      const front = name.split(' // ')[0].trim()
      const hit =
        metaCache.get(name.toLowerCase()) ||
        metaCache.get(front.toLowerCase()) ||
        metaCache.get(foldName(name)) ||
        metaCache.get(foldName(front))
      if (hit) out[name] = metaForFace(name, hit)
    }
    return out
  }

  async function searchTokens(query = '', limit = 40) {
    const q = String(query || '')
      .trim()
      .toLowerCase()
    const max = Math.min(80, Math.max(1, Number(limit) || 40))
    const localMatches = STAPLE_TOKENS.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q) ||
        t.pt.toLowerCase().includes(q),
    )

    if (q.length < 2) return localMatches.slice(0, max)

    const cached = tokenSearchCache.get(q)
    let remote = []
    if (cached && Date.now() - cached.at < SEARCH_TTL_MS) {
      remote = cached.items
      record({ op: 'searchTokens', kind: 'memory-hit', host: 'local', name: q, ok: true, fetchMs: 0 })
    } else {
      try {
        const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`is:token name:${q}`)}&unique=cards`
        await apiQueue.run(async (ctx) => {
          const started = Date.now()
          let status = 0
          let ok = false
          try {
            const resp = await fetcher(url)
            status = resp?.status ?? (resp?.ok ? 200 : 0)
            if (status === 429) apiQueue.backoff(1000)
            if (resp && resp.ok) {
              const json = await resp.json()
              ok = true
              remote = (json.data || []).slice(0, max).map((c) => {
                const face = Array.isArray(c.card_faces) && c.card_faces.length ? c.card_faces[0] : c
                const pt =
                  c.power != null && c.toughness != null
                    ? `${c.power}/${c.toughness}`
                    : face.power != null && face.toughness != null
                      ? `${face.power}/${face.toughness}`
                      : ''
                const colors = Array.isArray(c.colors)
                  ? c.colors.join('')
                  : Array.isArray(face.colors)
                    ? face.colors.join('')
                    : ''
                const type = c.type_line || face.type_line || 'Token'
                return {
                  name: cockatriceTokenName(c.name || 'Token', type),
                  pt,
                  color: colors || 'C',
                  type,
                  providerId: c.id || '',
                }
              })
              tokenSearchCache.set(q, { at: Date.now(), items: remote })
            }
          } finally {
            record({
              op: 'searchTokens',
              kind: 'api-token-search',
              host: 'api.scryfall.com',
              name: q,
              returned: remote.length,
              status,
              ok,
              queueWaitMs: ctx.queueWaitMs,
              fetchMs: Math.max(0, Date.now() - started),
              active: ctx.concurrency,
            })
          }
        })
      } catch {}
    }

    const merged = []
    const seen = new Set()
    for (const item of [...localMatches, ...remote]) {
      const k = `${item.name.toLowerCase()}|${item.pt}|${item.color}`
      if (seen.has(k)) continue
      seen.add(k)
      merged.push(item)
      if (merged.length >= max) break
    }
    return merged
  }

  async function searchCards(query = '', limit = 30) {
    const q = String(query || '').trim()
    const max = Math.min(60, Math.max(1, Number(limit) || 30))
    if (q.length < 2) return []
    const cacheKey = `${q.toLowerCase()}|${max}`
    const cached = cardSearchCache.get(cacheKey)
    if (cached && Date.now() - cached.at < SEARCH_TTL_MS) {
      record({ op: 'searchCards', kind: 'memory-hit', host: 'local', name: q, ok: true, fetchMs: 0 })
      return cached.items
    }
    const items = []
    const entriesToPersist = []
    try {
      const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=cards`
      await apiQueue.run(async (ctx) => {
        const started = Date.now()
        let status = 0
        let ok = false
        try {
          const resp = await fetcher(url)
          status = resp?.status ?? (resp?.ok ? 200 : 0)
          if (status === 429) apiQueue.backoff(1000)
          if (!resp || !resp.ok) return
          const json = await resp.json()
          ok = true
          for (const card of (json.data || []).slice(0, max)) {
            const { meta, imageUrl } = mapScryfallCard(card)
            const name = card.name || ''
            if (!name) continue
            const low = name.toLowerCase()
            metaCache.set(low, meta)
            if (imageUrl) imageUrlCache.set(low, imageUrl)
            entriesToPersist.push({ key: low, meta, imageUrl })
            items.push({
              name,
              print: card.id || '',
              set: String(card.set || '').toUpperCase(),
              collectorNumber: String(card.collector_number || ''),
              ...meta,
            })
          }
          cardSearchCache.set(cacheKey, { at: Date.now(), items })
        } finally {
          record({
            op: 'searchCards',
            kind: 'api-card-search',
            host: 'api.scryfall.com',
            name: q,
            returned: items.length,
            status,
            ok,
            queueWaitMs: ctx.queueWaitMs,
            fetchMs: Math.max(0, Date.now() - started),
            active: ctx.concurrency,
          })
        }
      })
    } catch {}
    if (entriesToPersist.length && metaDisk) {
      metaDisk.putMany(entriesToPersist).catch(() => {})
    }
    return items
  }

  async function cardPrints(name = '') {
    const cleanName = String(name || '')
      .split(' // ')[0]
      .trim()
    if (!cleanName) return []
    const key = cleanName.toLowerCase()
    const cached = printsCache.get(key)
    if (cached && Date.now() - cached.at < 30 * 60 * 1000) {
      record({ op: 'cardPrints', kind: 'memory-hit', host: 'local', name: cleanName, ok: true, fetchMs: 0 })
      return cached.items
    }
    const items = []
    try {
      const q = `!"${cleanName.replace(/"/g, '')}"`
      const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released`
      await apiQueue.run(async (ctx) => {
        const started = Date.now()
        let status = 0
        let ok = false
        try {
          const resp = await fetcher(url)
          status = resp?.status ?? (resp?.ok ? 200 : 0)
          if (status === 429) apiQueue.backoff(1000)
          if (!resp || !resp.ok) return
          const json = await resp.json()
          ok = true
          for (const card of (json.data || []).slice(0, 120)) {
            const thumb =
              card.image_uris?.small ||
              card.card_faces?.[0]?.image_uris?.small ||
              card.image_uris?.normal ||
              card.card_faces?.[0]?.image_uris?.normal ||
              ''
            const normal =
              card.image_uris?.normal ||
              card.card_faces?.[0]?.image_uris?.normal ||
              (UUID_RE.test(String(card.id || ''))
                ? `https://cards.scryfall.io/normal/front/${card.id[0]}/${card.id[1]}/${card.id}.jpg`
                : '')
            items.push({
              id: card.id || '',
              name: card.name || cleanName,
              set: String(card.set || '').toUpperCase(),
              setName: card.set_name || '',
              collectorNumber: String(card.collector_number || ''),
              releasedAt: card.released_at || '',
              thumbUrl: thumb || normal,
              imageUrl: normal,
            })
          }
          printsCache.set(key, { at: Date.now(), items })
        } finally {
          record({
            op: 'cardPrints',
            kind: 'api-prints',
            host: 'api.scryfall.com',
            name: cleanName,
            returned: items.length,
            status,
            ok,
            queueWaitMs: ctx.queueWaitMs,
            fetchMs: Math.max(0, Date.now() - started),
            active: ctx.concurrency,
          })
        }
      })
    } catch {}
    return items
  }

  async function resolvePrints(entries = []) {
    const clean = (Array.isArray(entries) ? entries : [])
      .map((e) => ({
        name: String(e?.name || '').trim(),
        set: String(e?.set || '')
          .trim()
          .toLowerCase(),
        collectorNumber: String(e?.collectorNumber || '').trim(),
      }))
      .filter((e) => e.set && (e.collectorNumber || e.name))

    const resolved = {}
    const entriesToPersist = []
    for (let i = 0; i < clean.length; i += 75) {
      const chunk = clean.slice(i, i + 75)
      const identifiers = chunk.map((e) =>
        e.collectorNumber
          ? { set: e.set, collector_number: e.collectorNumber }
          : { name: e.name.split(' // ')[0].trim(), set: e.set },
      )
      try {
        await apiQueue.run(async (ctx) => {
          const started = Date.now()
          let status = 0
          let ok = false
          let returned = 0
          try {
            const resp = await fetcher('https://api.scryfall.com/cards/collection', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ identifiers }),
            })
            status = resp?.status ?? (resp?.ok ? 200 : 0)
            if (status === 429) apiQueue.backoff(1000)
            if (!resp || !resp.ok) return
            const json = await resp.json()
            ok = true
            returned = (json.data || []).length
            for (const card of json.data || []) {
              const { meta, imageUrl } = mapScryfallCard(card)
              const setUp = String(card.set || '').toUpperCase()
              const num = String(card.collector_number || '')
              const val = {
                id: card.id || '',
                name: card.name || '',
                set: setUp,
                collectorNumber: num,
                imageUrl,
                meta,
              }
              if (setUp && num) resolved[`${setUp}|${num.toLowerCase()}`] = val
              if (card.name && setUp) {
                resolved[`${card.name.toLowerCase()}|${setUp}`] = val
                const front = card.name.split(' // ')[0].trim().toLowerCase()
                resolved[`${front}|${setUp}`] = val
                metaCache.set(card.name.toLowerCase(), meta)
                metaCache.set(front, meta)
                if (imageUrl) {
                  imageUrlCache.set(card.name.toLowerCase(), imageUrl)
                  imageUrlCache.set(front, imageUrl)
                }
                entriesToPersist.push({ key: card.name.toLowerCase(), meta, imageUrl })
              }
            }
          } finally {
            record({
              op: 'resolvePrints',
              kind: 'api-collection-prints',
              host: 'api.scryfall.com',
              count: chunk.length,
              returned,
              status,
              ok,
              queueWaitMs: ctx.queueWaitMs,
              fetchMs: Math.max(0, Date.now() - started),
              active: ctx.concurrency,
            })
          }
        })
      } catch {}
    }
    if (entriesToPersist.length && metaDisk) {
      metaDisk.putMany(entriesToPersist).catch(() => {})
    }
    return resolved
  }

  async function relatedCards(name = '') {
    const raw = String(name || '').trim()
    if (!raw) return []
    const low = raw.toLowerCase()
    const frontLow = raw.split(' // ')[0].trim().toLowerCase()
    if (relatedCache.has(low)) return relatedCache.get(low).slice()

    const cachedMeta = () =>
      metaCache.get(low) || metaCache.get(frontLow) || metaCache.get(foldName(frontLow))
    let meta = cachedMeta()
    if ((!meta || !meta.relatedChecked) && metaDisk) {
      const diskHits = await metaDisk.getMany([...new Set([low, frontLow])])
      const row = diskHits.get(low) || diskHits.get(frontLow)
      if (row?.meta) {
        meta = row.meta
        metaCache.set(low, meta)
        metaCache.set(frontLow, meta)
      }
    }

    if (!meta || !meta.relatedChecked) {
      try {
        await fetchCollectionChunk([raw], 'api-collection-related')
      } catch {}
      meta = cachedMeta()
    }

    if (!meta) return []

    const items = []
    const parts = Array.isArray(meta.allParts) ? meta.allParts : []
    if (parts.length) {
      const missingIds = []
      const needDiskIds = []
      for (const p of parts) {
        if (!partDetailCache.has(p.id)) needDiskIds.push(p.id)
      }
      if (needDiskIds.length && metaDisk) {
        const diskParts = await metaDisk.getMany(needDiskIds.map((id) => 'part:' + id))
        for (const id of needDiskIds) {
          const row = diskParts.get('part:' + id)
          if (row?.part) partDetailCache.set(id, row.part)
          else missingIds.push(id)
        }
      } else {
        missingIds.push(...needDiskIds)
      }

      if (missingIds.length) {
        const toPersist = []
        for (let i = 0; i < missingIds.length; i += 75) {
          const slice = missingIds.slice(i, i + 75)
          try {
            await apiQueue.run(async (ctx) => {
              const started = Date.now()
              let status = 0
              let ok = false
              let returned = 0
              try {
                const resp = await fetcher('https://api.scryfall.com/cards/collection', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ identifiers: slice.map((id) => ({ id })) }),
                })
                status = resp?.status ?? (resp?.ok ? 200 : 0)
                if (status === 429) apiQueue.backoff(1000)
                if (!resp || !resp.ok) return
                const json = await resp.json()
                ok = true
                returned = (json.data || []).length
                for (const c of json.data || []) {
                  if (!c.id) continue
                  const face = Array.isArray(c.card_faces) && c.card_faces.length ? c.card_faces[0] : c
                  const pt =
                    c.power != null && c.toughness != null
                      ? `${c.power}/${c.toughness}`
                      : face.power != null && face.toughness != null
                        ? `${face.power}/${face.toughness}`
                        : ''
                  const colors = Array.isArray(c.colors)
                    ? c.colors.join('').toLowerCase()
                    : Array.isArray(face.colors)
                      ? face.colors.join('').toLowerCase()
                      : ''
                  const part = {
                    name: c.name || '',
                    pt,
                    colors,
                    type: c.type_line || face.type_line || 'Token',
                    providerId: c.id,
                  }
                  partDetailCache.set(c.id, part)
                  toPersist.push({ key: 'part:' + c.id, part })
                }
              } finally {
                record({
                  op: 'relatedCards',
                  kind: 'api-collection-parts',
                  host: 'api.scryfall.com',
                  count: slice.length,
                  returned,
                  status,
                  ok,
                  queueWaitMs: ctx.queueWaitMs,
                  fetchMs: Math.max(0, Date.now() - started),
                  active: ctx.concurrency,
                })
              }
            })
          } catch {}
        }
        if (toPersist.length && metaDisk) metaDisk.putMany(toPersist).catch(() => {})
      }

      for (const p of parts) {
        const detail = partDetailCache.get(p.id)
        const type = detail?.type || p.type || 'Token'
        const rawName = detail?.name || p.name
        items.push({
          name: cockatriceTokenName(rawName, type),
          pt: detail?.pt || '',
          colors: detail?.colors || '',
          type,
          providerId: p.id,
          isToken: String(p.component || '').toLowerCase() === 'token' || /^token\b|emblem/i.test(type),
          attach: '',
          exclude: false,
          persistent: /emblem/i.test(type),
          count: 1,
          variableCount: false,
        })
      }
    }

    if (Array.isArray(meta.transformFaces) && meta.transformFaces.length >= 2) {
      const backName = foldName(meta.transformFaces[1]?.name)
      if (backName) backFaceNames.add(backName)
      // Search results and disk hits may have populated only the first face.
      for (const face of meta.transformFaces) {
        if (face?.name) metaCache.set(foldName(face.name), meta)
      }
      const target = backName && backName === foldName(raw) ? meta.transformFaces[0] : meta.transformFaces[1]
      if (target?.name) {
        items.push({
          name: target.name,
          pt: target.pt || '',
          colors: target.colors || '',
          type: target.type || '',
          providerId: target.providerId || '',
          isToken: false,
          attach: 'transform',
          exclude: false,
          persistent: true,
          count: 1,
          variableCount: false,
        })
      }
    }

    relatedCache.set(low, items)
    return items.slice()
  }

  function stats() {
    const byKind = {}
    let network = 0
    let apiCalls = 0
    let cdnCalls = 0
    let bytes = 0
    for (const e of profileEvents) {
      byKind[e.kind] = (byKind[e.kind] || 0) + 1
      if (e.host === 'api.scryfall.com') {
        apiCalls++
        network++
      } else if (e.host === 'cards.scryfall.io') {
        cdnCalls++
        network++
      }
      bytes += e.bytes || 0
    }
    return { total: profileEvents.length, network, apiCalls, cdnCalls, bytes, byKind, events: profileEvents }
  }

  return {
    picture,
    cardMeta,
    relatedCards,
    searchTokens,
    searchCards,
    cardPrints,
    resolvePrints,
    stats,
    record,
  }
}
