import { createElement, ChevronRight, Crown, Layers, Orbit, Skull, Swords, Plus, RotateCcw } from 'lucide'
import { defaultBoard, moveZone } from './board-layout.js'

const zones = {
  deck: ['Deck', Layers],
  grave: ['Graveyard', Skull],
  rfg: ['Exile', Orbit],
  stack: ['Command Zone', Crown],
  field: ['Battlefield', Swords],
}

export function setupBoardEditor(current, apply) {
  const el = (id) => document.getElementById(id)
  const dialog = el('boardDialog')
  const grid = el('boardGrid')
  const hint = el('boardHint')
  let draft, selected, drag

  function draw(focusZone) {
    grid.replaceChildren()
    const widths = ['1fr', '1fr', '1fr']
    widths.splice(draft.left, 0, '2.7fr')
    grid.style.gridTemplateColumns = widths.join(' ')
    function cell(slot, zone, column, row) {
      const b = document.createElement('button')
      const [name, icon] = zones[zone] || ['Empty', Plus]
      b.dataset.slot = slot
      b.dataset.zone = zone || ''
      b.style.gridColumn = column + 1
      b.style.gridRow = zone === 'field' ? '1 / -1' : row + 1
      const position = zone === 'field' ? '' : ', ' + ['front', 'middle', 'back'][row]
      b.setAttribute('aria-label', name + ', column ' + (column + 1) + position)
      b.append(createElement(icon))
      if (zone) b.append(name)
      grid.append(b)
      if (focusZone && zone === focusZone) b.focus({ preventScroll: true })
    }
    let slot = 0
    for (let col = 0; col <= 3; col++) {
      if (col === draft.left) {
        cell('field', 'field', col)
        continue
      }
      for (let row = 0; row < 3; row++, slot++) cell(slot, draft.slots[slot], col, row)
    }
    select(null)
  }

  function select(button) {
    selected = button
    for (const b of grid.children) {
      if (b.dataset.zone) b.setAttribute('aria-pressed', b === selected)
      b.disabled = !b.dataset.zone && !selected
    }
    hint.textContent = !button
      ? 'Move the battlefield across a column to shift all three rows together.'
      : button.dataset.zone === 'field'
        ? 'Choose a column to move the battlefield past it.'
        : 'Choose a slot for ' + zones[button.dataset.zone][0] + '.'
  }

  function place(target) {
    if (!target || target === selected) return select(null)
    if (!selected || target.dataset.zone === 'field') return select(target)
    const zone = selected.dataset.zone
    draft = moveZone(draft, selected.dataset.slot, Number(target.dataset.slot))
    draw(zone)
  }

  grid.onclick = (e) => {
    const target = e.target.closest('button')
    if (target) place(target)
  }
  grid.onpointerdown = (e) => {
    const source = e.target.closest('button')
    if (!e.isPrimary || e.button !== 0 || !source?.dataset.zone) return
    source.setPointerCapture(e.pointerId)
    drag = { source, id: e.pointerId, x: e.clientX, y: e.clientY }
  }
  function targetAt(e) {
    return document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest('#boardGrid button[data-slot]:not([data-slot="field"])')
  }
  grid.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return
      select(drag.source)
      drag.ghost = document.createElement('div')
      drag.ghost.className = 'board-ghost'
      drag.ghost.textContent = drag.source.textContent
      dialog.append(drag.ghost)
      // Transfer capture so a finished drag cannot also activate the source button.
      grid.setPointerCapture(e.pointerId)
    }
    drag.ghost.style.left = e.clientX + 'px'
    drag.ghost.style.top = e.clientY + 'px'
    const target = targetAt(e)
    for (const b of grid.children) {
      const match =
        selected.dataset.zone === 'field'
          ? target && b.style.gridColumn === target.style.gridColumn
          : b === target
      b.classList.toggle('destination', Boolean(match))
    }
  }
  function finish(e) {
    if (!drag || (e && drag.id !== e.pointerId)) return
    if (drag.ghost) {
      drag.ghost.remove()
      for (const b of grid.children) b.classList.remove('destination')
      place(e?.type === 'pointerup' ? targetAt(e) : null)
    }
    drag = null
  }
  grid.onpointerup = grid.onpointercancel = finish
  dialog.onclose = () => finish()
  el('editBoard').append(createElement(ChevronRight))
  el('editBoard').onclick = () => {
    draft = current()
    draw()
    dialog.showModal()
  }
  el('boardReset').prepend(createElement(RotateCcw))
  el('boardReset').onclick = () => {
    draft = defaultBoard
    draw()
  }
  el('boardCancel').onclick = () => dialog.close()
  el('boardSave').onclick = () => {
    dialog.close()
    apply(draft)
  }
}
