import deckData from '../../app/deck-data.cjs'
// Browser adapter exposing the same `window.trice` surface as Electron's preload.cjs,
// backed by WebStandaloneClient, Feed, localStorage profiles, File picker, and Scryfall art.
import { Feed } from './feed.js'
import { WebStandaloneClient } from './client.js'
import { createWebArtResolver } from './art.js'
import { WEB_PUBLIC_SERVERS, generateBaseClientId, randomBytes } from './auth.js'

const STORAGE_KEY = '3dtrice:webServers:v1'

function hexId() {
  const b = randomBytes(6)
  let s = ''
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0')
  return 'srv-' + s
}

export class WebServerStore {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage || null
    this.data = this.load()
  }

  load() {
    let parsed = null
    try {
      const raw = this.storage?.getItem(STORAGE_KEY)
      if (raw) parsed = JSON.parse(raw)
    } catch {}
    const data = {
      baseClientId:
        typeof parsed?.baseClientId === 'string' && parsed.baseClientId
          ? parsed.baseClientId
          : generateBaseClientId(),
      lastProfileId: typeof parsed?.lastProfileId === 'string' ? parsed.lastProfileId : 'rooster-ranges',
      profiles: Array.isArray(parsed?.profiles) ? parsed.profiles : [],
    }
    if (!parsed?.baseClientId) this.persist(data)
    return data
  }

  persist(data = this.data) {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {}
  }

  baseClientId() {
    return this.data.baseClientId
  }

  list() {
    const saved = this.data.profiles.map((p) => ({
      id: p.id,
      name: p.name || p.host,
      host: p.host,
      port: p.port,
      transport: p.transport || 'auto',
      username: p.username || '',
      rememberSecret: false,
      hasSecret: false,
      saved: true,
    }))
    return {
      presets: WEB_PUBLIC_SERVERS,
      saved,
      lastProfileId: this.data.lastProfileId,
      canSaveSecrets: false,
    }
  }

  saveProfile(input = {}) {
    const host = String(input.host || '').trim()
    const port = Number(input.port) || 443
    const transport = ['auto', 'ws', 'wss'].includes(input.transport) ? input.transport : 'auto'
    const username = String(input.username || '').trim()
    const name = String(input.name || host || 'Custom server').trim()
    if (!host) throw new Error('Server host is required.')

    let existing = input.id ? this.data.profiles.find((p) => p.id === input.id) : null
    if (!existing) {
      existing = this.data.profiles.find(
        (p) => p.host.toLowerCase() === host.toLowerCase() && p.port === port && p.username === username,
      )
    }
    const entry = existing || { id: hexId() }
    entry.name = name
    entry.host = host
    entry.port = port
    entry.transport = transport
    entry.username = username

    if (!existing) this.data.profiles.push(entry)
    this.data.lastProfileId = entry.id
    this.persist()
    return { id: entry.id, ...this.list() }
  }

  deleteProfile(id) {
    const before = this.data.profiles.length
    this.data.profiles = this.data.profiles.filter((p) => p.id !== id)
    if (this.data.lastProfileId === id) {
      this.data.lastProfileId = this.data.profiles[0]?.id || 'rooster-ranges'
    }
    if (this.data.profiles.length !== before) this.persist()
    return this.list()
  }
}

function pickDeckFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.cod,.xml,.txt'
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    input.style.opacity = '0'
    document.body.appendChild(input)

    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(value)
    }

    input.addEventListener('change', async () => {
      const file = input.files?.[0]
      if (!file || file.size > 4 * 1024 * 1024) return finish(null)
      try {
        finish(await file.text())
      } catch {
        finish(null)
      }
    })
    input.addEventListener('cancel', () => finish(null))
    input.click()
  })
}

export function createWebBridge(options = {}) {
  const store = new WebServerStore(options.storage)
  const standalone = new WebStandaloneClient({
    baseClientId: store.baseClientId(),
    WebSocket: options.WebSocket,
  })
  const feed = new Feed()
  const art = createWebArtResolver(options.artOptions)

  const feedListeners = new Set()
  const refreshListeners = new Set()
  const serverStateListeners = new Set()
  let timer = null

  const snapshot = () => ({
    ...feed.state(),
    running: false,
    standalone: standalone.status === 'connected',
    notice: '',
    found: false,
  })

  function publish() {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      const snap = snapshot()
      for (const cb of feedListeners) cb(snap)
    }, 35)
  }

  standalone.on('state', (state) => {
    if (state.status === 'disconnected' && feed.clearClient('standalone')) publish()
    for (const cb of serverStateListeners) cb(state)
  })
  standalone.on('game-packet', (packet) => {
    if (feed.packet(packet)) publish()
  })

  async function guard(fn) {
    try {
      const data = await fn()
      return { ok: true, state: standalone.snapshot(), ...(data && typeof data === 'object' ? data : {}) }
    } catch (err) {
      return { ok: false, error: err?.message || 'Request failed.', state: standalone.snapshot() }
    }
  }

  return {
    isWeb: true,
    async fullscreen() {
      if (typeof document === 'undefined') return 'fit'
      const root = document.documentElement
      if (root.classList.contains('fit')) return 'window'
      const active = document.fullscreenElement || document.webkitFullscreenElement
      try {
        if (active) {
          await (document.exitFullscreen || document.webkitExitFullscreen).call(document)
          return 'window'
        }
        const request = root.requestFullscreen || root.webkitRequestFullscreen
        if (!request || (document.fullscreenEnabled ?? document.webkitFullscreenEnabled) === false)
          return 'fit'
        await request.call(root)
        return 'fullscreen'
      } catch {
        return active ? 'error' : 'fit'
      }
    },
    status: () => Promise.resolve(snapshot()),
    launch: () => Promise.resolve(snapshot()),
    choose(key) {
      if (feed.matches.has(key)) feed.selected = key
      return Promise.resolve(snapshot())
    },
    deck: async () => {
      const xml = await (options.pickDeck ? options.pickDeck() : pickDeckFile())
      if (xml) {
        const m = xml.match(/<deckname>([^<]*)<\/deckname>/i)
        art.record({
          op: 'marker',
          kind: 'deck-picked',
          host: 'local',
          name: m ? m[1] : 'deck.cod',
          ok: true,
        })
      }
      return xml
    },
    saveDeck: async (xml, suggestedName = 'deck') => {
      if (typeof xml !== 'string' || xml.length > 4 * 1024 * 1024) {
        return { ok: false, error: 'Invalid deck data.' }
      }
      const clean =
        String(suggestedName || 'deck')
          .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
          .trim()
          .slice(0, 80) || 'deck'
      const fileName = clean.toLowerCase().endsWith('.cod') ? clean : clean + '.cod'
      if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = fileName
        a.style.display = 'none'
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      return { ok: true, fileName }
    },
    picture: (name, print) => art.picture(name, print),
    tokens: (query = '', limit = 40) => art.searchTokens(query, limit),
    searchCards: (query = '', limit = 30) => art.searchCards(query, limit),
    cardPrints: (name = '') => art.cardPrints(name),
    resolvePrints: (entries = []) => art.resolvePrints(entries),
    importDeckUrl: (url) => deckData.importDeckUrl(url),
    cardMeta: (names = []) => art.cardMeta(names),
    relatedCards: (name = '') => art.relatedCards(name),
    artStats: () => art.stats(),
    openExternal(rawUrl) {
      try {
        const parsed = new URL(String(rawUrl || ''))
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          globalThis.open?.(parsed.toString(), '_blank', 'noopener,noreferrer')
          return Promise.resolve(true)
        }
      } catch {}
      return Promise.resolve(false)
    },
    onFeed(cb) {
      feedListeners.add(cb)
    },
    onRefresh(cb) {
      refreshListeners.add(cb)
    },
    server: {
      state: () => Promise.resolve(standalone.snapshot()),
      profiles: () => Promise.resolve(store.list()),
      saveProfile: (input) => guard(() => ({ profiles: store.saveProfile(input) })),
      deleteProfile: (id) => guard(() => ({ profiles: store.deleteProfile(id) })),
      connect: (params = {}) =>
        guard(async () => {
          if (params.saveProfile) {
            store.saveProfile({
              id: params.profileId,
              name: params.name,
              host: params.host,
              port: params.port,
              transport: params.transport,
              username: params.username,
            })
          }
          const res = await standalone.connect({
            host: params.host,
            port: params.port,
            transport: params.transport,
            username: params.username,
            password: String(params.password || ''),
          })
          return { ...res, profiles: store.list() }
        }),
      register: (params = {}) =>
        guard(async () => {
          const res = await standalone.register(params)
          return { ...res, profiles: store.list() }
        }),
      activate: (params = {}) => guard(() => standalone.activate(params)),
      disconnect() {
        standalone.disconnect('')
        if (feed.clearClient('standalone')) publish()
        return Promise.resolve({ ok: true, state: standalone.snapshot() })
      },
      listRooms: () => guard(() => standalone.listRooms()),
      joinRoom: (roomId) => guard(() => standalone.joinRoom(roomId)),
      leaveRoom: (roomId) => guard(() => standalone.leaveRoom(roomId)),
      sayRoom: (roomId, message) => guard(() => standalone.sayRoom(roomId, message)),
      createGame: (roomId, opts) => guard(() => standalone.createGame(roomId, opts)),
      joinGame: (roomId, gameId, opts) => guard(() => standalone.joinGame(roomId, gameId, opts)),
      leaveGame: (gameId) =>
        guard(async () => {
          await standalone.leaveGame(gameId)
          if (feed.remove('standalone-' + gameId)) publish()
        }),
      selectDeck: (gameId, deckXml) => guard(() => standalone.selectDeck(gameId, deckXml)),
      readyStart: (gameId, ready, forceStart) =>
        guard(() => standalone.readyStart(gameId, ready, forceStart)),
      sayGame: (gameId, message) => guard(() => standalone.sayGame(gameId, message)),
      onState(cb) {
        serverStateListeners.add(cb)
      },
    },
    game: {
      drawCards: (gameId, number) => guard(() => standalone.drawCards(gameId, number)),
      undoDraw: (gameId) => guard(() => standalone.undoDraw(gameId)),
      shuffle: (gameId) => guard(() => standalone.shuffle(gameId)),
      mulligan: (gameId, number) => guard(() => standalone.mulligan(gameId, number)),
      rollDie: (gameId, sides, count) => guard(() => standalone.rollDie(gameId, sides, count)),
      moveCard: (gameId, opts) => guard(() => standalone.moveCard(gameId, opts)),
      setCardAttr: (gameId, opts) => guard(() => standalone.setCardAttr(gameId, opts)),
      flipCard: (gameId, opts) => guard(() => standalone.flipCard(gameId, opts)),
      incCardCounter: (gameId, opts) => guard(() => standalone.incCardCounter(gameId, opts)),
      setCardCounter: (gameId, opts) => guard(() => standalone.setCardCounter(gameId, opts)),
      attachCard: (gameId, opts) => guard(() => standalone.attachCard(gameId, opts)),
      createToken: (gameId, opts) => guard(() => standalone.createToken(gameId, opts)),
      createArrow: (gameId, opts) => guard(() => standalone.createArrow(gameId, opts)),
      deleteArrow: (gameId, arrowId) => guard(() => standalone.deleteArrow(gameId, arrowId)),
      incCounter: (gameId, counterId, delta) => guard(() => standalone.incCounter(gameId, counterId, delta)),
      setCounter: (gameId, counterId, value) => guard(() => standalone.setCounter(gameId, counterId, value)),
      setActivePhase: (gameId, phase) => guard(() => standalone.setActivePhase(gameId, phase)),
      nextTurn: (gameId) => guard(() => standalone.nextTurn(gameId)),
      concede: (gameId, unconcede) => guard(() => standalone.concede(gameId, unconcede)),
      dumpZone: (gameId, opts) => guard(() => standalone.dumpZone(gameId, opts)),
      say: (gameId, message) => guard(() => standalone.sayGame(gameId, message)),
    },
  }
}

export function installWebBridge(options = {}) {
  if (typeof window !== 'undefined' && !window.trice) {
    window.trice = createWebBridge(options)
  }
  return typeof window !== 'undefined' ? window.trice : null
}
