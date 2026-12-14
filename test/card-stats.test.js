import test from 'node:test'
import assert from 'node:assert/strict'
import { effectiveCardPt, tableCardBadgePt, tableMetaTargets } from '../src/card-stats.js'

test('effectiveCardPt prefers explicit card.pt over printed metadata P/T', () => {
  const creature = { name: 'Llanowar Elves', zone: 'table', pt: '' }
  assert.equal(effectiveCardPt(creature, { pt: '1/1' }), '1/1')

  const buffed = { name: 'Llanowar Elves', zone: 'table', pt: '4/4' }
  assert.equal(effectiveCardPt(buffed, { pt: '1/1' }), '4/4')

  const relative = { name: 'Llanowar Elves', zone: 'table', pt: '+2/+2' }
  assert.equal(effectiveCardPt(relative, { pt: '1/1' }), '+2/+2')

  const token = { name: 'Soldier Token', zone: 'table', type: 'Token', pt: '3/3' }
  assert.equal(effectiveCardPt(token, { pt: '1/1' }), '3/3')

  const vehicle = { name: "Smuggler's Copter", zone: 'table', pt: '' }
  assert.equal(effectiveCardPt(vehicle, { pt: '3/3' }), '3/3')

  const star = { name: 'Tarmogoyf', zone: 'table', pt: '' }
  assert.equal(effectiveCardPt(star, { pt: '*/1+*' }), '*/1+*')

  const zeroZero = { name: 'Walking Ballista', zone: 'table', pt: '' }
  assert.equal(effectiveCardPt(zeroZero, { pt: '0/0' }), '0/0')

  const nonCreature = { name: 'Sol Ring', zone: 'table', pt: '' }
  assert.equal(effectiveCardPt(nonCreature, { pt: '' }), '')
  assert.equal(effectiveCardPt(nonCreature, null), '')
})

test('effectiveCardPt never exposes P/T for hidden or face-down cards', () => {
  assert.equal(effectiveCardPt({ name: 'Grizzly Bears', hidden: true, pt: '2/2' }, { pt: '2/2' }), '')
  assert.equal(effectiveCardPt({ faceDown: true }, { pt: '2/2' }), '')
  assert.equal(effectiveCardPt(null, { pt: '2/2' }), '')
})

test('tableCardBadgePt shows P/T for battlefield and command zone/stack cards with P/T, excluding demos and piles', () => {
  // Battlefield creature gets printed P/T badge
  assert.equal(tableCardBadgePt({ name: 'Atraxa, Praetors’ Voice', zone: 'table' }, { pt: '4/4' }), '4/4')
  // Command zone / stack commander gets printed P/T badge
  assert.equal(tableCardBadgePt({ name: 'Atraxa, Praetors’ Voice', zone: 'stack' }, { pt: '4/4' }), '4/4')
  // Explicit AttrPT override on battlefield wins
  assert.equal(
    tableCardBadgePt({ name: 'Atraxa, Praetors’ Voice', zone: 'table', pt: '6/6' }, { pt: '4/4' }),
    '6/6',
  )
  // Non-creatures without P/T get no badge
  assert.equal(tableCardBadgePt({ name: 'Rhystic Study', zone: 'table' }, { pt: '' }), '')
  // Demo cards (art != null) omit the floating badge because paint.js renders P/T on the canvas
  assert.equal(tableCardBadgePt({ name: 'Dawnkeeper', zone: 'table', art: 0, pt: '3/4' }, { pt: '3/4' }), '')
  // Hand, graveyard, exile, and deck omit the floating P/T badge
  for (const zone of ['hand', 'grave', 'rfg', 'deck']) {
    assert.equal(tableCardBadgePt({ name: 'Grizzly Bears', zone }, { pt: '2/2' }), '')
  }
  // Hidden cards never show P/T
  assert.equal(tableCardBadgePt({ name: 'Grizzly Bears', zone: 'table', hidden: true }, { pt: '2/2' }), '')
})

test('tableMetaTargets selects only visible non-demo battlefield/stack cards lacking explicit P/T', () => {
  const cards = [
    { uid: '1', name: 'Llanowar Elves', zone: 'table', pt: '' },
    { uid: '2', name: 'Tymna the Weaver', zone: 'stack' },
    { uid: '3', name: 'Soldier Token', zone: 'table', pt: '1/1' },
    { uid: '4', name: 'Hidden Morph', zone: 'table', hidden: true },
    { uid: '5', name: 'Demo Stag', zone: 'table', art: 0 },
    { uid: '6', name: 'Hand Bear', zone: 'hand' },
    { uid: '7', name: 'Dead Bear', zone: 'grave' },
    { uid: '8', name: 'Exiled Bear', zone: 'rfg' },
    { uid: '9', name: '   ', zone: 'table' },
  ]
  const targets = tableMetaTargets(cards)
  assert.deepEqual(
    targets.map((c) => c.uid),
    ['1', '2'],
  )
})
