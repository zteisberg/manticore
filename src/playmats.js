// Only the selected scene needs its full-size artwork. Felt is woven at runtime.
export const playmats = [
  { id: 'classic', name: 'Astrolabe', image: 'board.webp' },
  { id: 'hollow', name: 'Ghostlight', image: 'playmats/hollow.webp' },
  { id: 'tides', name: 'Corsair’s Chart', image: 'playmats/tides.webp' },
  { id: 'meadow', name: 'Summer Mill', image: 'playmats/meadow.webp' },
  { id: 'caldera', name: 'Caldera', image: 'playmats/caldera.webp' },
  { id: 'frost', name: 'Frostfall', image: 'playmats/frost.webp' },
  { id: 'slate', name: 'Slate', color: '#353944' },
  { id: 'navy', name: 'Navy', color: '#203956' },
  { id: 'pine', name: 'Pine', color: '#1c493d' },
  { id: 'wine', name: 'Wine', color: '#592a3b' },
]
const key = 'manticore:playmat'
const gridKey = 'manticore:playmatGrid'

export function loadPlaymat(storage) {
  try {
    const id = (storage ?? localStorage).getItem(key)
    return playmats.find((mat) => mat.id === id) ?? playmats[0]
  } catch {
    return playmats[0]
  }
}

export function loadPlaymatGrid(storage) {
  try {
    return (storage ?? localStorage).getItem(gridKey) !== '0'
  } catch {
    return true
  }
}

export function savePlaymatGrid(enabled, storage) {
  try {
    ;(storage ?? localStorage).setItem(gridKey, enabled ? '1' : '0')
    return true
  } catch {
    return false
  }
}

export function setupPlaymats(picker, current, select) {
  const status = picker.querySelector('[role="status"]')
  const inputs = new Map()
  for (const mat of playmats) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'radio'
    input.name = 'playmat'
    input.value = mat.id
    input.checked = mat === current
    inputs.set(mat, input)
    if (mat.color) label.style.backgroundColor = mat.color
    else label.style.backgroundImage = `url("playmats/${mat.id}-small.webp")`
    const name = document.createElement('span')
    name.textContent = mat.name
    label.append(input, name)
    picker.querySelector(mat.color ? '.felt-mats' : '.scene-mats').append(label)
    input.onchange = async () => {
      status.textContent = mat.image ? 'Loading ' + mat.name + '…' : ''
      try {
        if (!(await select(mat))) return
      } catch {
        inputs.get(current).checked = true
        status.textContent = 'Could not load ' + mat.name + '. Try again.'
        return
      }
      current = mat
      status.textContent = ''
      try {
        localStorage.setItem(key, mat.id)
      } catch {
        status.textContent = 'Storage unavailable. Playmat applied for this session only.'
      }
    }
  }
}
