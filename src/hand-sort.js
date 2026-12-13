// Client-side hand sorting helpers (by card type or color) with auto-sort & manual-order persistence.

export const HAND_SORT_STORAGE_KEY = 'manticore:handSort'

export const HAND_SORT_MODES = Object.freeze(['type', 'color'])

export const DEFAULT_HAND_SORT = Object.freeze({
  auto: false,
  by: 'type',
})

export const TYPE_ORDER = Object.freeze([
  'Creature',
  'Planeswalker',
  'Instant',
  'Sorcery',
  'Artifact',
  'Enchantment',
  'Battle',
  'Land',
])

export const COLOR_ORDER = Object.freeze(['w', 'u', 'b', 'r', 'g', 'm', 'c'])

const WUBRG = ['w', 'u', 'b', 'r', 'g']
const TYPE_LOWER = new Map(TYPE_ORDER.map((t) => [t.toLowerCase(), t]))
const TYPE_PATTERNS = TYPE_ORDER.map((t) => [new RegExp(`\\b${t}\\b`, 'i'), t])
const BASIC_LAND_RE = /\b(plains|island|swamp|mountain|forest|wastes)\b/i
const DEMO_LAND_RE = /\b(sanctuary|waterfall)\b/i

export function sanitizeHandSortSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  return {
    auto: Boolean(src.auto),
    by: src.by === 'color' ? 'color' : 'type',
  }
}

export function loadHandSortSettings(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(HAND_SORT_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_HAND_SORT }
    return sanitizeHandSortSettings(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_HAND_SORT }
  }
}

export function saveHandSortSettings(settings, storage = globalThis.localStorage) {
  const clean = sanitizeHandSortSettings(settings)
  try {
    storage?.setItem?.(HAND_SORT_STORAGE_KEY, JSON.stringify(clean))
  } catch {}
  return clean
}

export function cardPrimaryType(card, meta) {
  const direct = String(meta?.maintype || '').trim()
  if (direct) {
    const matched = TYPE_LOWER.get(direct.toLowerCase())
    if (matched) return matched
  }
  const typeLine = String(meta?.type || card?.type || '')
    .split(' // ')[0]
    .trim()
  if (typeLine) {
    for (const [re, label] of TYPE_PATTERNS) {
      if (re.test(typeLine)) return label
    }
    if (BASIC_LAND_RE.test(typeLine)) return 'Land'
    if (card?.art != null && DEMO_LAND_RE.test(typeLine)) return 'Land'
  }
  if (card?.pt) return 'Creature'
  return 'Other'
}

function demoTintColor(tint) {
  const hex = String(tint || '').trim()
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return ''
  const n = parseInt(m[1], 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d < 0.08) return ''
  let h = 0
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h = (h * 60 + 360) % 360
  if (h >= 38 && h < 72) return 'w'
  if (h >= 72 && h < 155) return 'g'
  if (h >= 155 && h < 250) return 'u'
  if (h >= 250 && h < 325) return 'b'
  return 'r'
}

function normalizeWubrgLetters(raw) {
  const src = Array.isArray(raw) ? raw.join('') : String(raw || '')
  const set = new Set()
  for (const ch of src.toLowerCase()) {
    if (WUBRG.includes(ch)) set.add(ch)
  }
  return WUBRG.filter((c) => set.has(c)).join('')
}

export function cardColorInfo(card, meta) {
  let letters = ''
  if (meta && meta.colors != null) {
    letters = normalizeWubrgLetters(meta.colors)
  } else if (meta?.manacost) {
    const primary = cardPrimaryType(card, meta)
    if (primary !== 'Land') {
      const pips = String(meta.manacost).match(/\{[^}]+\}/g) || []
      letters = normalizeWubrgLetters(pips.join(''))
    }
  } else if (card?.art != null && card?.tint) {
    letters = demoTintColor(card.tint)
  }
  if (!letters) return { bucket: 'c', letters: '' }
  if (letters.length === 1) return { bucket: letters, letters }
  return { bucket: 'm', letters }
}

function compareWubrgStrings(a, b) {
  if (a.length !== b.length) return a.length - b.length
  for (let i = 0; i < a.length; i++) {
    const diff = WUBRG.indexOf(a[i]) - WUBRG.indexOf(b[i])
    if (diff !== 0) return diff
  }
  return 0
}

function cardCmc(meta) {
  const n = Number(meta?.cmc)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

export function compareHandCards(a, b, sortBy = 'type', getMeta = null) {
  const metaA = typeof getMeta === 'function' ? getMeta(a) : null
  const metaB = typeof getMeta === 'function' ? getMeta(b) : null
  const typeA = cardPrimaryType(a, metaA)
  const typeB = cardPrimaryType(b, metaB)
  const idxA = TYPE_ORDER.indexOf(typeA)
  const idxB = TYPE_ORDER.indexOf(typeB)
  const rankTypeA = idxA < 0 ? 99 : idxA
  const rankTypeB = idxB < 0 ? 99 : idxB
  const colA = cardColorInfo(a, metaA)
  const colB = cardColorInfo(b, metaB)
  const rankColA = COLOR_ORDER.indexOf(colA.bucket)
  const rankColB = COLOR_ORDER.indexOf(colB.bucket)
  const cmcA = cardCmc(metaA)
  const cmcB = cardCmc(metaB)
  const nameCmp = String(a?.name || '').localeCompare(String(b?.name || ''))

  if (sortBy === 'color') {
    if (rankColA !== rankColB) return rankColA - rankColB
    if (colA.bucket === 'm') {
      const multiCmp = compareWubrgStrings(colA.letters, colB.letters)
      if (multiCmp !== 0) return multiCmp
    }
    if (colA.bucket === 'c') {
      const landCmp = (typeA === 'Land' ? 1 : 0) - (typeB === 'Land' ? 1 : 0)
      if (landCmp !== 0) return landCmp
    }
    if (rankTypeA !== rankTypeB) return rankTypeA - rankTypeB
    if (cmcA !== cmcB) return cmcA - cmcB
    return nameCmp
  }

  if (rankTypeA !== rankTypeB) return rankTypeA - rankTypeB
  if (cmcA !== cmcB) return cmcA - cmcB
  if (rankColA !== rankColB) return rankColA - rankColB
  if (colA.bucket === 'm') {
    const multiCmp = compareWubrgStrings(colA.letters, colB.letters)
    if (multiCmp !== 0) return multiCmp
  }
  return nameCmp
}

export function sortHandCards(cards, sortBy = 'type', getMeta = null) {
  if (!Array.isArray(cards) || cards.length < 2) return Array.isArray(cards) ? cards.slice() : []
  return cards
    .map((card, index) => ({ card, index }))
    .sort((a, b) => compareHandCards(a.card, b.card, sortBy, getMeta) || a.index - b.index)
    .map((entry) => entry.card)
}

export function orderHandCards(
  cards,
  { auto = false, by = 'type', manualOrder = null, getMeta = null } = {},
) {
  if (!Array.isArray(cards)) return []
  if (cards.length < 2) return cards.slice()
  const slots = []
  const visible = []
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i]
    if (c && !c.hidden) {
      slots.push(i)
      visible.push(c)
    }
  }
  if (visible.length < 2) return cards.slice()

  let ordered = null
  if (auto) {
    ordered = sortHandCards(visible, by, getMeta)
  } else if (Array.isArray(manualOrder) && manualOrder.length) {
    const rank = new Map()
    manualOrder.forEach((uid, i) => {
      if (!rank.has(uid)) rank.set(uid, i)
    })
    if (visible.some((c) => rank.has(c.uid))) {
      ordered = visible
        .map((card, index) => ({ card, index, pos: rank.has(card.uid) ? rank.get(card.uid) : Infinity }))
        .sort((a, b) => a.pos - b.pos || a.index - b.index)
        .map((entry) => entry.card)
    }
  }
  if (!ordered) return cards.slice()

  const next = cards.slice()
  for (let i = 0; i < slots.length; i++) {
    next[slots[i]] = ordered[i]
  }
  return next
}

export function applyHandSort(game, { auto = false, by = 'type', manualOrder = null, getMeta = null } = {}) {
  if (!game || !Array.isArray(game.cards) || !game.cards.length) return game
  const slots = []
  const hand = []
  for (let i = 0; i < game.cards.length; i++) {
    const c = game.cards[i]
    if (c && c.side === 0 && c.zone === 'hand' && !c.hidden) {
      slots.push(i)
      hand.push(c)
    }
  }
  if (hand.length < 2) return game

  const ordered = orderHandCards(hand, { auto, by, manualOrder, getMeta })
  let changed = false
  for (let i = 0; i < hand.length; i++) {
    if (hand[i] !== ordered[i]) {
      changed = true
      break
    }
  }
  if (!changed) return game

  const nextCards = game.cards.slice()
  for (let i = 0; i < slots.length; i++) {
    nextCards[slots[i]] = ordered[i]
  }
  return { ...game, cards: nextCards }
}
