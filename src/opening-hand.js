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
  const reserve = game.players[0].sb
  if (reserve === 1 || reserve === 2) {
    // Servatrice addresses hidden zones by position, even before a zone dump.
    for (let i = 0; i < reserve; i++) {
      if (i > 0) {
        const latest = current()
        if (!latest || liveOpening(latest) !== game.openingId) return
      }
      try {
        await check(api.moveCard(game.gameId, commanderMove(game, 0)))
      } catch (error) {
        warn(
          (reserve > 1 ? 'Commanders still in reserve.' : 'Commander still in reserve.') +
            ' Use Ctrl+F3 after keeping your hand. ' +
            error.message,
        )
        break
      }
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

export function createOpeningHand({ el, api, picture, uid, refreshPractice, handSort = null }) {
  const dialog = el('openingHand')
  const list = el('openingCards')
  const ready = el('openingReady')
  const free = el('openingMulligan')
  const london = el('openingLondon')
  const sortBar = el('openingSortBar')
  const sortBtn = el('openingSortBtn')
  const sortBy = el('openingSortBy')
  const autoSortBtn = el('openingAutoSortBtn')
  const sessions = new Map()
  const doneOpeningIds = new Set()
  const kept = new WeakSet()
  let active, rendered

  function prune(keys) {
    for (const key of sessions.keys()) {
      if (String(key).startsWith('practice-') || String(key).startsWith('demo-')) continue
      if (!keys.includes(key)) sessions.delete(key)
    }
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
    if (!practice && doneOpeningIds.has(id)) return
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
    const needsDeal = game.players[0].sb === 1 || game.players[0].sb === 2 || !state.hand.length
    if (fresh && !practice && needsDeal) {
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
      if (!s.practice) {
        doneOpeningIds.add(s.id)
        sessions.set(game.key, { id: s.id, done: true })
      }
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
    if (!active.hidden && handSort?.getState?.().auto) handSort.hydrate?.(active.hand)
    paint()
  }
  if (sortBtn) {
    sortBtn.onclick = () => {
      if (!active || active.busy || active.hidden) return
      handSort?.sortNow?.()
    }
  }
  if (sortBy) {
    sortBy.onclick = (event) => {
      const btn = event.target?.closest?.('button[data-sort]')
      if (!btn) return
      handSort?.setBy?.(btn.dataset.sort)
      if (active) paint()
    }
  }
  if (autoSortBtn) {
    autoSortBtn.onclick = () => {
      handSort?.toggleAuto?.()
      if (active) paint()
    }
  }
  list.oncontextmenu = (event) => {
    if (!active || active.hidden || !handSort?.contextMenu) return
    event.preventDefault()
    event.stopPropagation()
    const visibleCount = active.hand.filter((c) => !c.hidden).length
    handSort.contextMenu(event.clientX, event.clientY, {
      canSort: !active.busy && visibleCount >= 2,
    })
  }

  function paint() {
    const s = active
    const { hand, busy, hidden } = s
    const n = hand.length
    const player = s.game.players[0]
    const available = n + player.deck
    const need = Math.min(s.bottom, n)
    const visibleCount = hidden ? 0 : hand.filter((c) => !c.hidden).length
    s.selected = s.selected.filter((id) => hand.some((c) => c.uid === id))
    el('openingPlayer').textContent = 'Commander · ' + player.name
    el('openingCount').textContent =
      `${n} card${n === 1 ? '' : 's'} · ${s.mulls} mulligan${s.mulls === 1 ? '' : 's'}`
    el('openingPrivacy').hidden = !hidden && !s.revealed
    el('openingPrivacy').textContent = hidden ? 'Show hand' : 'Hide hand'
    if (sortBar) sortBar.hidden = !handSort
    if (handSort) {
      const sortState = handSort.getState?.() || { auto: false, by: 'type' }
      const modeLabel = sortState.by === 'color' ? 'color' : 'card type'
      if (sortBtn) {
        sortBtn.disabled = !!busy || hidden || visibleCount < 2
        sortBtn.title = busy
          ? 'Wait for the current hand update to finish'
          : hidden
            ? 'Show hand to sort'
            : visibleCount < 2
              ? 'Need at least 2 cards in hand to sort'
              : `Sort hand now by ${modeLabel}`
      }
      for (const btn of sortBy?.querySelectorAll?.('button[data-sort]') || []) {
        btn.setAttribute('aria-pressed', String(btn.dataset.sort === sortState.by))
      }
      if (autoSortBtn) {
        autoSortBtn.setAttribute('aria-pressed', String(Boolean(sortState.auto)))
        autoSortBtn.title = sortState.auto
          ? `Auto-sort hand is on (${modeLabel}) · Click to turn off`
          : `Automatically keep hand sorted by ${modeLabel}`
      }
    }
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

    const shownHand = !hidden && handSort?.orderHand ? handSort.orderHand(hand) : hand
    const key = JSON.stringify([hidden, shownHand.map((c) => c.uid)])
    if (rendered !== key) {
      rendered = key
      list.scrollTop = 0
      list.style.setProperty('--columns', Math.max(1, Math.min(7, n)))
      list.replaceChildren(
        ...shownHand.map((card) => {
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
      const index = s.selected.indexOf(shownHand[i].uid)
      tile.disabled = !!busy || !need || hidden || shownHand[i].hidden
      tile.setAttribute('aria-pressed', String(index >= 0))
      tile.dataset.order = index + 1
    }
  }
  return {
    sync,
    prune,
    refreshSort: () => {
      if (active) paint()
    },
    isRevealed: () => Boolean(active && dialog.open && !active.hidden),
  }
}
