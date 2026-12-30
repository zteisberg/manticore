const test = require('node:test')
const assert = require('node:assert/strict')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const fs = require('node:fs')
const crypto = require('node:crypto')

const { encode, decode, Enums } = require('../app/proto.cjs')
const auth = require('../app/auth.cjs')
const { StandaloneClient, resolveTransport } = require('../app/client.cjs')
const { ServerStore } = require('../app/store.cjs')
const { Feed } = require('../app/feed.cjs')
const { Cache } = require('../app/cache.cjs')

const { MessageType, ResponseCode } = Enums

function frame(msg) {
  const body = encode('ServerMessage', msg)
  const head = Buffer.allocUnsafe(4)
  head.writeUInt32BE(body.length, 0)
  return Buffer.concat([head, body])
}

async function waitFor(predicate, timeoutMs = 1500) {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) break
    await new Promise((r) => setTimeout(r, 10))
  }
}

function createMockServatrice(handler) {
  const server = net.createServer((socket) => {
    socket.setNoDelay(true)
    socket.on('error', () => {})
    let buf = Buffer.alloc(0)
    let firstFrameSeen = false
    const send = (msg) => socket.write(frame(msg))
    handler.onConnect?.(socket, send)
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk])
      while (buf.length >= 4) {
        const len = buf.readUInt32BE(0)
        if (buf.length < 4 + len) break
        const payload = buf.subarray(4, 4 + len)
        buf = buf.subarray(4 + len)
        if (!firstFrameSeen && len === 0) {
          firstFrameSeen = true
          handler.onHandshake?.(socket, send)
          continue
        }
        const cmd = decode('CommandContainer', payload)
        handler.onCommand?.(cmd, send, socket)
      }
    })
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({
        port: addr.port,
        close: () => new Promise((done) => server.close(done)),
      })
    })
  })
}

test('protobuf codec round-trips extensions, negative sint32/enum, and skips unknown fields', () => {
  const encoded = encode('ServerMessage', {
    message_type: MessageType.RESPONSE,
    response: {
      cmd_id: 42,
      response_code: ResponseCode.RespNotConnected,
      login: {
        user_info: { name: 'Ari', id: -7, user_level: 3 },
        missing_features: ['challenge_response_auth'],
      },
    },
  })
  // Append an unknown length-delimited field (tag 99, wire 2, length 3, "xyz")
  const withUnknown = Buffer.concat([encoded, Buffer.from([0x9a, 0x06, 0x03, 0x78, 0x79, 0x7a])])
  const decoded = decode('ServerMessage', withUnknown)
  assert.equal(decoded.message_type, MessageType.RESPONSE)
  assert.equal(decoded.response.cmd_id, 42)
  assert.equal(decoded.response.response_code, ResponseCode.RespNotConnected)
  assert.equal(decoded.response.login.user_info.name, 'Ari')
  assert.equal(decoded.response.login.user_info.id, -7)
  assert.deepEqual(decoded.response.login.missing_features, ['challenge_response_auth'])
})

test('auth crypto implements legacy SHA-512 rounds, scrypt verifiers, challenge HMAC, and bounds checks', () => {
  const legacy = auth.computeLegacyHash('secret-pass', '0123456789ABCDEF')
  assert.ok(legacy.startsWith('0123456789ABCDEF'))
  assert.equal(legacy.length, 16 + 88) // 16-char salt + base64(64-byte SHA-512)
  assert.equal(legacy, auth.computeLegacyHash('secret-pass', '0123456789ABCDEF'))

  assert.equal(auth.costParamsAreSane(32768, 8, 1), true)
  assert.equal(auth.costParamsAreSane(1000, 8, 1), false) // not power of 2
  assert.equal(auth.costParamsAreSane(512, 8, 1), false) // too small
  assert.equal(auth.costParamsAreSane(32768, 64, 1), false) // r too large

  // Use smaller valid N=1024 to keep test fast while testing real scrypt + verifier parsing
  const salt = Buffer.from('0123456789abcdef')
  const key = auth.deriveScryptKey('hunter2', salt, 1024, 8, 1)
  assert.equal(key.length, 64)
  const stored = `$scrypt$1024$8$1$${salt.toString('base64')}$${key.toString('base64')}`
  const parsed = auth.parsePasswordVerifier(stored)
  assert.equal(parsed.isValid, true)
  assert.equal(parsed.n, 1024)
  assert.deepEqual(parsed.verifier, key)

  const nonce = Buffer.from('server-nonce-1234')
  const challenge = auth.computeChallengeResponse(key, nonce)
  const expectedMac = crypto.createHmac('sha256', key).update(nonce).digest('base64')
  assert.equal(challenge, `$challenge$${nonce.toString('base64')}$${expectedMac}`)

  const cid = auth.computeClientId('base-id', 'server.cockatrice.us')
  assert.match(cid, /^[0-9a-f]{15}$/)

  const rooster = auth.PUBLIC_SERVERS.find((s) => s.id === 'rooster-ranges')
  assert.equal(rooster.port, 443)
  assert.equal(resolveTransport(rooster.port, 'auto'), 'wss')
})

test('server store persists profiles and encrypts saved secrets without plaintext on disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '3dtrice-store-'))
  const file = path.join(dir, 'servers.json')
  const mockSafeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from('ENC:' + Buffer.from(s, 'utf8').toString('base64'), 'utf8'),
    decryptString: (b) => Buffer.from(b.toString('utf8').replace(/^ENC:/, ''), 'base64').toString('utf8'),
  }
  const store = new ServerStore(file, mockSafeStorage)
  const saved = store.saveProfile({
    name: 'Test Server',
    host: 'example.test',
    port: 4747,
    username: 'Planeswalker',
    password: 'super-secret-password',
    rememberSecret: true,
  })
  const rawOnDisk = fs.readFileSync(file, 'utf8')
  assert.equal(rawOnDisk.includes('super-secret-password'), false)
  assert.equal(saved.saved[0].hasSecret, true)
  assert.equal(store.getSecret(saved.id).password, 'super-secret-password')

  // Upgrading to a scrypt verifier replaces the stored password
  store.saveVerifier('example.test', 4747, 'Planeswalker', '$scrypt$1024$8$1$aa$bb')
  assert.equal(store.getSecret(saved.id).password, '')
  assert.equal(store.getSecret(saved.id).storedVerifier, '$scrypt$1024$8$1$aa$bb')

  const afterDelete = store.deleteProfile(saved.id)
  assert.equal(afterDelete.saved.length, 0)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('standalone client completes TCP v14 handshake, scrypt challenge-response auth, lobby, and game sync', async () => {
  const salt = Buffer.from('0123456789abcdef')
  const expectedKey = auth.deriveScryptKey('correct-horse', salt, 1024, 8, 1)
  const nonce = Buffer.from('unique-server-nonce')
  const expectedChallenge = auth.computeChallengeResponse(expectedKey, nonce)
  const receivedCommands = []

  const mock = await createMockServatrice({
    onHandshake(socket, send) {
      // Send Cockatrice v14 60-byte XML banner right before first protobuf frame
      socket.write(Buffer.from('<?xml version="1.0"?><cockatrice_server_banner_padding_1234>'))
      send({
        message_type: MessageType.SESSION_EVENT,
        session_event: {
          server_identification: {
            server_name: 'Mock Rooster Ranges',
            server_version: '3.1.2-mock',
            protocol_version: 14,
            server_options: 1,
            supports_challenge_response: true,
          },
        },
      })
    },
    onCommand(cmd, send) {
      receivedCommands.push(cmd)
      const sc = cmd.session_command?.[0]
      const rc = cmd.room_command?.[0]
      const gc = cmd.game_command?.[0]

      if (sc?.request_password_salt) {
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: ResponseCode.RespOk,
            password_salt: {
              password_salt: salt.toString('base64'),
              scrypt_salt: salt.toString('base64'),
              n: 1024,
              r: 8,
              p: 1,
              nonce,
              needs_migration: false,
            },
          },
        })
      } else if (sc?.login) {
        const ok = sc.login.hashed_password === expectedChallenge
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: ok ? ResponseCode.RespOk : ResponseCode.RespWrongPassword,
            login: ok
              ? { user_info: { name: sc.login.user_name, id: 7, user_level: 3 } }
              : { denied_reason_str: 'Bad password' },
          },
        })
        if (ok) {
          send({
            message_type: MessageType.SESSION_EVENT,
            session_event: { server_message: { message: 'Welcome to Mock Rooster Ranges!' } },
          })
        }
      } else if (sc?.list_rooms) {
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
        send({
          message_type: MessageType.SESSION_EVENT,
          session_event: {
            list_rooms: {
              room_list: [
                {
                  room_id: 1,
                  name: 'Magic Room',
                  description: 'Main lobby',
                  game_count: 1,
                  player_count: 2,
                  auto_join: true,
                },
              ],
            },
          },
        })
      } else if (sc?.join_room) {
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: ResponseCode.RespOk,
            join_room: {
              room_info: {
                room_id: 1,
                name: 'Magic Room',
                user_list: [{ name: 'Ari' }, { name: 'Nissa' }],
                gametype_list: [{ game_type_id: 1, description: 'Commander' }],
                game_list: [
                  {
                    room_id: 1,
                    game_id: 55,
                    description: 'Casual EDH',
                    max_players: 4,
                    player_count: 1,
                    spectators_allowed: true,
                    creator_info: { name: 'Nissa' },
                    game_types: [1],
                  },
                ],
              },
            },
          },
        })
      } else if (rc?.room_say) {
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
        send({
          message_type: MessageType.ROOM_EVENT,
          room_event: {
            room_id: cmd.room_id,
            room_say: { name: 'Ari', message: rc.room_say.message, message_type: 0 },
          },
        })
      } else if (rc?.join_game) {
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
        send({
          message_type: MessageType.SESSION_EVENT,
          session_event: {
            game_joined: {
              game_info: { room_id: 1, game_id: 55, description: 'Casual EDH', max_players: 4 },
              host_id: 1,
              player_id: 7,
              spectator: false,
            },
          },
        })
        send({
          message_type: MessageType.GAME_EVENT_CONTAINER,
          game_event_container: {
            game_id: 55,
            event_list: [
              {
                player_id: -1,
                '[Event_GameStateChanged.ext]': {
                  game_started: true,
                  active_player_id: 7,
                  active_phase: 3,
                  player_list: [
                    {
                      properties: { player_id: 1, user_info: { name: 'Nissa' } },
                      zone_list: [{ name: 'deck', card_count: 99 }],
                      counter_list: [{ id: 0, name: 'life', count: 40 }],
                    },
                    {
                      properties: { player_id: 7, user_info: { name: 'Ari' } },
                      zone_list: [{ name: 'deck', card_count: 99 }],
                      counter_list: [{ id: 0, name: 'life', count: 40 }],
                    },
                  ],
                },
              },
              {
                player_id: 7,
                '[Event_DrawCards.ext]': {
                  number: 1,
                  cards: [{ id: 10, name: 'Sol Ring' }],
                },
              },
              {
                player_id: 7,
                '[Event_MoveCard.ext]': {
                  start_player_id: 7,
                  start_zone: 'hand',
                  card_id: 10,
                  target_player_id: 7,
                  target_zone: 'table',
                  new_card_id: 11,
                  x: 2,
                  y: 1,
                },
              },
              {
                player_id: 7,
                '[Event_SetCardAttr.ext]': {
                  zone_name: 'table',
                  card_id: 11,
                  attribute: 'AttrTapped',
                  attr_value: '1',
                },
              },
            ],
          },
        })
      } else if (gc?.deck_select) {
        // Servatrice checks cmd.has_deck_id() first and returns RespNameNotFound if deck_id is present on the wire.
        const ok = gc.deck_select.deck_id === undefined && typeof gc.deck_select.deck === 'string'
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: ok ? ResponseCode.RespOk : ResponseCode.RespNameNotFound,
          },
        })
      } else if (gc?.ready_start || gc?.leave_game) {
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
      }
    },
  })

  const client = new StandaloneClient({ pingIntervalMs: 0, commandTimeoutMs: 5000 })
  const feed = new Feed()
  client.on('game-packet', (pkt) => feed.packet(pkt))

  try {
    await client.connect({
      host: '127.0.0.1',
      port: mock.port,
      transport: 'tcp',
      username: 'Ari',
      password: 'correct-horse',
    })

    await waitFor(() => client.snapshot().rooms[0]?.joined)
    const snap = client.snapshot()
    assert.equal(snap.connected, true)
    assert.equal(snap.server.name, 'Mock Rooster Ranges')
    assert.equal(snap.server.message, 'Welcome to Mock Rooster Ranges!')
    assert.equal(snap.activeRoomId, 1)
    assert.equal(snap.rooms[0].joined, true)
    assert.equal(snap.rooms[0].games[0].description, 'Casual EDH')

    await client.sayRoom(1, 'glhf!')
    await waitFor(() => client.snapshot().rooms[0]?.chat.length > 0)
    assert.equal(client.snapshot().rooms[0].chat.at(-1).message, 'glhf!')

    await client.joinGame(1, 55)
    await waitFor(() => feed.state().current?.cards?.length > 0)

    const view = feed.state().current
    assert.ok(view)
    assert.equal(view.interactive, true)
    assert.equal(view.gameId, 55)
    assert.equal(view.players[0].name, 'Ari')
    assert.equal(view.players[0].deck, 98)
    assert.equal(view.cards[0].name, 'Sol Ring')
    assert.equal(view.cards[0].zone, 'table')
    assert.equal(view.cards[0].tapped, true)

    await client.selectDeck(55, '<cockatrice_deck version="1"></cockatrice_deck>')
    await client.readyStart(55, true)
    await client.readyStart(55, true, true)
    assert.equal(client.snapshot().joinedGames[0].deckLoaded, true)
    assert.equal(client.snapshot().joinedGames[0].ready, true)
    const readyCmds = receivedCommands.filter((c) => c.game_command?.[0]?.ready_start)
    assert.equal(readyCmds[0].game_command[0].ready_start.force_start, undefined)
    assert.equal(readyCmds[1].game_command[0].ready_start.force_start, true)

    await client.leaveGame(55)
    assert.equal(client.snapshot().joinedGames.length, 0)
  } finally {
    client.disconnect('', false)
    await mock.close()
  }
})

test('standalone client handles protocol mismatch and registration activation flow', async () => {
  const mismatch = await createMockServatrice({
    onHandshake(_, send) {
      send({
        message_type: MessageType.SESSION_EVENT,
        session_event: {
          server_identification: { server_name: 'Old', protocol_version: 13 },
        },
      })
    },
  })
  const c1 = new StandaloneClient({ pingIntervalMs: 0 })
  try {
    await assert.rejects(
      () => c1.connect({ host: '127.0.0.1', port: mismatch.port, transport: 'tcp', username: 'Ari' }),
      /Incompatible server protocol v13/,
    )
  } finally {
    c1.disconnect('', false)
    await mismatch.close()
  }

  let activated = false
  const regServer = await createMockServatrice({
    onHandshake(_, send) {
      send({
        message_type: MessageType.SESSION_EVENT,
        session_event: {
          server_identification: {
            server_name: 'RegServer',
            protocol_version: 14,
            server_options: 1,
            supports_challenge_response: false,
          },
        },
      })
    },
    onCommand(cmd, send) {
      const sc = cmd.session_command?.[0]
      if (sc?.register) {
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: ResponseCode.RespRegistrationAcceptedNeedsActivation,
          },
        })
      } else if (sc?.activate) {
        activated = sc.activate.token === 'TOKEN-123'
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: activated
              ? ResponseCode.RespActivationAccepted
              : ResponseCode.RespActivationFailed,
          },
        })
      } else if (sc?.login) {
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: ResponseCode.RespOk,
            login: { user_info: { name: sc.login.user_name, id: 1 } },
          },
        })
      } else if (sc?.list_rooms) {
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
      }
    },
  })
  const c2 = new StandaloneClient({ pingIntervalMs: 0 })
  try {
    const reg = await c2.register({
      host: '127.0.0.1',
      port: regServer.port,
      transport: 'tcp',
      username: 'NewPlayer',
      password: 'pw',
      email: 'new@example.com',
    })
    assert.equal(reg.needsActivation, true)
    assert.equal(c2.snapshot().needsActivation.username, 'NewPlayer')

    await c2.activate({
      host: '127.0.0.1',
      port: regServer.port,
      transport: 'tcp',
      username: 'NewPlayer',
      token: 'TOKEN-123',
    })
    assert.equal(activated, true)
    assert.equal(c2.snapshot().connected, true)
  } finally {
    c2.disconnect('', false)
    await regServer.close()
  }
})

test('standalone client sends all basic gameplay commands with valid protobuf payloads and logs table events', async () => {
  const gameCmds = []
  let rejectContext = false
  const mock = await createMockServatrice({
    onHandshake(_, send) {
      send({
        message_type: MessageType.SESSION_EVENT,
        session_event: {
          server_identification: { server_name: 'PlayTest', protocol_version: 14, server_options: 0 },
        },
      })
    },
    onCommand(cmd, send) {
      const sc = cmd.session_command?.[0]
      const gc = cmd.game_command?.[0]
      if (sc?.login) {
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: ResponseCode.RespOk,
            login: { user_info: { name: sc.login.user_name, id: 7 } },
          },
        })
        send({
          message_type: MessageType.SESSION_EVENT,
          session_event: {
            game_joined: {
              game_info: { room_id: 1, game_id: 99, description: 'Live Play', max_players: 2 },
              host_id: 7,
              player_id: 7,
              spectator: false,
            },
          },
        })
        send({
          message_type: MessageType.GAME_EVENT_CONTAINER,
          game_event_container: {
            game_id: 99,
            event_list: [
              {
                player_id: -1,
                '[Event_GameStateChanged.ext]': {
                  game_started: true,
                  active_player_id: 7,
                  active_phase: 0,
                  player_list: [
                    {
                      properties: { player_id: 7, user_info: { name: 'Ari' } },
                      zone_list: [{ name: 'deck', card_count: 60 }],
                      counter_list: [{ id: 0, name: 'life', count: 20 }],
                    },
                  ],
                },
              },
            ],
          },
        })
      } else if (sc?.list_rooms) {
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
      } else if (gc) {
        gameCmds.push(gc)
        if (rejectContext) {
          send({
            message_type: MessageType.RESPONSE,
            response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespContextError },
          })
          return
        }
        if (gc.dump_zone) {
          send({
            message_type: MessageType.RESPONSE,
            response: {
              cmd_id: cmd.cmd_id,
              response_code: ResponseCode.RespOk,
              dump_zone: {
                zone_info: {
                  name: gc.dump_zone.zone_name,
                  card_count: 60,
                  card_list: [
                    { id: 0, name: 'Brainstorm', provider_id: '11111111-1111-1111-1111-111111111111' },
                    { id: 1, name: 'Island', provider_id: '22222222-2222-2222-2222-222222222222' },
                  ],
                },
              },
            },
          })
          return
        }
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
        if (gc.roll_die) {
          send({
            message_type: MessageType.GAME_EVENT_CONTAINER,
            game_event_container: {
              game_id: 99,
              event_list: [{ player_id: 7, '[Event_RollDie.ext]': { sides: gc.roll_die.sides, value: 19 } }],
            },
          })
        } else if (gc.shuffle) {
          send({
            message_type: MessageType.GAME_EVENT_CONTAINER,
            game_event_container: {
              game_id: 99,
              event_list: [{ player_id: 7, '[Event_Shuffle.ext]': { zone_name: 'deck' } }],
            },
          })
        } else if (gc.game_say) {
          send({
            message_type: MessageType.GAME_EVENT_CONTAINER,
            game_event_container: {
              game_id: 99,
              event_list: [{ player_id: 7, '[Event_GameSay.ext]': { message: gc.game_say.message } }],
            },
          })
        }
      }
    },
  })

  const client = new StandaloneClient({ pingIntervalMs: 0, commandTimeoutMs: 5000 })
  const feed = new Feed()
  client.on('game-packet', (pkt) => feed.packet(pkt))

  try {
    await client.connect({ host: '127.0.0.1', port: mock.port, transport: 'tcp', username: 'Ari' })
    await client.drawCards(99, 2)
    await client.undoDraw(99)
    await client.shuffle(99)
    await client.mulligan(99, 6)
    await client.rollDie(99, 20, 1)
    await client.moveCard(99, {
      startPlayerId: 7,
      startZone: 'hand',
      cardId: 12,
      targetPlayerId: 7,
      targetZone: 'table',
      x: 3,
      y: 1,
      faceDown: true,
    })
    await client.setCardAttr(99, { zone: 'table', cardId: 12, attribute: 'AttrTapped', value: '1' })
    await client.setCardAttr(99, { zone: 'table', attribute: 'AttrTapped', value: '0' })
    await client.flipCard(99, { zone: 'table', cardId: 12, faceDown: false })
    await client.incCardCounter(99, { zone: 'table', cardId: 12, counterId: 0, delta: 1 })
    await client.createToken(99, {
      name: 'Treasure Token',
      pt: '',
      color: '',
      annotation: 'Sac for mana',
      providerId: '0d9461c3-f545-4efb-926e-759961db0495',
    })
    const dumped = await client.dumpZone(99, { playerId: 7, zoneName: 'deck', numberCards: 2 })
    assert.equal(dumped.zone.cardCount, 60)
    assert.equal(dumped.zone.cards[0].name, 'Brainstorm')
    assert.equal(dumped.zone.cards[0].id, 0)
    await client.createArrow(99, {
      startPlayerId: 7,
      startZone: 'table',
      startCardId: 12,
      targetPlayerId: 7,
      targetZone: 'table',
      targetCardId: 13,
    })
    await client.deleteArrow(99, 5)
    await client.incCounter(99, 0, -2)
    await client.setActivePhase(99, 3)
    await client.nextTurn(99)
    await client.concede(99, false)
    await client.concede(99, true)
    await client.sayGame(99, 'Good game!')
    await waitFor(() => (feed.state().current?.log?.length || 0) >= 4)

    assert.equal(gameCmds[0].draw_cards.number, 2)
    assert.ok(gameCmds[1].undo_draw)
    assert.equal(gameCmds[2].shuffle.zone_name, 'deck')
    assert.equal(gameCmds[3].mulligan.number, 6)
    assert.equal(gameCmds[4].roll_die.sides, 20)
    assert.equal(gameCmds[5].move_card.cards_to_move.card[0].card_id, 12)
    assert.equal(gameCmds[5].move_card.cards_to_move.card[0].face_down, true)
    assert.equal(gameCmds[6].set_card_attr.card_id, 12)
    assert.equal(gameCmds[6].set_card_attr.attribute, 'AttrTapped')
    assert.equal(gameCmds[7].set_card_attr.card_id, undefined) // untap all omits card_id
    assert.equal(gameCmds[8].flip_card.face_down, false)
    assert.equal(gameCmds[9].inc_card_counter.counter_delta, 1)
    assert.equal(gameCmds[10].create_token.card_name, 'Treasure Token')
    assert.equal(gameCmds[10].create_token.card_provider_id, '0d9461c3-f545-4efb-926e-759961db0495')
    assert.equal(gameCmds[10].create_token.target_card_id, undefined)
    assert.equal(gameCmds[11].dump_zone.number_cards, 2)
    assert.equal(gameCmds[12].create_arrow.target_card_id, 13)
    assert.equal(gameCmds[13].delete_arrow.arrow_id, 5)
    assert.equal(gameCmds[14].inc_counter.delta, -2)
    assert.equal(gameCmds[15].set_active_phase.phase, 3)
    assert.ok(gameCmds[16].next_turn)
    assert.ok(gameCmds[17].concede)
    assert.ok(gameCmds[18].unconcede)
    assert.equal(gameCmds[19].game_say.message, 'Good game!')

    await client.moveCard(99, {
      startPlayerId: 7,
      startZone: 'table',
      cardId: 12,
      targetPlayerId: 0,
      targetZone: 'table',
      x: -1,
      y: 0,
    })
    const transfer = gameCmds[20].move_card
    assert.equal(transfer.start_player_id, 7)
    assert.equal(transfer.target_player_id, 0)
    assert.equal(transfer.target_zone, 'table')
    assert.equal(transfer.x, -1)

    await client.createToken(99, {
      zone: 'stack',
      name: 'Insectile Aberration',
      pt: '3/2',
      targetZone: 'stack',
      targetCardId: 0,
      targetMode: 1,
      destroyOnZoneChange: false,
    })
    const transform = gameCmds.at(-1).create_token
    assert.equal(transform.zone, 'stack')
    assert.equal(transform.target_zone, 'stack')
    assert.equal(transform.target_card_id, 0)
    assert.equal(transform.target_mode, 1)
    assert.equal(transform.destroy_on_zone_change, false)
    assert.equal(transform.pt, '3/2')

    const view = feed.state().current
    assert.equal(view.meId, 7)
    assert.equal(view.log.length, 4)
    assert.equal(view.log[0].text, 'started')
    assert.match(view.log[1].text, /shuffled/)
    assert.match(view.log[2].text, /rolled 19 \(d20\)/)
    assert.equal(view.log[3].text, 'Good game!')

    rejectContext = true
    await assert.rejects(() => client.setActivePhase(99, 9), /^Error: It’s not your turn\.$/)
    await assert.rejects(() => client.nextTurn(99), /^Error: It’s not your turn\.$/)
    await assert.rejects(() => client.undoDraw(99), /^Error: Game or room context mismatch\.$/)
  } finally {
    client.disconnect('', false)
    await mock.close()
  }
})

test('cache merges XML/customsets, resolves token aliases, searches tokens, and caches on-demand downloads', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '3dtrice-cache-'))
  const artDir = path.join(root, 'art-cache')
  fs.mkdirSync(path.join(root, 'customsets'), { recursive: true })
  fs.mkdirSync(path.join(root, 'pics', 'CUSTOM'), { recursive: true })

  const sampleJpeg = Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70])
  fs.writeFileSync(path.join(root, 'pics', 'CUSTOM', 'Custom Art.jpg'), sampleJpeg)

  fs.writeFileSync(
    path.join(root, 'tokens.xml'),
    `<cockatrice_carddatabase version="4"><cards>
      <card><name>Treasure Token</name><prop><type>Token Artifact — Treasure</type></prop>
        <set picURL="https://cards.scryfall.io/large/front/a/a/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg" uuid="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa">NEO</set>
        <token>1</token>
      </card>
    </cards></cockatrice_carddatabase>`,
  )
  fs.writeFileSync(
    path.join(root, 'customsets', 'TK.xml'),
    `<cockatrice_carddatabase version="4"><cards>
      <card><name>Soldier Token</name><text>Vigilance</text><prop><manacost>W</manacost><pt>1/1</pt><colors>W</colors><type>Token Creature — Soldier</type></prop>
        <set uuid="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb">M21</set>
        <token>1</token>
      </card>
    </cards></cockatrice_carddatabase>`,
  )

  const fetched = []
  const cache = new Cache(root, path.join(root, 'cache'), null, {
    artDir,
    allowDownload: true,
    minGapMs: 0,
    fetcher: async (url) => {
      fetched.push(url)
      return { ok: true, arrayBuffer: async () => sampleJpeg }
    },
  })

  try {
    // 1. Custom pics take priority with zero network fetch
    const customUrl = await cache.pictureAsync('Custom Art', '')
    assert.ok(customUrl.startsWith('data:image/jpeg;base64,'))
    assert.equal(fetched.length, 0)

    // 2. Token alias ("Treasure" -> "Treasure Token") downloads picURL once and caches on disk
    const tok1 = await cache.pictureAsync('Treasure', '')
    assert.ok(tok1.startsWith('data:image/jpeg;base64,'))
    assert.equal(fetched.length, 1)
    assert.match(fetched[0], /aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/)

    // Second lookup hits local art-cache with zero extra fetches
    const tok2 = await cache.pictureAsync('Treasure Token', '')
    assert.equal(tok2, tok1)
    assert.equal(fetched.length, 1)

    // 3. Token search covers both tokens.xml and customsets/TK.xml
    const results = cache.searchTokens('soldier')
    assert.equal(results.length, 1)
    assert.equal(results[0].name, 'Soldier Token')
    assert.equal(results[0].pt, '1/1')
    assert.equal(results[0].colors, 'w')
    assert.equal(results[0].providerId, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')

    // 4. Card metadata returns type, colors, and CMC for library sorting/filtering
    const meta = cache.getCardMeta(['Soldier Token', 'Treasure Token'])
    assert.equal(meta['Soldier Token'].colors, 'w')
    assert.equal(meta['Soldier Token'].type, 'Token Creature — Soldier')
    assert.equal(meta['Soldier Token'].manacost, 'W')
    assert.equal(meta['Soldier Token'].text, 'Vigilance')
    assert.equal(meta['Treasure Token'].cmc, 0)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('cache batches UUID-less cards via /cards/collection and retries 429 on API and CDN', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '3dtrice-batch-'))
  const artDir = path.join(root, 'art-cache')
  const sampleJpeg = Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70])
  let collectionCalls = 0
  let namedCalls = 0
  let cdnCalls = 0

  const cache = new Cache(root, path.join(root, 'cache'), null, {
    artDir,
    allowDownload: true,
    apiGapMs: 0,
    cdnGapMs: 0,
    batchWindowMs: 10,
    retryBaseMs: 2,
    maxRetries: 2,
    fetcher: async (url, init) => {
      if (url === 'https://api.scryfall.com/cards/collection') {
        collectionCalls++
        if (collectionCalls === 1) return { ok: false, status: 429 }
        const names = JSON.parse(init.body).identifiers.map((x) => x.name)
        assert.equal(names.length, 3)
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: names.map((name, i) => ({
              id: `aaaaaaaa-0000-0000-0000-00000000000${i + 1}`,
              name,
              image_uris: { normal: `https://cards.scryfall.io/normal/front/a/a/${i + 1}.jpg` },
            })),
          }),
        }
      }
      if (url.startsWith('https://api.scryfall.com/cards/named')) {
        namedCalls++
        return { ok: false, status: 429 }
      }
      if (url.startsWith('https://cards.scryfall.io/')) {
        cdnCalls++
        if (cdnCalls === 1) return { ok: false, status: 429 }
        return { ok: true, status: 200, arrayBuffer: async () => sampleJpeg }
      }
      return { ok: false, status: 404 }
    },
  })

  try {
    const results = await Promise.all([
      cache.pictureAsync('Vineglimmer Snarl', ''),
      cache.pictureAsync('Rampant Growth', ''),
      cache.pictureAsync('Cultivate', ''),
    ])
    assert.equal(
      results.every((r) => typeof r === 'string' && r.startsWith('data:image/jpeg;base64,')),
      true,
    )
    // 1 initial 429 + 1 successful batched retry for all 3 cards
    assert.equal(collectionCalls, 2)
    assert.equal(namedCalls, 0)
    // 1 initial CDN 429 + 3 successful CDN downloads
    assert.equal(cdnCalls, 4)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('cache resolves creature, vehicle, and DFC front/back P/T via Scryfall and exposes it in getCardMeta', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '3dtrice-pt-meta-'))
  const cache = new Cache(root, path.join(root, 'cache'), null, {
    artDir: path.join(root, 'art-cache'),
    allowDownload: true,
    apiGapMs: 0,
    cdnGapMs: 0,
    fetcher: async (url) => {
      if (url === 'https://api.scryfall.com/cards/collection') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: '11111111-1111-1111-1111-111111111111',
                name: 'Delver of Secrets // Insectile Aberration',
                layout: 'transform',
                cmc: 1,
                card_faces: [
                  {
                    name: 'Delver of Secrets',
                    type_line: 'Creature — Human Wizard',
                    mana_cost: '{U}',
                    colors: ['U'],
                    power: '1',
                    toughness: '1',
                    oracle_text: 'At the beginning of your upkeep, look at the top card of your library.',
                  },
                  {
                    name: 'Insectile Aberration',
                    type_line: 'Creature — Human Insect',
                    colors: ['U'],
                    power: '3',
                    toughness: '2',
                    oracle_text: 'Flying',
                  },
                ],
              },
              {
                id: '22222222-2222-2222-2222-222222222222',
                name: "Smuggler's Copter",
                type_line: 'Artifact — Vehicle',
                mana_cost: '{2}',
                colors: [],
                cmc: 2,
                power: '3',
                toughness: '3',
                oracle_text: 'Flying\nCrew 1',
              },
              {
                id: '33333333-3333-3333-3333-333333333333',
                name: 'Esika, God of the Tree // The Prismatic Bridge',
                layout: 'modal_dfc',
                cmc: 3,
                card_faces: [
                  {
                    name: 'Esika, God of the Tree',
                    type_line: 'Legendary Creature — God',
                    mana_cost: '{1}{G}{G}',
                    colors: ['G'],
                    power: '1',
                    toughness: '4',
                    oracle_text: 'Vigilance',
                  },
                  {
                    name: 'The Prismatic Bridge',
                    type_line: 'Legendary Enchantment',
                    mana_cost: '{W}{U}{B}{R}{G}',
                    colors: ['W', 'U', 'B', 'R', 'G'],
                    oracle_text:
                      'At the beginning of your upkeep, reveal cards from the top of your library.',
                  },
                ],
              },
            ],
          }),
        }
      }
      return { ok: false, status: 404 }
    },
  })

  try {
    const deckMeta = await cache.getDeckMeta([
      'Delver of Secrets',
      'Insectile Aberration',
      "Smuggler's Copter",
      'Esika, God of the Tree',
      'The Prismatic Bridge',
    ])
    assert.equal(deckMeta['Delver of Secrets'].pt, '1/1')
    assert.equal(deckMeta['Insectile Aberration'].pt, '3/2')
    assert.equal(deckMeta["Smuggler's Copter"].pt, '3/3')
    assert.equal(deckMeta['Esika, God of the Tree'].pt, '1/4')
    assert.equal(deckMeta['The Prismatic Bridge'].pt, '')

    // Subsequent synchronous getCardMeta reuses fetched deckInfo even without local XML
    const cardMeta = cache.getCardMeta([
      'Delver of Secrets',
      'Insectile Aberration',
      "Smuggler's Copter",
      'The Prismatic Bridge',
    ])
    assert.equal(cardMeta['Delver of Secrets'].pt, '1/1')
    assert.equal(cardMeta['Insectile Aberration'].pt, '3/2')
    assert.equal(cardMeta["Smuggler's Copter"].pt, '3/3')
    assert.equal(cardMeta['The Prismatic Bridge'].pt, '')
    const [back] = await cache.relatedCards('Delver of Secrets')
    assert.equal(back.pt, '3/2')
    assert.match(cache.buildDownloadCandidates(back.name, back.providerId)[0].url, /\/back\//)
    const [front] = await cache.relatedCards(back.name)
    assert.equal(front.name, 'Delver of Secrets')
    assert.match(cache.buildDownloadCandidates(front.name, front.providerId)[0].url, /\/front\//)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('standalone client encodes and sends zone property, peek, and reveal commands', async () => {
  const received = []
  const srv = await createMockServatrice({
    onConnect(_socket, send) {
      send({
        message_type: MessageType.SESSION_EVENT,
        session_event: {
          server_identification: {
            server_name: 'Mock',
            server_version: '3.1.2',
            protocol_version: 14,
            server_options: 1,
            supports_challenge_response: false,
          },
        },
      })
    },
    onCommand(cmd, send) {
      const sc = cmd.session_command?.[0]
      if (sc?.login) {
        send({
          message_type: MessageType.RESPONSE,
          response: {
            cmd_id: cmd.cmd_id,
            response_code: ResponseCode.RespOk,
            login: { user_info: { name: 'Ari', id: 7 } },
          },
        })
        return
      }
      if (sc?.list_rooms) {
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
        return
      }
      const gc = cmd.game_command?.[0]
      if (gc) {
        received.push(gc)
        send({
          message_type: MessageType.RESPONSE,
          response: { cmd_id: cmd.cmd_id, response_code: ResponseCode.RespOk },
        })
      }
    },
  })

  const client = new StandaloneClient({ pingIntervalMs: 0 })
  try {
    await client.connect({ host: '127.0.0.1', port: srv.port, transport: 'tcp', username: 'Ari' })

    await client.changeZoneProperties(55, {
      zoneName: 'deck',
      alwaysRevealTopCard: true,
      alwaysLookAtTopCard: false,
    })
    await client.changeZoneProperties(55, {
      zoneName: 'deck',
      alwaysLookAtTopCard: true,
    })
    await client.revealCards(55, { zoneName: 'table', cardId: 19, playerId: 7 })
    await client.revealCards(55, { zoneName: 'deck', topCards: 3, playerId: 9 })
    await client.revealCards(55, { zoneName: 'deck', playerId: 9, grantWriteAccess: true })
    await client.revealCards(55, { zoneName: 'hand', cardId: -2 })
    await client.revealRandomCards(55, { zoneName: 'hand', numberOfCards: 2, playerId: 9 })

    assert.equal(received.length, 7)
    assert.deepEqual(
      { ...received[0].change_zone_properties },
      {
        zone_name: 'deck',
        always_reveal_top_card: true,
        always_look_at_top_card: false,
      },
    )
    assert.deepEqual(
      { ...received[1].change_zone_properties },
      {
        zone_name: 'deck',
        always_look_at_top_card: true,
      },
    )
    assert.deepEqual(
      { ...received[2].reveal_cards },
      {
        zone_name: 'table',
        card_id: [19],
        player_id: 7,
      },
    )
    assert.deepEqual(
      { ...received[3].reveal_cards },
      {
        zone_name: 'deck',
        card_id: [0],
        player_id: 9,
        top_cards: 3,
      },
    )
    assert.deepEqual(
      { ...received[4].reveal_cards },
      {
        zone_name: 'deck',
        player_id: 9,
        grant_write_access: true,
      },
    )
    assert.deepEqual(
      { ...received[5].reveal_cards },
      {
        zone_name: 'hand',
        card_id: [-2],
      },
    )
    assert.deepEqual(
      { ...received[6].reveal_random_cards },
      {
        zone_name: 'hand',
        number_of_cards: 2,
        player_id: 9,
      },
    )

    // Round-trip inbound Event_RevealCards, Event_DumpZone, and Event_ChangeZoneProperties
    const wire = encode('ServerMessage', {
      message_type: MessageType.GAME_EVENT_CONTAINER,
      game_event_container: {
        game_id: 55,
        event_list: [
          {
            player_id: 7,
            '[Event_ChangeZoneProperties.ext]': {
              zone_name: 'deck',
              always_reveal_top_card: true,
              always_look_at_top_card: false,
            },
          },
          {
            player_id: 7,
            '[Event_RevealCards.ext]': {
              zone_name: 'table',
              card_id: [19],
              other_player_id: 7,
              number_of_cards: 1,
              cards: [{ id: 19, name: 'Willbender', provider_id: 'pid-wb', face_down: true }],
            },
          },
          {
            player_id: 9,
            '[Event_DumpZone.ext]': {
              zone_owner_id: 9,
              zone_name: 'deck',
              number_cards: 3,
              is_reversed: true,
            },
          },
        ],
      },
    })
    const dec = decode('ServerMessage', wire)
    const evs = dec.game_event_container.event_list
    assert.equal(evs[0]['[Event_ChangeZoneProperties.ext]'].always_reveal_top_card, true)
    assert.equal(evs[0]['[Event_ChangeZoneProperties.ext]'].always_look_at_top_card, false)
    assert.equal(evs[1]['[Event_RevealCards.ext]'].cards[0].name, 'Willbender')
    assert.equal(evs[1]['[Event_RevealCards.ext]'].cards[0].face_down, true)
    assert.deepEqual(evs[1]['[Event_RevealCards.ext]'].card_id, [19])
    assert.equal(evs[2]['[Event_DumpZone.ext]'].number_cards, 3)
    assert.equal(evs[2]['[Event_DumpZone.ext]'].is_reversed, true)
  } finally {
    client.disconnect('', false)
    await srv.close()
  }
})
