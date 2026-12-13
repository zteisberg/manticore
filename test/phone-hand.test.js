import test from 'node:test'
import assert from 'node:assert/strict'
import { phoneHand } from '../src/phone-hand.js'

test('seven cards fit a phone in either orientation with finger-sized exposed edges', () => {
  for (const [width, height] of [
    [390, 655],
    [844, 246],
  ]) {
    const hand = phoneHand(width, height, 7, 220, 44)
    assert.equal(hand.visible, 7)
    assert.ok(hand.step >= 44)
    const half = (hand.card + 6 * hand.step) / 2
    assert.ok(hand.center - half >= 0)
    assert.ok(hand.center + half <= width)
    if (width > height) assert.ok(hand.center + half < width - 220)
    else assert.ok(hand.bottom > 44)
  }
})
test('crowded hands reserve space for paging without shrinking hit targets', () => {
  for (const [width, height] of [
    [320, 420],
    [375, 580],
    [667, 190],
    [844, 246],
  ]) {
    const hand = phoneHand(width, height, 28, 220, 44)
    assert.ok(hand.visible < 28 && hand.visible > 1)
    assert.ok(hand.step >= 44)
    const half = (hand.card + (hand.visible - 1) * hand.step) / 2 + 36
    assert.ok(hand.center - half >= 0 && hand.center + half <= width)
  }
  assert.equal(phoneHand(1300, 800, 7, 220, 44), null)
  assert.equal(phoneHand(390, 600, 0, 220, 44), null)
})
