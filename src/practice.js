import { copies, shuffle } from './commander.js'
import { seatAt } from './layout.js'
import { pod } from './pods.js'

export function syncPracticeDeckTops(game) {
  if (!game?.players) return
  for (const [side, p] of game.players.entries()) {
    if (!p?.stock) continue
    p.deck = p.stock.length
    const show = Boolean(p.alwaysRevealTopCard || (side === 0 && p.alwaysLookAtTopCard))
    const top = show && p.stock.length ? p.stock[p.stock.length - 1] : null
    p.deckTop = top?.name ? { name: top.name, print: top.print || '', pt: top.pt || '' } : null
  }
}

export function startPractice(decks, uid, seats = 2) {
  const game = pod(0, decks.length === 1 ? seats : decks.length)
  for (const p of game.players) p.life = 40
  game.commander = true
  game.active = 0
  game.turn = 1
  game.phase = 3
  game.arrows = []
  game.cards = game.cards.filter((c) => c.side >= decks.length)
  for (const [side, d] of decks.entries()) {
    const stock = shuffle(copies(d.main))
    const hand = stock.splice(0, 7)
    const commanders = copies(d.side)
    game.players[side] = {
      name: d.name || 'Seat ' + (side + 1),
      life: 40,
      deck: stock.length,
      alwaysRevealTopCard: false,
      alwaysLookAtTopCard: false,
      deckTop: null,
      stock,
      grave: 0,
      rfg: 0,
      tax: commanders.map(() => 0),
      leaders: commanders.map((c) => c.name),
    }
    for (const c of hand) game.cards.push({ ...c, uid: uid(), side, zone: 'hand', hidden: side !== 0 })
    commanders.forEach((c, leader) => game.cards.push({ ...c, uid: uid(), side, zone: 'stack', leader }))
  }
  return game
}

export function mulliganPractice(game, number, uid) {
  const player = game.players[0]
  const hand = game.cards.filter((c) => c.side === 0 && c.zone === 'hand')
  const cards = shuffle([...player.stock, ...hand])
  const drawn = cards.splice(0, number)
  player.stock.splice(0, player.stock.length, ...cards)
  player.deck = cards.length
  game.cards = game.cards.filter((c) => c.side !== 0 || c.zone !== 'hand')
  for (const c of drawn) game.cards.push({ ...c, uid: uid(), side: 0, zone: 'hand', hidden: false })
  syncPracticeDeckTops(game)
}

export function bottomPractice(game, cards) {
  const player = game.players[0]
  game.cards = game.cards.filter((c) => !cards.includes(c))
  // Practice draws from the end. The last card selected goes deepest.
  for (const c of cards) player.stock.unshift(c)
  player.deck = player.stock.length
  syncPracticeDeckTops(game)
}

export function rotatePractice(game) {
  const n = game.players.length
  game.players.push(game.players.shift())
  for (const c of game.cards) {
    const from = seatAt(c.side, n)
    c.side = (c.side + n - 1) % n
    const to = seatAt(c.side, n)
    if (c.world) {
      c.x = to.x + ((c.x - from.x) * to.scale) / from.scale
      c.z = to.z + ((c.z - from.z) * to.sign * from.sign * to.scale) / from.scale
      c.scale = to.scale
    }
    if (c.zone === 'hand') c.hidden = c.side !== 0
  }
  game.arrows = []
  game.turn++
  syncPracticeDeckTops(game)
}
export function castCommander(game, c) {
  if (c.zone !== 'stack' || c.leader == null) return
  const p = game.players[c.side]
  p.tax[c.leader] += 2
}
