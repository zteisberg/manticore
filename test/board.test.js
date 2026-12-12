import test from 'node:test'
import assert from 'node:assert/strict'
import { pod } from '../src/pods.js'
import { layout, worldToGrid, isHandDrop, dropZoneAt, seatPileSpots } from '../src/layout.js'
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
test('worldToGrid maps battlefield drop positions back to matching grid columns and rows', () => {
  const game = {
    players: [{ deck: 60 }, { deck: 60 }],
    cards: [
      { uid: 'a', side: 0, zone: 'table', gx: 0, gy: 0 },
      { uid: 'b', side: 0, zone: 'table', gx: 6, gy: 1 },
      { uid: 'c', side: 0, zone: 'table', gx: 12, gy: 2 },
    ],
  }
  const { positions } = layout(game)
  for (const spot of positions.filter((p) => p.card.zone === 'table')) {
    const mapped = worldToGrid(game, 0, { x: spot.x, z: spot.z })
    assert.deepEqual(mapped, { gx: spot.card.gx, gy: spot.card.gy })
    assert.equal(isHandDrop(game, { x: spot.x, z: spot.z }), false)
  }
})
test('hand drop zone cleanly separates seat 0 hand cards from battlefield rows across 2–8 players', () => {
  for (let seats = 2; seats <= 8; seats++) {
    const game = {
      players: Array.from({ length: seats }, () => ({ deck: 60 })),
      cards: [
        { uid: 'r0', side: 0, zone: 'table', gx: 0, gy: 0 },
        { uid: 'r1', side: 0, zone: 'table', gx: 0, gy: 1 },
        { uid: 'r2', side: 0, zone: 'table', gx: 0, gy: 2 },
        { uid: 'h0', side: 0, zone: 'hand' },
        { uid: 'h1', side: 0, zone: 'hand' },
      ],
    }
    const { positions } = layout(game)
    for (const spot of positions) {
      if (spot.card.zone === 'table') assert.equal(isHandDrop(game, spot), false, `table row in ${seats}p`)
      if (spot.card.zone === 'hand') assert.equal(isHandDrop(game, spot), true, `hand card in ${seats}p`)
    }
    for (const pile of seatPileSpots(game, 0)) {
      assert.equal(dropZoneAt(game, pile), pile.zone, `drop onto ${pile.zone} in ${seats}p`)
    }
    assert.equal(dropZoneAt(game, { x: 0, z: 0 }, { side: 0, zone: 'deck' }), 'deck')
    assert.equal(dropZoneAt(game, { x: 0, z: 0 }, { side: 0, zone: 'grave' }), 'grave')
    assert.equal(dropZoneAt(game, { x: 0, z: 0 }, { side: 0, zone: 'rfg' }), 'rfg')
  }
})
test('commander layout places command zone far left, graveyard above exile, and supports command zone drops', () => {
  for (const seats of [2, 3, 4]) {
    const game = {
      commander: true,
      players: Array.from({ length: seats }, () => ({ deck: 99, grave: 1, rfg: 1 })),
      cards: [
        { uid: 'cmd', side: 0, zone: 'stack', name: 'Atraxa' },
        { uid: 'g0', side: 0, zone: 'grave', name: 'Swords' },
        { uid: 'e0', side: 0, zone: 'rfg', name: 'Path' },
      ],
    }
    const { positions } = layout(game)
    const cmd = positions.find((p) => p.card.uid === 'cmd')
    const grave = positions.find((p) => p.card.uid === 'g0')
    const rfg = positions.find((p) => p.card.uid === 'e0')
    assert.ok(cmd.x < grave.x, `command zone should be left of graveyard in ${seats}p`)
    assert.equal(grave.x, rfg.x, `graveyard and exile should share left column in ${seats}p`)
    assert.ok(grave.z < rfg.z, `exile should sit below graveyard in ${seats}p`)
    for (const pile of seatPileSpots(game, 0)) {
      assert.equal(dropZoneAt(game, pile), pile.zone, `drop onto ${pile.zone} in ${seats}p`)
    }
    assert.equal(dropZoneAt(game, { x: 0, z: 0 }, { side: 0, zone: 'stack' }), 'stack')
  }
})
