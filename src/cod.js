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
    side: [], // Cockatrice stores commanders in the side zone.
    considering: [],
  }
}

export function mergeCardEntry(list, entry) {
  const name = String(entry?.name || '').trim()
  const count = Math.trunc(Number(entry?.count ?? 1))
  const print = String(entry?.print || '').trim()
  const set = String(entry?.set || '')
    .trim()
    .toUpperCase()
  const collectorNumber = String(entry?.collectorNumber || '').trim()
  if (!name || !Number.isFinite(count) || count <= 0) return
  const key = name.toLowerCase()
  const existing = list.find(
    (c) =>
      c.name.toLowerCase() === key &&
      (c.print || '') === print &&
      (c.set || '') === set &&
      (c.collectorNumber || '') === collectorNumber,
  )
  const tags = [...new Set([...(existing?.tags || []), ...(entry.tags || [])])]
  if (existing) {
    if (tags.length) existing.tags = tags
    existing.count = Math.min(999, existing.count + count)
  } else {
    list.push({
      name,
      count: Math.min(999, count),
      print,
      set,
      collectorNumber,
      ...(tags.length ? { tags } : {}),
    })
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
      const set = String(a.setShortName || a.set || '')
        .trim()
        .toUpperCase()
      const collectorNumber = String(a.collectorNumber || '').trim()
      if (!name || !Number.isInteger(count) || count < 1) continue
      totalCards += count
      if (totalCards > 4096) throw new Error('Deck exceeds 4096 cards.')
      mergeCardEntry(target, { name, count, print, set, collectorNumber })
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
  const formatCardLine = (c) => {
    const attrs = [`number="${Math.max(1, Math.trunc(c.count))}"`, `name="${escapeXml(c.name)}"`]
    if (c.set) attrs.push(`setShortName="${escapeXml(c.set)}"`)
    if (c.collectorNumber) attrs.push(`collectorNumber="${escapeXml(c.collectorNumber)}"`)
    if (c.print) attrs.push(`uuid="${escapeXml(c.print)}"`)
    return `        <card ${attrs.join(' ')}/>`
  }
  lines.push('    <zone name="main">')
  for (const c of main) lines.push(formatCardLine(c))
  lines.push('    </zone>')
  lines.push('    <zone name="side">')
  for (const c of side) lines.push(formatCardLine(c))
  lines.push('    </zone>')
  lines.push('</cockatrice_deck>')
  return lines.join('\n') + '\n'
}

export function parseDeckText(text, fallbackName = 'Imported Deck', lines = new Map()) {
  const deck = createEmptyDeck(fallbackName)
  let section = 'main'
  let total = 0
  let about = false
  for (const [i, rawLine] of String(text || '')
    .split(/\r?\n/)
    .entries()) {
    const line = rawLine.trim()
    if (!line) continue
    if (/^about$/i.test(line)) {
      about = true
      continue
    }
    if (about && /^name\s+/i.test(line)) {
      deck.name = line.slice(5).trim()
      continue
    }
    const header = line.replace(/^(\/\/|#)\s*/, '').replace(/\s*(?:\(\d+\))?\s*:?\s*$/, '')
    if (/^(sideboard|commanders?|command zone)$/i.test(header)) {
      section = 'side'
      continue
    }
    if (/^(considering|maybeboard|companion)$/i.test(header)) {
      section = 'considering'
      continue
    }
    if (/^(main|main ?deck|mainboard|deck|library)$/i.test(header)) {
      section = 'main'
      about = false
      continue
    }
    if (/^(\/\/|#)/.test(line)) continue
    let zone = deck[section]
    let body = line
    if (/^(SB|CMDR|commander):\s*/i.test(body) || /\s+\*CMDR\*/i.test(body)) {
      zone = deck.side
      body = body.replace(/^(SB|CMDR|commander):\s*/i, '').replace(/\s+\*CMDR\*/i, '')
    }
    const m = /^(\d+)\s*[xX]?\s+(.+)$/.exec(body)
    const count = m ? Number(m[1]) : 1
    let name = m ? m[2] : body
    total += count
    if (!count || count > 999 || total > 4096 || /^\d+x?$/i.test(name))
      throw new Error('Check quantity or card name on line ' + (i + 1))
    const tags = Array.from(name.matchAll(/\s+#!?([^#\s]+)/g), (m) => m[1])
    // Capture Arena/Moxfield trailing set/collector annotations e.g. "(C21) 263 *F*" or "[M11]"
    let set = ''
    let collectorNumber = ''
    name = name
      .replace(/\s+#.*$/, '')
      .replace(/\s+\*[A-Z]+\*\s*$/g, '')
      .trim()
    const parenMatch = /\s+\(([A-Z0-9]{2,6})\)(?:\s+([A-Z0-9★-]+))?\s*$/i.exec(name)
    if (parenMatch) {
      set = parenMatch[1].toUpperCase()
      collectorNumber = (parenMatch[2] || '').trim()
      name = name.slice(0, parenMatch.index).trim()
    } else {
      const bracketMatch = /\s+\[([A-Z0-9]{2,6})\]\s*$/i.exec(name)
      if (bracketMatch) {
        set = bracketMatch[1].toUpperCase()
        name = name.slice(0, bracketMatch.index).trim()
      } else {
        const leadBracket = /^\[([A-Z0-9]{2,6})\]\s+(.+)$/i.exec(name)
        if (leadBracket) {
          set = leadBracket[1].toUpperCase()
          name = leadBracket[2].trim()
        }
      }
    }
    if (!name) throw new Error('Missing card name on line ' + (i + 1))
    lines.set(name.toLowerCase(), i + 1)
    mergeCardEntry(zone, { name, count, print: '', set, collectorNumber, tags })
  }

  return deck
}

export function serializeDeckText(deck) {
  const formatLine = (c) => {
    let suffix = ''
    if (c.set) suffix = ` (${c.set})` + (c.collectorNumber ? ` ${c.collectorNumber}` : '')
    for (const tag of c.tags || []) suffix += ' #' + tag
    return `${c.count} ${c.name}${suffix}`
  }
  const lines = []
  for (const c of deck?.main || []) {
    if (c?.name && c.count > 0) lines.push(formatLine(c))
  }
  const side = (deck?.side || []).filter((c) => c?.name && c.count > 0)
  if (side.length) {
    if (lines.length) lines.push('')
    lines.push('Commander')
    for (const c of side) lines.push(formatLine(c))
  }
  if (deck?.considering?.length) lines.push('', 'Considering', ...deck.considering.map(formatLine))
  return lines.join('\n') + (lines.length ? '\n' : '')
}

export function deckCounts(deck) {
  const main = (deck?.main || []).reduce((acc, c) => acc + (c.count || 0), 0)
  const side = (deck?.side || []).reduce((acc, c) => acc + (c.count || 0), 0)
  return { main, side, total: main + side }
}
