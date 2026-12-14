// Automatic Lands-row placement helpers when playing lands from hand.
import { fieldOffset, layout, seatAt, worldToGrid } from './layout.js'

// Battlefield grid row indices match Cockatrice/Servatrice TableZone rows:
// 0 = Frontline (creatures), 1 = Permanents (middle), 2 = Lands (back row).
export const LAND_ROW = 2

const LAND_WORD_RE = /\bland\b/i
const BASIC_LAND_NAME_RE = /^(?:snow-covered\s+)?(plains|island|swamp|mountain|forest|wastes)$/i
const DEMO_LAND_TYPE_RE = /\b(forest|plains|island|swamp|mountain|wastes|sanctuary|waterfall)\b/i

export function isLandCard(card, meta = null) {
  if (!card || card.hidden || card.faceDown) return false
  const fullType = String(meta?.type || card?.type || '').trim()
  const front = fullType.split(' // ')[0].trim()
  if (front) {
    // Only inspect supertypes + card types (before any subtype dash) on the front face
    // so Spell // Land MDFCs stay spells and subtypes never false-positive.
    const head = front.split(/\s*[—–]\s*|\s+-\s+/)[0].trim()
    if (LAND_WORD_RE.test(head)) return true
    if (card.art != null && DEMO_LAND_TYPE_RE.test(front)) return true
    return false
  }
  const main = String(meta?.maintype || '').trim()
  if (main) return /^land$/i.test(main)
  if (meta == null) return BASIC_LAND_NAME_RE.test(String(card.name || '').trim())
  return false
}

export function shouldAutoPlaceLand(card, targetZone, { meta = null, faceDown = false } = {}) {
  if (targetZone !== 'table' || faceDown) return false
  if (!card || card.zone !== 'hand') return false
  return isLandCard(card, meta)
}

export function liveTableCoordsForPlay(card, { meta = null, faceDown = false, drop = null, x, y } = {}) {
  if (y !== undefined) return { x: x ?? -1, y }
  const autoLand = shouldAutoPlaceLand(card, 'table', { meta, faceDown })
  if (drop) {
    if (autoLand) {
      return drop.gy === LAND_ROW ? { x: drop.gx, y: LAND_ROW } : { x: -1, y: LAND_ROW }
    }
    return { x: drop.gx, y: drop.gy }
  }
  return { x: x ?? -1, y: autoLand ? LAND_ROW : 0 }
}

export function practiceLandSpot(game, side = 0, board, { excludeUid = null, extraOccupied = [] } = {}) {
  const total = Math.max(2, game.players.length)
  const multi = total > 2
  const seat = seatAt(side, total)
  const { sign, z: cz, scale: s } = seat
  const cx = seat.x + fieldOffset(side, total, board)
  const landZ = cz + sign * 1.85 * s
  const cols = 5
  const step = Math.min(2.3, (multi ? 10.55 : 11.15) / cols)
  const existing = layout(game, board)
    .positions.filter(
      (o) =>
        o.card.side === side &&
        o.card.zone === 'table' &&
        o.card.uid !== excludeUid &&
        Math.abs(o.z - landZ) < 0.925 * s,
    )
    .map((o) => ({ x: o.x, z: o.z }))
  for (const pt of extraOccupied) {
    if (pt && Math.abs(pt.z - landZ) < 0.925 * s) existing.push(pt)
  }

  for (let sub = 0; sub < 3; sub++) {
    for (let col = 0; col < cols; col++) {
      const slotX = cx + ((col - (cols - 1) * 0.5) * step + sub * step * 0.17) * s
      const slotZ = landZ + sign * 0.24 * sub * s
      const xTol = (sub === 0 ? step * 0.35 : step * 0.14) * s
      const zTol = (sub === 0 ? 0.3 : 0.18) * s
      const taken = existing.some((o) => Math.abs(o.x - slotX) < xTol && Math.abs(o.z - slotZ) < zTol)
      if (!taken) return { x: slotX, z: slotZ }
    }
  }

  const col = existing.length % cols
  const slotX = cx + ((col - (cols - 1) * 0.5) * step + 0.34 * step) * s
  return { x: slotX, z: landZ + sign * 0.48 * s }
}

export function practiceTablePointForPlay(
  game,
  card,
  p,
  { meta = null, board, isDrop = false, extraOccupied = [] } = {},
) {
  if (!shouldAutoPlaceLand(card, 'table', { meta })) return p
  if (isDrop && p && worldToGrid(game, card.side, p, board).gy === LAND_ROW) return p
  return practiceLandSpot(game, card.side, board, { excludeUid: card.uid, extraOccupied })
}
