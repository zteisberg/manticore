import test from 'node:test'
import assert from 'node:assert/strict'
import { joinSpectator, publicTable, sharingOptions, watchLink, watchTarget } from '../src/sharing-state.js'
import { pod } from '../src/pods.js'
import { layout } from '../src/layout.js'
import { defaultBoard } from '../src/board-layout.js'
import { createWebBridge } from '../src/web/bridge.js'
import { decode, encode, Enums } from '../src/web/proto.js'

test('public display strips private data and sends only the size of each hand', () => {
  const secret = 'private-card'
  const game = pod(0, 4)
  Object.assign(game.players[0], {
    stock: [secret],
    leaders: [secret],
    alwaysLookAtTopCard: true,
    deckTop: { name: secret },
  })
  game.log = game.reveals = [secret]
  for (const card of game.cards.filter((c) => c.zone === 'hand')) {
    Object.assign(card, { name: secret, uid: secret, print: secret, note: secret, hidden: false })
  }
  game.players[1].alwaysRevealTopCard = true
  game.players[1].deckTop = { name: 'Revealed', extra: secret }
  game.cards.push(
    {
      side: 0,
      uid: 'down',
      zone: 'table',
      gx: 0,
      gy: 0,
      faceDown: true,
      peeked: true,
      name: secret,
      print: secret,
    },
    { side: 0, zone: 'sb', name: secret },
    { side: 0, zone: 'deck', name: secret },
    { side: 0, zone: 'rfg', hidden: true, name: secret },
  )
  game.arrows.push({ from: secret, to: 'a' })
  const shared = publicTable(game)
  assert.equal(JSON.stringify(shared).includes(secret), false)
  assert.equal(shared.players[1].deckTop.name, 'Revealed')
  assert.equal(shared.cards.find((c) => c.uid === 'down').hidden, true)
  assert.ok(!shared.cards.some((c) => c.zone === 'hand'))
  assert.deepEqual(
    shared.players.map((p) => p.handCount),
    [5, 4, 3, 4],
  )
  assert.equal(game.players[0].deckTop.name, secret)
  assert.equal(game.cards.find((c) => c.zone === 'hand').hidden, false)
})

test('empty and oversized hands produce the same public card list', () => {
  const game = pod(0, 2)
  game.cards = game.cards.filter((c) => c.zone !== 'hand')
  const empty = publicTable(game)
  assert.equal(empty.players[0].handCount, 0)
  for (let i = 0; i < 100; i++) game.cards.push({ uid: 'draw' + i, side: 0, zone: 'hand' })
  const drawn = publicTable(game)
  assert.equal(drawn.players[0].handCount, 100)
  assert.deepEqual(drawn.cards, empty.cards)
  assert.deepEqual(layout(drawn, defaultBoard).positions, layout(empty, defaultBoard).positions)
})

test('demo and multi-seat public layouts retain public cards, turn changes and arrows', () => {
  for (const seats of [2, 4, 8]) {
    for (let step = 0; step < 12; step++) {
      const game = pod(step, seats)
      const view = publicTable(game)
      assert.equal(view.active, game.active)
      assert.equal(view.phase, game.phase)
      assert.deepEqual(view.arrows, game.arrows)
      const placed = (state) => layout(state, defaultBoard).positions.map(({ card }) => card.uid)
      const hands = new Set(game.cards.filter((c) => c.zone === 'hand').map((c) => c.uid))
      assert.deepEqual(
        placed(view),
        placed(game).filter((uid) => !hands.has(uid)),
      )
      for (const [side, p] of view.players.entries()) {
        assert.equal(p.handCount, game.cards.filter((c) => c.side === side && c.zone === 'hand').length)
      }
    }
  }
})

test('sharing menu detects desktop, iPhone, desktop-mode iPad and Mac', () => {
  const options = (platform, userAgent, maxTouchPoints = 0) =>
    sharingOptions({ platform, userAgent, maxTouchPoints }, true)
  assert.deepEqual(options('Win32', 'Chrome'), { popout: true, airplay: false })
  assert.deepEqual(options('iPhone', 'iPhone Mobile', 5), { popout: false, airplay: true })
  assert.deepEqual(options('MacIntel', 'Safari', 5), { popout: false, airplay: true })
  assert.deepEqual(options('MacIntel', 'Safari'), { popout: true, airplay: true })
  assert.deepEqual(options('Linux', 'Android Mobile'), { popout: false, airplay: false })
})

test('QR targets use preset identifiers only and respect room permissions', () => {
  const game = { interactive: true, gameId: 75 }
  const listing = { id: 75, spectatorsAllowed: true, password: 'secret' }
  const state = {
    connected: true,
    server: { host: 'server.cockatrice.us' },
    user: { name: 'private' },
    rooms: [{ id: 0, games: [listing] }],
    joinedGames: [{ id: 75, roomId: 0 }],
  }
  const link = watchLink(game, state)
  assert.equal(link, 'https://zteisberg.github.io/manticore/?watch=rooster-ranges.0.75')
  const target = watchTarget(new URL(link).searchParams.get('watch'))
  assert.equal(target.server.host, state.server.host)
  assert.equal(target.gameId, 75)
  assert.equal(watchLink({}, state), null)
  listing.spectatorsAllowed = false
  assert.equal(watchLink(game, state), null)
  for (const bad of [
    'localhost-ws.0.1',
    'tetrarch.-1.2',
    'evil.1.3',
    'tetrarch.1.9999999999',
    'tetrarch.1.2@host',
  ]) {
    assert.equal(watchTarget(bad), null)
  }
})

test('spectator link joins the requested room and waits for a delayed v14 game-joined event', async () => {
  const commands = []
  class Socket extends EventTarget {
    readyState = 1
    constructor() {
      super()
      queueMicrotask(() => {
        this.dispatchEvent(new Event('open'))
        this.event({ server_identification: { protocol_version: 14 } })
      })
    }
    message(data) {
      this.dispatchEvent(new MessageEvent('message', { data: encode('ServerMessage', data) }))
    }
    event(session_event) {
      this.message({ message_type: Enums.MessageType.SESSION_EVENT, session_event })
    }
    send(bytes) {
      const cmd = decode('CommandContainer', bytes)
      commands.push(cmd)
      const session = cmd.session_command?.[0]
      if (session?.list_rooms) this.event({ list_rooms: { room_list: [{ room_id: 9, auto_join: true }] } })
      const response = { cmd_id: cmd.cmd_id, response_code: Enums.ResponseCode.RespOk }
      if (session?.login) response.login = { user_info: { name: 'Viewer' } }
      if (session?.join_room) response.join_room = { room_info: { room_id: 1 } }
      this.message({ message_type: Enums.MessageType.RESPONSE, response })
      if (cmd.room_command?.[0]?.join_game)
        setTimeout(
          () =>
            this.event({
              game_joined: {
                game_info: { room_id: 1, game_id: 45 },
                spectator: true,
                player_id: 7,
              },
            }),
          5,
        )
    }
    close() {
      this.readyState = 3
    }
  }
  const api = createWebBridge({ storage: null, WebSocket: Socket, autoJoinRooms: false })
  try {
    const result = await api.server.connect({ host: 'example.test', username: 'Viewer' })
    assert.ok(result.ok, result.error)
    const view = await joinSpectator(api, 1, 45, 'table-password')
    assert.equal(view.current.spectating, true)
    assert.equal(view.current.gameId, 45)
    const rooms = commands.flatMap((c) => c.session_command || []).filter((s) => s.join_room)
    assert.deepEqual(
      rooms.map((s) => s.join_room.room_id),
      [1],
    )
    const join = commands.find((c) => c.room_command)
    assert.equal(join.room_id, 1)
    assert.equal(join.room_command[0].join_game.spectator, true)
    assert.equal(join.room_command[0].join_game.password, 'table-password')
  } finally {
    await api.server.disconnect()
  }
})

test('a resumed player seat cannot become a TV session', async () => {
  const joinedGames = [{ id: 33, roomId: 4, spectator: false }]
  const api = { server: { joinRoom: async () => ({ ok: true, state: { joinedGames } }) } }
  await assert.rejects(joinSpectator(api, 4, 33, ''), /separate spectator/)
})
