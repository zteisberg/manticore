// Pure deck file/folder import helpers (parsing, folder naming, deduplication signatures, drop traversal).
import { parseCod, parseDeckText, deckCounts } from './cod.js'

export const SUPPORTED_DECK_EXT_RE = /\.(cod|txt|dec|xml)$/i
const GENERIC_ROOT_FOLDER_RE =
  /^(decks?|decklists?|my[-_\s]?decks?|cockatrice|manticore|downloads?|desktop|documents?)$/i
const MAX_DROP_BYTES = 4 * 1024 * 1024
const MAX_DROP_FILES = 500
const MAX_DROP_DEPTH = 8

export function isSupportedDeckFile(name) {
  return SUPPORTED_DECK_EXT_RE.test(String(name || '').trim())
}

export function deckNameFromFilename(fileName) {
  const base = String(fileName || '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
  const clean = String(base || '')
    .replace(/\.[^.]+$/, '')
    .trim()
  return clean || 'Imported Deck'
}

export function normalizeFolder(folder) {
  return String(folder || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .join('/')
}

export function folderFromRelativePath(rootName = '', relativePath = '') {
  const cleanRoot = normalizeFolder(rootName)
  const rel = String(relativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
  const slash = rel.lastIndexOf('/')
  const relDir = slash > 0 ? normalizeFolder(rel.slice(0, slash)) : ''
  if (!cleanRoot || GENERIC_ROOT_FOLDER_RE.test(cleanRoot)) return relDir
  return relDir ? `${cleanRoot}/${relDir}` : cleanRoot
}

export function normalizeSourcePath(rootName = '', relativePath = '') {
  const rel = String(relativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim()
  if (!rel) return ''
  const cleanRoot = normalizeFolder(rootName)
  return (cleanRoot ? `${cleanRoot}/${rel}` : rel).toLowerCase()
}

function sortCardRows(list) {
  return (Array.isArray(list) ? list : [])
    .filter((c) => c?.name && c.count > 0)
    .map((c) => ({
      name: String(c.name).trim(),
      count: Math.trunc(Number(c.count) || 0),
      print: String(c.print || '').trim(),
      set: String(c.set || '')
        .trim()
        .toUpperCase(),
      collectorNumber: String(c.collectorNumber || '').trim(),
      tags: Array.isArray(c.tags) ? [...new Set(c.tags.filter(Boolean))].sort() : [],
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        a.set.localeCompare(b.set) ||
        a.collectorNumber.localeCompare(b.collectorNumber) ||
        a.print.localeCompare(b.print),
    )
}

export function cardsSignature(deck) {
  return JSON.stringify({
    main: sortCardRows(deck?.main),
    side: sortCardRows(deck?.side),
    considering: sortCardRows(deck?.considering),
  })
}

export function deckSignature(deck) {
  return JSON.stringify({
    name: String(deck?.name || '').trim(),
    folder: normalizeFolder(deck?.folder),
    comments: String(deck?.comments || ''),
    bannerCard: String(deck?.bannerCard || '').trim(),
    bannerProviderId: String(deck?.bannerProviderId || '').trim(),
    tags: Array.isArray(deck?.tags) ? [...new Set(deck.tags.filter(Boolean))].sort() : [],
    main: sortCardRows(deck?.main),
    side: sortCardRows(deck?.side),
    considering: sortCardRows(deck?.considering),
  })
}

export function parseImportedDeckFile({
  name = '',
  relativePath = '',
  content = '',
  rootName = '',
  folder = null,
} = {}) {
  const fileLabel = relativePath || name || 'deck'
  const text = String(content || '')
  if (!text.trim()) return { ok: false, name: fileLabel, reason: 'Empty file' }
  const isXmlFile = /\.xml$/i.test(name)
  const hasCodTag = /<cockatrice_deck\b/i.test(text)
  if (isXmlFile && !hasCodTag) {
    return { ok: false, name: fileLabel, reason: 'Not a Cockatrice .cod deck' }
  }
  const fallbackName = deckNameFromFilename(name || relativePath)
  try {
    const deck = hasCodTag ? parseCod(text) : parseDeckText(text, fallbackName)
    if (!deck.name || (hasCodTag && deck.name === 'Untitled Deck' && fallbackName !== 'Imported Deck')) {
      deck.name = fallbackName
    }
    const counts = deckCounts(deck)
    if (counts.main === 0 && counts.side === 0) {
      return { ok: false, name: fileLabel, reason: 'No cards found' }
    }
    const derivedFolder =
      folder != null ? normalizeFolder(folder) : folderFromRelativePath(rootName, relativePath)
    if (derivedFolder) deck.folder = derivedFolder
    else deck.folder = ''
    const sourcePath = rootName ? normalizeSourcePath(rootName, relativePath || name) : ''
    return { ok: true, deck, sourcePath, name: fileLabel }
  } catch (err) {
    return { ok: false, name: fileLabel, reason: err?.message || 'Could not parse deck' }
  }
}

export function parseDeckBatch(batch, opts = {}) {
  const rootName = String(batch?.rootName || '')
  const inputFiles = Array.isArray(batch?.files) ? batch.files : []
  const skipped = Array.isArray(batch?.skipped) ? batch.skipped.slice() : []
  const entries = []

  for (const file of inputFiles) {
    const parsed = parseImportedDeckFile({
      name: file.name,
      relativePath: file.relativePath || file.name,
      content: file.content,
      rootName,
      folder: opts.folder ?? null,
    })
    if (parsed.ok) entries.push({ deck: parsed.deck, sourcePath: parsed.sourcePath, fileName: parsed.name })
    else skipped.push({ name: parsed.name, reason: parsed.reason })
  }

  return {
    rootName,
    entries,
    skipped,
    truncated: Boolean(batch?.truncated),
  }
}

export function formatImportSummary(result) {
  const parts = []
  if (result.added) parts.push(`${result.added} added`)
  if (result.updated) parts.push(`${result.updated} updated`)
  if (result.unchanged) parts.push(`${result.unchanged} unchanged`)
  if (result.skipped?.length) parts.push(`${result.skipped.length} skipped`)
  if (result.truncated) parts.push(`capped at ${MAX_DROP_FILES} files`)
  const prefix = result.rootName ? `Imported from "${result.rootName}"` : 'Import complete'
  if (!parts.length)
    return result.rootName ? `No deck files found in "${result.rootName}".` : 'No deck files found.'
  return `${prefix}: ${parts.join(', ')}.`
}

function readAllDirectoryEntries(reader) {
  return new Promise((resolve, reject) => {
    const out = []
    function next() {
      reader.readEntries(
        (batch) => {
          if (!batch.length) return resolve(out)
          out.push(...batch)
          next()
        },
        (err) => reject(err),
      )
    }
    next()
  })
}

export async function readDroppedDeckItems(dataTransfer) {
  const items = Array.from(dataTransfer?.items || [])
  const hasEntries = items.some((it) => typeof it.webkitGetAsEntry === 'function')
  const files = []
  const skipped = []
  let truncated = false
  let rootName = ''

  if (hasEntries) {
    const topEntries = items.map((it) => it.webkitGetAsEntry()).filter(Boolean)
    const singleDir = topEntries.length === 1 && topEntries[0].isDirectory ? topEntries[0] : null
    if (singleDir) rootName = singleDir.name

    async function walkEntry(entry, prefix, depth) {
      if (depth > MAX_DROP_DEPTH || truncated) return
      if (!entry?.name || entry.name.startsWith('.') || entry.name === 'node_modules') return
      if (entry.isDirectory) {
        const reader = entry.createReader()
        let children = []
        try {
          children = await readAllDirectoryEntries(reader)
        } catch {
          return
        }
        children.sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
        )
        const nextPrefix = entry === singleDir ? '' : prefix ? `${prefix}/${entry.name}` : entry.name
        for (const child of children) {
          if (truncated) return
          await walkEntry(child, nextPrefix, depth + 1)
        }
        return
      }
      if (!entry.isFile) return
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      if (!isSupportedDeckFile(entry.name)) {
        if (!singleDir && depth === 0) skipped.push({ name: entry.name, reason: 'Unsupported file type' })
        return
      }
      if (files.length >= MAX_DROP_FILES) {
        truncated = true
        return
      }
      try {
        const file = await new Promise((res, rej) => entry.file(res, rej))
        if (file.size > MAX_DROP_BYTES) {
          skipped.push({ name: rel, reason: 'File larger than 4 MB' })
          return
        }
        const content = await file.text()
        files.push({ name: entry.name, relativePath: rel, content })
      } catch {
        skipped.push({ name: rel, reason: 'Could not read file' })
      }
    }

    for (const entry of topEntries) {
      if (truncated) break
      await walkEntry(entry, '', 0)
    }
    return { rootName, files, skipped, skippedCount: skipped.length, truncated }
  }

  const droppedFiles = Array.from(dataTransfer?.files || [])
  for (const file of droppedFiles) {
    if (!isSupportedDeckFile(file.name)) {
      skipped.push({ name: file.name, reason: 'Unsupported file type' })
      continue
    }
    if (files.length >= MAX_DROP_FILES) {
      truncated = true
      break
    }
    if (file.size > MAX_DROP_BYTES) {
      skipped.push({ name: file.name, reason: 'File larger than 4 MB' })
      continue
    }
    try {
      files.push({ name: file.name, relativePath: file.name, content: await file.text() })
    } catch {
      skipped.push({ name: file.name, reason: 'Could not read file' })
    }
  }
  return { rootName, files, skipped, skippedCount: skipped.length, truncated }
}
