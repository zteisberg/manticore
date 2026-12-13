import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultBoard, loadBoard, saveBoard, moveZone } from '../src/board-layout.js'
import { layout, seatAt, seatPileSpots, dropZoneAt, worldToGrid, fieldOffset } from '../src/layout.js'
import { pod } from '../src/pods.js'
import { rotatePractice } from '../src/practice.js'

test('editing swaps occupied slots and moves the field past a column without modifying saved slots', () => {
  const moved = moveZone(defaultBoard, 8, 4)
  const swapped = moveZone(moved, 4, 0)
  assert.equal(defaultBoard.slots[8], 'deck')
  assert.equal(moved.slots[8], null)
  assert.equal(moved.slots[4], 'deck')
  assert.equal(swapped.slots[4], 'stack')
  assert.equal(swapped.slots[0], 'deck')
  const left = moveZone(swapped, 'field', 1)
  assert.equal(left.left, 0)
  assert.equal(moveZone(left, 'field', 2).left, 1)
  assert.equal(moveZone(left, 'field', 3).left, 2)
  assert.deepEqual(moveZone(left, 'field', 8), { ...swapped, left: 3 })
})

test('a saved layout reloads and corrupt or inaccessible storage falls back safely', () => {
  let value
  const storage = {
    getItem: () => value,
    setItem: (_, data) => {
      value = data
    },
  }
  const board = moveZone(defaultBoard, 3, 7)
  assert.equal(saveBoard(board, storage), true)
  assert.deepEqual(loadBoard(storage), board)
  for (const invalid of [
    '{',
    JSON.stringify({ ...board, left: -1 }),
    JSON.stringify({ ...board, left: 1.5 }),
    JSON.stringify({ ...board, slots: board.slots.slice(1) }),
    JSON.stringify({ ...board, slots: board.slots.with(1, 'deck') }),
    JSON.stringify({ ...board, slots: board.slots.with(0, 'other') }),
  ]) {
    value = invalid
    assert.deepEqual(loadBoard(storage), defaultBoard)
  }
  storage.getItem = storage.setItem = () => {
    throw new Error('blocked')
  }
  assert.equal(saveBoard(board, storage), false)
  assert.deepEqual(loadBoard(storage), defaultBoard)
})

test('all field positions preserve live grid coordinates, opponent boards and hand boundaries for 2–8 seats', () => {
  for (let total = 2; total <= 8; total++) {
    const game = pod(0, total)
    game.cards = game.cards.filter((c) => c.side !== 0 || c.zone === 'hand')
    for (let gy = 0; gy < 3; gy++) {
      for (let gx = 0; gx <= 12; gx += 3)
        game.cards.push({ uid: gx + '-' + gy, side: 0, zone: 'table', gx, gy })
    }
    const fixed = (p) => p.card.side !== 0 || p.card.zone === 'hand'
    const original = layout(game).positions.filter(fixed)
    for (let left = 0; left <= 3; left++) {
      const board = { ...defaultBoard, left }
      const { positions } = layout(game, board)
      assert.deepEqual(positions.filter(fixed), original)
      const field = positions.filter((p) => !p.card.side && p.card.zone === 'table')
      for (const p of field) {
        assert.equal(dropZoneAt(game, p, null, board), 'table')
        assert.deepEqual(worldToGrid(game, 0, p, board), { gx: p.card.gx, gy: p.card.gy })
      }
      const piles = seatPileSpots(game, 0, board)
      assert.equal(new Set(piles.filter((p) => p.x < field[0].x).map((p) => p.x)).size, left)
      assert.equal(new Set(piles.filter((p) => p.x > field.at(-1).x).map((p) => p.x)).size, 3 - left)
    }
  }
})

test('three piles in any column stay separate and drops match both empty and occupied zones', () => {
  for (let total = 2; total <= 8; total++) {
    const game = pod(0, total)
    game.players[0].rfg = 1
    game.cards.push({ uid: 'cmd', zone: 'stack', side: 0 }, { uid: 'partner', zone: 'stack', side: 0 })
    for (let col = 0; col < 3; col++) {
      const slots = Array(9).fill(null)
      slots.splice(col * 3, 3, 'grave', 'deck', 'stack')
      slots[(col * 3 + 3) % 9] = 'rfg'
      const board = { left: col, slots }
      const spots = seatPileSpots(game, 0, board)
      const piles = layout(game, board).positions.filter((p) => !p.card.side && slots.includes(p.card.zone))
      assert.equal(piles.length, 5)
      for (const spot of spots) {
        const p = piles.find((p) => p.card.zone === spot.zone)
        assert.equal(p.x, spot.x)
        assert.equal(p.z, spot.z)
        assert.equal(dropZoneAt(game, spot, null, board), spot.zone)
        for (const other of piles) {
          if (other.x === p.x && other.card.zone !== p.card.zone)
            assert.ok(Math.abs(other.z - p.z) > ((other.scale + p.scale) * 2.265) / 2)
        }
      }
      const command = spots.find((p) => p.zone === 'stack')
      assert.equal(dropZoneAt({ ...game, commander: false }, command, null, board), 'table')
    }
  }
})

test('Practice free placements follow the battlefield through layout changes and seat rotations', () => {
  const game = pod(0, 4)
  const seat = seatAt(0, 4)
  const card = {
    uid: 'world',
    side: 0,
    zone: 'table',
    world: true,
    x: seat.x + 1,
    z: seat.z,
    scale: seat.scale,
  }
  game.cards.push(card)
  const board = { ...defaultBoard, left: 0 }
  const position = () => layout(game, board).positions.find((p) => p.card === card)
  const x = card.x + fieldOffset(0, 4, board)
  assert.equal(position().x, x)
  rotatePractice(game)
  assert.equal(position().x, seatAt(3, 4).x + 1)
  for (let i = 0; i < 3; i++) rotatePractice(game)
  assert.equal(position().x, x)
})
