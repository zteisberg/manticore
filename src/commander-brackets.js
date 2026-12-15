// Commander Brackets Beta Update — December 14, 2026
// Source: https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026

export const RULESET_DATE = '2026-12-14'
export const RULESET_SOURCE =
  'https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026'
export const NEXT_CHECKIN_DATES = Object.freeze(['2027-03-08', '2027-06-21', '2027-10-04', '2027-12-13'])

export const GAME_CHANGER_CATEGORIES = Object.freeze([
  'Disruption',
  'Tutors',
  'Resource Advantage',
  'Permanent Fast Mana',
  'Combo Pieces',
])

export const BRACKETS = Object.freeze([
  Object.freeze({
    tier: 1,
    name: 'Exhibition',
    expectedTurns: 9,
    maxGameChangers: 0,
    maxPermanentFastMana: 0,
    allowMultipleExtraTurns: false,
    allowTwoCardCombos: false,
    allowMassLandDenial: false,
  }),
  Object.freeze({
    tier: 2,
    name: 'Battlecruiser',
    expectedTurns: 8,
    maxGameChangers: 0,
    maxPermanentFastMana: 0,
    allowMultipleExtraTurns: false,
    allowTwoCardCombos: false,
    allowMassLandDenial: false,
  }),
  Object.freeze({
    tier: 3,
    name: 'Clash',
    expectedTurns: 7,
    maxGameChangers: 3,
    maxPermanentFastMana: 0,
    allowMultipleExtraTurns: false,
    allowTwoCardCombos: false,
    allowMassLandDenial: false,
  }),
  Object.freeze({
    tier: 4,
    name: 'High-Power',
    expectedTurns: 5,
    maxGameChangers: 6,
    maxPermanentFastMana: 3,
    allowMultipleExtraTurns: true,
    allowTwoCardCombos: true,
    allowMassLandDenial: false,
  }),
  Object.freeze({
    tier: 5,
    name: 'Unlimited',
    expectedTurns: null,
    maxGameChangers: Infinity,
    maxPermanentFastMana: Infinity,
    allowMultipleExtraTurns: true,
    allowTwoCardCombos: true,
    allowMassLandDenial: true,
  }),
])

const GC_ENTRIES = [
  // Disruption (17)
  ['Aura Shards', 'Disruption', 'Multicolor'],
  ['Braids, Cabal Minion', 'Disruption', 'Black'],
  ['Cyclonic Rift', 'Disruption', 'Blue'],
  ['Drannith Magistrate', 'Disruption', 'White'],
  ['Farewell', 'Disruption', 'White'],
  ['Fierce Guardianship', 'Disruption', 'Blue'],
  ['Force of Will', 'Disruption', 'Blue'],
  ['Glacial Chasm', 'Disruption', 'Colorless'],
  ['Grand Arbiter Augustin IV', 'Disruption', 'Multicolor'],
  ['Humility', 'Disruption', 'White'],
  ['Narset, Parter of Veils', 'Disruption', 'Blue'],
  ['Notion Thief', 'Disruption', 'Multicolor'],
  ['Opposition Agent', 'Disruption', 'Black'],
  ['Orcish Bowmasters', 'Disruption', 'Black'],
  ["Teferi's Protection", 'Disruption', 'White'],
  ['Tergrid, God of Fright', 'Disruption', 'Black'],
  ['The Tabernacle at Pendrell Vale', 'Disruption', 'Colorless'],

  // Tutors (15)
  ['Crop Rotation', 'Tutors', 'Green'],
  ['Demonic Consultation', 'Tutors', 'Black'],
  ['Demonic Tutor', 'Tutors', 'Black'],
  ['Enlightened Tutor', 'Tutors', 'White'],
  ['Entomb', 'Tutors', 'Black'],
  ['Gamble', 'Tutors', 'Red'],
  ['Gifts Ungiven', 'Tutors', 'Blue'],
  ['Imperial Seal', 'Tutors', 'Black'],
  ['Intuition', 'Tutors', 'Blue'],
  ['Mystical Tutor', 'Tutors', 'Blue'],
  ['Natural Order', 'Tutors', 'Green'],
  ['Survival of the Fittest', 'Tutors', 'Green'],
  ['Tainted Pact', 'Tutors', 'Black'],
  ['Vampiric Tutor', 'Tutors', 'Black'],
  ['Worldly Tutor', 'Tutors', 'Green'],

  // Resource Advantage (11)
  ["Bolas's Citadel", 'Resource Advantage', 'Black'],
  ['Field of the Dead', 'Resource Advantage', 'Colorless'],
  ['Griselbrand', 'Resource Advantage', 'Black'],
  ["Jeska's Will", 'Resource Advantage', 'Red'],
  ['Mana Drain', 'Resource Advantage', 'Blue'],
  ['Necropotence', 'Resource Advantage', 'Black'],
  ['Rhystic Study', 'Resource Advantage', 'Blue'],
  ['Seedborn Muse', 'Resource Advantage', 'Green'],
  ['Smothering Tithe', 'Resource Advantage', 'White'],
  ['Sylvan Primordial', 'Resource Advantage', 'Green'],
  ['The One Ring', 'Resource Advantage', 'Colorless'],

  // Permanent Fast Mana (12)
  ['Ancient Tomb', 'Permanent Fast Mana', 'Colorless'],
  ['Chrome Mox', 'Permanent Fast Mana', 'Colorless'],
  ["Gaea's Cradle", 'Permanent Fast Mana', 'Green'],
  ['Gemstone Caverns', 'Permanent Fast Mana', 'Colorless'],
  ['Grim Monolith', 'Permanent Fast Mana', 'Colorless'],
  ["Lion's Eye Diamond", 'Permanent Fast Mana', 'Colorless'],
  ['Mana Vault', 'Permanent Fast Mana', 'Colorless'],
  ["Mishra's Workshop", 'Permanent Fast Mana', 'Colorless'],
  ['Mox Amber', 'Permanent Fast Mana', 'Colorless'],
  ['Mox Diamond', 'Permanent Fast Mana', 'Colorless'],
  ['Mox Opal', 'Permanent Fast Mana', 'Colorless'],
  ["Serra's Sanctum", 'Permanent Fast Mana', 'White'],

  // Combo Pieces (4)
  ['Ad Nauseam', 'Combo Pieces', 'Black'],
  ['Displacer Kitten', 'Combo Pieces', 'Blue'],
  ["Thassa's Oracle", 'Combo Pieces', 'Blue'],
  ['Underworld Breach', 'Combo Pieces', 'Red'],
]

export const GAME_CHANGERS = Object.freeze(
  GC_ENTRIES.map(([name, category, color]) => Object.freeze({ name, category, color })),
)

export const PERMANENT_FAST_MANA = Object.freeze(
  GAME_CHANGERS.filter((entry) => entry.category === 'Permanent Fast Mana').map((entry) => entry.name),
)

function normalizeName(name) {
  return String(name ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

const GC_BY_KEY = new Map(GAME_CHANGERS.map((entry) => [normalizeName(entry.name), entry]))

/**
 * Look up a card name against the December 14, 2026 Game Changers list.
 * Matches full names as well as any individual face separated by `//`.
 */
export function lookupGameChanger(name) {
  const full = normalizeName(name)
  if (!full) return null
  const direct = GC_BY_KEY.get(full)
  if (direct) return direct
  if (full.includes('//')) {
    for (const part of full.split('//')) {
      const hit = GC_BY_KEY.get(part.trim())
      if (hit) return hit
    }
  }
  return null
}

/**
 * Extract all unique Game Changers present in a list of card names or `{ name }` entries.
 */
export function findGameChangers(cards) {
  const seen = new Set()
  const all = []
  const byCategory = Object.fromEntries(GAME_CHANGER_CATEGORIES.map((cat) => [cat, []]))

  for (const item of cards || []) {
    const rawName = typeof item === 'string' ? item : item?.name
    const hit = lookupGameChanger(rawName)
    if (!hit || seen.has(hit.name)) continue
    seen.add(hit.name)
    all.push(hit)
    byCategory[hit.category].push(hit)
  }

  return {
    all,
    permanentFastMana: byCategory['Permanent Fast Mana'],
    byCategory,
  }
}

/**
 * Evaluate the minimum legal Commander Bracket (1–5) for a deck based on the
 * December 14, 2026 ruleset. Intent flags (`twoCardCombos`, `multipleExtraTurns`,
 * `massLandDenial`, `exhibition`) supply the non-card-list dimensions of the rules.
 */
export function evaluateBracket(cards, options = {}) {
  const {
    twoCardCombos = false,
    multipleExtraTurns = false,
    massLandDenial = false,
    exhibition = false,
  } = options

  const gameChangers = findGameChangers(cards)
  const gcCount = gameChangers.all.length
  const fastManaCount = gameChangers.permanentFastMana.length
  const reasons = []

  let tier = exhibition ? 1 : 2

  if (gcCount > 0) {
    tier = Math.max(tier, 3)
    reasons.push(`${gcCount} Game Changer${gcCount === 1 ? '' : 's'}`)
  }
  if (gcCount > 3) {
    tier = Math.max(tier, 4)
    reasons.push('exceeds Bracket 3 limit of 3 Game Changers')
  }
  if (fastManaCount > 0) {
    tier = Math.max(tier, 4)
    reasons.push(
      `${fastManaCount} Permanent Fast Mana Game Changer${fastManaCount === 1 ? '' : 's'} (disallowed in Bracket 3)`,
    )
  }
  if (twoCardCombos) {
    tier = Math.max(tier, 4)
    reasons.push('includes intentional two-card combo (disallowed in Brackets 1–3)')
  }
  if (multipleExtraTurns) {
    tier = Math.max(tier, 4)
    reasons.push('intends to take multiple extra turns (disallowed in Brackets 1–3)')
  }
  if (gcCount > 6) {
    tier = 5
    reasons.push('exceeds Bracket 4 limit of 6 Game Changers')
  }
  if (fastManaCount > 3) {
    tier = 5
    reasons.push('exceeds Bracket 4 limit of 3 Permanent Fast Mana Game Changers')
  }
  if (massLandDenial) {
    tier = 5
    reasons.push('includes Mass Land Denial (disallowed in Brackets 1–4)')
  }

  return {
    tier,
    bracket: BRACKETS[tier - 1],
    gameChangerCount: gcCount,
    permanentFastManaCount: fastManaCount,
    gameChangers,
    reasons,
  }
}
