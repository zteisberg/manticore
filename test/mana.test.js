import { test } from 'node:test'
import assert from 'node:assert/strict'
import { costSymbols, describePlayerCounter, playerCounterRows } from '../src/mana.js'

test('mana badges handle compact and braced costs without splitting multi-digit and hybrid symbols', () => {
  assert.deepEqual(costSymbols(''), [])
  assert.deepEqual(costSymbols('12WW'), ['12', 'W', 'W'])
  assert.deepEqual(costSymbols('{12}{W}{W}'), costSymbols('12WW'))
  assert.deepEqual(costSymbols('{X}{2/U}{G/P}{C}'), ['X', '2/U', 'G/P', 'C'])
  assert.deepEqual(costSymbols('2{B/R}G'), ['2', 'B/R', 'G'])
})

test('unrecognized cost notation stays readable', () => {
  for (const value of ['2(U/R)', '{1}{W} // {4}{G}', '{U', '1a']) {
    assert.deepEqual(costSymbols(value), [value])
  }
})

test('playerCounterRows shows all mana counters for every seat while keeping only seat 0 editable when playable', () => {
  const manaPool = [
    { id: 1, name: 'w', count: 0 },
    { id: 2, name: 'u', count: 2 },
    { id: 3, name: 'b', count: 0 },
    { id: 4, name: 'r', count: 0 },
    { id: 5, name: 'g', count: 0 },
    { id: 6, name: 'x', count: 0 },
    { id: 7, name: 'storm', count: 0 },
  ]

  const selfRows = playerCounterRows(
    { counters: manaPool },
    { playable: true, seatIndex: 0, commander: true },
  )
  assert.equal(selfRows.length, 7)
  assert.equal(selfRows[0].badge, 'W')
  assert.equal(selfRows[0].editable, true)
  assert.equal(selfRows[0].nonzero, false)
  assert.match(selfRows[0].title, /Left \+1/)
  assert.equal(selfRows[1].nonzero, true)
  assert.equal(selfRows[6].badge, 'Commander Tax')

  // Opponents still show zero-valued mana counters, read-only.
  const rivalRows = playerCounterRows(
    { counters: manaPool.map((c) => ({ ...c, count: 0 })) },
    { playable: true, seatIndex: 1, commander: true },
  )
  assert.equal(rivalRows.length, 7)
  assert.ok(rivalRows.every((r) => !r.editable && !r.nonzero))
  assert.equal(rivalRows[1].title, 'Blue mana: 0')

  // Spectators and Companion mode see seat 0 counters read-only too.
  const spectatorRows = playerCounterRows(
    { counters: manaPool },
    { playable: false, seatIndex: 0, commander: false },
  )
  assert.equal(spectatorRows.length, 7)
  assert.ok(spectatorRows.every((r) => !r.editable))
  assert.equal(spectatorRows[6].badge, 'S')
  assert.equal(spectatorRows[6].label, 'Storm count')

  // Custom counters keep a sensible badge and label fallback.
  assert.deepEqual(describePlayerCounter({ id: 9, name: 'poison' }), {
    badge: 'PO',
    label: 'poison',
    cls: '',
  })
  assert.deepEqual(playerCounterRows({}), [])
})
