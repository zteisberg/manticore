import test from 'node:test'
import assert from 'node:assert/strict'
import { needsHandScreen } from '../src/layout.js'
test('small tables use the hand screen even with a preview drawer or an empty hand', () => {
  for (const [width, height] of [
    [390, 655],
    [844, 246],
    [647, 310],
    [720, 800],
  ]) {
    assert.ok(needsHandScreen(width, height, 7))
    assert.ok(needsHandScreen(width, height, 0))
  }
})
test('desktop switches to the full hand screen above 15 cards', () => {
  assert.equal(needsHandScreen(1300, 800, 15), false)
  assert.equal(needsHandScreen(1300, 800, 16), true)
})
