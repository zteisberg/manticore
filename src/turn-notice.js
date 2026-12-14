import { phases } from './showcase.js'

export function canControlTurn(game, playable = true) {
  return Boolean(playable && game?.active === 0 && !game?.players?.[0]?.conceded)
}

export function canPassTurn(game, playable = true) {
  return Boolean(playable && !game?.players?.[0]?.conceded)
}

export function passTurnTitle(game, playable = true) {
  if (playable && !canPassTurn(game, playable)) return `Pass turn · ${turnWaitReason(game)}`
  if (playable && !canControlTurn(game, playable)) {
    const active = game?.players?.[game.active]?.name?.trim()
    return active ? `Pass ${active}’s turn (Ctrl+Enter)` : 'Pass turn (Ctrl+Enter)'
  }
  return 'Pass turn (Ctrl+Enter)'
}

export function turnWaitReason(game) {
  if (game?.players?.[0]?.conceded) return 'You conceded'
  const active = game?.players?.[game.active]?.name?.trim()
  return active ? `${active}’s turn` : 'Not your turn'
}

export function notYourTurnToast(game) {
  if (game?.players?.[0]?.conceded) return 'You have conceded'
  const active = game?.players?.[game.active]?.name?.trim()
  return active ? `It’s not your turn · ${active}’s turn` : 'It’s not your turn'
}

// Live seats can move when a player leaves. Practice rotates the pod in place
// and increments the turn while keeping the active seat at index zero.
export function tableTransition(prev, next) {
  if (!prev || !next || prev.key !== next.key || next.started === false) return null
  const started = !prev.started && next.started
  const activeId = (game) => game.players?.[game.active]?.id ?? game.active
  const turn = next.active >= 0 && (started || activeId(prev) !== activeId(next) || prev.turn !== next.turn)
  const phase = phases[next.phase] && prev.phase !== next.phase
  if (!started && !turn && !phase) return null
  let cue = next.phase === 5 ? 'combat' : 'phase'
  if (turn) cue = next.started && next.active === 0 && !next.spectating ? 'myTurn' : 'turn'
  if (started) cue = 'gameStart'
  return { turn, cue }
}

export function createTurnNotice(element, setIcon) {
  const label = element.querySelector('small')
  const title = element.querySelector('bdi')
  const suffix = element.querySelector('span')
  let animation

  function clear() {
    animation?.cancel()
    animation = null
    element.hidden = true
  }

  function show(game, { turn }) {
    const player = game.players[game.active]
    const name = player?.name || (player ? 'Seat ' + (game.active + 1) : '')
    const phase = phases[game.phase]
    if (!(turn ? name : phase)) return clear()

    // Start replacements at full opacity so fast stepping can't keep the
    // current label in the first frames of a fade-in.
    const replacing = !!animation
    animation?.cancel()
    const number = game.turn ? 'Turn ' + String(game.turn).padStart(2, '0') : ''
    label.textContent = [number, turn ? phase : name].filter(Boolean).join(' · ')
    title.textContent = turn ? name : phase
    suffix.hidden = !turn
    setIcon(turn, game.phase)
    element.hidden = false
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const frames = still
      ? [{ opacity: 1 }, { opacity: 1 }]
      : [
          { opacity: replacing ? 1 : 0, transform: replacing ? 'none' : 'translateY(-7px) scale(.97)' },
          { opacity: 1, transform: 'none', offset: 0.1 },
          { opacity: 1, transform: 'none', offset: 0.8 },
          { opacity: 0, transform: 'translateY(-4px)' },
        ]
    const current = element.animate(frames, { duration: turn ? 1900 : 1350, fill: 'forwards' })
    animation = current
    current.onfinish = () => {
      if (animation === current) clear()
    }
  }

  return { show, clear }
}
