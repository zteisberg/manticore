// Pure ESM Cockatrice .cod XML & plain-text decklist parser/serializer.

const XML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function unescapeXml(str) {
  return String(str ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : m
    }
    return XML_ENTITIES[code.toLowerCase()] ?? m
  })
}

function readAttrs(attrStr) {
  const attrs = Object.create(null)
  const re = /([a-zA-Z_][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let m
  while ((m = re.exec(attrStr))) {
    attrs[m[1]] = unescapeXml(m[2] ?? m[3] ?? '')
  }
  return attrs
}

function readTagText(xml, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i')
  const m = re.exec(xml)
  return m ? unescapeXml(m[1]).trim() : ''
}

export function createEmptyDeck(name = 'Untitled Deck') {
  return {
    name,
    comments: '',
    bannerCard: '',
    bannerProviderId: '',
    tags: [],
    main: [],
    side: [],
  }
}

export function mergeCardEntry(list, entry) {
  const name = String(entry?.name || '').trim()
  const count = Math.trunc(Number(entry?.count ?? 1))
  const print = String(entry?.print || '').trim()
  if (!name || !Number.isFinite(count) || count <= 0) return
  const key = name.toLowerCase()
  const existing = list.find((c) => c.name.toLowerCase() === key && (c.print || '') === print)
  if (existing) {
    existing.count = Math.min(999, existing.count + count)
  } else {
    list.push({ name, count: Math.min(999, count), print })
  }
}

export function parseCod(xmlText) {
  const xml = String(xmlText || '')
  if (!xml.trim()) throw new Error('Empty deck file.')
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Unsupported XML declarations in deck file.')
  if (!/<cockatrice_deck\b/i.test(xml)) throw new Error('Not a valid Cockatrice .cod deck file.')

  const deck = createEmptyDeck(readTagText(xml, 'deckname') || 'Untitled Deck')
  deck.comments = readTagText(xml, 'comments')

  const bannerMatch = /<bannerCard\b([^>]*)>([\s\S]*?)<\/bannerCard>/i.exec(xml)
  if (bannerMatch) {
    const attrs = readAttrs(bannerMatch[1])
    deck.bannerCard = unescapeXml(bannerMatch[2]).trim()
    deck.bannerProviderId = attrs.providerId || attrs.uuid || ''
  }

  const tagRe = /<tag\b[^>]*>([\s\S]*?)<\/tag>/gi
  let tm
  while ((tm = tagRe.exec(xml))) {
    const t = unescapeXml(tm[1]).trim()
    if (t && !deck.tags.includes(t)) deck.tags.push(t)
  }

  const zoneRe = /<zone\b([^>]*)>([\s\S]*?)<\/zone>/gi
  let zm
  let totalCards = 0
  while ((zm = zoneRe.exec(xml))) {
    const zAttrs = readAttrs(zm[1])
    const zName = String(zAttrs.name || '').toLowerCase()
    const target = zName === 'side' ? deck.side : zName === 'main' ? deck.main : null
    if (!target) continue

    const cardRe = /<card\b([^>]*?)\/?>/gi
    let cm
    while ((cm = cardRe.exec(zm[2]))) {
      const a = readAttrs(cm[1])
      const name = String(a.name || '').trim()
      const count = Number(a.number || 1)
      const print = String(a.uuid || a.providerId || '').trim()
      if (!name || !Number.isInteger(count) || count < 1) continue
      totalCards += count
      if (totalCards > 4096) throw new Error('Deck exceeds 4096 cards.')
      mergeCardEntry(target, { name, count, print })
    }
  }

  return deck
}

export function serializeCod(deck) {
  const name = String(deck?.name || 'Untitled Deck').trim() || 'Untitled Deck'
  const comments = String(deck?.comments || '')
  const tags = Array.isArray(deck?.tags) ? deck.tags.filter(Boolean) : []
  const main = Array.isArray(deck?.main) ? deck.main.filter((c) => c?.name && c.count > 0) : []
  const side = Array.isArray(deck?.side) ? deck.side.filter((c) => c?.name && c.count > 0) : []

  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<cockatrice_deck version="1">']
  lines.push(`    <deckname>${escapeXml(name)}</deckname>`)
  if (deck?.bannerCard) {
    const pid = deck.bannerProviderId ? ` providerId="${escapeXml(deck.bannerProviderId)}"` : ''
    lines.push(`    <bannerCard${pid}>${escapeXml(deck.bannerCard)}</bannerCard>`)
  }
  lines.push(`    <comments>${escapeXml(comments)}</comments>`)
  if (tags.length) {
    lines.push('    <tags>')
    for (const tag of tags) lines.push(`        <tag>${escapeXml(tag)}</tag>`)
    lines.push('    </tags>')
  }
  lines.push('    <zone name="main">')
  for (const c of main) {
    const uuid = c.print ? ` uuid="${escapeXml(c.print)}"` : ''
    lines.push(
      `        <card number="${Math.max(1, Math.trunc(c.count))}" name="${escapeXml(c.name)}"${uuid}/>`,
    )
  }
  lines.push('    </zone>')
  lines.push('    <zone name="side">')
  for (const c of side) {
    const uuid = c.print ? ` uuid="${escapeXml(c.print)}"` : ''
    lines.push(
      `        <card number="${Math.max(1, Math.trunc(c.count))}" name="${escapeXml(c.name)}"${uuid}/>`,
    )
  }
  lines.push('    </zone>')
  lines.push('</cockatrice_deck>')
  return lines.join('\n') + '\n'
}

export function parseDeckText(text, fallbackName = 'Imported Deck') {
  const deck = createEmptyDeck(fallbackName)
  let inSide = false
  let sawMainCards = false

  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) {
      if (sawMainCards && !inSide) {
        // Blank line alone doesn't force sideboard unless followed by header, keep in main.
      }
      continue
    }
    if (/^(\/\/|#)/.test(line)) {
      const header = line.replace(/^(\/\/|#)\s*/, '').toLowerCase()
      if (/^(sideboard|commander|command zone|companion)\b/.test(header)) inSide = true
      else if (/^(main|mainboard|deck|library)\b/.test(header)) inSide = false
      continue
    }
    if (/^(sideboard|commander|command zone|companion)\s*:?$/i.test(line)) {
      inSide = true
      continue
    }
    if (/^(main|mainboard|deck|library)\s*:?$/i.test(line)) {
      inSide = false
      continue
    }

    let zone = inSide ? deck.side : deck.main
    let body = line
    if (/^SB:\s*/i.test(body)) {
      zone = deck.side
      body = body.replace(/^SB:\s*/i, '')
    }

    const m = /^(\d+)\s*[xX]?\s+(.+)$/.exec(body)
    let count = 1
    let name = body
    if (m) {
      count = Math.max(1, Math.min(999, Number(m[1]) || 1))
      name = m[2]
    }
    // Strip Arena/Moxfield trailing set/collector/foil annotations e.g. "(C21) 263 *F*" or "[M11]"
    name = name
      .replace(/\s+\*[A-Z]+\*\s*$/g, '')
      .replace(/\s+\([A-Z0-9]{2,6}\)(?:\s+[A-Z0-9-]+)?\s*$/i, '')
      .replace(/\s+\[[A-Z0-9]{2,6}\]\s*$/i, '')
      .replace(/\s+#.*$/, '')
      .trim()
    if (!name) continue
    if (zone === deck.main) sawMainCards = true
    mergeCardEntry(zone, { name, count, print: '' })
  }

  return deck
}

export function serializeDeckText(deck) {
  const lines = []
  for (const c of deck?.main || []) {
    if (c?.name && c.count > 0) lines.push(`${c.count} ${c.name}`)
  }
  const side = (deck?.side || []).filter((c) => c?.name && c.count > 0)
  if (side.length) {
    if (lines.length) lines.push('')
    lines.push('Sideboard')
    for (const c of side) lines.push(`${c.count} ${c.name}`)
  }
  return lines.join('\n') + (lines.length ? '\n' : '')
}

export function deckCounts(deck) {
  const main = (deck?.main || []).reduce((acc, c) => acc + (c.count || 0), 0)
  const side = (deck?.side || []).reduce((acc, c) => acc + (c.count || 0), 0)
  return { main, side, total: main + side }
}
