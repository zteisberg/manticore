const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Feed, parse } = require('../app/feed.cjs')
const { Cache, mimeImage } = require('../app/cache.cjs')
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
    [7, 9, 1, 2],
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
  assert.equal(g.active, 3)
  assert.equal(g.players[1].life, 33)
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

test('Cache.relatedCards parses XML related/reverse-related tokens, counts, attach/transform, and falls back to Scryfall', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trice-rel-'))
  try {
    fs.writeFileSync(
      path.join(dir, 'cards.xml'),
      `<cockatrice_carddatabase>
        <cards>
          <card>
            <name>Gor Muldrak, Amphinologist</name>
            <prop><type>Legendary Creature — Human Scout</type><pt>3/2</pt><colors>UG</colors></prop>
            <set uuid="40b006f9-a287-4e64-915f-ca71712b8d27">CMR</set>
          </card>
          <card>
            <name>Delver of Secrets</name>
            <prop><type>Creature — Human Wizard</type><pt>1/1</pt><colors>U</colors><side>front</side></prop>
            <set uuid="a992bbe3-c389-4a4a-927b-dfc01a4cd9be">ISD</set>
            <related attach="transform">Insectile Aberration</related>
          </card>
          <card>
            <name>Insectile Aberration</name>
            <prop><type>Creature — Human Insect</type><pt>3/2</pt><colors>U</colors><side>back</side></prop>
            <set uuid="a992bbe3-c389-4a4a-927b-dfc01a4cd9be">ISD</set>
            <related attach="transform">Delver of Secrets</related>
          </card>
          <card>
            <name>Batterskull</name>
            <prop><type>Artifact — Equipment</type></prop>
          </card>
          <card>
            <name>Avenger of Zendikar</name>
            <prop><type>Creature — Elemental</type><pt>5/5</pt><colors>G</colors></prop>
          </card>
          <card>
            <name>Elspeth, Sun&apos;s Champion</name>
            <prop><type>Legendary Planeswalker — Elspeth</type><colors>W</colors></prop>
          </card>
        </cards>
      </cockatrice_carddatabase>`,
      'utf8',
    )
    fs.writeFileSync(
      path.join(dir, 'tokens.xml'),
      `<cockatrice_carddatabase>
        <cards>
          <card>
            <name>Salamander Warrior Token</name>
            <prop><colors>U</colors><type>Token Creature — Salamander Warrior</type><pt>4/3</pt></prop>
            <set uuid="e83a33d7-b5ff-4a9e-8be4-10a46771f44b">TDC</set>
            <reverse-related>Gor Muldrak, Amphinologist</reverse-related>
            <token>1</token>
          </card>
          <card>
            <name>Phyrexian Germ Token</name>
            <prop><colors>B</colors><type>Token Creature — Phyrexian Germ</type><pt>0/0</pt></prop>
            <set uuid="65c65445-1016-4fd3-963e-1c9eb252d4a6">TNPH</set>
            <reverse-related attach="attach">Batterskull</reverse-related>
            <token>1</token>
          </card>
          <card>
            <name>Plant Token</name>
            <prop><colors>G</colors><type>Token Creature — Plant</type><pt>0/1</pt></prop>
            <set uuid="3db07715-d315-4361-8af5-ce68d20e6c08">TWWK</set>
            <reverse-related count="x">Avenger of Zendikar</reverse-related>
            <token>1</token>
          </card>
          <card>
            <name>Soldier Token</name>
            <prop><colors>W</colors><type>Token Creature — Soldier</type><pt>1/1</pt></prop>
            <set uuid="a58c2fc3-c07f-4f06-a9d5-1d0fe3dbde1f">TTHS</set>
            <reverse-related count="3">Elspeth, Sun&apos;s Champion</reverse-related>
            <token>1</token>
          </card>
          <card>
            <name>Elspeth, Sun&apos;s Champion Emblem</name>
            <prop><type>Emblem — Elspeth</type></prop>
            <set uuid="dffbc23b-23d3-4cc5-9ea2-fa3aab785ffe">TTHS</set>
            <reverse-related exclude="exclude">Elspeth, Sun&apos;s Champion</reverse-related>
            <token>1</token>
          </card>
          <card>
            <name>Angel Token </name>
            <prop><colors>B</colors><type>Token Creature — Angel</type><pt>3/3</pt></prop>
            <set uuid="11111111-1111-1111-1111-111111111111">T1</set>
            <reverse-related>Haunted Angel</reverse-related>
            <token>1</token>
          </card>
          <card>
            <name>Angel Token  </name>
            <prop><colors>W</colors><type>Token Creature — Angel</type><pt>4/4</pt></prop>
            <set uuid="22222222-2222-2222-2222-222222222222">T2</set>
            <reverse-related count="2">Entreat the Angels</reverse-related>
            <token>1</token>
          </card>
        </cards>
      </cockatrice_carddatabase>`,
      'utf8',
    )

    let scryfallCalls = 0
    const cache = new Cache(dir, path.join(dir, 'cache'), null, {
      minGapMs: 0,
      fetcher: async (url, init) => {
        scryfallCalls++
        const body = JSON.parse(init.body)
        if (body.identifiers[0]?.name === 'Mystery Token Maker') {
          return {
            ok: true,
            json: async () => ({
              data: [
                {
                  id: '99999999-9999-9999-9999-999999999999',
                  name: 'Mystery Token Maker',
                  all_parts: [
                    {
                      id: '88888888-8888-8888-8888-888888888888',
                      component: 'token',
                      name: 'Drake',
                      type_line: 'Token Creature — Drake',
                    },
                  ],
                },
              ],
            }),
          }
        }
        return {
          ok: true,
          json: async () => ({
            data: [
              {
                id: '88888888-8888-8888-8888-888888888888',
                name: 'Drake',
                type_line: 'Token Creature — Drake',
                power: '2',
                toughness: '2',
                colors: ['U'],
              },
            ],
          }),
        }
      },
    })

    const gor = await cache.relatedCards('Gor Muldrak, Amphinologist')
    assert.equal(gor.length, 1)
    assert.equal(gor[0].name, 'Salamander Warrior Token')
    assert.equal(gor[0].pt, '4/3')
    assert.equal(gor[0].colors, 'u')
    assert.equal(gor[0].providerId, 'e83a33d7-b5ff-4a9e-8be4-10a46771f44b')

    const bat = await cache.relatedCards('Batterskull')
    assert.equal(bat[0].attach, 'attach')
    assert.equal(bat[0].name, 'Phyrexian Germ Token')

    const avenger = await cache.relatedCards('Avenger of Zendikar')
    assert.equal(avenger[0].variableCount, true)
    assert.equal(avenger[0].pt, '0/1')

    const elspeth = await cache.relatedCards("Elspeth, Sun's Champion")
    assert.equal(elspeth.length, 2)
    assert.equal(elspeth[0].count, 3)
    assert.equal(elspeth[1].persistent, true)

    const delver = await cache.relatedCards('Delver of Secrets')
    assert.equal(delver[0].attach, 'transform')
    assert.equal(delver[0].name, 'Insectile Aberration')
    assert.equal(delver[0].persistent, true)

    // Trailing-space disambiguation keeps distinct Angel tokens separate and preserves wireName
    const haunted = await cache.relatedCards('Haunted Angel')
    const entreat = await cache.relatedCards('Entreat the Angels')
    assert.equal(haunted[0].pt, '3/3')
    assert.equal(haunted[0].colors, 'b')
    assert.equal(haunted[0].wireName, 'Angel Token ')
    assert.equal(entreat[0].pt, '4/4')
    assert.equal(entreat[0].colors, 'w')
    assert.equal(entreat[0].wireName, 'Angel Token  ')
    assert.equal(entreat[0].count, 2)
    assert.equal(scryfallCalls, 0)

    // Scryfall fallback for cards not in local XML appends " Token" to subtype-named tokens
    const fallback = await cache.relatedCards('Mystery Token Maker')
    assert.equal(fallback.length, 1)
    assert.equal(fallback[0].name, 'Drake Token')
    assert.equal(fallback[0].pt, '2/2')
    assert.equal(fallback[0].colors, 'u')
    assert.equal(scryfallCalls, 2)
    // Cached on second lookup
    await cache.relatedCards('Mystery Token Maker')
    assert.equal(scryfallCalls, 2)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('Feed resolves player-targeted arrows with omitted target_zone or target_card_id -1', () => {
  const feed = new Feed()
  feed.packet({
    client: 'standalone',
    key: 'standalone:99',
    join: {
      game_info: { game_id: 99, description: 'Arrow test', max_players: 2 },
      player_id: 0,
      spectator: false,
    },
  })
  feed.packet({
    client: 'standalone',
    key: 'standalone:99',
    event: {
      game_id: 99,
      event_list: [
        {
          '[Event_GameStateChanged.ext]': {
            game_started: true,
            active_player_id: 0,
            active_phase: 5,
            seconds_elapsed: 10,
            player_list: [
              {
                properties: { player_id: 0, user_info: { name: 'OsmoDad' } },
                zone_list: [
                  {
                    name: 'table',
                    card_list: [{ id: 10, name: 'Salamander Warrior Token', x: 0, y: 1 }],
                  },
                ],
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              },
              {
                properties: { player_id: 1, user_info: { name: 'A4Osmosis' } },
                zone_list: [{ name: 'table', card_list: [] }],
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              },
            ],
          },
        },
        {
          player_id: 0,
          '[Event_CreateArrow.ext]': {
            arrow_info: {
              id: 1,
              start_player_id: 0,
              start_zone: 'table',
              start_card_id: 10,
              target_player_id: 1,
              arrow_color: { r: 235, g: 64, b: 64 },
            },
          },
        },
        {
          player_id: 0,
          '[Event_CreateArrow.ext]': {
            arrow_info: {
              id: 2,
              start_player_id: 0,
              start_zone: 'table',
              start_card_id: 10,
              target_player_id: 0,
              target_zone: 'table',
              target_card_id: -1,
              arrow_color: { r: 64, g: 215, b: 105 },
            },
          },
        },
      ],
    },
  })
  const view = feed.state().current
  assert.equal(view.arrows.length, 2)
  assert.equal(view.arrows[0].to, 'player1')
  assert.equal(view.arrows[1].to, 'player0')
})

test('Feed keeps sideboard positions indexed across dumps and partner commander moves to command zone', () => {
  const feed = new Feed()
  feed.packet({
    key: 'standalone-44',
    client: 'standalone',
    id: 44,
    join: { game_info: { game_id: 44 }, player_id: 0, host_id: 0, spectator: false },
  })
  feed.packet({
    key: 'standalone-44',
    client: 'standalone',
    id: 44,
    event: {
      game_id: 44,
      event_list: [
        {
          '[Event_GameStateChanged.ext]': {
            game_started: true,
            player_list: [
              {
                properties: { player_id: 0, user_info: { name: 'Alice' } },
                zone_list: [{ name: 'sb', card_count: 2 }],
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              },
            ],
          },
        },
      ],
    },
  })
  // DumpZone on HiddenZone `sb` may omit IDs or send -1; Feed assigns 0-based positions.
  feed.packet({
    key: 'standalone-44',
    client: 'standalone',
    id: 44,
    dump: {
      playerId: 0,
      zoneName: 'sb',
      cards: [{ name: 'Tymna the Weaver' }, { id: -1, name: 'Thrasios, Triton Hero' }],
    },
  })
  let sb = feed.state().current.cards.filter((c) => c.zone === 'sb')
  assert.deepEqual(
    sb.map((c) => [c.name, c.cardId]),
    [
      ['Tymna the Weaver', 0],
      ['Thrasios, Triton Hero', 1],
    ],
  )
  // Move second partner (position 1) first with card_id -1: removes Thrasios, keeps Tymna at 0.
  feed.packet({
    key: 'standalone-44',
    client: 'standalone',
    id: 44,
    event: {
      game_id: 44,
      event_list: [
        {
          player_id: 0,
          '[Event_MoveCard.ext]': {
            start_player_id: 0,
            start_zone: 'sb',
            card_id: -1,
            position: 1,
            target_player_id: 0,
            target_zone: 'stack',
            new_card_id: 51,
            card_name: 'Thrasios, Triton Hero',
            x: 0,
            y: 0,
          },
        },
      ],
    },
  })
  sb = feed.state().current.cards.filter((c) => c.zone === 'sb')
  assert.deepEqual(
    sb.map((c) => [c.name, c.cardId]),
    [['Tymna the Weaver', 0]],
  )
  // Move remaining partner (position 0): both partners are now in the command zone.
  feed.packet({
    key: 'standalone-44',
    client: 'standalone',
    id: 44,
    event: {
      game_id: 44,
      event_list: [
        {
          player_id: 0,
          '[Event_MoveCard.ext]': {
            start_player_id: 0,
            start_zone: 'sb',
            card_id: -1,
            position: 0,
            target_player_id: 0,
            target_zone: 'stack',
            new_card_id: 52,
            card_name: 'Tymna the Weaver',
            x: 0,
            y: 0,
          },
        },
      ],
    },
  })
  const view = feed.state().current
  assert.equal(view.players[0].sb, 0)
  assert.deepEqual(
    view.cards.filter((c) => c.zone === 'stack').map((c) => c.name),
    ['Tymna the Weaver', 'Thrasios, Triton Hero'],
  )
})

test('Feed orders seats clockwise in ascending player_id turn order starting from the viewing player', () => {
  const playerIds = [9, 1, 7, 2] // Arrive out of order; turn order is 1 -> 2 -> 7 -> 9 -> 1.
  const expected = {
    1: [1, 2, 7, 9],
    2: [2, 7, 9, 1],
    7: [7, 9, 1, 2],
    9: [9, 1, 2, 7],
  }
  for (const [me, order] of Object.entries(expected)) {
    const feed = new Feed()
    feed.packet({
      key: 'standalone-77',
      client: 'standalone',
      id: 77,
      join: { game_info: { game_id: 77 }, player_id: Number(me), spectator: false },
    })
    feed.packet({
      key: 'standalone-77',
      client: 'standalone',
      id: 77,
      event: {
        game_id: 77,
        event_list: [
          {
            '[Event_GameStateChanged.ext]': {
              game_started: true,
              active_player_id: Number(me),
              player_list: playerIds.map((pid) => ({
                properties: { player_id: pid, user_info: { name: 'P' + pid } },
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              })),
            },
          },
        ],
      },
    })
    const view = feed.state().current
    assert.deepEqual(
      view.players.map((p) => p.id),
      order,
      `seat order for viewer ${me}`,
    )
    assert.equal(view.active, 0)
  }
  // Spectators see ascending turn order without rotation.
  const specFeed = new Feed()
  specFeed.packet({
    key: 'standalone-78',
    client: 'standalone',
    id: 78,
    join: { game_info: { game_id: 78 }, player_id: 99, spectator: true },
  })
  specFeed.packet({
    key: 'standalone-78',
    client: 'standalone',
    id: 78,
    event: {
      game_id: 78,
      event_list: [
        {
          '[Event_GameStateChanged.ext]': {
            game_started: true,
            active_player_id: 2,
            player_list: playerIds.map((pid) => ({
              properties: { player_id: pid, user_info: { name: 'P' + pid } },
              counter_list: [{ id: 0, name: 'life', count: 40 }],
            })),
          },
        },
      ],
    },
  })
  assert.deepEqual(
    specFeed.state().current.players.map((p) => p.id),
    [1, 2, 7, 9],
  )
  assert.equal(specFeed.state().current.active, 1)
})

test('Feed preserves mana counters for every seat and handles zero-value SetCounter updates', () => {
  const feed = new Feed()
  feed.packet({
    key: 'standalone-88',
    client: 'standalone',
    id: 88,
    join: { game_info: { game_id: 88 }, player_id: 0, spectator: false },
  })
  const defaultCounters = () => [
    { id: 0, name: 'life', count: 40 },
    { id: 1, name: 'w', count: 0 },
    { id: 2, name: 'u', count: 0 },
    { id: 3, name: 'b', count: 0 },
    { id: 4, name: 'r', count: 0 },
    { id: 5, name: 'g', count: 0 },
    { id: 6, name: 'x', count: 0 },
    { id: 7, name: 'storm', count: 0 },
  ]
  feed.packet({
    key: 'standalone-88',
    client: 'standalone',
    id: 88,
    event: {
      game_id: 88,
      event_list: [
        {
          '[Event_GameStateChanged.ext]': {
            game_started: true,
            active_player_id: 0,
            player_list: [
              { properties: { player_id: 0, user_info: { name: 'Alice' } }, counter_list: defaultCounters() },
              { properties: { player_id: 1, user_info: { name: 'Bob' } }, counter_list: defaultCounters() },
            ],
          },
        },
        { player_id: 1, '[Event_SetCounter.ext]': { counter_id: 2, value: 3 } },
      ],
    },
  })
  let view = feed.state().current
  assert.equal(view.players[0].counters.length, 7)
  assert.equal(view.players[1].counters.length, 7)
  assert.equal(view.players[1].counters.find((c) => c.name === 'u')?.count, 3)

  // Omitted proto value defaults cleanly to 0 rather than undefined/NaN.
  feed.packet({
    key: 'standalone-88',
    client: 'standalone',
    id: 88,
    event: {
      game_id: 88,
      event_list: [{ player_id: 1, '[Event_SetCounter.ext]': { counter_id: 2 } }],
    },
  })
  view = feed.state().current
  assert.equal(view.players[1].counters.find((c) => c.name === 'u')?.count, 0)
  assert.ok(view.log.some((l) => l.who === 'Bob' && l.text === 'u is now 0 (-3)'))
})

test('cross-player MoveCard transfers card across boards, preserves print/state and attachments, and logs target owner', () => {
  const feed = new Feed()
  feed.packet({
    key: 'standalone-91',
    client: 'standalone',
    id: 91,
    join: { game_info: { game_id: 91 }, player_id: 7, spectator: false },
  })
  const send = (...event_list) =>
    feed.packet({
      key: 'standalone-91',
      client: 'standalone',
      id: 91,
      event: { game_id: 91, event_list },
    })
  send({
    '[Event_GameStateChanged.ext]': {
      game_started: true,
      active_player_id: 7,
      active_phase: 3,
      player_list: [
        {
          properties: { player_id: 7, user_info: { name: 'Ari' } },
          zone_list: [
            { name: 'deck', card_count: 98 },
            {
              name: 'table',
              card_list: [
                {
                  id: 10,
                  name: 'Sol Ring',
                  provider_id: 'uuid-sol-ring',
                  x: 0,
                  y: 1,
                  tapped: true,
                  pt: '',
                  counter_list: [{ id: 0, value: 2 }],
                },
                { id: 12, name: 'Aura', attach_player_id: 7, attach_card_id: 10 },
              ],
            },
          ],
          counter_list: [{ id: 0, name: 'life', count: 40 }],
        },
        {
          properties: { player_id: 9, user_info: { name: 'Nissa' } },
          zone_list: [{ name: 'deck', card_count: 99 }],
          counter_list: [{ id: 0, name: 'life', count: 40 }],
        },
      ],
    },
  })
  const initialCard = feed.state().current.cards[0]
  assert.equal(initialCard.ownerId, 7)
  assert.equal(initialCard.side, 0)
  assert.equal(initialCard.print, 'uuid-sol-ring')

  // Move Sol Ring from Ari's table onto Nissa's table
  send({
    player_id: 7,
    '[Event_MoveCard.ext]': {
      start_player_id: 7,
      start_zone: 'table',
      card_id: 10,
      card_name: 'Sol Ring',
      target_player_id: 9,
      target_zone: 'table',
      new_card_id: 44,
      x: 3,
      y: 2,
    },
  })
  let cur = feed.state().current
  assert.equal(cur.cards.length, 2)
  const transferred = cur.cards.find((c) => c.uid === initialCard.uid)
  assert.equal(cur.cards.find((c) => c.name === 'Aura').parent, transferred.uid)
  assert.equal(transferred.uid, initialCard.uid)
  assert.equal(transferred.ownerId, 9)
  assert.equal(transferred.side, 1)
  assert.equal(transferred.cardId, 44)
  assert.equal(transferred.tapped, true)
  assert.equal(transferred.print, 'uuid-sol-ring')
  assert.equal(transferred.parent, null)
  assert.equal(transferred.counters[0], 2)
  assert.equal(cur.log.at(-1).who, 'Ari')
  assert.equal(cur.log.at(-1).text, 'moved Sol Ring to Nissa’s battlefield')

  // A judge can also change control into a non-table zone.
  send({
    player_id: 9,
    '[Event_MoveCard.ext]': {
      start_player_id: 9,
      start_zone: 'table',
      card_id: 44,
      card_name: 'Sol Ring',
      target_player_id: 7,
      target_zone: 'grave',
      new_card_id: 50,
      x: 0,
      y: 0,
    },
  })
  cur = feed.state().current
  const returned = cur.cards.find((c) => c.uid === initialCard.uid)
  assert.equal(returned.ownerId, 7)
  assert.equal(returned.side, 0)
  assert.equal(returned.zone, 'grave')
  assert.equal(cur.players[0].grave, 1)
  assert.equal(cur.log.at(-1).who, 'Nissa')
  assert.equal(cur.log.at(-1).text, 'moved Sol Ring to Ari’s graveyard')

  // Move from Ari's graveyard onto top of Nissa's library
  send({
    player_id: 7,
    '[Event_MoveCard.ext]': {
      start_player_id: 7,
      start_zone: 'grave',
      card_id: 50,
      card_name: 'Sol Ring',
      target_player_id: 9,
      target_zone: 'deck',
      x: 0,
      y: 0,
    },
  })
  cur = feed.state().current
  assert.equal(cur.players[1].deck, 100)
  assert.equal(cur.log.at(-1).text, 'put Sol Ring onto top of Nissa’s library')
})

test('Feed tracks always reveal/look at top card, face-down peeking, and revealed zones', () => {
  const feed = new Feed()
  const key = 'standalone-99'
  const send = (...events) =>
    feed.packet({
      key,
      client: 'standalone',
      id: 99,
      event: { game_id: 99, event_list: events },
    })

  feed.packet({
    key,
    client: 'standalone',
    id: 99,
    join: { game_info: { game_id: 99 }, player_id: 7, spectator: false },
  })
  send({
    player_id: -1,
    '[Event_GameStateChanged.ext]': {
      game_started: true,
      active_player_id: 7,
      active_phase: 3,
      player_list: [
        {
          properties: { player_id: 7, user_info: { name: 'Ari' } },
          zone_list: [
            {
              name: 'deck',
              card_count: 50,
              always_reveal_top_card: false,
              always_look_at_top_card: true,
              card_list: [{ id: 0, name: 'Sensei’s Divining Top', provider_id: 'pid-top' }],
            },
            {
              name: 'table',
              card_list: [{ id: 12, name: '', face_down: true, x: 0, y: 0 }],
            },
          ],
          counter_list: [{ id: 0, name: 'life', count: 40 }],
        },
        {
          properties: { player_id: 9, user_info: { name: 'Nissa' } },
          zone_list: [
            { name: 'deck', card_count: 48 },
            {
              name: 'table',
              card_list: [{ id: 22, name: '', face_down: true, x: 0, y: 0 }],
            },
          ],
          counter_list: [{ id: 0, name: 'life', count: 40 }],
        },
      ],
    },
  })

  // Snapshot restores alwaysLookAtTopCard and top card
  let cur = feed.state().current
  assert.equal(cur.players[0].alwaysLookAtTopCard, true)
  assert.equal(cur.players[0].alwaysRevealTopCard, false)
  assert.deepEqual(cur.players[0].deckTop, { name: 'Sensei’s Divining Top', print: 'pid-top', pt: '' })

  // Opponent enables Always reveal top card and reveals their top card in-place
  send(
    {
      player_id: 9,
      '[Event_ChangeZoneProperties.ext]': { zone_name: 'deck', always_reveal_top_card: true },
    },
    {
      player_id: 9,
      '[Event_RevealCards.ext]': {
        zone_name: 'deck',
        card_id: [0],
        cards: [{ id: 0, name: 'Courser of Kruphix', provider_id: 'pid-courser' }],
      },
    },
  )
  cur = feed.state().current
  assert.equal(cur.players[1].alwaysRevealTopCard, true)
  assert.deepEqual(cur.players[1].deckTop, { name: 'Courser of Kruphix', print: 'pid-courser', pt: '' })
  assert.equal(cur.reveals.length, 0) // Single top card of deck updates in-place without modal

  // Opponent turns off Always reveal top card -> clears deckTop
  send({
    player_id: 9,
    '[Event_ChangeZoneProperties.ext]': { zone_name: 'deck', always_reveal_top_card: false },
  })
  cur = feed.state().current
  assert.equal(cur.players[1].alwaysRevealTopCard, false)
  assert.equal(cur.players[1].deckTop, null)

  // Shuffle clears Ari's deckTop, then Servatrice sends private Event_RevealCards for new top card
  send({ player_id: 7, '[Event_Shuffle.ext]': { zone_name: 'deck' } })
  assert.equal(feed.state().current.players[0].deckTop, null)
  send({
    player_id: 7,
    '[Event_RevealCards.ext]': {
      zone_name: 'deck',
      card_id: [0],
      number_of_cards: 1,
      cards: [{ id: 0, name: 'Brainstorm', provider_id: 'pid-bs' }],
    },
  })
  cur = feed.state().current
  assert.deepEqual(cur.players[0].deckTop, { name: 'Brainstorm', print: 'pid-bs', pt: '' })
  assert.match(cur.log.at(-1).text, /looked at top card of library: Brainstorm/)

  // Own face-down permanent starts hidden with no name; peeking reveals it privately while staying faceDown/hidden
  let morph = cur.cards.find((c) => c.ownerId === 7 && c.cardId === 12)
  assert.equal(morph.hidden, true)
  assert.equal(morph.faceDown, true)
  assert.equal(morph.name, undefined)

  send({
    player_id: 7,
    '[Event_RevealCards.ext]': {
      zone_name: 'table',
      card_id: [12],
      other_player_id: 7,
      number_of_cards: 1,
      cards: [{ id: 12, name: 'Vesuvan Shapeshifter', provider_id: 'pid-vs', face_down: true }],
    },
  })
  cur = feed.state().current
  morph = cur.cards.find((c) => c.ownerId === 7 && c.cardId === 12)
  assert.equal(morph.hidden, true)
  assert.equal(morph.faceDown, true)
  assert.equal(morph.peeked, true)
  assert.equal(morph.name, 'Vesuvan Shapeshifter')
  assert.equal(morph.print, 'pid-vs')
  assert.match(cur.log.at(-1).text, /peeked at face-down card \(Vesuvan Shapeshifter\)/)

  // Opponent peeking sends empty cards to us -> opponent's card stays completely hidden
  send({
    player_id: 9,
    '[Event_RevealCards.ext]': {
      zone_name: 'table',
      card_id: [22],
      other_player_id: 9,
      number_of_cards: 1,
    },
  })
  cur = feed.state().current
  const oppMorph = cur.cards.find((c) => c.ownerId === 9 && c.cardId === 22)
  assert.equal(oppMorph.hidden, true)
  assert.equal(oppMorph.peeked, undefined)
  assert.equal(oppMorph.name, undefined)
  assert.equal(cur.log.at(-1).who, 'Nissa')
  assert.equal(cur.log.at(-1).text, 'peeked at a face-down card')

  // Flipping face up clears peeked and exposes card; flipping face down hides it again
  send({
    player_id: 7,
    '[Event_FlipCard.ext]': {
      zone_name: 'table',
      card_id: 12,
      card_name: 'Vesuvan Shapeshifter',
      face_down: false,
    },
  })
  morph = feed.state().current.cards.find((c) => c.ownerId === 7 && c.cardId === 12)
  assert.equal(morph.hidden, false)
  assert.equal(morph.faceDown, false)
  assert.equal(morph.peeked, undefined)

  send({
    player_id: 7,
    '[Event_FlipCard.ext]': { zone_name: 'table', card_id: 12, face_down: true },
  })
  morph = feed.state().current.cards.find((c) => c.ownerId === 7 && c.cardId === 12)
  assert.equal(morph.hidden, true)
  assert.equal(morph.faceDown, true)
  assert.equal(morph.peeked, undefined)
  assert.equal(morph.name, undefined)

  // Opponent reveals hand to Ari -> populates reveals queue for modal viewer
  send({
    player_id: 9,
    '[Event_RevealCards.ext]': {
      zone_name: 'hand',
      other_player_id: 7,
      number_of_cards: 2,
      cards: [
        { id: 1, name: 'Counterspell', provider_id: 'pid-cs' },
        { id: 2, name: 'Island', provider_id: 'pid-is' },
      ],
    },
  })
  cur = feed.state().current
  assert.equal(cur.reveals.length, 1)
  assert.equal(cur.reveals[0].ownerName, 'Nissa')
  assert.equal(cur.reveals[0].zone, 'hand')
  assert.deepEqual(
    cur.reveals[0].cards.map((c) => c.name),
    ['Counterspell', 'Island'],
  )

  // Event_DumpZone logs cleanly
  send({
    player_id: 9,
    '[Event_DumpZone.ext]': { zone_owner_id: 9, zone_name: 'deck', number_cards: 3, is_reversed: false },
  })
  assert.equal(feed.state().current.log.at(-1).text, 'is looking at the top 3 cards of their library')
})
