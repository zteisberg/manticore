const test = require('node:test')
const assert = require('node:assert/strict')
const { Feed, parse } = require('../app/feed.cjs')
const { mimeImage } = require('../app/cache.cjs')
const beginning = (client = 'remote_client', who = '') =>
  '3Dtrice|' + client + '|' + who + 'IN 87 bytes message_type: '
const join = (me = 7, id = 15, spectator = false) =>
  'SESSION_EVENT session_event { [Event_GameJoined.ext] { game_info { game_id: ' +
  id +
  ' } player_id: ' +
  me +
  ' spectator: ' +
  spectator +
  ' } }'
const event = (type, args, player = 7) =>
  'event_list { player_id: ' + player + ' [Event_' + type + '.ext] { ' + args + ' } }'
const container = (events, id = 15) =>
  'GAME_EVENT_CONTAINER game_event_container { game_id: ' + id + ' ' + events + ' }'
const start =
  'game_started: true active_player_id: 7 active_phase: 2 ' +
  [1, 2, 7, 9]
    .map(
      (id) =>
        'player_list { properties { player_id: ' +
        id +
        ' user_info { name: "Seat ' +
        id +
        '" } } deck_list: "private" zone_list { name: "deck" card_count: 99 } zone_list { name: "hand" card_count: 0 } counter_list { id: 0 name: "life" count: 40 } }',
    )
    .join(' ')
function fixture(options = {}) {
  const prefix = options.prefix || beginning()
  const feed = new Feed()
  const send = (...events) => feed.line(prefix + container(events.join(' ')))
  feed.line(prefix + join(7, 15, options.spectator))
  send(event('GameStateChanged', start))
  return { feed, send, view: () => feed.state().current }
}
test('online join and initial state tolerate unrecognized wire tags and keep following play', () => {
  const feed = new Feed()
  const send = (...events) => feed.line(beginning() + container(events.join(' ')))
  const joined = join().replace('game_id: 15 }', 'game_id: 15 16: 0 }')
  assert.ok(feed.line(beginning() + joined))
  assert.ok(send(event('GameStateChanged', start + ' 6: 0')))
  const initial = feed.state().current
  assert.ok(initial.started)
  assert.equal(initial.players.length, 4)
  assert.equal(initial.players[0].id, 7)
  assert.ok(send(event('DrawCards', 'number: 1 cards { id: 41 name: "Example" }')))
  assert.ok(
    send(
      event(
        'MoveCard',
        'start_player_id: 7 start_zone: "hand" card_id: 41 target_player_id: 7 target_zone: "table" new_card_id: 42 x: 3 y: 2',
      ),
      event('SetCardAttr', 'zone_name: "table" card_id: 42 attribute: AttrTapped attr_value: "1"'),
    ),
  )
  const { current, errors } = feed.state()
  assert.equal(errors, 0)
  assert.equal(current.players[0].deck, 98)
  assert.equal(current.cards[0].name, 'Example')
  assert.equal(current.cards[0].zone, 'table')
  assert.equal(current.cards[0].tapped, true)
})
test('unknown fields consume only their own values and malformed input still fails', () => {
  const data = parse('id: 7 16: 0x00000001 17: "unknown" 18 { 1: 0 name: "unused" 2 { 3: 4 } } name: "16: 0"')
  assert.deepEqual({ ...data }, { id: 7, name: '16: 0' })
  assert.throws(() => parse('info { 16: }'))
  assert.throws(() => parse('info { 16 { 1: 0 }'))
  assert.throws(() => parse('info { 16 0 }'))
})
test('the local stream selects one perspective and ignores duplicate events', () => {
  const prefix = beginning('local_client', 'Player 1 '),
    other = beginning('local_client', 'Player 2 ')
  const { feed, send, view } = fixture({ prefix })
  feed.line(other + join(2))
  const draw = event('DrawCards', 'number: 1 cards { id: 408 name: "Own" }')
  send(draw)
  feed.line(other + container(draw))
  assert.equal(view().cards.length, 1)
  assert.equal(view().players[0].deck, 98)
  assert.deepEqual(
    view().players.map((p) => p.id),
    [7, 1, 2, 9],
  )
  assert.equal(view().active, 0)
  assert.equal(feed.errors, 0)
})
test('the view strips hidden names, printing IDs and private deck data', () => {
  const { send, view } = fixture()
  send(
    event('DrawCards', 'number: 3 cards { id: 5 name: "secret" provider_id: "private" }', 1),
    event('CreateToken', 'zone_name: "table" card_id: 3 card_name: "secret" face_down: true'),
  )
  assert.equal(view().cards.length, 4)
  assert.ok(view().cards.every((c) => c.hidden))
  assert.doesNotMatch(JSON.stringify(view()), /secret|private/)
  const observer = fixture({ spectator: true })
  observer.send(event('DrawCards', 'number: 1 cards { id: 10 name: "secret" }'))
  assert.ok(observer.view().spectating)
  assert.ok(observer.view().cards[0].hidden)
})
test('moves preserve display identity through changing ids, including tapped and stacked cards', () => {
  const { send, view } = fixture()
  send(event('DrawCards', 'number: 2 cards { id: 404 name: "Moon" } cards { id: 405 name: "Grove" }'))
  const uid = view().cards[0].uid
  send(
    event(
      'MoveCard',
      'start_player_id: 7 start_zone: "hand" target_player_id: 7 target_zone: "table" card_id: 404 new_card_id: 9 x: 4 y: 2',
    ),
    event('SetCardAttr', 'zone_name: "table" card_id: 9 attribute: AttrTapped attr_value: "1"'),
    event('SetCardAttr', 'zone_name: "table" card_id: 9 attribute: AttrPT attr_value: "5/5"'),
    event('SetCardCounter', 'zone_name: "table" card_id: 9 counter_id: 1 counter_value: 3'),
  )
  const card = view().cards.find((c) => c.uid === uid)
  assert.equal(card.gx, 4)
  assert.equal(card.tapped, true)
  assert.equal(card.counters[1], 3)
  assert.equal(card.pt, '5/5')
  send(
    event('SetCardAttr', 'zone_name: "table" attribute: AttrTapped attr_value: "0"'),
    event(
      'MoveCard',
      'start_player_id: 7 start_zone: "table" target_player_id: 7 card_id: 9 new_card_id: 9 x: 3 y: 0',
    ),
  )
  assert.equal(view().cards.find((c) => c.uid === uid).tapped, false)
  send(
    event(
      'MoveCard',
      'start_player_id: 7 start_zone: "table" target_player_id: 7 target_zone: "grave" card_id: 9 new_card_id: 101 x: 0',
    ),
  )
  assert.equal(view().players[0].grave, 1)
  assert.equal(view().cards.find((c) => c.uid === uid).zone, 'grave')
  assert.deepEqual(view().cards.find((c) => c.uid === uid).counters, {})
})
test('arrows, attachments, tokens, life, active player and phase are independent per seat', () => {
  const { send, view } = fixture()
  const token = event('CreateToken', 'zone_name: "table" card_id: 2 card_name: "Oak" x: 3 y: 0', 1)
  send(
    token,
    event('CreateToken', 'zone_name: "table" card_id: 2 card_name: "Mist" x: 3 y: 0', 2),
    event('AttachCard', 'card_id: 2 start_zone: "table" target_player_id: 1 target_card_id: 2', 2),
    event(
      'CreateArrow',
      'arrow_info { id: 6 start_player_id: 1 start_zone: "table" start_card_id: 2 target_player_id: 2 target_zone: "table" target_card_id: 2 arrow_color { r: 34 g: 18 b: 255 } }',
      1,
    ),
    event('SetCounter', 'counter_id: 0 value: 33', 9),
    event('SetActivePlayer', 'active_player_id: 2'),
    event('SetActivePhase', 'phase: 9'),
  )
  const g = view()
  assert.equal(g.turn, 2)
  assert.equal(g.phase, 9)
  assert.equal(g.active, 2)
  assert.equal(g.players[3].life, 33)
  assert.equal(g.cards[1].parent, g.cards[0].uid)
  assert.deepEqual(g.arrows, [{ from: g.cards[0].uid, to: g.cards[1].uid, color: '#2212ff' }])
  send(event('DeleteArrow', 'arrow_id: 6', 1), event('DestroyCard', 'zone_name: "table" card_id: 2', 1))
  assert.equal(view().arrows.length, 0)
  assert.equal(view().cards.length, 1)
})
test('multiple games stay separate and a closed tab selects the remaining game', () => {
  const { feed, view } = fixture()
  feed.line(beginning() + join(7, 18))
  assert.equal(view().players.length, 0)
  feed.line(beginning() + container(event('GameClosed', ''), 18))
  assert.equal(feed.state().games.length, 1)
  assert.equal(view().players.length, 4)
})
test('TextFormat handles nested fields, escaped UTF-8 and repeated records', () => {
  const obj = parse('a { name: "caf\\303\\251 \\"test\\"" } a { id: -1 }')
  assert.equal(obj.a[0].name, 'café "test"')
  assert.equal(obj.a[1].id, -1)
  const { feed, view } = fixture()
  assert.equal(
    feed.line(beginning().replace('IN ', 'OUT ') + container(event('SetActivePhase', 'phase: 9'))),
    false,
  )
  assert.equal(
    feed.line(beginning() + 'SESSION_EVENT session_event { [Event_GameSay.ext] { message: "hi" } }'),
    false,
  )
  feed.line(beginning() + 'GAME_EVENT_CONTAINER game_event_container { game_id: 15')
  assert.equal(feed.errors, 1)
  assert.equal(view().phase, 2)
})
test('a finished match clears old hands from a new lobby', () => {
  const { send, view } = fixture()
  send(event('DrawCards', 'number: 1 cards { id: 48 name: "Meadow" }'))
  send(event('GameStateChanged', 'game_started: false'))
  assert.equal(view().turn, 0)
  assert.equal(view().cards.length, 0)
  assert.equal(view().players[0].deck, 0)
})
test('cached payloads only return recognized image bytes', () => {
  assert.equal(mimeImage(Buffer.from('abcde')), undefined)
  const bytes = Buffer.from([0, 0, 42, 255, 216, 255, 20])
  assert.equal(mimeImage(bytes), 'data:image/jpeg;base64,' + bytes.subarray(3).toString('base64'))
})
