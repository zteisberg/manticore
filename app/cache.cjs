const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { parentPort, workerData } = require('node:worker_threads')

const sizes = new Map(['small', 'normal', 'large', 'display', 'png'].map((v, i) => [v, i + 1]))
const jpeg = Buffer.from([255, 216, 255])
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const IMG_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp'])
const MAX_IMAGE_BYTES = 8 * 1024 * 1024

const POPULAR_TOKENS = [
  'treasure token',
  'food token',
  'clue token',
  'blood token',
  'soldier token',
  'goblin token',
  'zombie token',
  'spirit token',
  'angel token',
  'saproling token',
  'elf warrior token',
  'beast token',
  'thopter token',
  'construct token',
  'vampire token',
  'squirrel token',
  'map token',
  'powerstone token',
  'incubator token',
  'copy',
]

const unescapeXml = (s) =>
  s
    .replaceAll('&apos;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

function detectImage(data) {
  const starts = [
    [data.indexOf(jpeg), 'jpeg', '.jpg'],
    [data.indexOf(png), 'png', '.png'],
  ]
  const webp = data.indexOf('RIFF')
  if (webp >= 0 && data.toString('ascii', webp + 8, webp + 12) === 'WEBP')
    starts.push([webp, 'webp', '.webp'])
  const start = starts.filter(([offset]) => offset >= 0).sort((a, b) => a[0] - b[0])[0]
  if (!start) return null
  return { offset: start[0], mime: start[1], ext: start[2] }
}

function mimeImage(data) {
  const info = detectImage(data)
  if (!info) return
  return 'data:image/' + info.mime + ';base64,' + data.subarray(info.offset).toString('base64')
}

function normalizeName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
}

function stripTokenSuffix(lower) {
  return lower.endsWith(' token') ? lower.slice(0, -6).trim() : lower
}

function scryfallImageUrl(uuid, side = 'front') {
  const id = String(uuid || '').toLowerCase()
  if (!UUID_RE.test(id)) return null
  const face = side === 'back' ? 'back' : 'front'
  return `https://cards.scryfall.io/normal/${face}/${id[0]}/${id[1]}/${id}.jpg`
}

function safeFileKey(key) {
  return crypto.createHash('sha1').update(String(key)).digest('hex')
}

class Cache {
  constructor(root, cacheRoot = path.join(root, 'cache'), indexFile = null, options = {}) {
    this.root = root
    this.folder = path.join(cacheRoot, 'downloaded')
    this.artDir = options.artDir || (indexFile ? path.join(path.dirname(indexFile), 'art-cache') : null)
    this.allowDownload = options.allowDownload !== false
    this.fetcher = options.fetcher || globalThis.fetch
    this.minGapMs = options.minGapMs ?? 75
    this.maxConcurrent = options.maxConcurrent ?? 3

    this.meta = new Map() // normalizedName -> { name, side, ids: [], idSet: Set, picUrls: Map<id,url>, urls: [], urlSet: Set, type, pt }
    this.aliases = new Map() // strippedTokenName -> normalizedName
    this.tokens = []
    this.files = new Map() // `${uuid}/${side}` -> { file, size }
    this.urlFiles = new Map() // normalizedUrl -> file
    this.customPics = new Map() // normalizedName -> file
    this.localArt = new Map() // cacheKey -> file
    this.inFlight = new Map() // reqKey -> Promise<string|null>
    this.failed = new Map() // reqKey -> timestamp
    this.queue = []
    this.activeDownloads = 0
    this.lastDownloadAt = 0
    this.indexFile = indexFile

    this.scan()
    this.scanCustomPics()
    this.scanLocalArt()
    this.loadXmlDatabases()
  }

  loadXmlDatabases() {
    const xmlFiles = []
    for (const name of ['cards.xml', 'tokens.xml']) {
      const full = path.join(this.root, name)
      if (fs.existsSync(full)) xmlFiles.push({ file: full, isTokenFile: name === 'tokens.xml' })
    }
    const customDir = path.join(this.root, 'customsets')
    if (fs.existsSync(customDir)) {
      try {
        for (const item of fs.readdirSync(customDir, { withFileTypes: true })) {
          if (item.isFile() && item.name.toLowerCase().endsWith('.xml')) {
            xmlFiles.push({
              file: path.join(customDir, item.name),
              isTokenFile: item.name.toLowerCase() === 'tk.xml',
            })
          }
        }
      } catch {}
    }

    const tokenSeen = new Set()
    for (const { file, isTokenFile } of xmlFiles) {
      let data
      try {
        data = fs.readFileSync(file, 'utf8')
      } catch {
        continue
      }
      for (const [block] of data.matchAll(/<card>[\s\S]*?<\/card>/g)) {
        const raw = block.match(/<name>([^\n<]+)<\/name>/)?.[1]
        if (!raw) continue
        const name = unescapeXml(raw).trim()
        if (!name) continue
        const key = normalizeName(name)
        const side = block.includes('<side>back</side>') ? 'back' : 'front'
        const pt = unescapeXml(block.match(/<pt>([^<]+)</)?.[1] || '').trim()
        const colors = unescapeXml(block.match(/<colors>([^<]+)</)?.[1] || '')
          .trim()
          .toLowerCase()
        const type = unescapeXml(block.match(/<type>([^<]+)</)?.[1] || '').trim()
        const maintype = unescapeXml(block.match(/<maintype>([^<]+)</)?.[1] || '').trim()
        const manacost = unescapeXml(block.match(/<manacost>([^<]+)</)?.[1] || '').trim()
        const text = unescapeXml(block.match(/<text>([\s\S]*?)<\/text>/)?.[1] || '').trim()
        const rawCmc = block.match(/<cmc>([^<]+)</)?.[1]
        const cmc = rawCmc != null && Number.isFinite(Number(rawCmc)) ? Number(rawCmc) : 0
        const isToken = isTokenFile || /<token>\s*1\s*<\/token>/i.test(block)

        let entry = this.meta.get(key)
        if (!entry) {
          entry = {
            name,
            side,
            ids: [],
            idSet: new Set(),
            printings: [],
            picUrls: new Map(),
            urls: [],
            urlSet: new Set(),
            type: maintype || type,
            fullType: type || maintype,
            maintype: maintype || type,
            manacost,
            text,
            colors,
            cmc,
            pt,
          }
          this.meta.set(key, entry)
        }

        const blockIds = []
        for (const m of block.matchAll(/<set\b([^>]*?)(?:\/>|>([^<]*)<\/set>)/gi)) {
          const attrs = m[1]
          const setCode = unescapeXml(m[2] || '')
            .trim()
            .toUpperCase()
          const uuid = attrs.match(/\buuid="([0-9a-f-]{36})"/i)?.[1]?.toLowerCase()
          const collectorNumber = unescapeXml(attrs.match(/\bnum="([^"]+)"/i)?.[1] || '').trim()
          const rawUrl = attrs.match(/\bpicURL="([^"]+)"/i)?.[1]
          const picUrl = rawUrl ? unescapeXml(rawUrl).trim() : ''
          if (uuid) {
            blockIds.push(uuid)
            if (!entry.idSet.has(uuid)) {
              entry.idSet.add(uuid)
              entry.ids.push(uuid)
              entry.printings.push({ id: uuid, set: setCode, collectorNumber, picUrl })
            }
            if (picUrl && !entry.picUrls.has(uuid)) entry.picUrls.set(uuid, picUrl)
          }
          if (picUrl && !entry.urlSet.has(picUrl)) {
            entry.urlSet.add(picUrl)
            entry.urls.push(picUrl)
          }
        }

        if (isToken) {
          const alias = stripTokenSuffix(key)
          if (alias && alias !== key && !this.aliases.has(alias)) this.aliases.set(alias, key)
          const sig = `${key}|${pt}|${colors}`
          if (!tokenSeen.has(sig)) {
            tokenSeen.add(sig)
            this.tokens.push({
              name,
              pt,
              colors,
              type: type || maintype || 'Token',
              providerId: blockIds[0] || entry.ids[0] || '',
            })
          }
        }
      }
    }
  }

  scanCustomPics() {
    for (const sub of ['CUSTOM', 'downloadedPics']) {
      const dir = path.join(this.root, 'pics', sub)
      if (!fs.existsSync(dir)) continue
      try {
        for (const item of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
          if (!item.isFile()) continue
          const ext = path.extname(item.name).toLowerCase()
          if (!IMG_EXT.has(ext)) continue
          const base = normalizeName(path.basename(item.name, ext))
          const full = path.join(item.parentPath, item.name)
          if (!this.customPics.has(base)) this.customPics.set(base, full)
        }
      } catch {}
    }
  }

  scanLocalArt() {
    if (!this.artDir || !fs.existsSync(this.artDir)) return
    try {
      for (const item of fs.readdirSync(this.artDir, { withFileTypes: true })) {
        if (!item.isFile()) continue
        const ext = path.extname(item.name).toLowerCase()
        if (!IMG_EXT.has(ext)) continue
        const key = path.basename(item.name, ext)
        this.localArt.set(key, path.join(this.artDir, item.name))
      }
    } catch {}
  }

  index(file) {
    if (!file.endsWith('.d')) return
    const buf = Buffer.alloc(360)
    let fd
    try {
      fd = fs.openSync(file, 'r')
      const len = fs.readSync(fd, buf)
      const head = buf.toString('ascii', 0, len)
      const urlMatch = head.match(/https?:\/\/[^\x00-\x20"'<>]+/i)
      if (urlMatch) {
        const cleanUrl = urlMatch[0].split('?')[0]
        if (!this.urlFiles.has(cleanUrl)) this.urlFiles.set(cleanUrl, file)
      }
      const found = head.match(/cards\.scryfall\.io\/(\w+)\/(front|back)\/\w\/\w\/([\da-f-]{36})\./i)
      if (!found) return
      const key = found[3].toLowerCase() + '/' + found[2]
      const size = sizes.get(found[1]) || 0
      if ((this.files.get(key)?.size ?? -1) <= size) this.files.set(key, { file, size })
    } catch {
    } finally {
      if (fd != null) fs.closeSync(fd)
    }
  }

  scan() {
    if (!fs.existsSync(this.folder)) return
    const paths = new Set()
    for (const item of fs.readdirSync(this.folder, { recursive: true, withFileTypes: true })) {
      if (item.isFile() && item.name.endsWith('.d')) paths.add(path.join(item.parentPath, item.name))
    }
    const seen = Array.from(paths)
    if (this.indexFile && fs.existsSync(this.indexFile)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.indexFile, 'utf8'))
        for (const [id, info] of data.entries || []) if (paths.has(info.file)) this.files.set(id, info)
        for (const file of data.seen || []) paths.delete(file)
      } catch {}
    }
    for (const file of paths) this.index(file)
    if (this.indexFile) {
      const entries = Array.from(this.files)
      try {
        fs.mkdirSync(path.dirname(this.indexFile), { recursive: true })
        fs.writeFileSync(this.indexFile, JSON.stringify({ entries, seen }))
      } catch {}
    }
  }

  lookupMeta(name) {
    const key = normalizeName(name)
    if (!key) return null
    const direct = this.meta.get(key)
    if (direct) return direct
    const aliased = this.aliases.get(key)
    if (aliased) return this.meta.get(aliased) || null
    const stripped = stripTokenSuffix(key)
    if (stripped !== key) return this.meta.get(stripped) || null
    return this.meta.get(key + ' token') || null
  }

  readImageFile(file) {
    if (!file) return null
    try {
      if (fs.statSync(file).size > MAX_IMAGE_BYTES) return null
      return mimeImage(fs.readFileSync(file)) || null
    } catch {
      return null
    }
  }

  pictureLocal(name, print) {
    const norm = normalizeName(name)
    const info = this.lookupMeta(name)
    const side = info?.side || 'front'
    const cleanPrint = String(print || '')
      .trim()
      .toLowerCase()

    // 1. Custom local pics override
    for (const candidate of [norm, stripTokenSuffix(norm), norm + ' token']) {
      const custom = this.customPics.get(candidate)
      const dataUrl = this.readImageFile(custom)
      if (dataUrl) return dataUrl
    }

    // 2. Check our downloaded art-cache & Cockatrice Qt cache by UUID
    const ids = []
    if (cleanPrint && UUID_RE.test(cleanPrint)) ids.push(cleanPrint)
    if (info?.ids?.length) {
      for (const id of info.ids) if (id !== cleanPrint) ids.push(id)
    }

    for (const id of ids) {
      const artKey = `${id}-${side}`
      const fromArt = this.readImageFile(this.localArt.get(artKey))
      if (fromArt) return fromArt
      const fromQt = this.readImageFile(this.files.get(id + '/' + side)?.file)
      if (fromQt) return fromQt
    }

    // 3. Check cached explicit picURLs (for tokens / non-UUID art)
    if (info?.urls?.length) {
      for (const u of info.urls) {
        const cleanUrl = u.split('?')[0]
        const fromQtUrl = this.readImageFile(this.urlFiles.get(cleanUrl))
        if (fromQtUrl) return fromQtUrl
        const fromArtUrl = this.readImageFile(this.localArt.get('u-' + safeFileKey(cleanUrl)))
        if (fromArtUrl) return fromArtUrl
      }
    }

    // 4. Fallback name-keyed download cache (for cards not in local XML)
    if (norm) {
      const byName = this.readImageFile(this.localArt.get('n-' + safeFileKey(norm)))
      if (byName) return byName
    }

    return null
  }

  // Synchronous lookup kept for backwards compatibility
  picture(name, print) {
    return this.pictureLocal(name, print)
  }

  buildDownloadCandidates(name, print) {
    const info = this.lookupMeta(name)
    const side = info?.side || 'front'
    const cleanPrint = String(print || '')
      .trim()
      .toLowerCase()
    const list = []
    const seen = new Set()
    const add = (url, saveKey) => {
      if (!url || seen.has(url)) return
      try {
        const parsed = new URL(url)
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return
      } catch {
        return
      }
      seen.add(url)
      list.push({ url, saveKey })
    }

    if (cleanPrint && UUID_RE.test(cleanPrint)) {
      const exactPic = info?.picUrls?.get(cleanPrint)
      if (exactPic) add(exactPic, `${cleanPrint}-${side}`)
      add(scryfallImageUrl(cleanPrint, side), `${cleanPrint}-${side}`)
    }

    if (info) {
      for (const id of info.ids.slice(0, 3)) {
        const pic = info.picUrls.get(id)
        if (pic) add(pic, `${id}-${side}`)
        add(scryfallImageUrl(id, side), `${id}-${side}`)
      }
      for (const u of info.urls.slice(0, 2)) {
        add(u, 'u-' + safeFileKey(u.split('?')[0]))
      }
    }

    const trimmed = String(name || '').trim()
    if (trimmed && !list.length) {
      const cleanName = trimmed.replace(/\s+token$/i, '')
      add(
        `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(cleanName)}&format=image&version=normal`,
        'n-' + safeFileKey(normalizeName(trimmed)),
      )
    }

    return list
  }

  scheduleFetch(fn) {
    return new Promise((resolve) => {
      this.queue.push({ fn, resolve })
      this.drainQueue()
    })
  }

  drainQueue() {
    while (this.activeDownloads < this.maxConcurrent && this.queue.length) {
      const wait = Math.max(0, this.lastDownloadAt + this.minGapMs - Date.now())
      if (wait > 0) {
        setTimeout(() => this.drainQueue(), wait)
        return
      }
      const task = this.queue.shift()
      this.activeDownloads++
      this.lastDownloadAt = Date.now()
      Promise.resolve()
        .then(task.fn)
        .then(task.resolve, () => task.resolve(null))
        .finally(() => {
          this.activeDownloads--
          this.drainQueue()
        })
    }
  }

  async downloadUrl(url, saveKey) {
    if (!this.fetcher) return null
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 12000)
    try {
      const res = await this.fetcher(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Manticore/0.5 (Cockatrice 3D Client)',
          Accept: 'image/webp,image/jpeg,image/png,*/*',
        },
      })
      if (!res || !res.ok) return null
      const buf = Buffer.from(await res.arrayBuffer())
      if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null
      const img = detectImage(buf)
      if (!img) return null
      const cleanBytes = img.offset ? buf.subarray(img.offset) : buf
      if (this.artDir && saveKey) {
        try {
          fs.mkdirSync(this.artDir, { recursive: true })
          const filePath = path.join(this.artDir, saveKey + img.ext)
          fs.writeFileSync(filePath, cleanBytes)
          this.localArt.set(saveKey, filePath)
        } catch {}
      }
      return 'data:image/' + img.mime + ';base64,' + cleanBytes.toString('base64')
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }

  async pictureAsync(name, print) {
    const local = this.pictureLocal(name, print)
    if (local) return local
    if (!this.allowDownload || !this.fetcher) return null

    const reqKey = normalizeName(name) + '|' + String(print || '').toLowerCase()
    const lastFail = this.failed.get(reqKey)
    if (lastFail && Date.now() - lastFail < 5 * 60 * 1000) return null
    if (this.inFlight.has(reqKey)) return this.inFlight.get(reqKey)

    const candidates = this.buildDownloadCandidates(name, print)
    if (!candidates.length) return null

    const work = this.scheduleFetch(async () => {
      for (const c of candidates) {
        const dataUrl = await this.downloadUrl(c.url, c.saveKey)
        if (dataUrl) return dataUrl
      }
      this.failed.set(reqKey, Date.now())
      return null
    }).finally(() => {
      this.inFlight.delete(reqKey)
    })

    this.inFlight.set(reqKey, work)
    return work
  }

  getCardMeta(names = []) {
    const out = Object.create(null)
    for (const raw of names) {
      const key = String(raw || '')
      if (!key || key in out) continue
      const entry = this.lookupMeta(key)
      if (entry) {
        out[key] = {
          maintype: entry.maintype || entry.type || '',
          type: entry.fullType || entry.type || '',
          manacost: entry.manacost || '',
          text: entry.text || '',
          colors: entry.colors || '',
          cmc: entry.cmc ?? 0,
          pt: entry.pt || '',
        }
      }
    }
    return out
  }

  async searchCards(query = '', limit = 30) {
    const raw = String(query || '').trim()
    const max = Math.min(60, Math.max(1, Number(limit) || 30))
    if (raw.length < 2) return []
    const q = normalizeName(raw)
    if (this.meta.size > 0) {
      const matches = []
      for (const entry of this.meta.values()) {
        if (String(entry.fullType || '').startsWith('Token')) continue
        const nl = normalizeName(entry.name)
        let score = 0
        if (nl === q) score = 5
        else if (nl.startsWith(q)) score = 4
        else if (nl.includes(q)) score = 3
        else if (normalizeName(entry.fullType).includes(q)) score = 2
        else if (q.length >= 3 && normalizeName(entry.text).includes(q)) score = 1
        if (score) matches.push({ entry, score })
      }
      matches.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
      return matches.slice(0, max).map(({ entry }) => ({
        name: entry.name,
        print: entry.ids[0] || '',
        set: entry.printings[0]?.set || '',
        collectorNumber: entry.printings[0]?.collectorNumber || '',
        maintype: entry.maintype || entry.type || '',
        type: entry.fullType || entry.type || '',
        manacost: entry.manacost || '',
        text: entry.text || '',
        colors: entry.colors || '',
        cmc: entry.cmc ?? 0,
        pt: entry.pt || '',
      }))
    }
    if (!this.allowDownload || !this.fetcher) return []
    try {
      const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(raw)}&unique=cards`
      const resp = await this.scheduleFetch(() =>
        this.fetcher(url, {
          headers: { 'User-Agent': 'Manticore/0.5 (Cockatrice 3D Client)', Accept: 'application/json' },
        }),
      )
      if (!resp || !resp.ok) return []
      const json = await resp.json()
      return (json.data || []).slice(0, max).map((c) => {
        const face = Array.isArray(c.card_faces) && c.card_faces.length ? c.card_faces[0] : c
        const type = c.type_line || face.type_line || ''
        const pt =
          c.power != null && c.toughness != null
            ? `${c.power}/${c.toughness}`
            : face.power != null && face.toughness != null
              ? `${face.power}/${face.toughness}`
              : ''
        return {
          name: c.name || '',
          print: c.id || '',
          set: String(c.set || '').toUpperCase(),
          collectorNumber: String(c.collector_number || ''),
          maintype: type.split('—')[0].trim().split(' ').pop() || 'Other',
          type,
          manacost: c.mana_cost || face.mana_cost || '',
          text: c.oracle_text || face.oracle_text || '',
          colors: Array.isArray(c.colors)
            ? c.colors.join('')
            : Array.isArray(face.colors)
              ? face.colors.join('')
              : '',
          cmc: Number(c.cmc || 0),
          pt,
        }
      })
    } catch {
      return []
    }
  }

  async cardPrints(name = '') {
    const cleanName = String(name || '')
      .split(' // ')[0]
      .trim()
    if (!cleanName) return []
    const entry = this.lookupMeta(name)
    if (entry?.printings?.length) {
      return entry.printings.slice(0, 120).map((p) => ({
        id: p.id,
        name: entry.name,
        set: p.set || '',
        setName: '',
        collectorNumber: p.collectorNumber || '',
        releasedAt: '',
        thumbUrl: '',
        imageUrl: '',
      }))
    }
    if (!this.allowDownload || !this.fetcher) return []
    try {
      const q = `!"${cleanName.replace(/"/g, '')}"`
      const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released`
      const resp = await this.scheduleFetch(() =>
        this.fetcher(url, {
          headers: { 'User-Agent': 'Manticore/0.5 (Cockatrice 3D Client)', Accept: 'application/json' },
        }),
      )
      if (!resp || !resp.ok) return []
      const json = await resp.json()
      return (json.data || []).slice(0, 120).map((c) => ({
        id: c.id || '',
        name: c.name || cleanName,
        set: String(c.set || '').toUpperCase(),
        setName: c.set_name || '',
        collectorNumber: String(c.collector_number || ''),
        releasedAt: c.released_at || '',
        thumbUrl: '',
        imageUrl: '',
      }))
    } catch {
      return []
    }
  }

  async resolvePrints(entries = []) {
    const out = Object.create(null)
    const missing = []
    for (const e of Array.isArray(entries) ? entries : []) {
      const name = String(e?.name || '').trim()
      const set = String(e?.set || '')
        .trim()
        .toUpperCase()
      const collectorNumber = String(e?.collectorNumber || '').trim()
      if (!set) continue
      const meta = name ? this.lookupMeta(name) : null
      const localMatch = meta?.printings?.find(
        (p) =>
          p.set === set &&
          (!collectorNumber ||
            String(p.collectorNumber || '').toLowerCase() === collectorNumber.toLowerCase()),
      )
      if (localMatch) {
        const val = {
          id: localMatch.id,
          name: meta.name,
          set,
          collectorNumber: localMatch.collectorNumber || collectorNumber,
        }
        if (collectorNumber) out[`${set}|${collectorNumber.toLowerCase()}`] = val
        if (name) out[`${name.toLowerCase()}|${set}`] = val
      } else {
        missing.push({ name, set: set.toLowerCase(), collectorNumber })
      }
    }
    if (!missing.length || !this.allowDownload || !this.fetcher) return out
    for (let i = 0; i < missing.length; i += 75) {
      const chunk = missing.slice(i, i + 75)
      const identifiers = chunk.map((e) =>
        e.collectorNumber
          ? { set: e.set, collector_number: e.collectorNumber }
          : { name: e.name.split(' // ')[0].trim(), set: e.set },
      )
      try {
        const resp = await this.scheduleFetch(() =>
          this.fetcher('https://api.scryfall.com/cards/collection', {
            method: 'POST',
            headers: {
              'User-Agent': 'Manticore/0.5 (Cockatrice 3D Client)',
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({ identifiers }),
          }),
        )
        if (!resp || !resp.ok) continue
        const json = await resp.json()
        for (const c of json.data || []) {
          const setUp = String(c.set || '').toUpperCase()
          const num = String(c.collector_number || '')
          const val = { id: c.id || '', name: c.name || '', set: setUp, collectorNumber: num }
          if (setUp && num) out[`${setUp}|${num.toLowerCase()}`] = val
          if (c.name && setUp) {
            out[`${c.name.toLowerCase()}|${setUp}`] = val
            out[`${c.name.split(' // ')[0].trim().toLowerCase()}|${setUp}`] = val
          }
        }
      } catch {}
    }
    return out
  }

  searchTokens(query = '', limit = 40) {
    const q = normalizeName(query)
    if (!q) {
      const pop = new Map(POPULAR_TOKENS.map((n, i) => [n, i]))
      return this.tokens
        .slice()
        .sort((a, b) => {
          const pa = pop.get(normalizeName(a.name)) ?? 999
          const pb = pop.get(normalizeName(b.name)) ?? 999
          return pa - pb || a.name.localeCompare(b.name)
        })
        .slice(0, limit)
    }
    const matches = []
    for (const t of this.tokens) {
      const nl = normalizeName(t.name)
      const tl = normalizeName(t.type)
      let score = 0
      if (nl === q || stripTokenSuffix(nl) === q) score = 4
      else if (nl.startsWith(q)) score = 3
      else if (nl.includes(q)) score = 2
      else if (tl.includes(q)) score = 1
      if (score) matches.push({ t, score })
    }
    matches.sort((a, b) => b.score - a.score || a.t.name.localeCompare(b.t.name))
    return matches.slice(0, limit).map((m) => m.t)
  }
}

if (parentPort) {
  const cache = new Cache(workerData.root, workerData.cache, workerData.indexFile, {
    artDir: workerData.artDir,
    allowDownload: workerData.allowDownload !== false,
  })
  if (fs.existsSync(cache.folder)) {
    try {
      fs.watch(cache.folder, { recursive: true }, (_, name) => {
        if (name?.endsWith('.d'))
          setTimeout(() => {
            cache.index(path.join(cache.folder, name))
            parentPort.postMessage({ refresh: true })
          }, 500)
      })
    } catch {}
  }
  parentPort.on('message', async (msg) => {
    if (msg.type === 'tokens') {
      parentPort.postMessage({ id: msg.id, tokens: cache.searchTokens(msg.query, msg.limit) })
      return
    }
    if (msg.type === 'searchCards') {
      const cards = await cache.searchCards(msg.query, msg.limit)
      parentPort.postMessage({ id: msg.id, cards })
      return
    }
    if (msg.type === 'cardPrints') {
      const prints = await cache.cardPrints(msg.name)
      parentPort.postMessage({ id: msg.id, prints })
      return
    }
    if (msg.type === 'resolvePrints') {
      const resolved = await cache.resolvePrints(msg.entries)
      parentPort.postMessage({ id: msg.id, resolved })
      return
    }
    if (msg.type === 'meta') {
      parentPort.postMessage({ id: msg.id, meta: cache.getCardMeta(msg.names) })
      return
    }
    const url = await cache.pictureAsync(msg.name, msg.print)
    parentPort.postMessage({ id: msg.id, url })
  })
}

module.exports = { Cache, mimeImage, scryfallImageUrl }
