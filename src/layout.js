import { defaultBoard } from './board-layout.js'

export const handRenderLimit = 28
const handFanLimit = 15
export function needsHandScreen(width, height, count) {
  return width <= 720 || height <= 500 || count > handFanLimit
}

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
export const BOARD_CENTER_Z = -0.55
export function boardCenterZ(total = 2) {
  return BOARD_CENTER_Z
}
export function seatAt(side, total) {
  if (total <= 2)
    return {
      x: 0,
      z: side ? BOARD_CENTER_Z - 2.85 : BOARD_CENTER_Z + 2.85,
      sign: side ? -1 : 1,
      edge: -1,
      scale: 1,
      top: side ? 28 : 71,
    }
  const rows = Math.ceil(total / 2)
  const solo = total % 2 === 1 && side === 0
  const left = side < rows
  const row = left ? rows - 1 - side : side - rows
  const sign = row < rows / 2 ? -1 : 1
  const z =
    rows === 2
      ? sign > 0
        ? solo
          ? 2.225
          : 2.15
        : -3.25
      : BOARD_CENTER_Z + ((row + 0.5) / rows - 0.5) * 10.6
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
// The seat frame surrounds the battlefield and its pile columns together.
export function seatFrame(game, seat, side) {
  const total = game.players.length
  const active = game.started !== false && game.active === side
  if (total <= 2) return active ? { active, x: seat.x, width: 19.6, height: 5.68 } : null
  // Keep the center gap fixed and extend the outside edge past the widest pile column.
  const outer = Math.max(4.365, 9.65 * seat.scale)
  const inner = seat.solo ? outer : 4.365
  return {
    active,
    x: seat.x + seat.edge * ((outer - inner) / 2),
    width: outer + inner,
    height: total <= 4 ? Math.min(5.1, 8.92 * seat.scale) : 10.2 / Math.ceil(total / 2),
  }
}
function columnWidth(seat, multi) {
  return !multi ? 2.05 : seat.solo ? 2.04 : 2.1
}
export function fieldOffset(side, total, board = defaultBoard) {
  if (side !== 0 || board.left === 2) return 0
  const seat = seatAt(side, total)
  return (board.left - 2) * columnWidth(seat, total > 2) * seat.scale
}

function seatPiles(seat, multi, front, board = defaultBoard) {
  const { sign, x: cx, z: cz, scale: s, edge } = seat
  if (front) {
    // Keep the original outside edges even when all columns are on one side.
    const left = !multi ? -8.53 : seat.solo ? -8.55 : -8.45
    const step = columnWidth(seat, multi)
    const right = multi ? 6.35 : 7.18
    const piles = {}
    for (let col = 0; col < 3; col++) {
      const x = cx + (col < board.left ? left + col * step : right - (2 - col) * step) * s
      const zones = board.slots.slice(col * 3, col * 3 + 3)
      // Three rows need smaller cards. Preserve full sizes for sparse columns.
      const dense = Boolean(zones[1] && (zones[0] || zones[2]))
      const open = zones.filter(Boolean).length === 1
      const rows = dense ? [-1.83, 0, 1.83] : multi ? [-1.1, 0, 1.62] : [-1.15, 0, 1.5]
      zones.forEach((zone, row) => {
        if (zone) piles[zone] = { x, z: cz + rows[row] * s, dense, open }
      })
    }
    return piles
  }
  if (!multi) {
    const leftX = -6.48
    const upperZ = cz - sign * 1.15
    const lowerZ = cz + sign * 1.5
    return {
      deck: { x: 7.74, z: lowerZ },
      grave: { x: leftX, z: upperZ },
      rfg: { x: leftX, z: lowerZ },
      stack: { x: leftX - 2.05, z: upperZ, open: true },
    }
  }
  const upperZ = cz - sign * 1.1 * s
  const lowerZ = cz + sign * 1.62 * s
  const outerX = cx + edge * 6.35 * s
  const innerX = cx - edge * 6.35 * s
  return {
    deck: { x: innerX, z: lowerZ },
    grave: { x: outerX, z: upperZ },
    rfg: { x: outerX, z: lowerZ },
    stack: { x: cx + edge * 8.45 * s, z: upperZ, open: true },
  }
}
function commandZoneSpan(spot, seat, multi) {
  const { sign, z: cz, scale: s } = seat
  // Fan partners toward the middle so a back-row command zone stays on the mat.
  const direction = spot.z > cz ? -1 : 1
  if (!spot.open) {
    const compact = (spot.dense ? 0.25 : 0.55) * s
    return { direction, maxPair: compact, maxFan: compact }
  }
  const a = cz - sign * (multi ? 1.1 : 1.15) * s
  const b = cz + sign * (multi ? 1.62 : 1.5) * s
  const limit = direction > 0 ? Math.max(a, b) : Math.min(a, b)
  const available = Math.max(0.55 * s, Math.abs(limit - spot.z))
  return {
    direction,
    maxPair: Math.min(2.15 * s, available),
    maxFan: Math.min(2.35 * s, available),
  }
}

// A viewer's seat rotation changes the order of the incoming cards. Resolve
// attachments across the whole battlefield before measuring any one seat.
function battlefield(cards) {
  const field = cards.filter((c) => c.zone === 'table')
  const ids = new Set(field.map((c) => c.uid))
  const children = new Map()
  for (const card of field) {
    if (card.parent == null || !ids.has(card.parent)) continue
    if (!children.has(card.parent)) children.set(card.parent, [])
    children.get(card.parent).push(card)
  }

  for (const group of children.values()) {
    group.sort((a, b) => a.ownerId - b.ownerId || a.cardId - b.cardId)
  }

  const stacks = new Map()
  const attached = new Set()
  // Only walk from roots. Cycles have no root and keep their grid positions.
  for (const host of field) {
    if (!children.has(host.uid) || ids.has(host.parent)) continue
    const stack = [...children.get(host.uid)]
    for (let i = 0; i < stack.length; i++) {
      const { uid } = stack[i]
      attached.add(uid)
      if (children.has(uid)) stack.push(...children.get(uid))
    }
    stacks.set(host.uid, stack)
  }
  return { hosts: field.filter((c) => !attached.has(c.uid)), stacks }
}

export const MAX_GRID_COL = 24
const RIGHT_EDGE_EXPAND_PAD = 0.38

function fieldGrid(hosts, side, multi) {
  const field = hosts.filter((c) => c.side === side)
  const width = Math.max(5, ...field.map((c) => Math.floor((c.gx || 0) / 3) + 1))
  const step = Math.min(2.3, (multi ? 10.55 : 11.15) / width)
  return { field, width, step }
}

export function fieldGridWidth(game, side) {
  const total = Math.max(2, game.players.length)
  return fieldGrid(battlefield(game.cards).hosts, side, total > 2).width
}

function battlefieldRow(seat, z) {
  return Math.max(0, Math.min(2, Math.round((z - seat.z) / (seat.sign * seat.scale * 1.85) + 1)))
}

export function battlefieldExpandTarget(game, side, p, board, excludeUids = null) {
  if (!p || !game?.players?.length || side < 0 || side >= game.players.length) return null
  const total = Math.max(2, game.players.length)
  const multi = total > 2
  const seat = seatAt(side, total)
  const frame = battlefieldFrame(seat, side, total, board)
  if (Math.abs(p.z - frame.z) > frame.halfH) return null
  const { field, width, step } = fieldGrid(battlefield(game.cards).hosts, side, multi)
  if (width > MAX_GRID_COL) return null
  const lastCol = width - 1
  const gy = battlefieldRow(seat, p.z)
  const lastColOccupied = field.some(
    (c) =>
      c.gx != null &&
      Math.floor(Math.max(0, c.gx) / 3) === lastCol &&
      Math.max(0, Math.min(2, c.gy ?? 0)) === gy &&
      (!excludeUids || !excludeUids.has(c.uid)),
  )
  if (!lastColOccupied) return null
  const lastColX = frame.x + lastCol * 0.5 * step * seat.scale
  const rightX = frame.x + frame.halfW
  const minX = (lastColX + rightX) * 0.5
  const maxX = rightX + RIGHT_EDGE_EXPAND_PAD * seat.scale
  if (p.x < minX || p.x > maxX) return null
  return {
    side,
    col: width,
    gx: width * 3,
    gy,
    width,
    frame,
    edgeX: rightX,
    rowZ: seat.z + seat.sign * (gy - 1) * 1.85 * seat.scale,
    scale: seat.scale,
  }
}

const CARD_BOX_W = 1.68
const CARD_BOX_H = 2.32
const CARD_CLEARANCE = 0.082

function cardBounds(p) {
  const c = Math.abs(Math.cos(p.yaw || 0))
  const s = Math.abs(Math.sin(p.yaw || 0))
  return {
    halfX: 0.5 * (CARD_BOX_W * c + CARD_BOX_H * s) * p.scale,
    halfZ: 0.5 * (CARD_BOX_H * c + CARD_BOX_W * s) * p.scale,
  }
}

function separateBattlefield(positions, attachedPos) {
  const attachedSet = new Set()
  for (const children of attachedPos.values()) {
    for (const child of children) attachedSet.add(child)
  }
  const bundles = []
  positions.forEach((pos, index) => {
    if (pos.card.zone !== 'table' || attachedSet.has(pos)) return
    const items = [pos, ...(attachedPos.get(pos) || [])]
    const entries = items.map((item) => ({ pos: item, box: cardBounds(item) }))
    let minY = Infinity
    for (const item of items) {
      if (item.y < minY) minY = item.y
    }
    bundles.push({
      host: pos,
      entries,
      minY,
      hasAttachments: attachedPos.has(pos),
      index,
    })
  })
  bundles.sort(
    (a, b) =>
      a.minY - b.minY ||
      Number(a.hasAttachments) - Number(b.hasAttachments) ||
      (a.host.card.side ?? 0) - (b.host.card.side ?? 0) ||
      a.host.z - b.host.z ||
      a.host.x - b.host.x ||
      a.index - b.index,
  )
  const placed = []
  for (const bundle of bundles) {
    let shift = 0
    let changed = true
    while (changed) {
      changed = false
      for (const { pos: a, box: fa } of bundle.entries) {
        const ay = a.y + shift
        for (const { pos: b, box: fb } of placed) {
          if (Math.abs(a.x - b.x) >= fa.halfX + fb.halfX || Math.abs(a.z - b.z) >= fa.halfZ + fb.halfZ)
            continue
          const gap = CARD_CLEARANCE * Math.max(a.scale, b.scale)
          if (Math.abs(ay - b.y) < gap - 1e-7) {
            const nextShift = b.y + gap - a.y
            if (nextShift > shift + 1e-9) {
              shift = nextShift
              changed = true
            }
          }
        }
      }
    }
    if (shift > 0) {
      for (const { pos } of bundle.entries) pos.y += shift
    }
    for (const entry of bundle.entries) placed.push(entry)
  }
}

export function layout(game, board) {
  const total = game.players.length,
    multi = total > 2,
    positions = [],
    seats = []
  const { hosts, stacks } = battlefield(game.cards)
  function add(card, x, z, y = 0.075, yaw = 0, scale = 1, tilt = 0) {
    const pos = { card, x, y, z, yaw, scale, tilt }
    positions.push(pos)
    return pos
  }
  for (let side = 0; side < total; side++) {
    const seat = seatAt(side, total),
      { sign, z: cz, scale: s } = seat,
      offset = fieldOffset(side, total, board),
      cx = seat.x + offset
    seats.push(seat)
    const p = game.players[side],
      front = side === 0
    const cards = game.cards.filter((c) => c.side === side)
    const hand = cards.filter((c) => c.zone === 'hand')
    const piles = seatPiles(seat, multi, front, board)
    if (p.deck) {
      const top = p.deckTop?.name ? p.deckTop : null
      add(
        top
          ? {
              uid: 'deck' + side,
              zone: 'deck',
              side,
              ownerId: p.id,
              count: p.deck,
              hidden: false,
              name: top.name,
              print: top.print || '',
              pt: top.pt || '',
              alwaysRevealTopCard: Boolean(p.alwaysRevealTopCard),
              alwaysLookAtTopCard: Boolean(p.alwaysLookAtTopCard),
            }
          : {
              uid: 'deck' + side,
              zone: 'deck',
              side,
              ownerId: p.id,
              count: p.deck,
              hidden: true,
              alwaysRevealTopCard: Boolean(p.alwaysRevealTopCard),
              alwaysLookAtTopCard: Boolean(p.alwaysLookAtTopCard),
            },
        piles.deck.x,
        piles.deck.z,
        (0.09 + Math.min(p.deck * 0.014, piles.deck.dense ? 0.42 : 0.98)) * s,
        0.04 * sign,
        s * (piles.deck.dense ? 0.72 : 0.94),
      )
    }
    for (const zone of ['grave', 'rfg']) {
      const pile = cards.filter((c) => c.zone === zone)
      const count = p[zone] ?? pile.length
      if (!count) continue
      const top = pile[0] || { uid: zone + 'back' + side, side, zone, hidden: true }
      const spot = piles[zone]
      add(
        { ...top, count },
        spot.x,
        spot.z,
        (0.083 + Math.min(0.3, count * 0.016)) * s,
        -sign * 0.06,
        s * (spot.dense ? 0.72 : 0.78),
      )
    }
    if (front || !multi) {
      // The full hand count stays in the HUD even when a draw creates a huge pile.
      const visible = hand.slice(-handRenderLimit)
      visible.forEach((card, i) => {
        const u = i - (visible.length - 1) * 0.5
        const x = u * Math.min(front ? 1.25 : 0.87, (front ? 8.7 : 5.9) / Math.max(1, visible.length))
        add(
          card,
          front ? x : x - 5.55,
          front ? 6.72 + x * x * 0.036 : -7.38 - x * x * 0.048,
          (front ? 0.84 : 0.25) + (front ? visible.length - 1 - i : i) * Math.min(0.054, 1 / visible.length),
          -x * (front ? 0.075 : 0.12),
          front ? 1.08 : 0.75,
          front ? 0.48 : 0.06,
        )
      })
    }
    const { field, width, step } = fieldGrid(hosts, side, multi)
    // Order each grid cell by subposition before assigning heights so
    // out-of-order arrivals (e.g. sub 1 before sub 0) never share the same y.
    const cells = new Map()
    field.forEach((c, index) => {
      if (c.world || c.gx == null) return
      const col = Math.floor(Math.max(0, c.gx) / 3)
      const sub = Math.max(0, c.gx) % 3
      const row = Math.max(0, Math.min(2, c.gy))
      const k = col + '-' + row
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push({ card: c, sub, index })
    })
    const levels = new Map()
    for (const group of cells.values()) {
      group.sort(
        (a, b) =>
          a.sub - b.sub ||
          (a.card.ownerId ?? 0) - (b.card.ownerId ?? 0) ||
          (a.card.cardId ?? 0) - (b.card.cardId ?? 0) ||
          a.index - b.index,
      )
      let level = 0
      for (const { card } of group) {
        levels.set(card, level)
        level += 1 + (stacks.get(card.uid)?.length || 0)
      }
    }
    for (const c of field) {
      if (c.world || (!multi && c.gx == null)) {
        add(c, c.x + offset, c.z, c.lift, c.tapped ? -Math.PI / 2 : 0, c.scale ?? 1)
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
      const level = levels.get(c) || 0
      const dx = (col - (width - 1) * 0.5) * step + sub * step * 0.17
      const z = cz + sign * ((row - 1) * 1.85 + 0.24 * sub) * s
      add(
        c,
        cx + dx * s,
        z,
        0.069 + level * 0.085 * s,
        c.tapped ? -Math.PI / 2 : 0,
        Math.min(0.79, step * 0.42) * s,
      )
    }
    const stack = cards.filter((c) => c.zone === 'stack')
    if (game.commander) {
      const spot = piles.stack
      const { direction, maxPair, maxFan } = commandZoneSpan(spot, seat, multi)
      const span = stack.length === 2 ? maxPair : maxFan
      const spread = span / Math.max(1, stack.length - 1)
      const size = spot.dense ? (stack.length > 1 ? 0.64 : 0.72) : 0.84
      stack.forEach((c, i) => {
        const layer = direction > 0 ? i : stack.length - 1 - i
        add(c, spot.x, spot.z + direction * spread * i, 0.085 + layer * 0.09 * s, 0, size * s)
      })
    } else {
      stack.forEach((c, i) =>
        add(c, cx + (0.4 * i - 1) * s, cz - sign * 2.58 * s, 0.62 + i * 0.091, 0, 0.91 * s),
      )
    }
  }
  // Raise the host so even the lowest attachment clears the mat. Limit
  // the fan to keep large stacks from spreading across adjacent cards.
  const attachedPos = new Map()
  for (const host of positions) {
    const stack = stacks.get(host.card.uid)
    if (!stack) continue
    const layer = 0.085 * host.scale
    const spread = Math.min(1, 2 / stack.length) * host.scale
    host.y += stack.length * layer
    const children = []
    stack.forEach((card, i) => {
      const depth = i + 1
      children.push(
        add(
          card,
          host.x - 0.4 * spread * depth,
          host.z + 0.22 * spread * depth,
          host.y - layer * depth,
          card.tapped ? -Math.PI / 2 : 0,
          host.scale * 0.96,
        ),
      )
    })
    attachedPos.set(host, children)
  }
  separateBattlefield(positions, attachedPos)
  return { positions, seats }
}
export function seatPileSpots(game, side = 0, board) {
  const total = Math.max(2, game.players.length)
  const multi = total > 2
  const seat = seatAt(side, total)
  const piles = seatPiles(seat, multi, side === 0, board)
  const zones = ['deck', 'grave', 'rfg']
  if (game.commander) zones.push('stack')
  return zones.map((zone) => ({ zone, ...piles[zone], scale: seat.scale }))
}
// Match the playmat frames, independently of which cards are on the table.
export function battlefieldFrame(seat, side, total, board) {
  return {
    x: seat.x + fieldOffset(side, total, board),
    z: seat.z,
    halfW: (total > 2 ? 5.18 : 5.55) * seat.scale,
    halfH: 2.75 * seat.scale,
  }
}

export function boardFootprint(game, seats, board) {
  return seats.map((seat, side) => {
    const field = battlefieldFrame(seat, side, seats.length, board)
    const points = seatPileSpots(game, side, board)
    for (const x of [field.x - field.halfW, field.x + field.halfW]) {
      for (const z of [field.z - field.halfH, field.z + field.halfH]) points.push({ x, z })
    }
    return { ...field, points }
  })
}

// null keeps the regular HUD. Cropped views return the viewed seat, or -1 between battlefields.
export function summaryFocus(footprint, project, target, compact) {
  if (footprint.length < 2) return null
  // Leave a small margin when expanding so a slight pinch won't flicker.
  const limit = compact ? 0.97 : 1
  const outside = (point) => {
    const { x, y, z } = project(point)
    return Math.abs(x) > limit || Math.abs(y) > limit || Math.abs(z) > 1
  }
  if (!footprint.some((field) => field.points.some(outside))) return null
  return footprint.findIndex(
    ({ x, z, halfW, halfH }) => Math.abs(target.x - x) <= halfW && Math.abs(target.z - z) <= halfH,
  )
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
export function dropTargetAt(game, p, under = null, board, excludeUids = null) {
  const total = Math.max(1, game.players.length)
  if (
    under &&
    Number.isInteger(under.side) &&
    under.side >= 0 &&
    under.side < total &&
    (under.zone === 'hand' ||
      under.zone === 'deck' ||
      under.zone === 'grave' ||
      under.zone === 'rfg' ||
      (game.commander && under.zone === 'stack'))
  ) {
    return { side: under.side, zone: under.zone }
  }
  if (isHandDrop(game, p)) return { side: 0, zone: 'hand' }
  const layoutTotal = Math.max(2, total)
  for (let side = 0; side < total; side++) {
    const seat = seatAt(side, layoutTotal)
    for (const spot of seatPileSpots(game, side, board)) {
      const xPad = 1
      const zPad = spot.dense ? 0.91 : 1.3
      if (Math.abs(p.x - spot.x) > xPad * spot.scale) continue
      if (spot.zone === 'stack' && spot.open) {
        const { direction, maxPair } = commandZoneSpan(spot, seat, layoutTotal > 2)
        const minZ = Math.min(spot.z, spot.z + direction * maxPair) - zPad * spot.scale
        const maxZ = Math.max(spot.z, spot.z + direction * maxPair) + zPad * spot.scale
        if (p.z >= minZ && p.z <= maxZ) return { side, zone: spot.zone }
      } else if (Math.abs(p.z - spot.z) <= zPad * spot.scale) {
        return { side, zone: spot.zone }
      }
    }
  }
  if (
    under &&
    under.zone === 'table' &&
    Number.isInteger(under.side) &&
    under.side >= 0 &&
    under.side < total
  ) {
    return { side: under.side, zone: 'table' }
  }
  // Only change control inside a battlefield. Empty space between seats is ambiguous.
  for (let side = 0; side < total; side++) {
    const seat = seatAt(side, layoutTotal)
    const frame = battlefieldFrame(seat, side, layoutTotal, board)
    if (
      p.x >= frame.x - frame.halfW &&
      p.x <= frame.x + frame.halfW + RIGHT_EDGE_EXPAND_PAD * seat.scale &&
      Math.abs(p.z - frame.z) <= frame.halfH &&
      (p.x <= frame.x + frame.halfW || battlefieldExpandTarget(game, side, p, board, excludeUids))
    )
      return { side, zone: 'table' }
  }
  return null
}
export function dropZoneAt(game, p, under = null, board, excludeUids = null) {
  return dropTargetAt(game, p, under, board, excludeUids)?.zone ?? 'table'
}
export function worldToGrid(game, side, p, board, excludeUids = null) {
  const total = Math.max(2, game.players.length)
  const multi = total > 2
  const seat = seatAt(side, total)
  const { x, scale: s } = seat
  const cx = x + fieldOffset(side, total, board)
  const gy = battlefieldRow(seat, p.z)
  const expand = battlefieldExpandTarget(game, side, p, board, excludeUids)
  if (expand) return { gx: expand.gx, gy: expand.gy }
  const { width, step } = fieldGrid(battlefield(game.cards).hosts, side, multi)
  const col = Math.max(0, Math.min(MAX_GRID_COL, Math.round((p.x - cx) / (s * step) + (width - 1) * 0.5)))
  return { gx: col * 3, gy }
}
