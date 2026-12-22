const canvasLimit = 512
const padX = 30
const padY = 16
const textWidth = canvasLimit - 2 * padX
const worldPerPixel = 1.5 / canvasLimit // Slightly narrower than a 1.62-unit card.
const fontSizes = [92, 72, 58, 50]

// Demo cards use `note` for flavor text. Only explicit public annotations belong on card backs.
export function cardAnnotation(card) {
  const raw = card?.art != null ? card?.annotation : card?.note
  if (typeof raw !== 'string') return ''
  if (card.zone !== 'table' && card.zone !== 'stack') return ''
  if (card.hidden && !(card.zone === 'table' && card.faceDown)) return ''
  return raw
    .trim()
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .join('\n')
}

// Try smaller type before splitting words. Stop as soon as we know the label will overflow.
function wrap(text, width, maxLines) {
  const lines = []
  for (const paragraph of text.split('\n')) {
    if (lines.length >= maxLines) return { lines, overflow: true }
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? line + ' ' + word : word
      if (width(next) <= textWidth) {
        line = next
        continue
      }
      if (line) lines.push(line)
      if (lines.length >= maxLines) return { lines, overflow: true }
      if (width(word) <= textWidth) {
        line = word
        continue
      }
      if (maxLines < fontSizes.length) return { lines, overflow: true }
      line = ''
      for (const ch of word) {
        if (line && width(line + ch) > textWidth) {
          lines.push(line)
          if (lines.length >= maxLines) return { lines, overflow: true }
          line = ''
        }
        line += ch
      }
    }
    lines.push(line)
  }
  return { lines, overflow: false }
}

export function layoutAnnotation(text, measure) {
  if (!text.trim()) return null
  for (const [index, fontSize] of fontSizes.entries()) {
    const width = (s) => measure(s, fontSize)
    const { lines, overflow } = wrap(text, width, index + 1)
    if (overflow) {
      if (index < fontSizes.length - 1) continue
      const last = Array.from(lines.pop())
      while (last.length && width(last.join('') + '…') > textWidth) last.pop()
      lines.push(last.join('').trimEnd() + '…')
    }
    const lineHeight = fontSize + 8
    const widest = Math.max(...lines.map(width))
    const canvasW = Math.min(canvasLimit, Math.max(144, Math.ceil(widest) + padX * 2))
    const canvasH = lines.length * lineHeight + padY * 2
    return {
      lines,
      fontSize,
      lineHeight,
      padX,
      padY,
      canvasW,
      canvasH,
      worldW: canvasW * worldPerPixel,
      worldH: canvasH * worldPerPixel,
    }
  }
}
