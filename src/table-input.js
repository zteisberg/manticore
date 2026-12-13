const dragThreshold = 10

function pair(points) {
  const [a, b] = points.values()
  return {
    clientX: (a.clientX + b.clientX) / 2,
    clientY: (a.clientY + b.clientY) / 2,
    distance: Math.max(12, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
  }
}

// A touch sequence owns either one press or the camera until every finger lifts.
// In particular, never turn the trailing finger of a pinch back into a card drag.
export function bindTableInput(canvas, { start, move, finish, cancel, hold, navigate }) {
  const points = new Map()
  let press, timer, previous

  function interrupt() {
    clearTimeout(timer)
    press = previous = null
    cancel()
  }

  canvas.addEventListener('pointerdown', (e) => {
    const touch = e.pointerType === 'touch'
    if (points.size && (!touch || points.values().next().value.pointerType !== 'touch')) return
    canvas.setPointerCapture(e.pointerId)
    points.set(e.pointerId, e)
    if (points.size > 1) {
      interrupt()
      if (points.size === 2) previous = pair(points)
      return
    }
    press = e
    const canHold = start(e)
    if (touch && canHold) {
      timer = setTimeout(() => {
        press = null
        hold(e)
      }, 500)
    }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!points.has(e.pointerId)) {
      if (!points.size && e.pointerType !== 'touch') move(e)
      return
    }
    points.set(e.pointerId, e)
    if (previous) {
      const current = pair(points)
      navigate(previous, current)
      previous = current
    } else if (press) {
      const moved = Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) > dragThreshold
      if (moved) clearTimeout(timer)
      move(e, moved)
    }
  })
  function end(e) {
    if (!points.delete(e.pointerId)) return
    clearTimeout(timer)
    if (press) {
      press = null
      if (e.type === 'pointerup') finish(e)
      else cancel()
    }
    previous = points.size === 2 ? pair(points) : null
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, end)
  canvas.ownerDocument.defaultView.addEventListener('blur', () => {
    points.clear()
    interrupt()
  })
}
