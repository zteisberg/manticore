export function phoneHand(width, height, count, barWidth, barHeight) {
  if (!count || (width > 720 && height > 500)) return null
  const landscape = width > height
  const side = landscape && width - barWidth - 40 >= 300
  const available = Math.max(1, width - (side ? barWidth + 30 : 0) - 16)
  const card = Math.min(available, landscape ? Math.max(50, Math.min(66, height * 0.235)) : 82)
  const overflow = card + (count - 1) * 44 > available
  const room = Math.max(card, available - (overflow ? 72 : 0))
  const visible = Math.min(count, 1 + Math.floor((room - card) / 44))
  const step = Math.min(card * 0.88, (room - card) / Math.max(1, visible - 1))
  const center = Math.min(width / 2, 8 + available - (card + step * (visible - 1)) / 2 - (overflow ? 36 : 0))
  return { visible, step, card, center, bottom: side ? 5 : barHeight + 7, height, width }
}
