// Local table coordinates are independent of the camera. Player zero is the
// viewing seat, remaining players run clockwise around the table.
export const accents = [
  '#67e5ca',
  '#ff8969',
  '#84bfff',
  '#d7a3ff',
  '#ffd27e',
  '#84d888',
  '#ff96c0',
  '#b3c6ed',
]
export function seatAt(side, total) {
  if (total <= 2)
    return { x: 0, z: side ? -3.2 : 2.15, sign: side ? -1 : 1, edge: -1, scale: 1, top: side ? 28 : 71 }
  const rows = Math.ceil(total / 2)
  const solo = total % 2 === 1 && side === 0
  const left = side < rows
  const row = left ? rows - 1 - side : side - rows
  const sign = row < rows / 2 ? -1 : 1
  const z = rows === 2 ? (sign > 0 ? 2.15 : -3.25) : -5.95 + ((row + 0.5) * 10.6) / rows
  const scale = solo && rows === 2 ? 0.86 : Math.min(0.555, 1.53 / rows)
  return {
    x: solo ? 0 : left ? -4.46 : 4.46,
    z,
    sign,
    edge: left ? -1 : 1,
    scale,
    top: rows === 2 ? (sign > 0 ? 70 : 29) : 13 + ((row + 0.5) * 72) / rows,
    solo,
  }
}
export function layout(game) {
  const total = game.players.length,
    multi = total > 2,
    positions = [],
    seats = [],
    byId = new Map()
  function add(card, x, z, y = 0.075, yaw = 0, scale = 1, tilt = 0) {
    const spot = { card, x, y, z, yaw, scale, tilt }
    byId.set(card.uid, spot)
    positions.push(spot)
    return spot
  }
  for (let side = 0; side < total; side++) {
    const seat = seatAt(side, total),
      { sign, x: cx, z: cz, scale: s, edge } = seat
    seats.push(seat)
    const p = game.players[side],
      front = side === 0
    const cards = game.cards.filter((c) => c.side === side)
    const hand = cards.filter((c) => c.zone === 'hand')
    const outside = multi && !seat.solo ? edge : 1
    const deckX = multi ? cx + outside * 6.35 * s : front ? 7.18 : 7.74
    const stackPos = multi ? cz + sign * 1.62 * s : front ? 3.72 : -4.72
    if (p.deck)
      add(
        { uid: 'deck' + side, zone: 'deck', side, count: p.deck, hidden: true },
        deckX,
        stackPos,
        (0.09 + Math.min(p.deck * 0.014, 0.98)) * s,
        0.04 * sign,
        s * 0.94,
      )
    for (const zone of ['grave', 'rfg']) {
      const pile = cards.filter((c) => c.zone === zone)
      const count = p[zone] ?? pile.length
      if (!count) continue
      const top = pile[0] || { uid: zone + 'back' + side, side, zone, hidden: true }
      const dx = zone === 'grave' ? deckX : multi ? cx - outside * 6.51 * s : -6.48
      add(
        { ...top, count },
        dx,
        multi ? cz - sign * 1.1 * s : sign * 1.25,
        (0.083 + Math.min(0.3, count * 0.016)) * s,
        -sign * 0.06,
        s * 0.78,
      )
    }
    if (front || !multi) {
      // The full hand count stays in the HUD even when a draw creates a huge pile.
      const visible = hand.slice(-28)
      visible.forEach((card, i) => {
        const u = i - (visible.length - 1) * 0.5
        const x = u * Math.min(front ? 1.25 : 0.87, (front ? 8.7 : 5.9) / Math.max(1, visible.length))
        add(
          card,
          front ? x : x - 5.55,
          front ? 6.72 + x * x * 0.036 : -7.38 - x * x * 0.048,
          (front ? 0.84 : 0.25) + i * Math.min(0.054, 1 / visible.length),
          -x * (front ? 0.075 : 0.12),
          front ? 1.08 : 0.75,
          front ? 0.48 : 0.06,
        )
      })
    }
    const field = cards.filter((c) => c.zone === 'table')
    const width = Math.max(5, ...field.map((c) => Math.floor((c.gx || 0) / 3) + 1))
    const step = Math.min(2.3, (multi ? 10.55 : 11.15) / width)
    const occupied = new Map()
    for (const c of field) {
      if (c.world || (!multi && c.gx == null)) {
        add(c, c.x, c.z, c.lift, c.tapped ? -Math.PI / 2 : 0, c.scale ?? 1)
        continue
      }
      if (c.gx == null) {
        add(
          c,
          cx + c.x * s * 0.995,
          cz + sign * (Math.abs(c.z) - 2.88) * s * 1.16,
          c.lift ?? 0.076,
          c.tapped ? -Math.PI / 2 : 0,
          s * 0.94,
        )
        continue
      }
      const col = Math.floor(Math.max(0, c.gx) / 3),
        sub = Math.max(0, c.gx) % 3,
        row = Math.max(0, Math.min(2, c.gy))
      const k = col + '-' + row
      const level = occupied.get(k) || 0
      occupied.set(k, level + 1)
      const dx = (col - (width - 1) * 0.5) * step + sub * step * 0.17
      const z = cz + sign * ((row - 1) * 1.85 + 0.24 * sub) * s
      add(
        c,
        cx + dx * s,
        z,
        0.069 + (sub + level) * 0.076 * s,
        c.tapped ? -Math.PI / 2 : 0,
        Math.min(0.79, step * 0.42) * s,
      )
    }
    const stack = cards.filter((c) => c.zone === 'stack')
    stack.forEach((c, i) =>
      add(c, cx + (0.4 * i - 1) * s, cz - sign * 2.58 * s, 0.62 + i * 0.091, 0, 0.91 * s),
    )
  }
  for (const pos of positions) {
    const parent = byId.get(pos.card.parent)
    if (parent) {
      pos.x = parent.x - 0.54 * parent.scale
      pos.z = parent.z + 0.36 * parent.scale
      pos.y = parent.y + 0.087
      pos.scale = parent.scale * 0.85
    }
  }
  return { positions, seats }
}
export function seatPileSpots(game, side = 0) {
  const total = Math.max(2, game.players.length)
  const multi = total > 2
  const seat = seatAt(side, total)
  const { sign, x: cx, z: cz, scale: s, edge } = seat
  const front = side === 0
  const outside = multi && !seat.solo ? edge : 1
  const deckX = multi ? cx + outside * 6.35 * s : front ? 7.18 : 7.74
  const deckZ = multi ? cz + sign * 1.62 * s : front ? 3.72 : -4.72
  const pileZ = multi ? cz - sign * 1.1 * s : sign * 1.25
  const rfgX = multi ? cx - outside * 6.51 * s : -6.48
  return [
    { zone: 'deck', x: deckX, z: deckZ, scale: s },
    { zone: 'grave', x: deckX, z: pileZ, scale: s },
    { zone: 'rfg', x: rfgX, z: pileZ, scale: s },
  ]
}
export function handDropZ(game) {
  const total = game.players.length
  const seat = seatAt(0, Math.max(2, total))
  // Sits squarely in the open channel between seat 0's back row and the hand arc.
  return Math.max(5.15, Math.min(5.95, seat.z + 2.95 * seat.scale))
}
export function isHandDrop(game, p) {
  return p.z >= handDropZ(game)
}
export function dropZoneAt(game, p, under = null) {
  if (
    under &&
    under.side === 0 &&
    (under.zone === 'deck' || under.zone === 'grave' || under.zone === 'rfg')
  ) {
    return under.zone
  }
  if (isHandDrop(game, p)) return 'hand'
  for (const spot of seatPileSpots(game, 0)) {
    if (Math.abs(p.x - spot.x) <= 1.35 * spot.scale && Math.abs(p.z - spot.z) <= 1.65 * spot.scale) {
      return spot.zone
    }
  }
  return 'table'
}
export function worldToGrid(game, side, p) {
  const total = game.players.length
  const multi = total > 2
  const { sign, x: cx, z: cz, scale: s } = seatAt(side, total)
  const field = game.cards.filter((c) => c.side === side && c.zone === 'table')
  const width = Math.max(5, ...field.map((c) => Math.floor((c.gx || 0) / 3) + 1))
  const step = Math.min(2.3, (multi ? 10.55 : 11.15) / width)
  const gy = Math.max(0, Math.min(2, Math.round((p.z - cz) / (sign * s * 1.85) + 1)))
  const col = Math.max(0, Math.min(24, Math.round((p.x - cx) / (s * step) + (width - 1) * 0.5)))
  return { gx: col * 3, gy }
}
