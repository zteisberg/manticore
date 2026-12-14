// Cockatrice stores compact costs (2GG), while Scryfall uses braces ({2}{G}{G}).
// Leave unusual or partial costs intact rather than dropping their symbols.
export function costSymbols(cost) {
  const symbols = cost.match(/\{[^{}]+\}|\d+|[WUBRGCXYZS]/g) || []
  if (symbols.join('') !== cost) return [cost]
  return symbols.map((symbol) => (symbol.startsWith('{') ? symbol.slice(1, -1) : symbol))
}

export function showCost(container, cost = '') {
  container.title = cost
  container.replaceChildren(
    ...costSymbols(cost).map((symbol) => {
      const badge = document.createElement('span')
      badge.className = 'cost-symbol'
      badge.dataset.color = symbol
      badge.textContent = symbol
      return badge
    }),
  )
}

const PLAYER_COUNTERS = {
  w: { badge: 'W', label: 'White mana', cls: 'mana-w' },
  u: { badge: 'U', label: 'Blue mana', cls: 'mana-u' },
  b: { badge: 'B', label: 'Black mana', cls: 'mana-b' },
  r: { badge: 'R', label: 'Red mana', cls: 'mana-r' },
  g: { badge: 'G', label: 'Green mana', cls: 'mana-g' },
  x: { badge: 'C', label: 'Colorless mana', cls: 'mana-c' },
}

export function describePlayerCounter(counter, { commander = false } = {}) {
  const key = String(counter?.name || '').toLowerCase()
  if (key === 'storm') {
    return commander
      ? { badge: 'Commander Tax', label: 'Commander Tax', cls: 'mana-cmd-tax' }
      : { badge: 'S', label: 'Storm count', cls: 'mana-storm' }
  }
  if (PLAYER_COUNTERS[key]) return PLAYER_COUNTERS[key]
  return {
    badge: String(counter?.name || '#')
      .slice(0, 2)
      .toUpperCase(),
    label: counter?.name || `Counter #${counter?.id}`,
    cls: '',
  }
}

export function playerCounterRows(player, { playable = false, seatIndex = 0, commander = false } = {}) {
  const counters = Array.isArray(player?.counters) ? player.counters : []
  const editable = Boolean(playable && seatIndex === 0)
  return counters.map((counter) => {
    const info = describePlayerCounter(counter, { commander })
    const count = Number(counter.count ?? 0)
    return {
      id: counter.id,
      count,
      color: counter.color || '',
      badge: info.badge,
      label: info.label,
      cls: info.cls,
      nonzero: count !== 0,
      editable,
      title: editable
        ? `${info.label}: ${count} · Left +1 · Right −1 (Shift ±5) · Middle modify`
        : `${info.label}: ${count}`,
    }
  })
}
