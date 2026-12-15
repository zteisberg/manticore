import { MAX_GRID_COL, worldToGrid } from './layout.js'
import { liveTableCoordsForPlay } from './land-zone.js'

// A seat is local to the viewer. Commands always address the server's player ID.
export function liveCardMoves(game, cards, { side, zone }, point, board, getMeta) {
  const player = game.players[side]
  if (player?.id == null || (player.id !== game.meId && zone !== 'table')) return []
  const excludeUids = new Set(cards.map((c) => c.uid).filter((uid) => uid != null))
  const grid = zone === 'table' && point ? worldToGrid(game, side, point, board, excludeUids) : null
  const moves = []
  let col = 0
  for (const card of cards) {
    if (card.ownerId !== game.meId || (card.zone === zone && zone !== 'table')) continue
    const coords =
      zone === 'table'
        ? liveTableCoordsForPlay(card, {
            meta: getMeta?.(card),
            drop: grid && { gx: Math.min(MAX_GRID_COL * 3, grid.gx + col * 3), gy: grid.gy },
          })
        : { x: 0, y: 0 }
    // Automatic Lands-row placements don't consume a column in the row being dropped on.
    if (grid && coords.x !== -1) col++
    moves.push({
      startPlayerId: game.meId,
      startZone: card.zone,
      cardId: card.cardId,
      targetPlayerId: player.id,
      targetZone: zone,
      ...coords,
    })
  }
  return moves
}
