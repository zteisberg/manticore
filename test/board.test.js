import test from 'node:test'
import assert from 'node:assert/strict'
import { pod } from '../src/pods.js'
import { layout } from '../src/layout.js'
test('each demo beat has distinct seats, unique ids and valid targets across 2–8 players', () => {
  for (let seats = 2; seats <= 8; seats++)
    for (let step = 0; step < 12; step++) {
      const game = pod(step, seats)
      const { positions, seats: places } = layout(game)
      const ids = new Set(positions.map((p) => p.card.uid))
      assert.equal(places.length, seats)
      assert.equal(new Set(places.map((s) => [s.x, s.z].join())).size, seats)
      assert.equal(ids.size, positions.length)
      for (const p of positions) {
        assert.ok([p.x, p.y, p.z, p.scale].every(Number.isFinite))
        assert.ok(p.scale > 0)
      }
      for (const arrow of game.arrows) {
        assert.ok(ids.has(arrow.from))
        assert.ok(ids.has(arrow.to) || arrow.to === 'player1')
      }
    }
})
test('three subpositions retain their grouped x spacing and independent heights', () => {
  const game = {
    players: [{ deck: 60 }, { deck: 50 }, { deck: 60 }, { deck: 50 }],
    cards: [0, 1, 2, 3].map((gx) => ({ uid: gx, side: 2, zone: 'table', gx, gy: 1 })),
  }
  const { positions } = layout(game)
  const [a, b, c, d] = positions.filter((p) => p.card.zone === 'table')
  assert.ok(a.x < b.x && b.x < c.x && c.x < d.x)
  assert.ok(c.x - a.x < d.x - c.x)
  assert.ok(a.y < b.y && b.y < c.y)
})
