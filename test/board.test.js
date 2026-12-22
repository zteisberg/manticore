import { canDragTableCard, liveCardMoves } from '../src/card-moves.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { pod } from '../src/pods.js'
import { startPractice, rotatePractice, syncPracticeDeckTops } from '../src/practice.js'
import { defaultBoard } from '../src/board-layout.js'
import {
  layout,
  worldToGrid,
  isHandDrop,
  dropZoneAt,
  dropTargetAt,
  seatPileSpots,
  seatAt,
  seatFrame,
  boardCenterZ,
  battlefieldFrame,
  battlefieldExpandTarget,
  fieldGridWidth,
  MAX_GRID_COL,
  boardFootprint,
  summaryFocus,
} from '../src/layout.js'
import {
  playerArrowCurve,
  cursorArrowCurve,
  quadPoint,
  parseHexColor,
  hitTestPolyline,
  hitTestPlayerArrow,
} from '../src/arrows.js'

test('cropped views identify the targeted battlefield across 2–8 seats', () => {
  for (let total = 2; total <= 8; total++) {
    const game = pod(0, total)
    const { seats } = layout(game)
    const footprint = boardFootprint(game, seats)
    const full = ({ x, z }) => ({ x: x / 11, y: z / 8, z: 0 })
    for (const [side, seat] of seats.entries()) {
      const close = ({ x, z }) => ({ x: (x - seat.x) / 6, y: (z - seat.z) / 4, z: 0 })
      assert.equal(summaryFocus(footprint, close, seat, false), side)
      assert.equal(summaryFocus(footprint, full, seat, true), null)
    }
  }
})

test('summary framing follows the local battlefield and piles after a layout change', () => {
  const game = pod(0, 4)
  const { seats } = layout(game)
  const board = { ...defaultBoard, left: 0 }
  const footprint = boardFootprint(game, seats, board)
  const target = { x: -8, z: seats[0].z }
  const close = ({ x, z }) => ({ x: (x - target.x) / 5, y: z / 6, z: 0 })
  assert.equal(summaryFocus(footprint, close, target, false), 0)
  assert.equal(summaryFocus(boardFootprint(game, seats), close, target, false), -1)
  const stack = seatPileSpots(game, 0, board).find((spot) => spot.zone === 'stack')
  assert.ok(footprint[0].points.some(({ x, z }) => x === stack.x && z === stack.z))
})

test('panning a command zone out of view groups all seats between fields without flickering', () => {
  const game = pod(0, 4)
  const { seats } = layout(game)
  const footprint = boardFootprint(game, seats)
  const center = { x: 0, z: 0 }
  const view =
    (pan) =>
    ({ x, z }) => ({ x: x / 10 + pan, y: z / 8, z: 0 })
  assert.equal(summaryFocus(footprint, view(0.1), center, false), -1)
  assert.equal(summaryFocus(footprint, view(0.07), center, true), -1)
  assert.equal(summaryFocus(footprint, view(0.07), center, false), null)
  assert.equal(summaryFocus(footprint, view(0), center, true), null)
  assert.equal(summaryFocus([], view(0), center, false), null)
})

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
test('left hand cards cover their right neighbors and accept drops away from the home seat', () => {
  const game = {
    players: [{}, {}],
    cards: Array.from({ length: 7 }, (_, uid) => ({ uid, side: 0, zone: 'hand' })),
  }
  const { positions } = layout(game)
  for (let i = 1; i < positions.length; i++) {
    assert.ok(positions[i - 1].x < positions[i].x)
    assert.ok(positions[i - 1].y > positions[i].y)
  }
  assert.equal(dropZoneAt(game, { x: 0, z: -4 }, game.cards[0]), 'hand')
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
test('playerArrowCurve lands cleanly on the portrait outer rim pointing straight at center', () => {
  const leftPortrait = { cx: 120, cy: 200, r: 54, rightEdge: false }
  const curve = playerArrowCurve({ x: 540, y: 420 }, leftPortrait, { px: 1 })
  assert.ok(curve)
  const tipDist = Math.hypot(curve.tipX - leftPortrait.cx, curve.tipY - leftPortrait.cy)
  assert.ok(Math.abs(tipDist - (leftPortrait.r + 6)) < 0.01, `tip sits on outer ring (${tipDist})`)
  const toCenterAngle = Math.atan2(leftPortrait.cy - curve.tipY, leftPortrait.cx - curve.tipX)
  assert.ok(Math.abs(curve.angle - toCenterAngle) < 0.001, 'arrowhead aims directly at portrait center')
  assert.ok(curve.tipX > leftPortrait.cx, 'left-side portrait is approached from the board side')
  assert.ok(curve.my < (420 + 200) * 0.5, 'curve arches upward cleanly')

  const rightPortrait = { cx: 1380, cy: 200, r: 44, rightEdge: true }
  const rightCurve = playerArrowCurve({ x: 540, y: 420 }, rightPortrait, { px: 1 })
  assert.ok(rightCurve)
  assert.ok(rightCurve.tipX < rightPortrait.cx, 'right-side portrait is approached from the board side')
  const rightTipDist = Math.hypot(rightCurve.tipX - rightPortrait.cx, rightCurve.tipY - rightPortrait.cy)
  assert.ok(Math.abs(rightTipDist - (rightPortrait.r + 6)) < 0.01)

  const mid = quadPoint(curve, 0.5)
  assert.ok(Number.isFinite(mid.x) && Number.isFinite(mid.y))
  assert.deepEqual(parseHexColor('#6affdf'), { r: 106, g: 255, b: 223 })
  assert.deepEqual(parseHexColor('#f0a'), { r: 255, g: 0, b: 170 })
  assert.equal(playerArrowCurve({ x: 120, y: 200 }, leftPortrait), null)
})
test('cursorArrowCurve stretches from card to cursor across directions and handles close or top-edge pointers', () => {
  const right = cursorArrowCurve({ x: 300, y: 500 }, { x: 600, y: 500 }, { px: 1 })
  assert.ok(right)
  const tipGap = Math.hypot(600 - right.tipX, 500 - right.tipY)
  assert.ok(tipGap <= 2.1, `tip lands right at cursor (${tipGap})`)
  assert.ok(right.my < 500, 'horizontal cursor arrow arches upward')
  const tipTangent = Math.atan2(right.tipY - right.my, right.tipX - right.mx)
  assert.ok(Math.abs(right.angle - tipTangent) < 0.01, 'arrowhead follows end tangent')
  assert.ok(right.ax > 300 && right.ax < right.bx, 'shaft starts padded past card center')

  const up = cursorArrowCurve({ x: 400, y: 620 }, { x: 410, y: 260 }, { px: 1 })
  assert.ok(up)
  assert.ok(up.tipY < 263 && up.tipY >= 260, 'upward cursor arrow ends at cursor')
  assert.ok(up.angle < -Math.PI * 0.4 && up.angle > -Math.PI * 0.6, 'points upward toward opponent board')

  const topClamp = cursorArrowCurve({ x: 400, y: 30 }, { x: 620, y: 22 }, { px: 1 })
  assert.ok(topClamp)
  assert.ok(topClamp.my >= 14, 'clamps control point inside top edge when both points are in viewport')

  const aboveHeader = cursorArrowCurve({ x: 400, y: 40 }, { x: 420, y: -30 }, { px: 1 })
  assert.ok(aboveHeader)
  assert.ok(aboveHeader.my <= 40 && aboveHeader.tipY < 0, 'handles cursor moved above overlay')

  assert.equal(cursorArrowCurve({ x: 400, y: 500 }, { x: 405, y: 502 }, { px: 1 }), null)
  assert.equal(cursorArrowCurve(null, { x: 400, y: 500 }), null)
  assert.equal(cursorArrowCurve({ x: 400, y: 500 }, null), null)
})
test('hitTestPolyline and hitTestPlayerArrow match arrow shafts and heads with accurate distance and depth', () => {
  const seg = [
    { x: 100, y: 200, z: 0.2 },
    { x: 300, y: 200, z: 0.8 },
  ]
  const onLine = hitTestPolyline({ x: 200, y: 205 }, seg, 13)
  assert.ok(onLine)
  assert.ok(Math.abs(onLine.dist - 5) < 1e-6)
  assert.ok(Math.abs(onLine.z - 0.5) < 1e-6, 'interpolates camera depth along segment')
  assert.equal(hitTestPolyline({ x: 200, y: 225 }, seg, 13), null)
  assert.equal(hitTestPolyline({ x: 100, y: 200 }, [{ x: 100, y: 200 }], 13), null)

  const portrait = { cx: 120, cy: 200, r: 54, rightEdge: false }
  const curve = playerArrowCurve({ x: 540, y: 420 }, portrait, { px: 1 })
  assert.ok(curve)
  for (const t of [0.2, 0.5, 0.85]) {
    const pt = quadPoint(curve, t)
    const d = hitTestPlayerArrow(pt, curve, { px: 1 })
    assert.ok(d !== null && d < 1, `point on shaft at t=${t} hits (${d})`)
  }
  const mid = quadPoint(curve, 0.5)
  const nearMid = hitTestPlayerArrow({ x: mid.x, y: mid.y + 9 }, curve, { px: 1 })
  assert.ok(nearMid !== null && nearMid <= 10, 'near-shaft click within halo hits')
  assert.equal(hitTestPlayerArrow({ x: mid.x, y: mid.y + 40 }, curve, { px: 1 }), null)

  // Arrowhead tip and wing hit cleanly while portrait center behind tip misses.
  const tipHit = hitTestPlayerArrow({ x: curve.tipX, y: curve.tipY }, curve, { px: 1 })
  assert.ok(tipHit !== null && tipHit < 2, `arrowhead tip hits (${tipHit})`)
  const backX = curve.tipX - Math.cos(curve.angle) * 18
  const backY = curve.tipY - Math.sin(curve.angle) * 18
  const wingX = backX - Math.sin(curve.angle) * 8
  const wingY = backY + Math.cos(curve.angle) * 8
  assert.ok(hitTestPlayerArrow({ x: wingX, y: wingY }, curve, { px: 1 }) !== null, 'arrowhead wing hits')
  assert.equal(
    hitTestPlayerArrow({ x: portrait.cx, y: portrait.cy }, curve, { px: 1 }),
    null,
    'portrait center past arrowhead misses',
  )
})
test('only the current seat has a turn border across 2–8 players', () => {
  for (let total = 2; total <= 8; total++) {
    const game = pod(0, total)
    const { seats } = layout(game)
    const highlighted = () => seats.filter((seat, side) => seatFrame(game, seat, side)?.active)
    assert.deepEqual(highlighted(), [seats[game.active]])
    game.started = true
    for (const [side, seat] of seats.entries()) {
      game.active = side
      assert.deepEqual(highlighted(), [seat])
      const { x, width, height } = seatFrame(game, seat, side)
      if (!seat.solo && total > 2) assert.ok(Math.abs(x) > width / 2)
      for (const pile of seatPileSpots(game, side)) {
        assert.ok(Math.abs(pile.x - x) < width / 2 && Math.abs(pile.z - seat.z) < height / 2)
      }
    }
    game.active = -1
    assert.deepEqual(highlighted(), [])
    game.active = 0
    game.started = false
    assert.deepEqual(highlighted(), [])
  }
})
test('boardCenterZ sits symmetrically between top and bottom players across 2–8 seats', () => {
  for (let total = 2; total <= 8; total++) {
    const mid = boardCenterZ(total)
    const seats = Array.from({ length: total }, (_, side) => seatAt(side, total))
    const rows = total <= 2 ? 2 : Math.ceil(total / 2)
    if (rows % 2 === 0) {
      const topSeats = seats.filter((s) => s.sign < 0)
      const botSeats = seats.filter((s) => s.sign > 0)
      assert.ok(topSeats.length > 0 && botSeats.length > 0, `both halves present in ${total}p`)
      const topMaxEdge = Math.max(...topSeats.map((s) => s.z + 2.75 * s.scale))
      const botMinEdge = Math.min(...botSeats.map((s) => s.z - 2.75 * s.scale))
      assert.ok(
        topMaxEdge < mid,
        `top battlefields stay above center line in ${total}p (${topMaxEdge} < ${mid})`,
      )
      assert.ok(
        botMinEdge > mid,
        `bottom battlefields stay below center line in ${total}p (${botMinEdge} > ${mid})`,
      )
      // Check seat tile gap midpoint for multiplayer (and battlefield midpoint for 2p)
      if (total === 2) {
        assert.ok(Math.abs((topMaxEdge + botMinEdge) / 2 - mid) < 1e-6, '2p battlefields centered on mid')
      } else {
        const game = pod(0, total)
        const tileHalf = (s) => seatFrame(game, s, seats.indexOf(s)).height / 2
        const topTileBottom = Math.max(...topSeats.map((s) => s.z + tileHalf(s)))
        const botTileTop = Math.min(...botSeats.map((s) => s.z - tileHalf(s)))
        assert.ok(topTileBottom < mid && botTileTop > mid, `tiles stay on own side of center in ${total}p`)
        assert.ok(Math.abs((topTileBottom + botTileTop) / 2 - mid) < 1e-3, `tile gap centered in ${total}p`)
      }
    } else {
      const zs = seats.map((s) => s.z)
      assert.ok(
        Math.abs((Math.min(...zs) + Math.max(...zs)) / 2 - mid) < 1e-6,
        `odd rows centered in ${total}p`,
      )
    }
  }
  // 2-player Commander piles and frontline cards are symmetric across boardCenterZ(2) with zero overlap
  const cmd2p = {
    commander: true,
    players: [
      { deck: 99, grave: 1, rfg: 1 },
      { deck: 99, grave: 1, rfg: 1 },
    ],
    cards: [
      { uid: 'f0', side: 0, zone: 'table', gx: 0, gy: 0 },
      { uid: 'f1', side: 1, zone: 'table', gx: 0, gy: 0 },
    ],
  }
  const mid2 = boardCenterZ(2)
  const { positions } = layout(cmd2p)
  const f0 = positions.find((p) => p.card.uid === 'f0')
  const f1 = positions.find((p) => p.card.uid === 'f1')
  const cardHalfH = (0.79 * 2.265) / 2
  assert.ok(f1.z + cardHalfH < mid2, 'seat 1 frontline card stays above center line')
  assert.ok(f0.z - cardHalfH > mid2, 'seat 0 frontline card stays below center line')
  assert.ok(Math.abs((f0.z + f1.z) / 2 - mid2) < 1e-6, '2p frontline rows symmetric across center line')
  const p0 = Object.fromEntries(seatPileSpots(cmd2p, 0).map((s) => [s.zone, s]))
  const p1 = Object.fromEntries(seatPileSpots(cmd2p, 1).map((s) => [s.zone, s]))
  for (const zone of ['deck', 'grave', 'rfg', 'stack']) {
    assert.ok(p1[zone].z + 1.02 < mid2, `seat 1 ${zone} stays above center line`)
    assert.ok(p0[zone].z - 1.02 > mid2, `seat 0 ${zone} stays below center line`)
    assert.ok(
      Math.abs((p0[zone].z + p1[zone].z) / 2 - mid2) < 1e-6,
      `2p ${zone} symmetric across center line`,
    )
  }
})
test('partner commanders separate cleanly without overlap across 2–8 seats and accept drops on both slots', () => {
  const CARD_H = 2.265
  for (let seats = 2; seats <= 8; seats++) {
    const game = {
      commander: true,
      players: Array.from({ length: seats }, () => ({ deck: 98, grave: 1, rfg: 1 })),
      cards: Array.from({ length: seats }, (_, side) => [
        { uid: `p1-${side}`, side, zone: 'stack', name: 'Tymna the Weaver' },
        { uid: `p2-${side}`, side, zone: 'stack', name: 'Thrasios, Triton Hero' },
      ]).flat(),
    }
    const { positions } = layout(game)
    for (let side = 0; side < seats; side++) {
      const p1 = positions.find((p) => p.card.uid === `p1-${side}`)
      const p2 = positions.find((p) => p.card.uid === `p2-${side}`)
      assert.equal(p1.x, p2.x, `partners share command column on seat ${side} in ${seats}p`)
      assert.ok(
        Math.abs(p2.z - p1.z) > CARD_H * p1.scale,
        `partners have zero overlap on seat ${side} in ${seats}p (${Math.abs(p2.z - p1.z)} > ${CARD_H * p1.scale})`,
      )
      if (side === 0) {
        assert.equal(isHandDrop(game, p1), false, `partner 1 stays above hand drop in ${seats}p`)
        assert.equal(isHandDrop(game, p2), false, `partner 2 stays above hand drop in ${seats}p`)
        // Dropping onto either partner slot lands in the command zone even when empty.
        const empty = { ...game, cards: [] }
        assert.equal(dropZoneAt(empty, p1), 'stack', `drop on partner 1 slot in ${seats}p`)
        assert.equal(dropZoneAt(empty, p2), 'stack', `drop on partner 2 slot in ${seats}p`)
      }
      if (seats === 2) {
        const mid = boardCenterZ(2)
        if (side === 0) {
          assert.ok(p1.z - (CARD_H * p1.scale) / 2 > mid)
          assert.ok(p2.z - (CARD_H * p2.scale) / 2 > mid)
        } else {
          assert.ok(p1.z + (CARD_H * p1.scale) / 2 < mid)
          assert.ok(p2.z + (CARD_H * p2.scale) / 2 < mid)
        }
      }
    }
  }
  // When 3+ cards fan upward (top-row seat), closer cards sit higher in y so rear name bars stay exposed.
  const fanUp = {
    commander: true,
    players: [{ deck: 97 }, { deck: 97 }],
    cards: [
      { uid: 'c0', side: 1, zone: 'stack', name: 'Partner A' },
      { uid: 'c1', side: 1, zone: 'stack', name: 'Partner B' },
      { uid: 'c2', side: 1, zone: 'stack', name: 'Companion' },
    ],
  }
  const { positions: upPos } = layout(fanUp)
  const [c0, c1, c2] = ['c0', 'c1', 'c2'].map((uid) => upPos.find((p) => p.card.uid === uid))
  assert.ok(c0.z > c1.z && c1.z > c2.z)
  assert.ok(c0.y > c1.y && c1.y > c2.y)
})

test('attachments fan out underneath their host at every seat', () => {
  for (let seats = 2; seats <= 8; seats++) {
    const players = Array.from({ length: seats }, () => ({}))
    const cards = players.flatMap((_, side) => {
      const host = { uid: `host-${side}`, side, zone: 'table', gx: 3, gy: 0, tapped: side % 2 === 0 }
      const child = { side, zone: 'table', gx: -1, gy: 0, parent: host.uid }
      return [host, { ...child, uid: `a-${side}` }, { ...child, uid: `b-${side}` }]
    })
    const { positions } = layout({ players, cards })
    const byUid = new Map(positions.map((p) => [p.card.uid, p]))
    for (let side = 0; side < seats; side++) {
      const host = byUid.get(`host-${side}`)
      const a = byUid.get(`a-${side}`)
      const b = byUid.get(`b-${side}`)
      const gap = 0.0575 * host.scale // Card face to underside of the next mesh.
      assert.ok(host.y - a.y > gap && a.y - b.y > gap, `clearance for seat ${side} in ${seats}p`)
      assert.ok(b.y >= 0.068)
      assert.ok(a.z > host.z && b.z > a.z)
      assert.ok(a.x < host.x && b.x < a.x)
    }
  }
})

test('rotating the viewing seat preserves the order of cross-player attachments', () => {
  const players = [{}, {}]
  const cards = [
    { uid: 'host', ownerId: 0, cardId: 1 },
    { uid: 'equipment', ownerId: 0, cardId: 2, parent: 'host' },
    { uid: 'aura', ownerId: 1, cardId: 1, parent: 'host' },
  ]
  for (const viewer of [0, 1]) {
    const rotated = cards
      .map((card) => ({
        ...card,
        side: card.ownerId === viewer ? 0 : 1,
        zone: 'table',
        gx: 3,
        gy: 1,
      }))
      .sort((a, b) => a.side - b.side)
    const { positions } = layout({ players, cards: rotated })
    const order = positions.sort((a, b) => b.y - a.y).map((p) => p.card.uid)
    assert.deepEqual(order, ['host', 'equipment', 'aura'])
    assert.ok(Math.abs(positions[2].z - positions[0].z) < positions[0].scale)
  }
})

test('chained attachments leave grid spacing intact and cycles fall back to the grid', () => {
  const chained = {
    players: [{ deck: 60 }, { deck: 60 }],
    cards: [
      { uid: 'aura', side: 0, zone: 'table', gx: 24, gy: 0, parent: 'equip' },
      { uid: 'equip', side: 0, zone: 'table', gx: -1, gy: 0, parent: 'creature' },
      { uid: 'creature', side: 0, zone: 'table', gx: 0, gy: 0 },
      { uid: 'other', side: 0, zone: 'table', gx: 0, gy: 1 },
      { uid: 'cycA', side: 1, zone: 'table', gx: 3, gy: 0, parent: 'cycB' },
      { uid: 'cycB', side: 1, zone: 'table', gx: 6, gy: 0, parent: 'cycA' },
    ],
  }
  const { positions } = layout(chained)
  const map = new Map(positions.map((p) => [p.card.uid, p]))
  assert.ok(map.get('creature').y > map.get('equip').y)
  assert.ok(map.get('equip').y > map.get('aura').y)
  assert.ok(map.get('aura').y >= 0.068)
  const baseline = layout({ ...chained, cards: chained.cards.slice(2) })
  assert.deepEqual(
    map.get('other'),
    baseline.positions.find((p) => p.card.uid === 'other'),
  )
  assert.deepEqual(worldToGrid(chained, 0, { x: map.get('other').x, z: map.get('other').z }), {
    gx: 0,
    gy: 1,
  })
  assert.ok(Number.isFinite(map.get('cycA').y) && Number.isFinite(map.get('cycB').y))
})

test('seats run strictly clockwise from seat 0 (bottom-left for even pods, bottom-center for 2p/odd)', () => {
  for (let total = 2; total <= 8; total++) {
    const midZ = boardCenterZ(total)
    const seats = Array.from({ length: total }, (_, side) => seatAt(side, total))
    // Viewing seat (side 0) sits on the bottom row: bottom-left for 4/6/8p, bottom-center for 2/3/5/7p.
    assert.ok(seats[0].z > midZ, `seat 0 on bottom half in ${total}p`)
    if (total > 2 && total % 2 === 0) {
      assert.ok(seats[0].x < 0, `seat 0 on bottom-left in ${total}p`)
    } else {
      assert.equal(seats[0].x, 0, `seat 0 centered on bottom in ${total}p`)
    }
    // Clockwise angle measured from 6 o'clock (+z) around (0, midZ) increases strictly with side.
    const clockwiseAngle = (s) => {
      const a = Math.atan2(-s.x, s.z - midZ)
      return a < 0 ? a + Math.PI * 2 : a
    }
    const angles = seats.map(clockwiseAngle)
    for (let i = 1; i < angles.length; i++) {
      assert.ok(
        angles[i] > angles[i - 1],
        `seat ${i} (${angles[i].toFixed(3)}) is clockwise after seat ${i - 1} (${angles[i - 1].toFixed(3)}) in ${total}p`,
      )
    }
  }
})

test('dropTargetAt and worldToGrid target every seat battlefield, pile, and hand across 2–8 players', () => {
  for (let total = 2; total <= 8; total++) {
    const game = {
      commander: true,
      players: Array.from({ length: total }, () => ({ deck: 99, grave: 1, rfg: 1 })),
      cards: Array.from({ length: total }, (_, side) => [
        { uid: `t0-${side}`, side, zone: 'table', gx: 0, gy: 0 },
        { uid: `t1-${side}`, side, zone: 'table', gx: 6, gy: 1 },
        { uid: `t2-${side}`, side, zone: 'table', gx: 12, gy: 2 },
      ]).flat(),
    }
    const { positions } = layout(game)
    for (let side = 0; side < total; side++) {
      const seat = seatAt(side, total)
      const frame = battlefieldFrame(seat, side, total)
      assert.deepEqual(
        dropTargetAt(game, { x: frame.x, z: frame.z }),
        { side, zone: 'table' },
        `battlefield center for seat ${side} in ${total}p`,
      )
      for (const spot of seatPileSpots(game, side)) {
        assert.deepEqual(
          dropTargetAt(game, spot),
          { side, zone: spot.zone },
          `${spot.zone} pile spot for seat ${side} in ${total}p`,
        )
        assert.deepEqual(
          dropTargetAt(game, { x: 0, z: 0 }, { side, zone: spot.zone }),
          { side, zone: spot.zone },
          `under card in ${spot.zone} for seat ${side} in ${total}p`,
        )
      }
      assert.deepEqual(
        dropTargetAt(game, { x: 0, z: 0 }, { side, zone: 'hand' }),
        { side, zone: 'hand' },
        `under hand card for seat ${side} in ${total}p`,
      )
      assert.deepEqual(
        dropTargetAt(game, { x: 0, z: 0 }, { side, zone: 'table' }),
        { side, zone: 'table' },
        `under battlefield card for seat ${side} in ${total}p`,
      )
    }
    // worldToGrid round-trips battlefield cards on every seat (both bottom and top rows)
    for (const spot of positions.filter((p) => p.card.zone === 'table')) {
      assert.deepEqual(
        worldToGrid(game, spot.card.side, { x: spot.x, z: spot.z }),
        { gx: spot.card.gx, gy: spot.card.gy },
        `worldToGrid round-trip for seat ${spot.card.side} row ${spot.card.gy} in ${total}p`,
      )
    }
  }
  // Custom board layout keeps seat 0 shifted battlefield and opponent battlefields distinct
  const game4 = {
    commander: true,
    players: Array.from({ length: 4 }, () => ({ deck: 99, grave: 0, rfg: 0 })),
    cards: [],
  }
  for (const left of [0, 1, 2, 3]) {
    const board = { ...defaultBoard, left }
    for (let side = 0; side < 4; side++) {
      const frame = battlefieldFrame(seatAt(side, 4), side, 4, board)
      assert.deepEqual(
        dropTargetAt(game4, { x: frame.x, z: frame.z }, null, board),
        { side, zone: 'table' },
        `4p custom left=${left} battlefield seat ${side}`,
      )
      for (const spot of seatPileSpots(game4, side, board)) {
        assert.deepEqual(
          dropTargetAt(game4, spot, null, board),
          { side, zone: spot.zone },
          `4p custom left=${left} pile ${spot.zone} seat ${side}`,
        )
      }
    }
  }
})

test('live transfers use the receiving grid and player ID, including player zero', () => {
  const game = { meId: 8, players: [{ id: 8 }, { id: 21 }, { id: 0 }, { id: 5 }], cards: [] }
  const seat = seatAt(2, 4)
  const point = { x: seat.x, z: seat.z - seat.sign * seat.scale * 1.85 }
  const target = dropTargetAt(game, point)
  const permanent = { ownerId: 8, side: 0, cardId: 15, zone: 'table' }
  const handLand = { ownerId: 8, side: 0, cardId: 25, zone: 'hand', name: 'Forest' }
  const other = { ...permanent, ownerId: 21, side: 1 }
  const commands = liveCardMoves(
    game,
    [permanent, handLand, other, { ...permanent, cardId: 32 }],
    target,
    point,
  )
  assert.deepEqual(commands, [
    { startPlayerId: 8, startZone: 'table', cardId: 15, targetPlayerId: 0, targetZone: 'table', x: 6, y: 0 },
    { startPlayerId: 8, startZone: 'hand', cardId: 25, targetPlayerId: 0, targetZone: 'table', x: -1, y: 2 },
    { startPlayerId: 8, startZone: 'table', cardId: 32, targetPlayerId: 0, targetZone: 'table', x: 9, y: 0 },
  ])
  assert.equal(liveCardMoves(game, [permanent], target, null)[0].x, -1)
  for (const zone of ['hand', 'stack', 'deck', 'grave', 'rfg']) {
    assert.deepEqual(liveCardMoves(game, [permanent], { side: 2, zone }), [])
    assert.equal(liveCardMoves(game, [permanent], { side: 0, zone })[0].targetPlayerId, 8)
  }
  assert.equal(dropTargetAt(game, { x: 0, z: 0 }), null)
})

test('right-edge battlefield drag expands horizontally instead of stacking across 2–8 seats and layouts', () => {
  for (let total = 2; total <= 8; total++) {
    const game = {
      commander: true,
      players: Array.from({ length: total }, (_, id) => ({ id, deck: 99, grave: 0, rfg: 0 })),
      cards: Array.from({ length: total }, (_, side) => [
        { uid: `c0-${side}`, side, zone: 'table', gx: 0, gy: 0 },
        { uid: `c4-${side}`, side, zone: 'table', gx: 12, gy: 0 },
      ]).flat(),
    }
    const { positions } = layout(game)
    for (let side = 0; side < total; side++) {
      const seat = seatAt(side, total)
      const frame = battlefieldFrame(seat, side, total)
      const row0Z = seat.z - seat.sign * 1.85 * seat.scale
      const row1Z = seat.z
      const rightCard = positions.find((p) => p.card.uid === `c4-${side}`)

      // Hovering over the rightmost creature's center stacks on col 4 (no expand).
      assert.equal(battlefieldExpandTarget(game, side, { x: rightCard.x, z: row0Z }), null)
      assert.deepEqual(worldToGrid(game, side, { x: rightCard.x, z: row0Z }), { gx: 12, gy: 0 })

      // Hovering on the right edge (and outer margin clear of adjacent piles) of row 0 expands to col 5.
      for (const offset of side === 0 ? [-0.08, 0, 0.15, 0.25] : [-0.08, 0, 0.15]) {
        const edgePt = { x: frame.x + frame.halfW + offset * seat.scale, z: row0Z }
        const expand = battlefieldExpandTarget(game, side, edgePt)
        assert.ok(expand, `expand target active at offset ${offset} for seat ${side} in ${total}p`)
        assert.equal(expand.col, 5)
        assert.equal(expand.gx, 15)
        assert.equal(expand.gy, 0)
        assert.deepEqual(dropTargetAt(game, edgePt), { side, zone: 'table' })
        assert.deepEqual(worldToGrid(game, side, edgePt), { gx: 15, gy: 0 })
      }

      // Row 1 has no card in col 4 yet, so dropping near the right edge fills col 4 without expanding.
      const row1Edge = { x: frame.x + frame.halfW - 0.05 * seat.scale, z: row1Z }
      assert.equal(battlefieldExpandTarget(game, side, row1Edge), null)
      assert.deepEqual(worldToGrid(game, side, row1Edge), { gx: 12, gy: 1 })

      // Adjacent piles still take precedence over the right-edge margin.
      for (const spot of seatPileSpots(game, side)) {
        assert.deepEqual(dropTargetAt(game, spot), { side, zone: spot.zone })
      }
    }
  }

  // Custom board layouts (left = 0..3) keep seat 0 right-edge expansion aligned with shifted frame.
  const game4 = {
    commander: true,
    players: Array.from({ length: 4 }, (_, id) => ({ id, deck: 99, grave: 0, rfg: 0 })),
    cards: [{ uid: 'r', side: 0, zone: 'table', gx: 12, gy: 0 }],
  }
  const seat0 = seatAt(0, 4)
  const row0Z = seat0.z - seat0.sign * 1.85 * seat0.scale
  for (const left of [0, 1, 2, 3]) {
    const board = { ...defaultBoard, left }
    const frame = battlefieldFrame(seat0, 0, 4, board)
    const pt = { x: frame.x + frame.halfW + 0.12 * seat0.scale, z: row0Z }
    assert.deepEqual(dropTargetAt(game4, pt, null, board), { side: 0, zone: 'table' })
    assert.deepEqual(worldToGrid(game4, 0, pt, board), { gx: 15, gy: 0 })
  }
})

test('horizontal expansion chains cleanly up to MAX_GRID_COL, handles self-drag/unstack, and respects auto-lands', () => {
  const game = {
    meId: 10,
    players: [
      { id: 10, deck: 60 },
      { id: 20, deck: 60 },
    ],
    cards: [
      { uid: 'c0', ownerId: 10, cardId: 1, side: 0, zone: 'table', gx: 0, gy: 0 },
      { uid: 'c4', ownerId: 10, cardId: 5, side: 0, zone: 'table', gx: 12, gy: 0 },
    ],
  }
  const seat = seatAt(0, 2)
  const frame = battlefieldFrame(seat, 0, 2)
  const row0Z = seat.z - seat.sign * 1.85 * seat.scale
  const row2Z = seat.z + seat.sign * 1.85 * seat.scale
  const edge0 = { x: frame.x + frame.halfW, z: row0Z }

  // Dragging the sole card in col 4 does not expand past col 4.
  assert.equal(battlefieldExpandTarget(game, 0, edge0, defaultBoard, new Set(['c4'])), null)
  assert.deepEqual(worldToGrid(game, 0, edge0, defaultBoard, new Set(['c4'])), { gx: 12, gy: 0 })

  // Stacking a second card in col 4 lets you drag one of them to the edge to unstack into col 5.
  const stacked = { uid: 'c4b', ownerId: 10, cardId: 6, side: 0, zone: 'table', gx: 13, gy: 0 }
  game.cards.push(stacked)
  assert.equal(battlefieldExpandTarget(game, 0, edge0, defaultBoard, new Set(['c4b']))?.col, 5)
  const unstackCmd = liveCardMoves(game, [stacked], { side: 0, zone: 'table' }, edge0, defaultBoard)
  assert.equal(unstackCmd[0].x, 15)
  assert.equal(unstackCmd[0].y, 0)

  // Chaining expansions from width 5 -> 6 -> 7 -> 8 updates grid width and maps each edge drop to width.
  for (let nextCol = 5; nextCol <= 8; nextCol++) {
    assert.equal(fieldGridWidth(game, 0), nextCol)
    const pt = { x: frame.x + frame.halfW, z: row0Z }
    assert.deepEqual(worldToGrid(game, 0, pt), { gx: nextCol * 3, gy: 0 })
    game.cards.push({
      uid: `c${nextCol}`,
      ownerId: 10,
      cardId: 10 + nextCol,
      side: 0,
      zone: 'table',
      gx: nextCol * 3,
      gy: 0,
    })
  }
  assert.equal(fieldGridWidth(game, 0), 9)

  // Hand lands dropped on Creatures right edge still auto-place in Lands row; on Lands right edge they expand.
  game.cards.push({ uid: 'l8', ownerId: 10, cardId: 40, side: 0, zone: 'table', gx: 24, gy: 2 })
  const handLand = { uid: 'hl', ownerId: 10, cardId: 41, side: 0, zone: 'hand', name: 'Forest' }
  const onCreaturesEdge = liveCardMoves(game, [handLand], { side: 0, zone: 'table' }, edge0, defaultBoard)
  assert.deepEqual(
    { x: onCreaturesEdge[0].x, y: onCreaturesEdge[0].y },
    { x: -1, y: 2 },
    'hand land on Creatures edge auto-places into Lands row',
  )
  const edge2 = { x: frame.x + frame.halfW, z: row2Z }
  const onLandsEdge = liveCardMoves(game, [handLand], { side: 0, zone: 'table' }, edge2, defaultBoard)
  assert.deepEqual(
    { x: onLandsEdge[0].x, y: onLandsEdge[0].y },
    { x: 27, y: 2 },
    'hand land on Lands right edge expands Lands row horizontally',
  )

  // At MAX_GRID_COL (col 24 occupied, width 25), no further expansion occurs.
  game.cards.push({
    uid: 'cmax',
    ownerId: 10,
    cardId: 99,
    side: 0,
    zone: 'table',
    gx: MAX_GRID_COL * 3,
    gy: 0,
  })
  assert.equal(fieldGridWidth(game, 0), MAX_GRID_COL + 1)
  assert.equal(battlefieldExpandTarget(game, 0, edge0), null)
  assert.deepEqual(worldToGrid(game, 0, edge0), { gx: MAX_GRID_COL * 3, gy: 0 })
})

test('canDragTableCard enables dragging top of deck while preserving mode and hidden-card rules', () => {
  const ownDeck = { uid: 'deck0', zone: 'deck', side: 0, count: 60, hidden: true }
  const emptyDeck = { uid: 'deck0', zone: 'deck', side: 0, count: 0, hidden: true }
  const oppDeck = { uid: 'deck1', zone: 'deck', side: 1, count: 60, hidden: true }
  const ownFaceDown = { uid: 't0', zone: 'table', side: 0, hidden: true }
  const oppFaceDown = { uid: 't1', zone: 'table', side: 1, hidden: true }
  const oppHiddenHand = { uid: 'h1', zone: 'hand', side: 1, hidden: true }
  const oppTable = { uid: 't2', zone: 'table', side: 1, hidden: false }

  // Live playable match: own non-empty deck is draggable; opponent deck and empty deck are not.
  assert.equal(canDragTableCard(ownDeck, { editable: true, live: true }), true)
  assert.equal(canDragTableCard(emptyDeck, { editable: true, live: true }), false)
  assert.equal(canDragTableCard(oppDeck, { editable: true, live: true }), false)
  assert.equal(canDragTableCard(ownFaceDown, { editable: true, live: true }), true)
  assert.equal(canDragTableCard(oppTable, { editable: true, live: true }), false)

  // Practice / Demo: any non-empty deck is draggable; hidden opponent hand/face-down cards stay locked.
  assert.equal(canDragTableCard(ownDeck, { editable: true, live: false }), true)
  assert.equal(canDragTableCard(oppDeck, { editable: true, live: false }), true)
  assert.equal(canDragTableCard(emptyDeck, { editable: true, live: false }), false)
  assert.equal(canDragTableCard(oppTable, { editable: true, live: false }), true)
  assert.equal(canDragTableCard(oppFaceDown, { editable: true, live: false }), false)
  assert.equal(canDragTableCard(oppHiddenHand, { editable: true, live: false }), false)

  // Read-only (spectator / companion): nothing is draggable.
  assert.equal(canDragTableCard(ownDeck, { editable: false, live: true }), false)
  assert.equal(canDragTableCard(ownDeck, { editable: false, live: false }), false)
})

test('liveCardMoves builds deck-to-battlefield and deck-to-zone moves for the top library card', () => {
  const game = {
    meId: 8,
    players: [
      { id: 8, deck: 52 },
      { id: 21, deck: 50 },
      { id: 0, deck: 48 },
      { id: 5, deck: 45 },
    ],
    cards: [],
  }
  const ownDeck = { uid: 'deck0', zone: 'deck', side: 0, count: 52, hidden: true }
  const oppDeck = { uid: 'deck1', zone: 'deck', side: 1, count: 50, hidden: true }

  // Drop onto own battlefield at a specific grid position (Permanents row, center column).
  const ownSeat = seatAt(0, 4)
  const ownPoint = { x: ownSeat.x, z: ownSeat.z }
  const ownTarget = dropTargetAt(game, ownPoint)
  assert.deepEqual(ownTarget, { side: 0, zone: 'table' })
  assert.deepEqual(liveCardMoves(game, [ownDeck], ownTarget, ownPoint), [
    { startPlayerId: 8, startZone: 'deck', cardId: 0, targetPlayerId: 8, targetZone: 'table', x: 6, y: 1 },
  ])

  // Drop onto own battlefield Lands row honors the dropped row and column.
  const landPoint = { x: ownSeat.x, z: ownSeat.z + ownSeat.sign * ownSeat.scale * 1.85 }
  assert.deepEqual(liveCardMoves(game, [ownDeck], { side: 0, zone: 'table' }, landPoint), [
    { startPlayerId: 8, startZone: 'deck', cardId: 0, targetPlayerId: 8, targetZone: 'table', x: 6, y: 2 },
  ])

  // Drop onto opponent battlefield (including player ID 0) and opponent portrait (point = null).
  const oppSeat = seatAt(2, 4)
  const oppPoint = { x: oppSeat.x, z: oppSeat.z - oppSeat.sign * oppSeat.scale * 1.85 }
  assert.deepEqual(liveCardMoves(game, [ownDeck], { side: 2, zone: 'table' }, oppPoint), [
    { startPlayerId: 8, startZone: 'deck', cardId: 0, targetPlayerId: 0, targetZone: 'table', x: 6, y: 0 },
  ])
  assert.deepEqual(liveCardMoves(game, [ownDeck], { side: 2, zone: 'table' }, null), [
    { startPlayerId: 8, startZone: 'deck', cardId: 0, targetPlayerId: 0, targetZone: 'table', x: -1, y: 0 },
  ])

  // Drop onto own graveyard, exile, command zone, or hand.
  for (const zone of ['grave', 'rfg', 'stack', 'hand']) {
    assert.deepEqual(liveCardMoves(game, [ownDeck], { side: 0, zone }), [
      { startPlayerId: 8, startZone: 'deck', cardId: 0, targetPlayerId: 8, targetZone: zone, x: 0, y: 0 },
    ])
  }

  // Dropping back onto deck, onto opponent non-table zones, dragging opponent deck, or empty deck produce no move.
  assert.deepEqual(liveCardMoves(game, [ownDeck], { side: 0, zone: 'deck' }), [])
  for (const zone of ['hand', 'grave', 'rfg', 'stack', 'deck']) {
    assert.deepEqual(liveCardMoves(game, [ownDeck], { side: 2, zone }), [])
  }
  assert.deepEqual(liveCardMoves(game, [oppDeck], { side: 0, zone: 'table' }, ownPoint), [])
  const emptyGame = { ...game, players: [{ id: 8, deck: 0 }, ...game.players.slice(1)] }
  assert.deepEqual(liveCardMoves(emptyGame, [ownDeck], { side: 0, zone: 'table' }, ownPoint), [])
})

test('stacked and overlapping battlefield cards never share colliding heights across arrival orders and seats', () => {
  const assertNoBattlefieldZFighting = (positions, label) => {
    const table = positions.filter((p) => p.card.zone === 'table')
    const boxOf = (p) => {
      const c = Math.abs(Math.cos(p.yaw || 0))
      const s = Math.abs(Math.sin(p.yaw || 0))
      return {
        halfX: 0.5 * (1.62 * c + 2.265 * s) * p.scale,
        halfZ: 0.5 * (2.265 * c + 1.62 * s) * p.scale,
      }
    }
    for (let i = 0; i < table.length; i++) {
      const a = table[i]
      const ba = boxOf(a)
      for (let j = i + 1; j < table.length; j++) {
        const b = table[j]
        const bb = boxOf(b)
        const overlaps =
          Math.abs(a.x - b.x) < ba.halfX + bb.halfX && Math.abs(a.z - b.z) < ba.halfZ + bb.halfZ
        if (!overlaps) continue
        const minPhysicalGap = 0.0585 * Math.max(a.scale, b.scale)
        assert.ok(
          Math.abs(a.y - b.y) > minPhysicalGap,
          `${label}: overlapping cards ${a.card.uid} (y=${a.y}) and ${b.card.uid} (y=${b.y}) gap ${Math.abs(a.y - b.y)} <= ${minPhysicalGap}`,
        )
      }
    }
  }

  // Exact regression: sub 1 arriving before sub 0 (and reverse 2, 1, 0) previously produced identical y = sub + level.
  for (const total of [2, 4, 8]) {
    const players = Array.from({ length: total }, () => ({ deck: 60 }))
    const cards = [
      { uid: 'col1-sub1', side: 0, zone: 'table', gx: 4, gy: 2, tapped: true },
      { uid: 'col1-sub0', side: 0, zone: 'table', gx: 3, gy: 2, tapped: true },
      { uid: 'col2-sub2', side: 0, zone: 'table', gx: 8, gy: 2, tapped: true },
      { uid: 'col2-sub1', side: 0, zone: 'table', gx: 7, gy: 2, tapped: true },
      { uid: 'col2-sub0', side: 0, zone: 'table', gx: 6, gy: 2, tapped: true },
      // Duplicate subposition in the same cell
      { uid: 'col3-a', side: 0, zone: 'table', gx: 9, gy: 2, cardId: 10, tapped: true },
      { uid: 'col3-b', side: 0, zone: 'table', gx: 9, gy: 2, cardId: 20, tapped: true },
      // Cross-column tapped overlap (col 0 sub 2 next to col 1 sub 0)
      { uid: 'cross-left', side: 0, zone: 'table', gx: 2, gy: 1, tapped: true },
      { uid: 'cross-right', side: 0, zone: 'table', gx: 3, gy: 1, tapped: true },
      // Cross-row overlap (row 0 sub 2 above row 1 sub 0)
      { uid: 'row0-sub2', side: 0, zone: 'table', gx: 2, gy: 0, tapped: false },
      { uid: 'row1-sub0', side: 0, zone: 'table', gx: 0, gy: 1, tapped: false },
      // Attachment overlapping adjacent row card
      { uid: 'host', side: 0, zone: 'table', gx: 12, gy: 0, tapped: false },
      { uid: 'aura1', side: 0, zone: 'table', gx: -1, gy: 0, parent: 'host' },
      { uid: 'aura2', side: 0, zone: 'table', gx: -1, gy: 0, parent: 'host' },
      { uid: 'below-host', side: 0, zone: 'table', gx: 12, gy: 1, tapped: false },
    ]
    const { positions } = layout({ players, cards })
    const byUid = new Map(positions.map((p) => [p.card.uid, p]))
    assert.ok(byUid.get('col1-sub0').y < byUid.get('col1-sub1').y, `${total}p sub 0 sits under sub 1`)
    assert.ok(
      byUid.get('col2-sub0').y < byUid.get('col2-sub1').y &&
        byUid.get('col2-sub1').y < byUid.get('col2-sub2').y,
      `${total}p sub 0 < sub 1 < sub 2`,
    )
    assert.ok(byUid.get('col3-a').y < byUid.get('col3-b').y, `${total}p duplicate sub stacks cleanly`)
    assertNoBattlefieldZFighting(positions, `${total}p grid`)
  }

  // Practice/world cards placed side-by-side at equal lift and then tapped stay separated.
  const practice = {
    players: [{ deck: 60 }, { deck: 60 }],
    cards: [
      { uid: 'w0', side: 0, zone: 'table', world: true, x: 0, z: 2, lift: 0.075, scale: 0.8, tapped: true },
      { uid: 'w1', side: 0, zone: 'table', world: true, x: 1.5, z: 2, lift: 0.075, scale: 0.8, tapped: true },
    ],
  }
  assertNoBattlefieldZFighting(layout(practice).positions, 'practice tapped overlap')
})

test('layout renders revealed library top cards face-up and Practice top-card visibility respects seat rotation', () => {
  const game = {
    players: [
      {
        id: 1,
        deck: 40,
        alwaysRevealTopCard: false,
        alwaysLookAtTopCard: true,
        deckTop: { name: 'Sol Ring', print: 'pid-sol', pt: '' },
      },
      {
        id: 2,
        deck: 40,
        alwaysRevealTopCard: false,
        alwaysLookAtTopCard: false,
        deckTop: null,
      },
    ],
    cards: [],
  }
  const { positions } = layout(game)
  const deck0 = positions.find((p) => p.card.uid === 'deck0')?.card
  const deck1 = positions.find((p) => p.card.uid === 'deck1')?.card
  assert.equal(deck0.hidden, false)
  assert.equal(deck0.name, 'Sol Ring')
  assert.equal(deck0.alwaysLookAtTopCard, true)
  assert.equal(deck1.hidden, true)
  assert.equal(deck1.name, undefined)

  // Practice mode: private look hides on seat rotation; always reveal stays visible across seats.
  let seq = 0
  const deckA = {
    name: 'Seat A',
    main: Array.from({ length: 12 }, (_, i) => ({ name: `Card A${i}`, count: 1 })),
    side: [{ name: 'Cmd A', count: 1 }],
  }
  const deckB = {
    name: 'Seat B',
    main: Array.from({ length: 12 }, (_, i) => ({ name: `Card B${i}`, count: 1 })),
    side: [{ name: 'Cmd B', count: 1 }],
  }
  const pg = startPractice([deckA, deckB], () => 'u' + seq++, 2)
  pg.players[0].alwaysLookAtTopCard = true
  pg.players[1].alwaysRevealTopCard = true
  syncPracticeDeckTops(pg)
  assert.equal(pg.players[0].deckTop.name, pg.players[0].stock.at(-1).name)
  assert.equal(pg.players[1].deckTop.name, pg.players[1].stock.at(-1).name)

  rotatePractice(pg)
  // Seat A moved to side 1 -> private look hides its deckTop; Seat B moved to side 0 -> alwaysReveal keeps its deckTop.
  assert.equal(pg.players[0].name, 'Seat B')
  assert.equal(pg.players[0].deckTop.name, pg.players[0].stock.at(-1).name)
  assert.equal(pg.players[1].name, 'Seat A')
  assert.equal(pg.players[1].deckTop, null)
})
