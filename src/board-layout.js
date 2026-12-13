// Slots run from front to back in each of three columns. Moving the
// battlefield changes how many of those columns sit to its left.
export const defaultBoard = Object.freeze({
  left: 2,
  slots: Object.freeze(['stack', null, null, 'grave', null, 'rfg', null, null, 'deck']),
})
const key = 'manticore:boardLayout'

export function loadBoard(storage) {
  try {
    const { left, slots } = JSON.parse((storage ?? localStorage).getItem(key)) ?? {}
    if (
      Number.isInteger(left) &&
      left >= 0 &&
      left <= 3 &&
      Array.isArray(slots) &&
      slots.length === 9 &&
      slots.filter((zone) => zone !== null).length === 4 &&
      defaultBoard.slots.every((zone) => slots.includes(zone))
    )
      return { left, slots }
  } catch {}
  return defaultBoard
}

export function saveBoard(board, storage) {
  try {
    ;(storage ?? localStorage).setItem(key, JSON.stringify(board))
    return true
  } catch {
    return false
  }
}

export function moveZone(board, from, to) {
  if (from === 'field') {
    const column = Math.floor(to / 3)
    return { ...board, left: column < board.left ? column : column + 1 }
  }
  const slots = board.slots.slice()
  ;[slots[from], slots[to]] = [slots[to], slots[from]]
  return { ...board, slots }
}
