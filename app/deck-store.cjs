// Desktop persistence and folder scanning for Manticore's local deck library.
const fs = require('node:fs')
const path = require('node:path')

const SUPPORTED_DECK_EXTS = new Set(['.cod', '.txt', '.dec', '.xml'])
const MAX_DECK_FILE_BYTES = 4 * 1024 * 1024
const MAX_FOLDER_FILES = 500
const MAX_FOLDER_DEPTH = 8
const MAX_STORE_BYTES = 64 * 1024 * 1024

function isSupportedDeckPath(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase()
  return SUPPORTED_DECK_EXTS.has(ext)
}

async function readDeckFiles(filePaths, opts = {}) {
  const maxFileBytes = opts.maxFileBytes || MAX_DECK_FILE_BYTES
  const maxFiles = opts.maxFiles || MAX_FOLDER_FILES
  const list = Array.isArray(filePaths) ? filePaths : []
  const files = []
  const skipped = []
  let truncated = false

  for (const rawPath of list) {
    if (files.length >= maxFiles) {
      truncated = true
      break
    }
    const filePath = String(rawPath || '')
    const name = path.basename(filePath)
    if (!filePath || !isSupportedDeckPath(filePath)) {
      skipped.push({ name: name || filePath, reason: 'Unsupported file type' })
      continue
    }
    try {
      const stat = await fs.promises.stat(filePath)
      if (!stat.isFile()) continue
      if (stat.size > maxFileBytes) {
        skipped.push({ name, reason: 'File larger than 4 MB' })
        continue
      }
      const content = await fs.promises.readFile(filePath, 'utf8')
      files.push({ name, relativePath: name, content })
    } catch {
      skipped.push({ name: name || filePath, reason: 'Could not read file' })
    }
  }

  return { rootName: '', files, skipped, skippedCount: skipped.length, truncated }
}

async function readDeckFolder(rootDir, opts = {}) {
  const maxFiles = opts.maxFiles || MAX_FOLDER_FILES
  const maxDepth = opts.maxDepth ?? MAX_FOLDER_DEPTH
  const maxFileBytes = opts.maxFileBytes || MAX_DECK_FILE_BYTES
  const resolvedRoot = path.resolve(String(rootDir || ''))
  const rootName = path.basename(resolvedRoot)
  const files = []
  const skipped = []
  let truncated = false

  async function walk(dir, depth) {
    if (depth > maxDepth || truncated) return
    let entries
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))

    for (const entry of entries) {
      if (truncated) return
      if (!entry.name || entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1)
        continue
      }
      if (!entry.isFile() || !isSupportedDeckPath(entry.name)) continue
      if (files.length >= maxFiles) {
        truncated = true
        return
      }
      const relativePath = path.relative(resolvedRoot, fullPath).split(path.sep).join('/')
      try {
        const stat = await fs.promises.stat(fullPath)
        if (stat.size > maxFileBytes) {
          skipped.push({ name: relativePath, reason: 'File larger than 4 MB' })
          continue
        }
        const content = await fs.promises.readFile(fullPath, 'utf8')
        files.push({ name: entry.name, relativePath, content })
      } catch {
        skipped.push({ name: relativePath, reason: 'Could not read file' })
      }
    }
  }

  await walk(resolvedRoot, 0)
  return { rootName, files, skipped, skippedCount: skipped.length, truncated }
}

class DeckStore {
  constructor(filePath) {
    this.filePath = filePath
    this._writeQueue = Promise.resolve()
  }

  async load() {
    try {
      const raw = await fs.promises.readFile(this.filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object') return null
      return {
        records: Array.isArray(parsed.records) ? parsed.records : [],
        settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : null,
      }
    } catch (err) {
      if (err?.code === 'ENOENT') return null
      return null
    }
  }

  save(payload) {
    const task = this._writeQueue.then(() => this._writeAtomic(payload))
    this._writeQueue = task.catch(() => {})
    return task
  }

  async _writeAtomic(payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid deck store payload.' }
    const serialized = JSON.stringify({
      version: 1,
      records: Array.isArray(payload.records) ? payload.records : [],
      settings: payload.settings && typeof payload.settings === 'object' ? payload.settings : {},
    })
    if (Buffer.byteLength(serialized, 'utf8') > MAX_STORE_BYTES) {
      return { ok: false, error: 'Deck library exceeds storage limit.' }
    }
    const dir = path.dirname(this.filePath)
    await fs.promises.mkdir(dir, { recursive: true })
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`
    try {
      await fs.promises.writeFile(tmp, serialized, 'utf8')
      try {
        await fs.promises.rename(tmp, this.filePath)
      } catch {
        await fs.promises.writeFile(this.filePath, serialized, 'utf8')
        await fs.promises.unlink(tmp).catch(() => {})
      }
      return { ok: true }
    } catch (err) {
      await fs.promises.unlink(tmp).catch(() => {})
      return { ok: false, error: err?.message || 'Could not save deck library.' }
    }
  }
}

module.exports = {
  DeckStore,
  SUPPORTED_DECK_EXTS,
  MAX_DECK_FILE_BYTES,
  MAX_FOLDER_FILES,
  MAX_FOLDER_DEPTH,
  isSupportedDeckPath,
  readDeckFiles,
  readDeckFolder,
}
