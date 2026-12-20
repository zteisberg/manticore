import deckData from '../../app/deck-data.cjs'
import sleeveCore from '../../app/sleeve.cjs'
// Browser adapter exposing the same `window.trice` surface as Electron's preload.cjs,
// backed by WebStandaloneClient, Feed, localStorage profiles, File picker, and Scryfall art.
import { Feed } from './feed.js'
import { WebStandaloneClient } from './client.js'
import { createWebArtResolver } from './art.js'
import { WEB_PUBLIC_SERVERS, generateBaseClientId, parsePasswordVerifier, randomBytes } from './auth.js'
import { createTokenKeyboardLock } from '../shortcuts.js'

const STORAGE_KEY = '3dtrice:webServers:v1'

const AUTH_REJECTION_RE =
  /incorrect password|verifier is unusable|legacy password downgrade|uses a legacy hash|requires a password|not activated|banned|access denied|password change|registered account|username is invalid/i

function isAuthRejectionError(message) {
  return AUTH_REJECTION_RE.test(String(message || ''))
}

function hexId() {
  const b = randomBytes(6)
  let s = ''
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0')
  return 'srv-' + s
}

export class WebServerStore {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage || null
    this.pendingAutoReconnectId = ''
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
      autoReconnectProfileId:
        typeof parsed?.autoReconnectProfileId === 'string' ? parsed.autoReconnectProfileId : '',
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

  findProfile(id) {
    return this.data.profiles.find((p) => p.id === id) || null
  }

  findProfileByTarget(host, port, username) {
    const cleanHost = String(host || '')
      .trim()
      .toLowerCase()
    const cleanPort = Number(port) || 443
    const cleanUser = String(username || '')
      .trim()
      .toLowerCase()
    return (
      this.data.profiles.find(
        (p) =>
          String(p.host || '').toLowerCase() === cleanHost &&
          Number(p.port) === cleanPort &&
          String(p.username || '')
            .trim()
            .toLowerCase() === cleanUser,
      ) || null
    )
  }

  hasValidVerifier(profile) {
    return Boolean(
      profile &&
      profile.rememberSecret !== false &&
      typeof profile.verifier === 'string' &&
      parsePasswordVerifier(profile.verifier).isValid,
    )
  }

  list() {
    const saved = this.data.profiles.map((p) => {
      const rememberSecret = typeof p.rememberSecret === 'boolean' ? p.rememberSecret : true
      const hasSecret = rememberSecret && this.hasValidVerifier(p)
      return {
        id: p.id,
        name: p.name || p.host,
        host: p.host,
        port: p.port,
        transport: p.transport || 'auto',
        username: p.username || '',
        rememberSecret,
        hasSecret,
        guest: Boolean(rememberSecret && p.guest && !hasSecret),
        saved: true,
      }
    })
    return {
      presets: WEB_PUBLIC_SERVERS,
      saved,
      lastProfileId: this.data.lastProfileId,
      autoReconnectProfileId: this.data.autoReconnectProfileId || '',
      canSaveSecrets: true,
    }
  }

  getSecret(id, fallbackTarget = null) {
    const p =
      (id ? this.findProfile(id) : null) ||
      (fallbackTarget
        ? this.findProfileByTarget(fallbackTarget.host, fallbackTarget.port, fallbackTarget.username)
        : null)
    if (!this.hasValidVerifier(p)) return { password: '', storedVerifier: '' }
    return { password: '', storedVerifier: p.verifier }
  }

  setPendingAutoReconnect(id) {
    this.pendingAutoReconnectId = typeof id === 'string' ? id : ''
  }

  setAutoReconnect(id) {
    const next = typeof id === 'string' ? id : ''
    this.pendingAutoReconnectId = ''
    if (this.data.autoReconnectProfileId !== next) {
      this.data.autoReconnectProfileId = next
      this.persist()
    }
  }

  saveProfile(input = {}) {
    const host = String(input.host || '').trim()
    const port = Number(input.port) || 443
    const transport = ['auto', 'ws', 'wss'].includes(input.transport) ? input.transport : 'auto'
    const username = String(input.username || '').trim()
    const name = String(input.name || host || 'Custom server').trim()
    if (!host) throw new Error('Server host is required.')

    let existing = input.id ? this.findProfile(input.id) : null
    if (!existing) existing = this.findProfileByTarget(host, port, username)

    const remember = input.rememberSecret === undefined ? true : Boolean(input.rememberSecret)
    const entry = existing || { id: hexId() }
    const targetChanged =
      existing &&
      (String(existing.host || '').toLowerCase() !== host.toLowerCase() ||
        Number(existing.port) !== port ||
        String(existing.username || '')
          .trim()
          .toLowerCase() !== username.toLowerCase())

    entry.name = name
    entry.host = host
    entry.port = port
    entry.transport = transport
    entry.username = username
    entry.rememberSecret = remember

    if (!remember || targetChanged) {
      delete entry.verifier
      delete entry.guest
      if (!remember && this.data.autoReconnectProfileId === entry.id) {
        this.data.autoReconnectProfileId = ''
      }
    }

    if (!existing) this.data.profiles.push(entry)
    this.data.lastProfileId = entry.id
    this.persist()
    return { id: entry.id, ...this.list() }
  }

  saveVerifier(host, port, username, verifier) {
    if (!verifier || !parsePasswordVerifier(verifier).isValid) return false
    const match = this.findProfileByTarget(host, port, username)
    if (!match || match.rememberSecret === false) return false
    match.verifier = verifier
    match.rememberSecret = true
    delete match.guest
    if (this.pendingAutoReconnectId === match.id) {
      this.data.autoReconnectProfileId = match.id
      this.pendingAutoReconnectId = ''
    }
    this.persist()
    return true
  }

  markGuest(id, isGuest) {
    const p = this.findProfile(id)
    if (!p || p.rememberSecret === false) return
    p.guest = Boolean(isGuest)
    if (isGuest) delete p.verifier
    this.persist()
  }

  clearSecret(id) {
    const p = this.findProfile(id)
    let changed = false
    if (p && (p.verifier || p.guest)) {
      delete p.verifier
      delete p.guest
      changed = true
    }
    if (this.data.autoReconnectProfileId === id) {
      this.data.autoReconnectProfileId = ''
      changed = true
    }
    if (changed) this.persist()
  }

  deleteProfile(id) {
    const before = this.data.profiles.length
    this.data.profiles = this.data.profiles.filter((p) => p.id !== id)
    if (this.data.lastProfileId === id) {
      this.data.lastProfileId = this.data.profiles[0]?.id || 'rooster-ranges'
    }
    if (this.data.autoReconnectProfileId === id) {
      this.data.autoReconnectProfileId = ''
    }
    if (this.data.profiles.length !== before) this.persist()
    return this.list()
  }
}

const WEB_DECK_EXT_RE = /\.(cod|txt|dec|xml)$/i
const MAX_WEB_DECK_BYTES = 4 * 1024 * 1024
const MAX_WEB_FOLDER_FILES = 500

function pickDeckFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.cod,.xml,.txt,.dec'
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
      if (!file || file.size > MAX_WEB_DECK_BYTES) return finish(null)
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

export async function collectWebDeckFiles(fileList, isFolder) {
  const list = Array.from(fileList || [])
  if (!list.length) return null
  const files = []
  const skipped = []
  let truncated = false
  let rootName = ''

  if (isFolder) {
    for (const f of list) {
      const rel = String(f.webkitRelativePath || '').replace(/\\/g, '/')
      const slash = rel.indexOf('/')
      if (slash > 0) {
        rootName = rel.slice(0, slash)
        break
      }
    }
  }

  const sorted = list.slice().sort((a, b) =>
    String(a.webkitRelativePath || a.name).localeCompare(String(b.webkitRelativePath || b.name), undefined, {
      numeric: true,
      sensitivity: 'base',
    }),
  )

  for (const file of sorted) {
    const rawRel = String(isFolder && file.webkitRelativePath ? file.webkitRelativePath : file.name).replace(
      /\\/g,
      '/',
    )
    const rel =
      isFolder && rootName && rawRel.startsWith(rootName + '/') ? rawRel.slice(rootName.length + 1) : rawRel
    const segments = rel.split('/').filter(Boolean)
    if (isFolder && segments.some((s) => s.startsWith('.') || s === 'node_modules')) continue
    if (!WEB_DECK_EXT_RE.test(file.name)) {
      if (!isFolder) skipped.push({ name: file.name, reason: 'Unsupported file type' })
      continue
    }
    if (files.length >= MAX_WEB_FOLDER_FILES) {
      truncated = true
      break
    }
    if (file.size > MAX_WEB_DECK_BYTES) {
      skipped.push({ name: rel || file.name, reason: 'File larger than 4 MB' })
      continue
    }
    try {
      const content = await file.text()
      files.push({ name: file.name, relativePath: rel || file.name, content })
    } catch {
      skipped.push({ name: rel || file.name, reason: 'Could not read file' })
    }
  }

  return { rootName, files, skipped, skippedCount: skipped.length, truncated }
}

function pickWebDeckBatch({ folder = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    if (folder) {
      input.webkitdirectory = true
      input.setAttribute('webkitdirectory', '')
      input.setAttribute('directory', '')
    } else {
      input.accept = '.cod,.txt,.dec,.xml'
    }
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
      try {
        finish(await collectWebDeckFiles(input.files, folder))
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
    autoJoinRooms: options.autoJoinRooms,
    baseClientId: store.baseClientId(),
    WebSocket: options.WebSocket,
  })
  const feed = new Feed()
  const art = createWebArtResolver(options.artOptions)
  const tokenKeyLock = createTokenKeyboardLock({
    getDocument: () => options.document ?? (typeof document !== 'undefined' ? document : null),
    getNavigator: () => options.navigator ?? (typeof navigator !== 'undefined' ? navigator : null),
  })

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
  standalone.on('verifier', ({ host, port, username, verifier }) => {
    store.saveVerifier(host, port, username, verifier)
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
      const doc = options.document ?? (typeof document !== 'undefined' ? document : null)
      if (!doc) return 'fit'
      const root = doc.documentElement
      if (root.classList.contains('fit')) return 'window'
      const active = doc.fullscreenElement || doc.webkitFullscreenElement
      try {
        if (active) {
          await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc)
          tokenKeyLock.unlock()
          return 'window'
        }
        const request = root.requestFullscreen || root.webkitRequestFullscreen
        if (!request || (doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled) === false) return 'fit'
        await request.call(root)
        await tokenKeyLock.sync()
        return 'fullscreen'
      } catch {
        return active ? 'error' : 'fit'
      }
    },
    syncKeyboardLock: () => tokenKeyLock.sync(),
    keyboardLockState: () => ({
      supported: tokenKeyLock.supported(),
      active: tokenKeyLock.isLocked(),
    }),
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
    deckFiles: async () => {
      if (options.pickDeckFiles) return options.pickDeckFiles()
      return pickWebDeckBatch({ folder: false })
    },
    deckFolder: async () => {
      if (options.pickDeckFolder) return options.pickDeckFolder()
      return pickWebDeckBatch({ folder: true })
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
    sleeve: {
      fetch: async (url) => {
        try {
          const res = await sleeveCore.fetchSleeveUrl(url, options.fetch ?? fetch, { isWeb: true })
          return { ok: true, ...res }
        } catch (err) {
          return { ok: false, error: err?.message || 'Could not load that image link.' }
        }
      },
    },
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
      connect: async (params = {}) => {
        const res = await guard(async () => {
          const password = String(params.password || '')
          const remember = Boolean(params.rememberSecret)
          let profileId = params.profileId || null
          let storedVerifier = ''
          if (!password) {
            const secret = store.getSecret(profileId, {
              host: params.host,
              port: params.port,
              username: params.username,
            })
            storedVerifier = secret.storedVerifier
          }
          if (params.saveProfile) {
            const saved = store.saveProfile({
              id: profileId,
              name: params.name,
              host: params.host,
              port: params.port,
              transport: params.transport,
              username: params.username,
              rememberSecret: remember,
            })
            profileId = saved.id
            if (!password && !storedVerifier && remember) {
              storedVerifier = store.getSecret(profileId).storedVerifier
            }
          }
          store.setPendingAutoReconnect(params.saveProfile && remember ? profileId : '')
          try {
            const connected = await standalone.connect({
              host: params.host,
              port: params.port,
              transport: params.transport,
              username: params.username,
              password,
              storedVerifier,
            })
            if (params.saveProfile && remember && profileId) {
              const hasVerifier = Boolean(store.getSecret(profileId).storedVerifier)
              if (hasVerifier) {
                store.setAutoReconnect(profileId)
              } else if (!password && !storedVerifier) {
                store.markGuest(profileId, true)
                store.setAutoReconnect(profileId)
              } else {
                store.setAutoReconnect('')
              }
            } else {
              store.setAutoReconnect('')
            }
            return { ...connected, profiles: store.list() }
          } catch (err) {
            store.setPendingAutoReconnect('')
            if (profileId && isAuthRejectionError(err?.message)) {
              if (!password && storedVerifier) store.clearSecret(profileId)
              else if (params.autoReconnect) store.setAutoReconnect('')
            }
            throw err
          }
        })
        if (!res.ok) res.profiles = store.list()
        return res
      },
      register: (params = {}) =>
        guard(async () => {
          const res = await standalone.register(params)
          return { ...res, profiles: store.list() }
        }),
      activate: (params = {}) => guard(() => standalone.activate(params)),
      disconnect() {
        store.setAutoReconnect('')
        standalone.disconnect('')
        if (feed.clearClient('standalone')) publish()
        return Promise.resolve({ ok: true, state: standalone.snapshot(), profiles: store.list() })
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
        return () => serverStateListeners.delete(cb)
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
      changeZoneProperties: (gameId, opts) => guard(() => standalone.changeZoneProperties(gameId, opts)),
      revealCards: (gameId, opts) => guard(() => standalone.revealCards(gameId, opts)),
      revealRandomCards: (gameId, opts) => guard(() => standalone.revealRandomCards(gameId, opts)),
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
