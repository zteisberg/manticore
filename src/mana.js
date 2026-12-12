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
