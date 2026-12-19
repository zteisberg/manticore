import { WEB_PUBLIC_SERVERS } from './web/auth.js'

// Construct a fresh public model before crossing the window boundary. Never send
// the player's feed, including logs, private reveals, deck contents or peeked art.
export function publicTable(game) {
  const { turn, phase, active, commander } = game
  const players = game.players.map(
    ({ name, life, deck, grave, rfg, conceded, deckTop, alwaysRevealTopCard }) => {
      const player = { name, life, deck, grave, rfg, conceded }
      if (alwaysRevealTopCard && deckTop?.name) {
        player.alwaysRevealTopCard = true
        player.deckTop = { name: deckTop.name, print: deckTop.print, pt: deckTop.pt }
      }
      return player
    },
  )
  const cards = []
  const hands = players.map(() => 0)
  for (const c of game.cards) {
    const { side, zone, uid, gx, gy, x, z, lift, world, scale, tapped, attacking, parent } = c
    if (zone === 'hand') {
      // Anonymous backs even when the host changes hand order or seats.
      cards.push({ uid: `back-${side}-${hands[side]++}`, side, zone, hidden: true })
      continue
    }
    if (!['table', 'stack', 'grave', 'rfg'].includes(zone)) continue
    const card = { uid, side, zone, gx, gy, x, z, lift, world, scale, tapped, attacking, parent }
    if (c.hidden || c.faceDown || c.peeked) card.hidden = true
    else {
      const { name, print, type, pt, note, counters, art, tint } = c
      Object.assign(card, { name, print, type, pt, note, counters, art, tint })
    }
    cards.push(card)
  }
  const targets = new Set(cards.map((c) => c.uid))
  for (const side of players.keys()) targets.add('player' + side)
  const arrows = game.arrows
    .filter((a) => targets.has(a.from) && targets.has(a.to))
    .map(({ from, to, color }) => ({ from, to, color }))
  return { players, cards, arrows, turn, phase, active, commander }
}

// Only known WSS endpoints can appear in a TV link. Never accept a host or
// credentials from a scanned URL.
const servers = WEB_PUBLIC_SERVERS.filter((s) => s.websocketPort === 443)
export function watchTarget(value) {
  const parts = /^([a-z-]+)\.(\d{1,10})\.(\d{1,10})$/.exec(value)
  if (!parts) return null
  const server = servers.find((s) => s.id === parts[1])
  const roomId = Number(parts[2]),
    gameId = Number(parts[3])
  if (!server || Math.max(roomId, gameId) > 2147483647) return null
  return { server, roomId, gameId }
}

export function watchLink(game, state) {
  if (!game.interactive || !state?.connected) return null
  const server = servers.find((s) => s.host === state.server?.host)
  const match = state.joinedGames.find((g) => g.id === game.gameId)
  if (!server || !match) return null
  const listing = state.rooms.find((r) => r.id === match.roomId)?.games.find((g) => g.id === match.id)
  if (listing?.spectatorsAllowed === false) return null
  const target = `${server.id}.${match.roomId}.${match.id}`
  return watchTarget(target) ? 'https://zteisberg.github.io/manticore/?watch=' + target : null
}

export function sharingOptions({ userAgent, platform, maxTouchPoints }, isWeb) {
  const mobileApple = /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
  return {
    popout: !isWeb || (!mobileApple && !/Android|Mobi/.test(userAgent)),
    airplay: isWeb && (mobileApple || /Mac/.test(platform)),
  }
}

export async function joinSpectator(api, roomId, gameId, password) {
  const room = await api.server.joinRoom(roomId)
  if (!room.ok) throw new Error(room.error)
  const find = (state) => state.joinedGames.find((g) => g.id === gameId)
  let match = find(room.state)
  if (!match) {
    const joined = await api.server.joinGame(roomId, gameId, { spectator: true, password })
    if (!joined.ok) throw new Error(joined.error)
    match = find(joined.state)
    if (!match) {
      // Event_GameJoined can arrive after the command response.
      match = await new Promise((resolve, reject) => {
        const finish = (game) => {
          clearTimeout(timer)
          unsubscribe()
          if (game) resolve(game)
          else reject(new Error('No spectator view received. Check the match and try again.'))
        }
        const timer = setTimeout(() => finish(null), 10000)
        const unsubscribe = api.server.onState((state) => {
          if (!state.connected || find(state)) finish(find(state))
        })
      })
    }
  }
  if (!match.spectator || match.roomId !== roomId)
    throw new Error('Use a separate spectator account for this game.')
  const view = await api.choose(match.key)
  if (!view.current?.spectating || view.current.gameId !== gameId)
    throw new Error('Spectator view unavailable.')
  return view
}
