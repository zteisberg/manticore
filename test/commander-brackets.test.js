import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BRACKETS,
  GAME_CHANGERS,
  GAME_CHANGER_CATEGORIES,
  PERMANENT_FAST_MANA,
  RULESET_DATE,
  evaluateBracket,
  findGameChangers,
  lookupGameChanger,
} from '../src/commander-brackets.js'

test('December 14, 2026 Game Changers list has exact counts, categories, colors, and updates', () => {
  assert.equal(RULESET_DATE, '2026-12-14')
  assert.equal(BRACKETS.length, 5)
  assert.equal(GAME_CHANGERS.length, 59)
  assert.equal(PERMANENT_FAST_MANA.length, 12)

  // Ensure no duplicate names
  const uniqueNames = new Set(GAME_CHANGERS.map((c) => c.name.toLowerCase()))
  assert.equal(uniqueNames.size, 59)

  // Category totals: 17 + 15 + 11 + 12 + 4 = 59
  const byCat = Object.fromEntries(GAME_CHANGER_CATEGORIES.map((c) => [c, 0]))
  const byColor = {}
  for (const gc of GAME_CHANGERS) {
    assert.ok(Object.hasOwn(byCat, gc.category), `unexpected category ${gc.category}`)
    byCat[gc.category]++
    byColor[gc.color] = (byColor[gc.color] || 0) + 1
  }
  assert.deepEqual(byCat, {
    Disruption: 17,
    Tutors: 15,
    'Resource Advantage': 11,
    'Permanent Fast Mana': 12,
    'Combo Pieces': 4,
  })
  assert.deepEqual(byColor, {
    White: 7,
    Blue: 11,
    Black: 14,
    Red: 3,
    Green: 7,
    Multicolor: 3,
    Colorless: 14,
  })

  // Dec 14, 2026 additions
  for (const added of [
    'Griselbrand',
    'Sylvan Primordial',
    'Entomb',
    'Demonic Consultation',
    'Tainted Pact',
    'Displacer Kitten',
    'Mana Drain',
    'Mox Opal',
    'Mox Amber',
    'Gemstone Caverns',
  ]) {
    assert.ok(lookupGameChanger(added), `${added} should be a Game Changer`)
  }

  // Dec 14, 2026 removals + Sol Ring exemption
  for (const excluded of [
    'Biorhythm',
    'Coalition Victory',
    'Consecrated Sphinx',
    'Panoptic Mirror',
    'Sol Ring',
  ]) {
    assert.equal(lookupGameChanger(excluded), null, `${excluded} should not be a Game Changer`)
  }
})

test('lookupGameChanger normalizes casing, curly apostrophes, and split/DFC faces', () => {
  assert.equal(lookupGameChanger('rhystic study')?.name, 'Rhystic Study')
  assert.equal(lookupGameChanger('Bolas’s Citadel')?.category, 'Resource Advantage')
  assert.equal(lookupGameChanger('Emeritus of Woe // Demonic Tutor')?.name, 'Demonic Tutor')
  assert.equal(lookupGameChanger('Farewell // Extra Face')?.name, 'Farewell')
  assert.equal(lookupGameChanger(''), null)
})

test('evaluateBracket applies December 14, 2026 rules across Brackets 1–5', () => {
  const clean = ['Sol Ring', 'Arcane Signet', 'Consecrated Sphinx', 'Panoptic Mirror']
  assert.equal(evaluateBracket(clean).tier, 2)
  assert.equal(evaluateBracket(clean).bracket.name, 'Battlecruiser')
  assert.equal(evaluateBracket(clean, { exhibition: true }).tier, 1)
  assert.equal(evaluateBracket(clean, { exhibition: true }).bracket.name, 'Exhibition')

  // Up to 3 non-fast-mana Game Changers -> Bracket 3: Clash
  const clash = evaluateBracket([{ name: 'Farewell' }, { name: 'Mana Drain' }, { name: 'Rhystic Study' }])
  assert.equal(clash.tier, 3)
  assert.equal(clash.bracket.name, 'Clash')
  assert.equal(clash.gameChangerCount, 3)
  assert.equal(clash.permanentFastManaCount, 0)

  // Any Permanent Fast Mana GC bumps past Bracket 3 into Bracket 4: High-Power
  const oneFastMana = evaluateBracket(['Mox Opal'])
  assert.equal(oneFastMana.tier, 4)
  assert.equal(oneFastMana.bracket.name, 'High-Power')
  assert.equal(oneFastMana.permanentFastManaCount, 1)

  // Two-card combos or multiple extra turns bump 0-GC decks to Bracket 4
  assert.equal(evaluateBracket(clean, { twoCardCombos: true }).tier, 4)
  assert.equal(evaluateBracket(clean, { multipleExtraTurns: true }).tier, 4)

  // 6 GCs with 3 Permanent Fast Mana fits Bracket 4
  const highPowerCap = evaluateBracket([
    'Ancient Tomb',
    'Chrome Mox',
    'Mox Diamond',
    'Demonic Tutor',
    'Rhystic Study',
    'Cyclonic Rift',
  ])
  assert.equal(highPowerCap.tier, 4)
  assert.equal(highPowerCap.gameChangerCount, 6)
  assert.equal(highPowerCap.permanentFastManaCount, 3)

  // 4 Permanent Fast Mana -> Bracket 5: Unlimited
  const fourFastMana = evaluateBracket(['Ancient Tomb', 'Chrome Mox', 'Mox Diamond', 'Mox Amber'])
  assert.equal(fourFastMana.tier, 5)
  assert.equal(fourFastMana.bracket.name, 'Unlimited')

  // 7 total GCs (even with 0 fast mana) -> Bracket 5: Unlimited
  const sevenGcs = evaluateBracket([
    'Farewell',
    'Cyclonic Rift',
    'Demonic Tutor',
    'Vampiric Tutor',
    'Rhystic Study',
    'Smothering Tithe',
    'The One Ring',
  ])
  assert.equal(sevenGcs.tier, 5)

  // Mass Land Denial -> Bracket 5: Unlimited even with 0 GCs
  assert.equal(evaluateBracket(clean, { massLandDenial: true }).tier, 5)

  // Deduplicates repeated entries
  assert.equal(findGameChangers(['Demonic Tutor', 'demonic tutor']).all.length, 1)
})
