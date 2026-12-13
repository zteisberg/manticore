import { deckCounts, mergeCardEntry } from './cod.js'

export const sections = { main: 'Main deck', side: 'Commander', considering: 'Considering' }
export const allCards = (d) => [...d.main, ...d.side, ...d.considering]
export const key = (c) => c.name.toLowerCase()
export const count = (cards) => cards.reduce((n, c) => n + c.count, 0)
export const copies = (cards) =>
  cards.flatMap((c) => Array.from({ length: c.count }, () => ({ ...c, count: 1 })))
export function shuffle(cards, random = Math.random) {
  const result = cards.slice()
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
export function quickSearch(input, zone) {
  let query = input.trim(),
    quantity = 1
  for (let i = 0; i < 2; i++) {
    const m = /^(?:(\d+)x?\s+|(commander|cmd|considering|maybe|main|deck):\s*)/i.exec(query)
    if (!m) break
    query = query.slice(m[0].length)
    if (m[1]) quantity = Math.max(1, Math.min(999, Number(m[1])))
    else
      zone = /^(commander|cmd)$/i.test(m[2])
        ? 'side'
        : /^(maybe|considering)$/i.test(m[2])
          ? 'considering'
          : 'main'
  }
  return { query, quantity, zone }
}
export function eligible(meta) {
  return (
    !!meta &&
    (/legendary.*(creature|vehicle|spacecraft)/i.test(meta.type?.split(' // ')[0]) ||
      /can be your commander/i.test(meta.text))
  )
}
export function compatible(a, b) {
  if (!a || !b) return true
  const both = (re) => re.test(a.text) && re.test(b.text)
  if (both(/\bpartner\b(?! with|—| —)/i) || both(/\bfriends forever\b/i)) return true
  return [
    [a, b],
    [b, a],
  ].some(
    ([x, y]) =>
      (/choose a background/i.test(x.text) && /background/i.test(y.type)) ||
      (/doctor’s companion|doctor's companion/i.test(x.text) && /time lord doctor/i.test(y.type)) ||
      x.text?.toLowerCase().includes('partner with ' + y.name?.toLowerCase()) ||
      (/partner\s*—/i.test(x.text) &&
        x.text.match(/partner\s*—\s*[^(\n]+/i)?.[0].trim() ===
          y.text?.match(/partner\s*—\s*[^(\n]+/i)?.[0].trim()),
  )
}
export function identity(d, meta) {
  if (!d.side.length || d.side.some((c) => meta.get(key(c))?.identity == null)) return null
  return [...new Set(d.side.flatMap((c) => [...meta.get(key(c)).identity]))].join('')
}
export function checkDeck(d, meta) {
  const issues = [],
    total = deckCounts(d).total,
    n = count(d.side),
    colors = identity(d, meta)
  if (total !== 100) issues.push(total + ' / 100 cards including commanders')
  if (n < 1 || n > 2) issues.push('Choose one commander or a pair')
  const leaders = d.side.map((c) => ({ ...meta.get(key(c)), name: c.name }))
  if (leaders.length === 2 && !compatible(...leaders) && leaders.every((m) => m.type))
    issues.push('Check commander pairing abilities')
  const seen = new Map()
  let unknown = 0
  for (const c of [...d.side, ...d.main]) {
    const m = meta.get(key(c)),
      first = !seen.has(key(c))
    const qty = (seen.get(key(c)) || 0) + c.count
    seen.set(key(c), qty)
    if (!m?.legality || m.identity == null) unknown += c.count
    if (!m) continue
    if (d.side.includes(c) && !eligible(m) && !(n === 2 && /background/i.test(m.type)))
      issues.push(c.name + ' · check commander eligibility')
    if (first && m.legality && m.legality !== 'legal')
      issues.push(c.name + ' · ' + m.legality.replaceAll('_', ' '))
    if (first && colors != null && [...(m.identity || '')].some((char) => !colors.includes(char)))
      issues.push(c.name + ' · outside commander colors')
    const limit = /a deck can have up to (\w+)/i.exec(m.text)?.[1]?.toLowerCase()
    const words = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
    const max =
      /\bbasic\b.*land/i.test(m.type) || /a deck can have any number/i.test(m.text)
        ? Infinity
        : Math.max(1, Number(limit) || words.indexOf(limit))
    if (qty > max && qty - c.count <= max) issues.push(c.name + ' · exceeds ' + max + ' allowed')
  }
  if (unknown) issues.push(unknown + ' cards with incomplete legality or color data')
  return issues
}
export function summarize(cards, meta) {
  const stats = {
    cards: count(cards),
    lands: 0,
    spells: 0,
    value: 0,
    unknown: 0,
    types: {},
    roles: {},
    pips: {},
    sources: {},
    tokens: new Set(),
  }
  function add(map, k, n) {
    map[k] = (Object.hasOwn(map, k) ? map[k] : 0) + n
  }
  for (const c of cards) {
    const m = meta.get(key(c)),
      n = c.count
    for (const tag of c.tags || []) add(stats.roles, tag, n)
    if (!m) {
      stats.unknown += n
      continue
    }
    add(stats.types, m.maintype || 'Other', n)
    if (m.maintype === 'Land') stats.lands += n
    else {
      stats.value += Number(m.cmc || 0) * n
      stats.spells += n
    }
    for (const p of (m.manacost || '')
      .toUpperCase()
      .split('//')[0]
      .match(/[WUBRGC]/g) || [])
      add(stats.pips, p, n)
    for (const p of m.produces || '') add(stats.sources, p, n)
    for (const t of m.allParts || [])
      if (t.component === 'token' || /token|emblem/i.test(t.type)) stats.tokens.add(t.name)
  }
  return stats
}
// Exact probability of drawing at least one match without replacement.
export function odds(size, hits, draws) {
  let miss = 1
  for (let i = 0; i < Math.min(draws, size); i++) miss *= Math.max(0, size - hits - i) / (size - i)
  return 1 - miss
}
export function simulate(cards, meta, runs = 500, random = Math.random) {
  const pool = copies(cards).map((c) => meta.get(key(c))?.maintype === 'Land')
  const bins = Array(8).fill(0)
  for (let i = 0; i < runs; i++) bins[shuffle(pool, random).slice(0, 7).filter(Boolean).length]++
  return bins
}
export function differences(a, b) {
  const changes = []
  for (const [section, label] of Object.entries(sections)) {
    const entries = (d) =>
      new Map(d[section].map((c) => [[c.name, c.set, c.collectorNumber, c.print].join('|'), c]))
    const left = entries(a),
      right = entries(b)
    for (const id of new Set([...left.keys(), ...right.keys()])) {
      const x = left.get(id),
        y = right.get(id),
        c = y || x
      const delta = (y?.count || 0) - (x?.count || 0)
      const tags = x && y && String(x.tags) !== String(y.tags)
      if (delta || tags)
        changes.push(
          [
            label,
            delta > 0 ? '+' + delta : delta || '',
            c.name,
            c.set,
            c.collectorNumber,
            !c.set && c.print ? c.print.slice(0, 8) : '',
            tags ? 'tags → ' + (y.tags?.join(', ') || 'none') : '',
          ]
            .filter(Boolean)
            .join(' '),
        )
    }
  }
  return changes
}
export function addPackage(deck, cards, meta) {
  const colors = identity(deck, meta)
  for (const c of cards) {
    const info = meta.get(key(c))
    if (
      info?.legality === 'banned' ||
      (colors != null && [...(info?.identity || '')].some((p) => !colors.includes(p)))
    )
      continue
    const n = count([...deck.main, ...deck.side].filter((x) => key(x) === key(c)))
    if (n < c.count) mergeCardEntry(deck.main, { ...c, count: c.count - n })
  }
}
