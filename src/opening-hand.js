import { bottomPractice, mulliganPractice } from './practice.js'

const ownHand = (game) => game.cards.filter((c) => c.side === 0 && c.zone === 'hand')

export function liveOpening(game) {
  const me = game.players[0]
  if (!game.commander || !game.interactive || !game.started || game.spectating) return null
  if (game.meId == null || game.gameId == null || me?.id !== game.meId || me.conceded) return null
  return game.openingId
}

export function commanderMove(game, cardId) {
  return {
    startPlayerId: game.meId,
    startZone: 'sb',
    cardId,
    targetPlayerId: game.meId,
    targetZone: 'stack',
    x: 0,
    y: 0,
  }
}

async function check(request) {
  const result = await request
  if (!result?.ok) throw new Error(result?.error || 'Action failed')
}

export async function startOpening(game, api, current, warn) {
  if (!liveOpening(game)) return
  if (game.players[0].sb === 1) {
    // Servatrice addresses hidden zones by position, even before a zone dump.
    try {
      await check(api.moveCard(game.gameId, commanderMove(game, 0)))
    } catch (error) {
      warn('Commander still in reserve. Use Ctrl+F3 after keeping your hand. ' + error.message)
    }
  }
  const latest = current()
  if (!latest || liveOpening(latest) !== game.openingId || ownHand(latest).length) return
  const count = Math.min(7, latest.players[0].deck)
  if (count) {
    await check(api.drawCards(game.gameId, count))
    return count
  }
}

// A successful command may precede its batched feed. Wait for the entire
// replacement hand, even when it has the same size as the previous one.
function waitForHand(state, before, count) {
  const old = new Set(before.map((c) => c.uid))
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Hand update delayed. Check your cards.')), 5000)
    state.onHand = () => {
      if (state.hand.length !== count || state.hand.some((c) => old.has(c.uid))) return
      clearTimeout(timer)
      resolve()
    }
    state.onHand()
  })
}

export function createOpeningHand({ el, api, picture, uid, refreshPractice }) {
  const dialog = el('openingHand')
  const list = el('openingCards')
  const ready = el('openingReady')
  const free = el('openingMulligan')
  const london = el('openingLondon')
  const sessions = new Map()
  const kept = new WeakSet()
  let active, rendered

  function prune(keys) {
    for (const key of sessions.keys()) if (!keys.includes(key)) sessions.delete(key)
  }

  function close() {
    active = null
    rendered = null
    dialog.close()
    list.replaceChildren()
  }

  function sync(game, practice, privateHand) {
    const player = game?.players[0]
    const id = practice ? player : game && liveOpening(game)
    if (active && active.id !== id) close()
    if (!id || kept.has(player)) return
    let state = practice ? active : sessions.get(game.key)
    if (state?.id === id && state.done) return
    const fresh = state?.id !== id
    if (fresh) {
      state = { id, practice, mulls: 0, bottom: 0, selected: [], warning: '' }
      if (!practice) sessions.set(game.key, state)
    }
    active = state
    state.game = game
    state.hand = ownHand(game)
    state.onHand?.()
    state.hidden = privateHand && !state.revealed
    if (!dialog.open) {
      el('openingSize').value = 7
      dialog.showModal()
    }
    if (fresh && !practice) {
      run(state, 'Preparing your hand…', () =>
        startOpening(
          game,
          api,
          () => active === state && state.game,
          (message) => {
            state.warning = message
          },
        ),
      )
    } else {
      paint()
    }
  }

  async function run(s, label, action) {
    if (s.busy) return
    const before = s.hand
    s.busy = label
    s.error = ''
    paint()
    try {
      const count = await action()
      if (count != null && !s.practice && active === s) await waitForHand(s, before, count)
    } catch (error) {
      s.error = error.message
    } finally {
      s.busy = ''
      s.onHand = null
      if (active === s) paint()
    }
  }

  function redraw(number, bottom = 0) {
    const s = active
    const count = Math.min(number, s.hand.length + s.game.players[0].deck)
    run(s, 'Shuffling…', async () => {
      if (s.practice) {
        mulliganPractice(s.game, count, uid)
        refreshPractice()
      } else await check(api.mulligan(s.game.gameId, count))
      s.bottom = Math.min(bottom, count)
      s.mulls++
      s.selected = []
      return count
    })
  }

  ready.onclick = () => {
    const s = active
    const { game } = s
    const cards = s.selected.map((id) => s.hand.find((c) => c.uid === id))
    run(s, 'Keeping hand…', async () => {
      if (s.practice) {
        bottomPractice(game, cards)
        kept.add(s.id)
      } else {
        for (const card of cards) {
          if (active !== s) return
          await check(
            api.moveCard(game.gameId, {
              startPlayerId: game.meId,
              startZone: 'hand',
              cardId: card.cardId,
              targetPlayerId: game.meId,
              targetZone: 'deck',
              x: -1,
              y: 0,
            }),
          )
          s.bottom--
          s.selected = s.selected.filter((id) => id !== card.uid)
        }
      }
      if (active !== s) return
      if (!s.practice) sessions.set(game.key, { id: s.id, done: true })
      close()
      if (s.practice) refreshPractice()
    })
  }
  free.onclick = () => redraw(7)
  london.onclick = () => redraw(7, active.bottom + 1)
  el('openingSame').onclick = () => redraw(active.hand.length)
  el('openingLess').onclick = () => redraw(active.hand.length - 1)
  for (const b of el('openingPresets').children) b.onclick = () => redraw(Number(b.textContent))
  el('openingSizes').onsubmit = (event) => {
    event.preventDefault()
    redraw(el('openingSize').valueAsNumber)
  }
  el('openingPrivacy').onclick = () => {
    active.revealed = !active.revealed
    active.hidden = !active.revealed
    paint()
  }

  function paint() {
    const s = active
    const { hand, busy, hidden } = s
    const n = hand.length
    const player = s.game.players[0]
    const available = n + player.deck
    const need = Math.min(s.bottom, n)
    s.selected = s.selected.filter((id) => hand.some((c) => c.uid === id))
    el('openingPlayer').textContent = 'Commander · ' + player.name
    el('openingCount').textContent =
      `${n} card${n === 1 ? '' : 's'} · ${s.mulls} mulligan${s.mulls === 1 ? '' : 's'}`
    el('openingPrivacy').hidden = !hidden && !s.revealed
    el('openingPrivacy').textContent = hidden ? 'Show hand' : 'Hide hand'
    el('openingWarning').textContent = [s.warning, s.error].filter(Boolean).join(' ')
    el('openingWarning').hidden = !el('openingWarning').textContent
    let hint = s.mulls
      ? 'Keep all seven with a free redraw, or put one back with a London mulligan.'
      : 'Free mulligans let you redraw seven without a penalty.'
    if (need) {
      hint =
        need === 1
          ? 'Choose a card to put on the bottom.'
          : `Choose cards in order for the bottom · ${s.selected.length} of ${need} selected`
      if (s.selected.length === need) hint = `Keep ${n - need} and put ${need} on the bottom.`
    }
    el('openingHint').textContent = busy || hint
    london.hidden = !s.mulls
    for (const b of el('openingSizes').querySelectorAll('button, input')) b.disabled = !!busy || !available
    el('openingLess').disabled ||= !n
    el('openingSame').disabled ||= !n
    free.disabled = !!busy || !available
    london.disabled = !!busy || need >= Math.min(7, available)
    ready.disabled = !!busy || s.selected.length !== need

    const key = JSON.stringify([hidden, hand.map((c) => c.uid)])
    if (rendered !== key) {
      rendered = key
      list.scrollTop = 0
      list.style.setProperty('--columns', Math.max(1, Math.min(7, n)))
      list.replaceChildren(
        ...hand.map((card) => {
          const tile = document.createElement('button')
          const pic = new Image()
          const name = document.createElement('span')
          const face = hidden || card.hidden ? { hidden: true } : card
          name.textContent = face.hidden ? 'Face down' : face.name
          tile.title = name.textContent
          pic.alt = ''
          pic.dataset.uid = card.uid
          if (!face.hidden) pic.dataset.face = ''
          picture(pic, face)
          tile.append(pic, name)
          tile.onclick = () => {
            const i = s.selected.indexOf(card.uid)
            if (i >= 0) s.selected.splice(i, 1)
            else if (s.selected.length < s.bottom) s.selected.push(card.uid)
            paint()
          }
          return tile
        }),
      )
    }
    for (const [i, tile] of Array.from(list.children).entries()) {
      const index = s.selected.indexOf(hand[i].uid)
      tile.disabled = !!busy || !need || hidden || hand[i].hidden
      tile.setAttribute('aria-pressed', String(index >= 0))
      tile.dataset.order = index + 1
    }
  }
  return { sync, prune }
}
