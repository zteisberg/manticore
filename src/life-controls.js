export function bindSeatControls({
  portrait,
  player,
  seatIndex,
  editable,
  onFocus,
  onAdjustLife,
  onModifyLife,
}) {
  const life = portrait.ownerDocument.createElement(editable ? 'button' : 'div')
  life.className = 'life'
  life.textContent = player.life
  portrait.append(life)

  portrait.title = `${player.name} · Focus seat ${seatIndex + 1}`
  portrait.onclick = (event) => {
    // The total and step buttons are positioned inside the avatar, even in the compact summary.
    if (event.target === portrait) onFocus()
  }

  if (!editable) {
    life.title = `${player.name} · Life: ${player.life}`
    return
  }

  portrait.title += ' · Middle-click to modify life'
  portrait.onmousedown = (event) => {
    if (event.button === 1) event.preventDefault()
  }
  portrait.onauxclick = (event) => {
    if (event.button !== 1) return
    event.preventDefault()
    onModifyLife()
  }

  const adjust = (event, step) => onAdjustLife(step * (event.shiftKey ? 5 : 1))
  life.type = 'button'
  life.title = 'Left-click +1 · Right-click −1 · Shift for ±5 · Middle-click to modify life'
  life.setAttribute('aria-label', `${player.name} · ${player.life} life · Gain 1 life`)
  life.onclick = (event) => adjust(event, 1)
  life.oncontextmenu = (event) => {
    event.preventDefault()
    adjust(event, -1)
  }

  for (const [cls, label, step] of [
    ['minus', '−', -1],
    ['plus', '+', 1],
  ]) {
    const btn = portrait.ownerDocument.createElement('button')
    btn.type = 'button'
    btn.className = 'life-step ' + cls
    btn.textContent = label
    btn.title = `${label}1 life (Shift for ${label}5)`
    btn.setAttribute('aria-label', `${step > 0 ? 'Gain' : 'Lose'} 1 life · ${player.name}`)
    btn.onclick = (event) => adjust(event, step)
    portrait.append(btn)
  }
}
