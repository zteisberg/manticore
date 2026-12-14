// Demo faces already include their printed stats. Keep pile counts and hands free of extra labels.
function usesPtBadge(card) {
  return (
    card &&
    !card.hidden &&
    !card.faceDown &&
    card.art == null &&
    (card.zone === 'table' || card.zone === 'stack')
  )
}

// Tokens and manual AttrPT values take precedence. Clearing an override restores the printed P/T.
export function effectiveCardPt(card, meta) {
  if (!card || card.hidden || card.faceDown) return ''
  return String(card.pt ?? '').trim() || String(meta?.pt ?? '').trim()
}

export function tableCardBadgePt(card, meta) {
  return usesPtBadge(card) ? effectiveCardPt(card, meta) : ''
}

export function tableMetaTargets(cards) {
  return cards.filter((card) => usesPtBadge(card) && card.name?.trim() && !effectiveCardPt(card))
}
