import { phases } from './showcase.js'

// Local practice and demo have no server log. Compare only the two public
// snapshots, so hand sorting, peeks and camera changes cannot produce a play.
function localChanges(before, game) {
  const events = []
  const player = game.players[game.active]
  if (player && (game.turn !== before?.turn || game.active !== before?.active)) {
    events.push({ kind: 'turn', who: 'Turn ' + game.turn, text: player.name + '’s turn' })
  }
  if (game.phase !== before?.phase && phases[game.phase]) {
    events.push({ kind: 'phase', who: 'Phase', text: phases[game.phase] })
  }
  if (!before) return events
  for (const [side, p] of game.players.entries()) {
    const old = before.players[side]
    const delta = p.life - old.life
    if (delta)
      events.push({
        kind: 'life',
        who: p.name,
        text: `life is now ${p.life} (${delta > 0 ? '+' : ''}${delta})`,
      })
    const drawn = p.handCount - old.handCount
    if (drawn > 0 && old.deck - p.deck === drawn) {
      events.push({ kind: 'draw', who: p.name, text: `drew ${drawn} card${drawn === 1 ? '' : 's'}` })
    }
  }
  const prior = new Map(before.cards.map((c) => [c.uid, c]))
  for (const card of game.cards) {
    const old = prior.get(card.uid)
    const who = game.players[card.side]?.name
    const visible = !card.hidden && card.name
    const label = visible ? card.name : 'a face-down card'
    if (card.zone === 'table' && old?.zone !== 'table') {
      if (visible && card.type !== 'Token') {
        events.push({ kind: 'play', who, text: 'played ' + label, play: card })
      } else
        events.push({ kind: 'move', who, text: (card.type === 'Token' ? 'created ' : 'played ') + label })
    } else if (old?.zone === 'table' && card.zone !== 'table') {
      const zone = { grave: 'graveyard', rfg: 'exile', stack: 'command zone' }[card.zone]
      if (zone) events.push({ kind: 'move', who, text: `moved ${label} to the ${zone}` })
    } else if (old && card.zone === 'table' && Boolean(card.tapped) !== Boolean(old.tapped)) {
      events.push({ kind: 'tap', who, text: (card.tapped ? 'tapped ' : 'untapped ') + label })
    }
  }
  return events
}

export function spectatorChanges(before, game) {
  if (game.publicLog) {
    // Use explicit server events even if a full state refresh replaces every UID.
    const last = before?.publicLog?.at(-1)?.id ?? 0
    const reset = !before?.publicLog || (game.publicLog.at(-1)?.id ?? 0) < last
    const entries = reset ? game.publicLog : game.publicLog.filter((item) => item.id > last)
    return { reset, entries }
  }
  const reset =
    !before ||
    before.players.length !== game.players.length ||
    game.players.some((p, i) => p.name !== before.players[i].name) ||
    game.turn < before.turn
  return { reset, entries: localChanges(reset ? null : before, game) }
}

// Keep each face visible for its own five seconds, with overflow waiting for
// a free place instead of shrinking a large batch into unreadable thumbnails.
export function playSpotlights(show, hide) {
  const active = new Map()
  const queue = []
  let paused = false
  function schedule(panel, slot) {
    slot.started = Date.now()
    slot.timer = setTimeout(() => {
      active.delete(panel)
      hide(panel)
      fill()
    }, slot.remaining)
  }
  function fill() {
    while (!paused && queue.length && active.size < 3) {
      const panel = show(queue.shift())
      const slot = { remaining: 5000 }
      active.set(panel, slot)
      schedule(panel, slot)
    }
  }
  function clear() {
    queue.length = 0
    for (const [panel, slot] of active) {
      clearTimeout(slot.timer)
      hide(panel)
    }
    active.clear()
  }
  return {
    clear,
    // A commander entrance covers the battlefield. Count only visible time.
    setPaused(value) {
      if (value === paused) return
      paused = value
      for (const [panel, slot] of active) {
        if (paused) {
          clearTimeout(slot.timer)
          slot.remaining = Math.max(0, slot.remaining - (Date.now() - slot.started))
        } else schedule(panel, slot)
      }
      fill()
    },
    add(entry) {
      if (!entry.play?.name || entry.play.hidden || entry.play.faceDown || entry.play.peeked) return
      queue.push(entry)
      fill()
    },
  }
}
