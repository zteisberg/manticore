const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const { createInterface } = require('node:readline')
const { Worker } = require('node:worker_threads')
const { Feed } = require('./feed.cjs')
const { StandaloneClient } = require('./client.cjs')
const { ServerStore } = require('./store.cjs')
const { MAX_SLEEVE_BYTES, sniffImageMime, normalizeSleeveScope, fetchSleeveUrl } = require('./sleeve.cjs')
const { DeckStore, readDeckFiles, readDeckFolder } = require('./deck-store.cjs')

const logging = {
  QT_LOGGING_RULES: '*.debug=false;local_client.debug=true;remote_client.debug=true',
  QT_MESSAGE_PATTERN: '3Dtrice|%{category}|%{message}',
}

function follow(exe, feed, change, done, env = {}) {
  const child = spawn(exe, [], {
    cwd: path.dirname(exe),
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, ...logging, ...env },
  })
  const lines = createInterface({ input: child.stderr, crlfDelay: Infinity })
  lines.on('line', (line) => {
    if (feed.line(line)) change()
  })
  let failed = false
  child.on('error', () => {
    failed = true
  })
  child.once('close', () => done(failed))
  return child
}

function install(win, ipcMain, dialog, qa, profile, safeStorage = null, shell = null, clipboard = null) {
  const root = path.join(process.env.LOCALAPPDATA || '', 'Cockatrice', 'Cockatrice')
  const installed = path.join(process.env.ProgramFiles || 'C:/Program Files', 'Cockatrice', 'cockatrice.exe')
  const exe = qa && process.env.TRICE_CLIENT ? process.env.TRICE_CLIENT : installed
  const store = new ServerStore(path.join(profile, 'servers.json'), safeStorage)
  const deckStore = new DeckStore(path.join(profile, 'decks.json'))
  const standalone = new StandaloneClient({ baseClientId: store.baseClientId() })

  let client,
    feed = new Feed(),
    notice = '',
    timer,
    worker,
    index = 0,
    refreshTimer
  const pending = new Map()
  const snapshot = () => ({
    ...feed.state(),
    running: !!client,
    standalone: standalone.status === 'connected',
    notice,
    found: fs.existsSync(exe),
    ...(qa && process.env.TRICE_DECK ? { qaDeck: true } : {}),
  })
  const send = (type, msg) => {
    if (!win.isDestroyed()) win.webContents.send(type, msg)
  }
  function publish() {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      send('feed', snapshot())
    }, 35)
  }

  standalone.on('state', (state) => {
    if (state.status === 'disconnected' && feed.clearClient('standalone')) publish()
    send('server:state', state)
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
      return { ok: true, state: standalone.snapshot(), ...data }
    } catch (err) {
      return { ok: false, error: err?.message || 'Request failed.', state: standalone.snapshot() }
    }
  }

  ipcMain.handle('status', snapshot)
  ipcMain.handle('openExternal', (_, rawUrl) => {
    try {
      const parsed = new URL(String(rawUrl || ''))
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        shell?.openExternal(parsed.toString())
        return true
      }
    } catch {}
    return false
  })
  ipcMain.handle('launch', (_, online) => {
    if (client || !fs.existsSync(exe)) return snapshot()
    notice = ''
    feed.clearClient('local_client')
    feed.clearClient('remote_client')
    client = follow(
      exe,
      feed,
      publish,
      (failed) => {
        notice = failed
          ? 'Cockatrice could not start.'
          : 'Cockatrice closed. If another copy was already running, close it before launching from here.'
        client = null
        feed.clearClient('local_client')
        feed.clearClient('remote_client')
        publish()
      },
      {
        ...(qa ? { QT_QPA_PLATFORM: 'offscreen' } : {}),
        QT_LOGGING_RULES:
          online === true ? logging.QT_LOGGING_RULES : '*.debug=false;local_client.debug=true',
      },
    )
    return snapshot()
  })
  ipcMain.handle('choose', (_, key) => {
    if (feed.matches.has(key)) feed.selected = key
    return snapshot()
  })
  ipcMain.handle('deck', async () => {
    const file =
      qa && process.env.TRICE_DECK
        ? process.env.TRICE_DECK
        : (
            await dialog.showOpenDialog(win, {
              title: 'Choose a Cockatrice deck',
              filters: [{ name: 'Cockatrice deck', extensions: ['cod'] }],
              defaultPath: path.join(root, 'decks'),
              properties: ['openFile'],
            })
          ).filePaths[0]
    if (!file || !file.toLowerCase().endsWith('.cod') || fs.statSync(file).size > 4 * 1024 * 1024) return null
    return fs.promises.readFile(file, 'utf8')
  })
  ipcMain.handle('deckFiles', async () => {
    const decksDir = path.join(root, 'decks')
    const res = await dialog.showOpenDialog(win, {
      title: 'Import deck files',
      filters: [{ name: 'Deck files (.cod, .txt, .dec)', extensions: ['cod', 'txt', 'dec', 'xml'] }],
      defaultPath: fs.existsSync(decksDir) ? decksDir : undefined,
      properties: ['openFile', 'multiSelections'],
    })
    if (res.canceled || !res.filePaths?.length) return null
    return readDeckFiles(res.filePaths)
  })
  ipcMain.handle('deckFolder', async () => {
    const decksDir = path.join(root, 'decks')
    const res = await dialog.showOpenDialog(win, {
      title: 'Import a folder of decks',
      defaultPath: fs.existsSync(decksDir) ? decksDir : undefined,
      properties: ['openDirectory'],
    })
    const folder = res.canceled ? '' : res.filePaths?.[0]
    if (!folder) return null
    return readDeckFolder(folder)
  })
  ipcMain.handle('deckStore:load', () => deckStore.load())
  ipcMain.handle('deckStore:save', (_, payload) => deckStore.save(payload))
  ipcMain.handle('saveDeck', async (_, xml, suggestedName = 'deck') => {
    if (typeof xml !== 'string' || xml.length > 4 * 1024 * 1024)
      return { ok: false, error: 'Invalid deck data.' }
    const clean =
      String(suggestedName || 'deck')
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
        .trim()
        .slice(0, 80) || 'deck'
    const decksDir = path.join(root, 'decks')
    const defaultPath = fs.existsSync(decksDir) ? path.join(decksDir, clean + '.cod') : clean + '.cod'
    const res = await dialog.showSaveDialog(win, {
      title: 'Save Cockatrice deck',
      defaultPath,
      filters: [{ name: 'Cockatrice deck', extensions: ['cod'] }],
    })
    if (res.canceled || !res.filePath) return { ok: false, canceled: true }
    const outPath = res.filePath.toLowerCase().endsWith('.cod') ? res.filePath : res.filePath + '.cod'
    await fs.promises.writeFile(outPath, xml, 'utf8')
    return { ok: true, path: outPath }
  })
  function ensureWorker() {
    if (!worker) {
      worker = new Worker(path.join(__dirname, 'cache.cjs'), {
        workerData: {
          root,
          indexFile: path.join(profile, 'image-index.json'),
          artDir: path.join(profile, 'art-cache'),
          allowDownload: !qa,
        },
      })
      worker.on('message', ({ id, url, tokens, cards, prints, resolved, meta, related, refresh }) => {
        if (refresh) {
          clearTimeout(refreshTimer)
          refreshTimer = setTimeout(() => send('refresh'), 600)
        } else {
          pending.get(id)?.(
            tokens !== undefined
              ? tokens
              : cards !== undefined
                ? cards
                : prints !== undefined
                  ? prints
                  : resolved !== undefined
                    ? resolved
                    : meta !== undefined
                      ? meta
                      : related !== undefined
                        ? related
                        : url,
          )
          pending.delete(id)
        }
      })
      worker.on('error', () => {
        for (const resolve of pending.values()) resolve(null)
        pending.clear()
        worker = null
      })
    }
    return worker
  }

  ipcMain.handle('picture', (_, name, print) => {
    if (typeof name !== 'string' || typeof print !== 'string' || name.length > 512 || print.length > 128)
      return null
    const w = ensureWorker()
    const id = ++index
    return new Promise((resolve) => {
      pending.set(id, resolve)
      w.postMessage({ type: 'picture', id, name, print })
    })
  })
  ipcMain.handle('tokens', (_, query = '', limit = 40) => {
    const w = ensureWorker()
    const id = ++index
    return new Promise((resolve) => {
      pending.set(id, (res) => resolve(Array.isArray(res) ? res : []))
      w.postMessage({
        type: 'tokens',
        id,
        query: String(query || '').slice(0, 128),
        limit: Math.min(80, Math.max(1, Number(limit) || 40)),
      })
    })
  })
  ipcMain.handle('searchCards', (_, query = '', limit = 30) => {
    const w = ensureWorker()
    const id = ++index
    return new Promise((resolve) => {
      pending.set(id, (res) => resolve(Array.isArray(res) ? res : []))
      w.postMessage({
        type: 'searchCards',
        id,
        query: String(query || '').slice(0, 160),
        limit: Math.min(60, Math.max(1, Number(limit) || 30)),
      })
    })
  })
  ipcMain.handle('cardPrints', (_, name = '') => {
    const w = ensureWorker()
    const id = ++index
    return new Promise((resolve) => {
      pending.set(id, (res) => resolve(Array.isArray(res) ? res : []))
      w.postMessage({ type: 'cardPrints', id, name: String(name || '').slice(0, 256) })
    })
  })
  ipcMain.handle('resolvePrints', (_, entries = []) => {
    const clean = Array.isArray(entries) ? entries.slice(0, 400) : []
    if (!clean.length) return {}
    const w = ensureWorker()
    const id = ++index
    return new Promise((resolve) => {
      pending.set(id, (res) => resolve(res && typeof res === 'object' ? res : {}))
      w.postMessage({ type: 'resolvePrints', id, entries: clean })
    })
  })
  ipcMain.handle('importDeckUrl', (_, url) => require('./deck-data.cjs').importDeckUrl(url))
  ipcMain.handle('cardMeta', (_, names = [], deck = false) => {
    const clean = Array.isArray(names) ? names.slice(0, 500).map((n) => String(n || '').slice(0, 256)) : []
    if (!clean.length) return {}
    const w = ensureWorker()
    const id = ++index
    return new Promise((resolve) => {
      pending.set(id, (res) => resolve(res && typeof res === 'object' ? res : {}))
      w.postMessage({ type: 'meta', id, names: clean, deck })
    })
  })
  ipcMain.handle('relatedCards', (_, name = '') => {
    const clean = String(name || '')
      .trim()
      .slice(0, 256)
    if (!clean) return []
    const w = ensureWorker()
    const id = ++index
    return new Promise((resolve) => {
      pending.set(id, (res) => resolve(Array.isArray(res) ? res : []))
      w.postMessage({ type: 'relatedCards', id, name: clean })
    })
  })

  // --- Local card sleeve IPC ---
  const sleeveBinPath = path.join(profile, 'sleeve.bin')
  const sleeveMetaPath = path.join(profile, 'sleeve.json')
  const readSleeveMeta = () => {
    try {
      const parsed = JSON.parse(fs.readFileSync(sleeveMetaPath, 'utf8'))
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }
  ipcMain.handle('sleeve:fetch', async (_, url) => {
    try {
      const res = await fetchSleeveUrl(url)
      return { ok: true, ...res }
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not load that image link.' }
    }
  })
  ipcMain.handle('sleeve:load', async () => {
    const meta = readSleeveMeta()
    const scope = normalizeSleeveScope(meta.scope)
    try {
      const stat = await fs.promises.stat(sleeveBinPath)
      if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_SLEEVE_BYTES) {
        return { scope }
      }
      const buf = await fs.promises.readFile(sleeveBinPath)
      const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
      const mime = sniffImageMime(bytes)
      if (!mime) return { scope }
      return {
        bytes,
        mime,
        source: typeof meta.source === 'string' ? meta.source : 'file',
        url: typeof meta.url === 'string' ? meta.url : '',
        name: typeof meta.name === 'string' ? meta.name : '',
        scope,
        width: Number(meta.width) || 0,
        height: Number(meta.height) || 0,
        animated: Boolean(meta.animated),
        frameCount: Number(meta.frameCount) || 1,
        updatedAt: Number(meta.updatedAt) || 0,
      }
    } catch {
      return { scope }
    }
  })
  ipcMain.handle('sleeve:save', async (_, record = {}) => {
    try {
      const raw = record?.bytes
      const bytes =
        raw instanceof Uint8Array
          ? raw
          : ArrayBuffer.isView(raw)
            ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
            : raw instanceof ArrayBuffer
              ? new Uint8Array(raw)
              : null
      if (!bytes || !bytes.byteLength || bytes.byteLength > MAX_SLEEVE_BYTES) {
        return { ok: false, error: 'Invalid sleeve image size.' }
      }
      const mime = sniffImageMime(bytes)
      if (!mime) return { ok: false, error: 'Unsupported sleeve image format.' }
      await fs.promises.mkdir(profile, { recursive: true })
      const meta = {
        mime,
        source: ['file', 'paste', 'url'].includes(record.source) ? record.source : 'file',
        url: typeof record.url === 'string' ? record.url.slice(0, 2048) : '',
        name: typeof record.name === 'string' ? record.name.slice(0, 256) : '',
        scope: normalizeSleeveScope(record.scope),
        width: Math.max(0, Number(record.width) || 0),
        height: Math.max(0, Number(record.height) || 0),
        animated: Boolean(record.animated),
        frameCount: Math.max(1, Number(record.frameCount) || 1),
        updatedAt: Date.now(),
      }
      await fs.promises.writeFile(sleeveBinPath, bytes)
      await fs.promises.writeFile(sleeveMetaPath, JSON.stringify(meta, null, 2), 'utf8')
      return { ok: true }
    } catch {
      return { ok: false, error: 'Could not save sleeve locally.' }
    }
  })
  ipcMain.handle('sleeve:setScope', async (_, scope) => {
    const clean = normalizeSleeveScope(scope)
    try {
      await fs.promises.mkdir(profile, { recursive: true })
      const meta = { ...readSleeveMeta(), scope: clean, updatedAt: Date.now() }
      await fs.promises.writeFile(sleeveMetaPath, JSON.stringify(meta, null, 2), 'utf8')
      return { ok: true, scope: clean }
    } catch {
      return { ok: false, scope: clean }
    }
  })
  ipcMain.handle('sleeve:clear', async () => {
    const scope = normalizeSleeveScope(readSleeveMeta().scope)
    try {
      await fs.promises.unlink(sleeveBinPath).catch(() => {})
      if (scope === 'all') {
        await fs.promises.writeFile(sleeveMetaPath, JSON.stringify({ scope }, null, 2), 'utf8')
      } else {
        await fs.promises.unlink(sleeveMetaPath).catch(() => {})
      }
      return { ok: true }
    } catch {
      return { ok: false }
    }
  })
  ipcMain.handle('sleeve:readClipboard', async () => {
    if (!clipboard) return { ok: false, empty: true }
    try {
      if (typeof clipboard.readBuffer === 'function') {
        const fileBuf = clipboard.readBuffer('FileNameW')
        if (fileBuf?.length >= 4) {
          const filePath = fileBuf.toString('utf16le').replace(/\0.*$/, '').trim()
          if (filePath) {
            const stat = await fs.promises.stat(filePath).catch(() => null)
            if (stat?.isFile() && stat.size > 0 && stat.size <= MAX_SLEEVE_BYTES) {
              const buf = await fs.promises.readFile(filePath)
              const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
              const mime = sniffImageMime(bytes)
              if (mime) {
                return { ok: true, kind: 'bytes', bytes, mime, name: path.basename(filePath) }
              }
            }
          }
        }
      }
      if (typeof clipboard.readImage === 'function') {
        const img = clipboard.readImage()
        if (img && !img.isEmpty()) {
          const buf = img.toPNG()
          const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
          if (bytes.byteLength > 0 && bytes.byteLength <= MAX_SLEEVE_BYTES) {
            return { ok: true, kind: 'bytes', bytes, mime: 'image/png' }
          }
        }
      }
      if (typeof clipboard.readText === 'function') {
        const text = String(clipboard.readText() || '').trim()
        if (/^https?:\/\/\S+$/i.test(text)) {
          return { ok: true, kind: 'url', url: text }
        }
      }
    } catch {}
    return { ok: false, empty: true }
  })

  // --- Standalone client IPC ---
  ipcMain.handle('server:state', () => standalone.snapshot())
  ipcMain.handle('server:profiles', () => store.list())
  ipcMain.handle('server:saveProfile', (_, input) => guard(() => ({ profiles: store.saveProfile(input) })))
  ipcMain.handle('server:deleteProfile', (_, id) => guard(() => ({ profiles: store.deleteProfile(id) })))
  ipcMain.handle('server:connect', (_, params = {}) =>
    guard(async () => {
      let password = String(params.password || '')
      let storedVerifier = ''
      if (!password && params.profileId) {
        const secret = store.getSecret(params.profileId)
        password = secret.password
        storedVerifier = secret.storedVerifier
      }
      if (params.saveProfile) {
        const saved = store.saveProfile({
          id: params.profileId,
          name: params.name,
          host: params.host,
          port: params.port,
          transport: params.transport,
          username: params.username,
          password,
          rememberSecret: Boolean(params.rememberSecret),
        })
        params.profileId = saved.id
      }
      const res = await standalone.connect({
        host: params.host,
        port: params.port,
        transport: params.transport,
        username: params.username,
        password,
        storedVerifier,
      })
      return { ...res, profiles: store.list() }
    }),
  )
  ipcMain.handle('server:register', (_, params = {}) =>
    guard(async () => {
      const res = await standalone.register(params)
      return { ...res, profiles: store.list() }
    }),
  )
  ipcMain.handle('server:activate', (_, params = {}) => guard(() => standalone.activate(params)))
  ipcMain.handle('server:disconnect', () => {
    standalone.disconnect('')
    if (feed.clearClient('standalone')) publish()
    return { ok: true, state: standalone.snapshot() }
  })
  ipcMain.handle('server:listRooms', () => guard(() => standalone.listRooms()))
  ipcMain.handle('server:joinRoom', (_, roomId) => guard(() => standalone.joinRoom(roomId)))
  ipcMain.handle('server:leaveRoom', (_, roomId) => guard(() => standalone.leaveRoom(roomId)))
  ipcMain.handle('server:sayRoom', (_, roomId, message) => guard(() => standalone.sayRoom(roomId, message)))
  ipcMain.handle('server:createGame', (_, roomId, options) =>
    guard(() => standalone.createGame(roomId, options)),
  )
  ipcMain.handle('server:joinGame', (_, roomId, gameId, options) =>
    guard(() => standalone.joinGame(roomId, gameId, options)),
  )
  ipcMain.handle('server:leaveGame', (_, gameId) =>
    guard(async () => {
      await standalone.leaveGame(gameId)
      if (feed.remove('standalone-' + gameId)) publish()
    }),
  )
  ipcMain.handle('server:selectDeck', (_, gameId, deckXml) =>
    guard(() => standalone.selectDeck(gameId, deckXml)),
  )
  ipcMain.handle('server:readyStart', (_, gameId, ready, forceStart) =>
    guard(() => standalone.readyStart(gameId, ready, forceStart)),
  )
  ipcMain.handle('server:sayGame', (_, gameId, message) => guard(() => standalone.sayGame(gameId, message)))

  // --- In-game two-way commands ---
  ipcMain.handle('game:drawCards', (_, gameId, number) => guard(() => standalone.drawCards(gameId, number)))
  ipcMain.handle('game:undoDraw', (_, gameId) => guard(() => standalone.undoDraw(gameId)))
  ipcMain.handle('game:shuffle', (_, gameId) => guard(() => standalone.shuffle(gameId)))
  ipcMain.handle('game:mulligan', (_, gameId, number) => guard(() => standalone.mulligan(gameId, number)))
  ipcMain.handle('game:rollDie', (_, gameId, sides, count) =>
    guard(() => standalone.rollDie(gameId, sides, count)),
  )
  ipcMain.handle('game:moveCard', (_, gameId, opts) => guard(() => standalone.moveCard(gameId, opts)))
  ipcMain.handle('game:setCardAttr', (_, gameId, opts) => guard(() => standalone.setCardAttr(gameId, opts)))
  ipcMain.handle('game:flipCard', (_, gameId, opts) => guard(() => standalone.flipCard(gameId, opts)))
  ipcMain.handle('game:incCardCounter', (_, gameId, opts) =>
    guard(() => standalone.incCardCounter(gameId, opts)),
  )
  ipcMain.handle('game:setCardCounter', (_, gameId, opts) =>
    guard(() => standalone.setCardCounter(gameId, opts)),
  )
  ipcMain.handle('game:attachCard', (_, gameId, opts) => guard(() => standalone.attachCard(gameId, opts)))
  ipcMain.handle('game:createToken', (_, gameId, opts) => guard(() => standalone.createToken(gameId, opts)))
  ipcMain.handle('game:createArrow', (_, gameId, opts) => guard(() => standalone.createArrow(gameId, opts)))
  ipcMain.handle('game:deleteArrow', (_, gameId, arrowId) =>
    guard(() => standalone.deleteArrow(gameId, arrowId)),
  )
  ipcMain.handle('game:incCounter', (_, gameId, counterId, delta) =>
    guard(() => standalone.incCounter(gameId, counterId, delta)),
  )
  ipcMain.handle('game:setCounter', (_, gameId, counterId, value) =>
    guard(() => standalone.setCounter(gameId, counterId, value)),
  )
  ipcMain.handle('game:setActivePhase', (_, gameId, phase) =>
    guard(() => standalone.setActivePhase(gameId, phase)),
  )
  ipcMain.handle('game:nextTurn', (_, gameId) => guard(() => standalone.nextTurn(gameId)))
  ipcMain.handle('game:concede', (_, gameId, unconcede) => guard(() => standalone.concede(gameId, unconcede)))
  ipcMain.handle('game:dumpZone', (_, gameId, opts) => guard(() => standalone.dumpZone(gameId, opts)))
  ipcMain.handle('game:changeZoneProperties', (_, gameId, opts) =>
    guard(() => standalone.changeZoneProperties(gameId, opts)),
  )
  ipcMain.handle('game:revealCards', (_, gameId, opts) => guard(() => standalone.revealCards(gameId, opts)))
  ipcMain.handle('game:revealRandomCards', (_, gameId, opts) =>
    guard(() => standalone.revealRandomCards(gameId, opts)),
  )

  win.on('closed', () => {
    worker?.terminate()
    standalone.disconnect('', false)
    // The real client belongs to the player and must outlive the viewer.
    if (qa && client && exe !== installed) client.kill()
  })
}

module.exports = { install, follow, logging }
