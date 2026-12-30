import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { buildWeb } from '../scripts/build-web.mjs'
import * as webProto from '../src/web/proto.js'
import * as webAuth from '../src/web/auth.js'
import { Feed as WebFeed } from '../src/web/feed.js'
import { WebStandaloneClient, resolveWebTransport } from '../src/web/client.js'
import { createWebArtResolver, cockatriceTokenName } from '../src/web/art.js'
import { createWebBridge } from '../src/web/bridge.js'
import { parseCod, serializeCod, parseDeckText, serializeDeckText, deckCounts } from '../src/cod.js'
import { formatRelatedLabel } from '../src/menus.js'

const require = createRequire(import.meta.url)
const nodeProto = require('../app/proto.cjs')
const nodeAuth = require('../app/auth.cjs')

test('web proto matches Node proto wire encoding and decoding', () => {
  const container = {
    cmd_id: 7,
    game_id: 42,
    game_command: [
      {
        move_card: {
          start_player_id: 0,
          start_zone: 'hand',
          cards_to_move: { card: [{ card_id: 11, tapped: true }] },
          target_player_id: 0,
          target_zone: 'table',
          x: 2,
          y: 1,
        },
      },
    ],
  }
  const webBytes = webProto.encode('CommandContainer', container)
  const nodeBytes = nodeProto.encode('CommandContainer', container)
  assert.deepEqual(Buffer.from(webBytes), nodeBytes)

  const serverMsg = {
    message_type: webProto.Enums.MessageType.RESPONSE,
    response: {
      cmd_id: 7,
      response_code: webProto.Enums.ResponseCode.RespOk,
      dump_zone: {
        zone_info: {
          name: 'deck',
          card_count: 1,
          card_list: [{ id: 5, name: 'Sol Ring', provider_id: 'abc-123' }],
        },
      },
    },
  }
  const encodedByNode = nodeProto.encode('ServerMessage', serverMsg)
  const decodedByWeb = webProto.decode('ServerMessage', new Uint8Array(encodedByNode))
  assert.equal(decodedByWeb.response.cmd_id, 7)
  assert.equal(decodedByWeb.response.response_code, webProto.Enums.ResponseCode.RespOk)
  assert.equal(decodedByWeb.response.dump_zone.zone_info.card_list[0].name, 'Sol Ring')
})

test('web auth crypto matches Node OpenSSL byte-for-byte (legacy, clientId, HMAC, scrypt)', async () => {
  const baseId = '0123456789abcdef0123456789abcdef'
  assert.equal(
    await webAuth.computeClientId(baseId, 'server.cockatrice.us'),
    nodeAuth.computeClientId(baseId, 'server.cockatrice.us'),
  )

  assert.equal(
    await webAuth.computeLegacyHash('hunter2', 'Salt1234567890ab'),
    nodeAuth.computeLegacyHash('hunter2', 'Salt1234567890ab'),
  )

  const salt = Buffer.from('0123456789abcdef', 'utf8')
  const fastWeb = await webAuth.deriveScryptKey(
    'correct horse battery staple',
    new Uint8Array(salt),
    1024,
    8,
    1,
  )
  const fastNode = nodeAuth.deriveScryptKey('correct horse battery staple', salt, 1024, 8, 1)
  assert.equal(fastWeb.length, 64)
  assert.deepEqual(Buffer.from(fastWeb), fastNode)

  // Real Cockatrice 3.1.2 cost parameters (N=32768, r=8, p=1)
  const fullWeb = await webAuth.deriveScryptKey('TricePass!42', new Uint8Array(salt), 32768, 8, 1)
  const fullNode = nodeAuth.deriveScryptKey('TricePass!42', salt, 32768, 8, 1)
  assert.deepEqual(Buffer.from(fullWeb), fullNode)

  const nonce = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])
  assert.equal(
    await webAuth.computeChallengeResponse(fullWeb, nonce),
    nodeAuth.computeChallengeResponse(fullNode, Buffer.from(nonce)),
  )

  const verifier = await webAuth.generatePasswordVerifier('MySecret')
  const parsed = webAuth.parsePasswordVerifier(verifier)
  assert.equal(parsed.isValid, true)
  assert.equal(parsed.n, 32768)
  assert.equal(parsed.verifier.length, 64)
  assert.equal(nodeAuth.parsePasswordVerifier(verifier).isValid, true)
})

test('web auth scrypt, challenge-response, and clientId bypass WebCrypto PBKDF2/HMAC/SHA-1 limits', async (t) => {
  const subtle = globalThis.crypto.subtle
  const origImportKey = subtle.importKey
  const origDeriveBits = subtle.deriveBits
  const origSign = subtle.sign
  const origDigest = subtle.digest

  const opErr = () =>
    new DOMException('The operation failed for an operation-specific reason', 'OperationError')
  subtle.importKey = async () => {
    throw opErr()
  }
  subtle.deriveBits = async () => {
    throw opErr()
  }
  subtle.sign = async () => {
    throw opErr()
  }
  subtle.digest = async (alg, data) => {
    if (alg === 'SHA-1' || alg === 'SHA-256') throw opErr()
    return origDigest.call(subtle, alg, data)
  }
  t.after(() => {
    subtle.importKey = origImportKey
    subtle.deriveBits = origDeriveBits
    subtle.sign = origSign
    subtle.digest = origDigest
  })

  // Client ID (SHA-1) across multiple input lengths including 55/56/64-byte padding boundaries
  for (const host of ['', 'a', 'server.cockatrice.us', 'x'.repeat(23), 'y'.repeat(24), 'z'.repeat(80)]) {
    assert.equal(
      await webAuth.computeClientId('0123456789abcdef0123456789abcdef', host),
      nodeAuth.computeClientId('0123456789abcdef0123456789abcdef', host),
    )
  }

  // Scrypt across empty, short, 64-byte, >64-byte, Unicode passwords and different (r, p) params
  const cases = [
    ['', Buffer.from('0123456789abcdef', 'utf8'), 1024, 8, 1],
    ['p@ssw0rd!21charsLong!', Buffer.from('0123456789abcdef', 'utf8'), 1024, 8, 1],
    ['a'.repeat(64), Buffer.from('salt-at-64-byte-key-boundary', 'utf8'), 1024, 8, 1],
    ['b'.repeat(90) + '🔥✨', Buffer.from('long-unicode-key-salt', 'utf8'), 1024, 8, 2],
    ['MultiBlockR16', Buffer.from('0123456789abcdef', 'utf8'), 1024, 16, 1],
  ]
  for (const [pw, salt, n, r, p] of cases) {
    const webKey = await webAuth.deriveScryptKey(pw, new Uint8Array(salt), n, r, p)
    const nodeKey = nodeAuth.deriveScryptKey(pw, salt, n, r, p)
    assert.deepEqual(Buffer.from(webKey), nodeKey)

    // Verify challenge-response with both normal 64-byte scrypt key and >64-byte key (legacy migration)
    const nonce = new Uint8Array([42, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
    assert.equal(
      await webAuth.computeChallengeResponse(webKey, nonce),
      nodeAuth.computeChallengeResponse(nodeKey, Buffer.from(nonce)),
    )
  }

  const longKey = new TextEncoder().encode('k'.repeat(104))
  const subNonce = new Uint8Array([0, 99, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]).subarray(2, 10)
  assert.equal(
    await webAuth.computeChallengeResponse(longKey, subNonce),
    nodeAuth.computeChallengeResponse(Buffer.from(longKey), Buffer.from(subNonce)),
  )
})

test('web Feed applies game join, state, sideboard, commander mode, and full action log', () => {
  const feed = new WebFeed()
  feed.packet({
    key: 'standalone-99',
    client: 'standalone',
    id: 99,
    gameTypeNames: ['Commander'],
    join: {
      game_info: { game_id: 99, description: 'Web Match' },
      player_id: 0,
      host_id: 0,
      spectator: false,
    },
  })
  feed.packet({
    key: 'standalone-99',
    client: 'standalone',
    id: 99,
    event: {
      game_id: 99,
      event_list: [
        {
          '[Event_GameStateChanged.ext]': {
            game_started: true,
            active_player_id: 0,
            active_phase: 3,
            player_list: [
              {
                properties: {
                  player_id: 0,
                  user_info: {
                    name: 'Alice',
                    avatar_bmp: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
                  },
                },
                zone_list: [
                  { name: 'hand', card_list: [{ id: 1, name: 'Lightning Bolt' }] },
                  { name: 'sb', card_list: [{ id: 2, name: 'Sol Ring' }] },
                  { name: 'table', card_list: [] },
                ],
                counter_list: [
                  { id: 0, name: 'life', count: 40 },
                  { id: 1, name: 'w', count: 2 },
                  { id: 2, name: 'u', count: 0 },
                ],
              },
              {
                properties: { player_id: 1, user_info: { name: 'Bob' } },
                zone_list: [{ name: 'sb', card_list: [{ id: 3, name: 'Secret Commander' }] }],
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              },
            ],
          },
        },
        {
          player_id: 0,
          '[Event_SetCounter.ext]': { counter_id: 0, value: 37 },
        },
        {
          player_id: 0,
          '[Event_RollDie.ext]': { sides: 20, values: [17] },
        },
      ],
    },
  })
  const st = feed.state()
  assert.equal(st.current.key, 'standalone-99')
  assert.equal(st.current.started, true)
  assert.equal(st.current.commander, true)
  assert.match(st.current.players[0].avatar, /^data:image\/png;base64,/)
  assert.equal(st.current.players[1].avatar, '')
  assert.equal(st.current.players[0].counters.find((c) => c.name === 'w')?.count, 2)
  assert.equal(st.current.cards.find((c) => c.zone === 'sb' && c.side === 0)?.name, 'Sol Ring')
  assert.equal(st.current.cards.find((c) => c.zone === 'sb' && c.side === 1)?.hidden, true)
  assert.ok(st.current.log.some((l) => /life is now 37 \(-3\)/.test(l.text)))
  assert.ok(st.current.log.some((l) => /rolled 17 \(d20\)/.test(l.text)))

  // Server sends sideboard as HiddenZone placeholders initially; applyDump reveals real cards.
  feed.packet({
    key: 'standalone-99',
    client: 'standalone',
    id: 99,
    dump: {
      playerId: 0,
      zoneName: 'sb',
      cards: [
        { id: 101, name: 'Atraxa, Praetors’ Voice', provider_id: 'abc-123' },
        { id: 102, name: 'Arcane Signet' },
      ],
    },
  })
  const afterDump = feed.state().current
  const sbCards = afterDump.cards.filter((c) => c.zone === 'sb' && c.side === 0)
  assert.equal(sbCards.length, 2)
  assert.equal(sbCards[0].name, 'Atraxa, Praetors’ Voice')
  assert.equal(sbCards[0].hidden, false)
  assert.deepEqual(
    sbCards.map((c) => c.cardId),
    [0, 1],
  )
  // Moving index 0 from sb to stack re-indexes the remaining partner card to position 0.
  feed.packet({
    key: 'standalone-99',
    client: 'standalone',
    id: 99,
    event: {
      game_id: 99,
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
            new_card_id: 201,
            card_name: 'Atraxa, Praetors’ Voice',
            x: 0,
            y: 0,
          },
        },
      ],
    },
  })
  const afterFirst = feed.state().current
  assert.deepEqual(
    afterFirst.cards.filter((c) => c.zone === 'sb' && c.side === 0).map((c) => [c.name, c.cardId]),
    [['Arcane Signet', 0]],
  )
  feed.packet({
    key: 'standalone-99',
    client: 'standalone',
    id: 99,
    event: {
      game_id: 99,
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
            new_card_id: 202,
            card_name: 'Arcane Signet',
            x: 0,
            y: 0,
          },
        },
      ],
    },
  })
  const afterBoth = feed.state().current
  assert.equal(afterBoth.players[0].sb, 0)
  assert.deepEqual(
    afterBoth.cards.filter((c) => c.zone === 'stack' && c.side === 0).map((c) => c.name),
    ['Arcane Signet', 'Atraxa, Praetors’ Voice'],
  )
})

test('WebStandaloneClient completes scrypt WSS auth + room + game command and rejects TCP', async () => {
  assert.equal(resolveWebTransport(4747, 'auto'), null)
  assert.equal(resolveWebTransport(443, 'auto'), 'wss')
  assert.equal(resolveWebTransport(4748, 'auto'), 'ws')

  const clientReject = new WebStandaloneClient({ pingIntervalMs: 0 })
  await assert.rejects(
    clientReject.connect({ host: 'server.cockatrice.us', port: 4747, username: 'Alice' }),
    /WebSocket/,
  )

  const saltB64 = Buffer.from('0123456789abcdef', 'utf8').toString('base64')
  const nonce = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 11, 12, 13, 14, 15, 16])
  const expectedKey = nodeAuth.deriveScryptKey('pass123', Buffer.from(saltB64, 'base64'), 1024, 8, 1)
  const expectedChallenge = nodeAuth.computeChallengeResponse(expectedKey, Buffer.from(nonce))
  let receivedChallenge = ''
  let receivedDraw = 0

  class MockWS {
    constructor(url) {
      this.url = url
      this.readyState = 0
      this.listeners = new Map()
      queueMicrotask(() => {
        this.readyState = 1
        this._emit('open', {})
        this._sendServer({
          message_type: webProto.Enums.MessageType.SESSION_EVENT,
          session_event: {
            server_identification: {
              server_name: 'Mock WSS',
              server_version: '3.2.0',
              protocol_version: 14,
              server_options: 1,
              supports_challenge_response: true,
            },
          },
        })
      })
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, [])
      this.listeners.get(type).push(fn)
    }
    _emit(type, ev) {
      for (const fn of this.listeners.get(type) || []) fn(ev)
    }
    _sendServer(msg) {
      const bytes = webProto.encode('ServerMessage', msg)
      this._emit('message', {
        data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      })
    }
    send(payload) {
      const container = webProto.decode('CommandContainer', payload)
      const cmdId = container.cmd_id
      const sess = container.session_command?.[0]
      if (sess?.request_password_salt) {
        this._sendServer({
          message_type: webProto.Enums.MessageType.RESPONSE,
          response: {
            cmd_id: cmdId,
            response_code: webProto.Enums.ResponseCode.RespOk,
            password_salt: {
              password_salt: saltB64,
              scrypt_salt: saltB64,
              n: 1024,
              r: 8,
              p: 1,
              nonce,
            },
          },
        })
      } else if (sess?.login) {
        receivedChallenge = sess.login.hashed_password || ''
        this._sendServer({
          message_type: webProto.Enums.MessageType.RESPONSE,
          response: {
            cmd_id: cmdId,
            response_code: webProto.Enums.ResponseCode.RespOk,
            login: { user_info: { name: sess.login.user_name, id: 1 } },
          },
        })
      } else if (sess?.list_rooms) {
        this._sendServer({
          message_type: webProto.Enums.MessageType.RESPONSE,
          response: { cmd_id: cmdId, response_code: webProto.Enums.ResponseCode.RespOk },
        })
      } else if (container.game_command?.[0]?.draw_cards) {
        receivedDraw = container.game_command[0].draw_cards.number
        this._sendServer({
          message_type: webProto.Enums.MessageType.RESPONSE,
          response: { cmd_id: cmdId, response_code: webProto.Enums.ResponseCode.RespOk },
        })
      } else if (
        container.game_command?.[0]?.set_active_phase ||
        container.game_command?.[0]?.next_turn ||
        container.game_command?.[0]?.undo_draw
      ) {
        this._sendServer({
          message_type: webProto.Enums.MessageType.RESPONSE,
          response: { cmd_id: cmdId, response_code: webProto.Enums.ResponseCode.RespContextError },
        })
      }
    }
    close() {
      this.readyState = 3
    }
  }

  const client = new WebStandaloneClient({ pingIntervalMs: 0, WebSocket: MockWS })
  const res = await client.connect({
    host: 'server.cockatrice.us',
    port: 443,
    username: 'Alice',
    password: 'pass123',
  })
  assert.equal(res.state.connected, true)
  assert.equal(res.state.server.transport, 'wss')
  assert.equal(receivedChallenge, expectedChallenge)

  await client.drawCards(12, 3)
  assert.equal(receivedDraw, 3)
  await assert.rejects(() => client.setActivePhase(12, 3), /^Error: It’s not your turn\.$/)
  await assert.rejects(() => client.nextTurn(12), /^Error: It’s not your turn\.$/)
  await assert.rejects(() => client.undoDraw(12), /^Error: Game or room context mismatch\.$/)
  client.disconnect('', false)
})

test('web art resolver fetches blob URLs, batches Scryfall cardMeta, and searches tokens', async () => {
  const calls = []
  const art = createWebArtResolver({
    minGapMs: 0,
    createObjectURL: () => 'blob:mock-card-art',
    fetcher: async (url, init) => {
      calls.push({ url, method: init?.method || 'GET' })
      if (url.startsWith('https://cards.scryfall.io/normal/front/')) {
        return { ok: true, blob: async () => ({ size: 128 }) }
      }
      if (url === 'https://api.scryfall.com/cards/collection') {
        return {
          ok: true,
          json: async () => ({
            data: [
              {
                name: 'Sol Ring',
                type_line: 'Artifact',
                mana_cost: '{1}',
                oracle_text: '{T}: Add {C}{C}.',
                colors: [],
                cmc: 1,
              },
              {
                name: 'Delver of Secrets // Insectile Aberration',
                cmc: 1,
                card_faces: [
                  {
                    name: 'Delver of Secrets',
                    type_line: 'Creature — Human Wizard',
                    mana_cost: '{U}',
                    oracle_text: 'At the beginning of your upkeep...',
                    colors: ['U'],
                    power: '1',
                    toughness: '1',
                  },
                  {
                    name: 'Insectile Aberration',
                    type_line: 'Creature — Human Insect',
                    oracle_text: 'Flying',
                    power: '3',
                    toughness: '2',
                  },
                ],
              },
            ],
          }),
        }
      }
      if (url.startsWith('https://api.scryfall.com/cards/search')) {
        return {
          ok: true,
          json: async () => ({
            data: [
              {
                id: '11111111-1111-1111-1111-111111111111',
                name: 'Eldrazi Scion',
                type_line: 'Token Creature — Eldrazi Scion',
                power: '1',
                toughness: '1',
                colors: [],
              },
            ],
          }),
        }
      }
      return { ok: false }
    },
  })

  const blobUrl = await art.picture('Sol Ring', '11111111-2222-3333-4444-555555555555')
  assert.equal(blobUrl, 'blob:mock-card-art')
  assert.equal(
    calls[0].url,
    'https://cards.scryfall.io/normal/front/1/1/11111111-2222-3333-4444-555555555555.jpg',
  )

  const meta = await art.cardMeta(['Sol Ring', 'Delver of Secrets'])
  assert.equal(meta['Sol Ring'].maintype, 'Artifact')
  assert.equal(meta['Sol Ring'].manacost, '{1}')
  assert.equal(meta['Delver of Secrets'].pt, '1/1')
  assert.match(meta['Delver of Secrets'].text, /Flying/)

  const tokens = await art.searchTokens('eldrazi', 20)
  assert.equal(
    tokens.some((t) => t.name === 'Eldrazi Scion Token'),
    true,
  )
})

test('web art resolver batches UUID-less cards via /cards/collection and reuses persistent cache', async () => {
  const diskBlobs = new Map()
  const diskMeta = new Map()
  const artCache = {
    async get(k) {
      return diskBlobs.get(k) || null
    },
    async put(k, b) {
      diskBlobs.set(k, b)
    },
  }
  const metaStore = {
    async getMany(keys) {
      const m = new Map()
      for (const k of keys) if (diskMeta.has(k)) m.set(k, diskMeta.get(k))
      return m
    },
    async putMany(entries) {
      for (const e of entries) diskMeta.set(e.key, e)
    },
  }

  let networkCalls = 0
  const calls = []
  const fetcher = async (url, init) => {
    networkCalls++
    calls.push(url)
    if (url === 'https://api.scryfall.com/cards/collection') {
      const body = JSON.parse(init.body)
      assert.equal(body.identifiers.length, 2)
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            {
              id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
              name: 'Lightning Bolt',
              type_line: 'Instant',
              mana_cost: '{R}',
              oracle_text: 'Lightning Bolt deals 3 damage to any target.',
              colors: ['R'],
              cmc: 1,
              image_uris: { normal: 'https://cards.scryfall.io/normal/front/a/a/bolt.jpg' },
            },
            {
              id: '11111111-2222-3333-4444-555555555555',
              name: 'Counterspell',
              type_line: 'Instant',
              mana_cost: '{U}{U}',
              oracle_text: 'Counter target spell.',
              colors: ['U'],
              cmc: 2,
              image_uris: { normal: 'https://cards.scryfall.io/normal/front/1/1/counter.jpg' },
            },
          ],
        }),
      }
    }
    if (url.startsWith('https://cards.scryfall.io/')) {
      return { ok: true, status: 200, blob: async () => ({ size: 256, type: 'image/jpeg' }) }
    }
    return { ok: false, status: 404 }
  }

  const art1 = createWebArtResolver({
    fetcher,
    createObjectURL: () => 'blob:first',
    cdnGapMs: 0,
    apiGapMs: 0,
    batchWindowMs: 5,
    artCache,
    metaStore,
  })
  const [u1, u2] = await Promise.all([art1.picture('Lightning Bolt', ''), art1.picture('Counterspell', '')])
  assert.equal(u1, 'blob:first')
  assert.equal(u2, 'blob:first')
  assert.equal(calls.filter((u) => u.includes('api.scryfall.com')).length, 1)
  assert.equal(calls.filter((u) => u.includes('cards.scryfall.io')).length, 2)
  const meta1 = await art1.cardMeta(['Lightning Bolt', 'Counterspell'])
  assert.equal(meta1['Lightning Bolt'].manacost, '{R}')
  assert.equal(networkCalls, 3)

  const art2 = createWebArtResolver({
    fetcher,
    createObjectURL: () => 'blob:cached',
    cdnGapMs: 0,
    apiGapMs: 0,
    batchWindowMs: 5,
    artCache,
    metaStore,
  })
  assert.equal(await art2.picture('Lightning Bolt', ''), 'blob:cached')
  const meta2 = await art2.cardMeta(['Counterspell'])
  assert.equal(meta2['Counterspell'].manacost, '{U}{U}')
  assert.equal(networkCalls, 3)
  assert.equal(art2.stats().byKind['disk-cache-hit'], 1)
  assert.equal(art2.stats().byKind['idb-hit'], 1)
})

test('web fullscreen handles WebKit, denied requests and an unavailable API', async (t) => {
  const bridge = createWebBridge()
  const root = { classList: new Set() }
  root.classList.contains = root.classList.has
  globalThis.document = { documentElement: root }
  t.after(() => delete globalThis.document)
  assert.equal(await bridge.fullscreen(), 'fit')
  root.webkitRequestFullscreen = function () {
    document.webkitFullscreenElement = this
  }
  document.webkitExitFullscreen = function () {
    this.webkitFullscreenElement = null
  }
  assert.equal(await bridge.fullscreen(), 'fullscreen')
  assert.equal(document.webkitFullscreenElement, root)
  assert.equal(await bridge.fullscreen(), 'window')
  assert.equal(document.webkitFullscreenElement, null)
  root.requestFullscreen = async () => {
    throw new Error('denied')
  }
  assert.equal(await bridge.fullscreen(), 'fit')
  root.classList.add('fit')
  assert.equal(await bridge.fullscreen(), 'window')
})

test('web fullscreen locks KeyT for Ctrl+T token capture and unlocks on exit', async () => {
  const root = { classList: new Set() }
  root.classList.contains = root.classList.has
  const doc = {
    documentElement: root,
    fullscreenEnabled: true,
    fullscreenElement: null,
    exitFullscreen() {
      doc.fullscreenElement = null
    },
  }
  root.requestFullscreen = async () => {
    doc.fullscreenElement = root
  }
  const locked = []
  let unlocks = 0
  const nav = {
    keyboard: {
      getLayoutMap: async () => new Map([['KeyT', 't']]),
      lock: async (codes) => {
        locked.push(codes)
      },
      unlock: () => {
        unlocks += 1
      },
    },
  }
  const bridge = createWebBridge({ document: doc, navigator: nav })
  assert.deepEqual(bridge.keyboardLockState(), { supported: true, active: false })

  assert.equal(await bridge.fullscreen(), 'fullscreen')
  assert.deepEqual(locked, [['KeyT']])
  assert.deepEqual(bridge.keyboardLockState(), { supported: true, active: true })

  // Explicit exit via fullscreen() unlocks
  assert.equal(await bridge.fullscreen(), 'window')
  assert.equal(unlocks, 1)
  assert.deepEqual(bridge.keyboardLockState(), { supported: true, active: false })

  // Re-enter fullscreen, then simulate browser Esc exit followed by syncKeyboardLock()
  assert.equal(await bridge.fullscreen(), 'fullscreen')
  assert.deepEqual(bridge.keyboardLockState(), { supported: true, active: true })
  doc.fullscreenElement = null
  assert.equal(await bridge.syncKeyboardLock(), false)
  assert.equal(unlocks, 2)
  assert.deepEqual(bridge.keyboardLockState(), { supported: true, active: false })
})

test('createWebBridge marks isWeb=true, enables verifier-only secret storage, and never persists plaintext passwords', async () => {
  const mem = new Map()
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  }
  const bridge = createWebBridge({ storage })
  assert.equal(bridge.isWeb, true)

  const initial = await bridge.server.profiles()
  assert.equal(initial.canSaveSecrets, true)
  assert.equal(
    initial.presets.every((p) => p.port !== 4747),
    true,
  )

  const saved = await bridge.server.saveProfile({
    name: 'My Server',
    host: 'play.example.com',
    port: 443,
    transport: 'wss',
    username: 'Planeswalker',
    password: 'should-never-be-stored',
    rememberSecret: true,
  })
  assert.equal(saved.ok, true)
  const rawStored = [...mem.values()].join('')
  assert.equal(rawStored.includes('should-never-be-stored'), false)
  assert.equal(saved.profiles.saved[0].username, 'Planeswalker')
  assert.equal(saved.profiles.saved[0].rememberSecret, true)
  assert.equal(saved.profiles.saved[0].hasSecret, false)

  const saveRes = await bridge.saveDeck('<cockatrice_deck version="1"></cockatrice_deck>', 'My Deck')
  assert.equal(saveRes.ok, true)
  assert.equal(saveRes.fileName, 'My Deck.cod')
})

test('createWebBridge persists scrypt verifier across reloads, handles disconnect, auth rejection, and opt-out', async () => {
  const mem = new Map()
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  }
  const saltB64 = Buffer.from('0123456789abcdef', 'utf8').toString('base64')
  const expectedKey = nodeAuth.deriveScryptKey('pass123', Buffer.from(saltB64, 'base64'), 1024, 8, 1)
  let nextNonceByte = 1
  let rejectNextLogin = false

  class MockAuthWS {
    constructor(url) {
      this.url = url
      this.readyState = 0
      this.listeners = new Map()
      this.nonce = new Uint8Array(16).fill(nextNonceByte++)
      queueMicrotask(() => {
        this.readyState = 1
        this._emit('open', {})
        this._sendServer({
          message_type: webProto.Enums.MessageType.SESSION_EVENT,
          session_event: {
            server_identification: {
              server_name: 'Mock WSS',
              server_version: '3.2.0',
              protocol_version: 14,
              server_options: 1,
              supports_challenge_response: true,
            },
          },
        })
      })
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, [])
      this.listeners.get(type).push(fn)
    }
    _emit(type, ev) {
      for (const fn of this.listeners.get(type) || []) fn(ev)
    }
    _sendServer(msg) {
      const bytes = webProto.encode('ServerMessage', msg)
      this._emit('message', {
        data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      })
    }
    send(payload) {
      const container = webProto.decode('CommandContainer', payload)
      const cmdId = container.cmd_id
      const sess = container.session_command?.[0]
      if (sess?.request_password_salt) {
        this._sendServer({
          message_type: webProto.Enums.MessageType.RESPONSE,
          response: {
            cmd_id: cmdId,
            response_code: webProto.Enums.ResponseCode.RespOk,
            password_salt: {
              password_salt: saltB64,
              scrypt_salt: saltB64,
              n: 1024,
              r: 8,
              p: 1,
              nonce: this.nonce,
            },
          },
        })
      } else if (sess?.login) {
        const expected = nodeAuth.computeChallengeResponse(expectedKey, Buffer.from(this.nonce))
        const ok = !rejectNextLogin && sess.login.hashed_password === expected
        this._sendServer({
          message_type: webProto.Enums.MessageType.RESPONSE,
          response: {
            cmd_id: cmdId,
            response_code: ok
              ? webProto.Enums.ResponseCode.RespOk
              : webProto.Enums.ResponseCode.RespWrongPassword,
            login: ok ? { user_info: { name: 'Alice', id: 7 } } : {},
          },
        })
      } else if (sess?.list_rooms) {
        this._sendServer({
          message_type: webProto.Enums.MessageType.RESPONSE,
          response: { cmd_id: cmdId, response_code: webProto.Enums.ResponseCode.RespOk },
        })
      }
    }
    close() {
      this.readyState = 3
    }
  }

  // 1) Initial login with password + rememberSecret stores scrypt verifier (never plaintext)
  const bridge1 = createWebBridge({ storage, WebSocket: MockAuthWS })
  const first = await bridge1.server.connect({
    host: 'server.cockatrice.us',
    port: 443,
    transport: 'auto',
    username: 'alice',
    password: 'pass123',
    name: 'Rooster Ranges',
    saveProfile: true,
    rememberSecret: true,
  })
  assert.equal(first.ok, true)
  const rawAfterFirst = [...mem.values()].join('')
  assert.equal(rawAfterFirst.includes('pass123'), false, 'plaintext password must never be stored')
  assert.match(rawAfterFirst, /\$scrypt\$1024\$8\$1\$/)
  assert.equal(first.profiles.saved.length, 1)
  const profileId = first.profiles.saved[0].id
  assert.equal(first.profiles.saved[0].hasSecret, true)
  assert.equal(first.profiles.autoReconnectProfileId, profileId)

  // 2) Simulated page reload: new bridge reconnects with empty password using stored scrypt verifier
  const bridge2 = createWebBridge({ storage, WebSocket: MockAuthWS })
  const reloadedProfiles = await bridge2.server.profiles()
  assert.equal(reloadedProfiles.autoReconnectProfileId, profileId)
  assert.equal(reloadedProfiles.saved[0].hasSecret, true)

  const second = await bridge2.server.connect({
    host: 'server.cockatrice.us',
    port: 443,
    transport: 'auto',
    username: 'alice',
    password: '',
    profileId,
    name: 'Rooster Ranges',
    saveProfile: true,
    rememberSecret: true,
    autoReconnect: true,
  })
  assert.equal(second.ok, true)
  assert.equal(second.state.connected, true)
  assert.equal(second.state.user.name, 'Alice')

  // 3) Explicit disconnect clears autoReconnectProfileId while retaining saved verifier for 1-click sign-in
  const disc = await bridge2.server.disconnect()
  assert.equal(disc.ok, true)
  assert.equal(disc.profiles.autoReconnectProfileId, '')
  assert.equal(disc.profiles.saved[0].hasSecret, true)

  // 4) Auth rejection with stored verifier clears stale secret and autoReconnect
  rejectNextLogin = true
  const rejected = await bridge2.server.connect({
    host: 'server.cockatrice.us',
    port: 443,
    transport: 'auto',
    username: 'alice',
    password: '',
    profileId,
    saveProfile: true,
    rememberSecret: true,
    autoReconnect: true,
  })
  assert.equal(rejected.ok, false)
  assert.equal(rejected.profiles.saved[0].hasSecret, false)
  assert.equal(rejected.profiles.autoReconnectProfileId, '')

  // 5) Signing in with rememberSecret: false never stores verifier or autoReconnect
  rejectNextLogin = false
  const noRemember = await bridge2.server.connect({
    host: 'server.cockatrice.us',
    port: 443,
    transport: 'auto',
    username: 'alice',
    password: 'pass123',
    profileId,
    saveProfile: true,
    rememberSecret: false,
  })
  assert.equal(noRemember.ok, true)
  assert.equal(noRemember.profiles.saved[0].rememberSecret, false)
  assert.equal(noRemember.profiles.saved[0].hasSecret, false)
  assert.equal(noRemember.profiles.autoReconnectProfileId, '')
  await bridge2.server.disconnect()
})

test('cod parser/serializer round-trips .cod XML, printings, entities, tags, sideboard, and text lists', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<cockatrice_deck version="1">
  <deckname>Atraxa &amp; Friends</deckname>
  <bannerCard providerId="11111111-2222-3333-4444-555555555555">Atraxa, Praetors&apos; Voice</bannerCard>
  <comments>Superfriends &lt;3</comments>
  <tags><tag>Commander</tag><tag>EDH</tag></tags>
  <zone name="main">
    <card number="1" name="Sol Ring" setShortName="C21" collectorNumber="263" uuid="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"/>
    <card number="2" name="Forest" setShortName="UNH" collectorNumber="140"/>
    <card number="2" name="Forest" setShortName="UST" collectorNumber="216"/>
  </zone>
  <zone name="side">
    <card number="1" name="Atraxa, Praetors&apos; Voice" providerId="11111111-2222-3333-4444-555555555555"/>
  </zone>
</cockatrice_deck>`

  const parsed = parseCod(sampleXml)
  assert.equal(parsed.name, 'Atraxa & Friends')
  assert.equal(parsed.comments, 'Superfriends <3')
  assert.deepEqual(parsed.tags, ['Commander', 'EDH'])
  assert.equal(parsed.main.length, 3)
  assert.equal(parsed.main[0].set, 'C21')
  assert.equal(parsed.main[0].collectorNumber, '263')
  assert.equal(parsed.main[1].set, 'UNH')
  assert.equal(parsed.main[2].set, 'UST')
  assert.equal(parsed.side[0].name, "Atraxa, Praetors' Voice")
  assert.equal(parsed.side[0].print, '11111111-2222-3333-4444-555555555555')
  assert.deepEqual(deckCounts(parsed), { main: 5, side: 1, total: 6 })

  const xmlOut = serializeCod(parsed)
  assert.match(xmlOut, /setShortName="C21"/)
  assert.match(xmlOut, /collectorNumber="263"/)
  const reparsed = parseCod(xmlOut)
  assert.deepEqual(reparsed, parsed)
  assert.throws(() => parseCod('<!DOCTYPE foo><cockatrice_deck></cockatrice_deck>'), /Unsupported XML/)

  const fromText = parseDeckText(
    `1x Sol Ring (C21) 263 *F*\n4 Lightning Bolt [M11]\n\nCommander\n1 Atraxa, Praetors' Voice\nSB: 2 Swords to Plowshares`,
    'Test List',
  )
  assert.equal(fromText.main[0].name, 'Sol Ring')
  assert.equal(fromText.main[0].set, 'C21')
  assert.equal(fromText.main[0].collectorNumber, '263')
  assert.equal(fromText.main[1].count, 4)
  assert.equal(fromText.main[1].set, 'M11')
  assert.equal(fromText.side[0].name, "Atraxa, Praetors' Voice")
  assert.equal(fromText.side[1].name, 'Swords to Plowshares')
  const txtOut = serializeDeckText(fromText)
  assert.match(txtOut, /1 Sol Ring \(C21\) 263/)
  assert.match(txtOut, /4 Lightning Bolt \(M11\)/)
  assert.match(txtOut, /Commander/)
})

test('web art resolver lists cardPrints and resolves set/collectorNumber printings via Scryfall', async () => {
  const art = createWebArtResolver({
    cdnGapMs: 0,
    apiGapMs: 0,
    fetcher: async (url, init) => {
      if (url.startsWith('https://api.scryfall.com/cards/search')) {
        assert.match(decodeURIComponent(url), /unique=prints/)
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 'aaaaaaaa-0000-0000-0000-000000000001',
                name: 'Sol Ring',
                set: 'cmm',
                set_name: 'Commander Masters',
                collector_number: '410',
                released_at: '2023-08-04',
                artist: 'Mike Bierek',
                image_uris: { small: 'https://cards.scryfall.io/small/front/a/a/1.jpg' },
              },
              {
                id: 'aaaaaaaa-0000-0000-0000-000000000002',
                name: 'Sol Ring',
                set: 'c21',
                set_name: 'Commander 2021',
                collector_number: '263',
                released_at: '2021-04-23',
                artist: 'Mike Bierek',
                image_uris: { small: 'https://cards.scryfall.io/small/front/a/a/2.jpg' },
              },
            ],
          }),
        }
      }
      if (url === 'https://api.scryfall.com/cards/collection') {
        const body = JSON.parse(init.body)
        assert.deepEqual(body.identifiers, [{ set: 'c21', collector_number: '263' }])
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 'aaaaaaaa-0000-0000-0000-000000000002',
                name: 'Sol Ring',
                set: 'c21',
                set_name: 'Commander 2021',
                collector_number: '263',
              },
            ],
          }),
        }
      }
      return { ok: false, status: 404 }
    },
  })

  const prints = await art.cardPrints('Sol Ring')
  assert.equal(prints.length, 2)
  assert.equal(prints[0].set, 'CMM')
  assert.equal(prints[0].collectorNumber, '410')
  assert.equal(prints[1].id, 'aaaaaaaa-0000-0000-0000-000000000002')

  const resolved = await art.resolvePrints([{ name: 'Sol Ring', set: 'C21', collectorNumber: '263' }])
  assert.equal(resolved['C21|263'].id, 'aaaaaaaa-0000-0000-0000-000000000002')
  assert.equal(resolved['sol ring|C21'].id, 'aaaaaaaa-0000-0000-0000-000000000002')
})

test('web art resolver resolves Scryfall all_parts tokens, DFC transforms, and back-face CDN art', async () => {
  const calls = []
  const art = createWebArtResolver({
    cdnGapMs: 0,
    apiGapMs: 0,
    createObjectURL: () => 'blob:mock-back',
    fetcher: async (url, init) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : null })
      if (url === 'https://api.scryfall.com/cards/collection') {
        const ids = JSON.parse(init.body).identifiers
        if (ids[0]?.name === 'Gor Muldrak, Amphinologist') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              data: [
                {
                  id: '22ff4985-981c-4748-b6f4-5d0dab6c787b',
                  name: 'Gor Muldrak, Amphinologist',
                  type_line: 'Legendary Creature — Human Scout',
                  colors: ['U', 'G'],
                  cmc: 3,
                  power: '3',
                  toughness: '2',
                  all_parts: [
                    {
                      id: '4c0a6832-677f-4226-bd8d-f93eeeffd02d',
                      component: 'token',
                      name: 'Salamander Warrior',
                      type_line: 'Token Creature — Salamander Warrior',
                    },
                    {
                      id: '22ff4985-981c-4748-b6f4-5d0dab6c787b',
                      component: 'combo_piece',
                      name: 'Gor Muldrak, Amphinologist',
                      type_line: 'Legendary Creature — Human Scout',
                    },
                  ],
                },
              ],
            }),
          }
        }
        if (ids[0]?.id === '4c0a6832-677f-4226-bd8d-f93eeeffd02d') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              data: [
                {
                  id: '4c0a6832-677f-4226-bd8d-f93eeeffd02d',
                  name: 'Salamander Warrior',
                  type_line: 'Token Creature — Salamander Warrior',
                  power: '4',
                  toughness: '3',
                  colors: ['U'],
                },
              ],
            }),
          }
        }
        if (ids[0]?.name === 'Delver of Secrets') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              data: [
                {
                  id: 'a992bbe3-c389-4a4a-927b-dfc01a4cd9be',
                  name: 'Delver of Secrets // Insectile Aberration',
                  layout: 'transform',
                  cmc: 1,
                  card_faces: [
                    {
                      name: 'Delver of Secrets',
                      type_line: 'Creature — Human Wizard',
                      colors: ['U'],
                      power: '1',
                      toughness: '1',
                    },
                    {
                      name: 'Insectile Aberration',
                      type_line: 'Creature — Human Insect',
                      colors: ['U'],
                      power: '3',
                      toughness: '2',
                    },
                  ],
                },
              ],
            }),
          }
        }
      }
      if (url.startsWith('https://cards.scryfall.io/normal/back/')) {
        return { ok: true, status: 200, blob: async () => ({ size: 128 }) }
      }
      return { ok: false, status: 404 }
    },
  })

  const gor = await art.relatedCards('Gor Muldrak, Amphinologist')
  assert.equal(gor.length, 1)
  assert.equal(gor[0].name, 'Salamander Warrior Token')
  assert.equal(gor[0].pt, '4/3')
  assert.equal(gor[0].colors, 'u')
  assert.equal(gor[0].providerId, '4c0a6832-677f-4226-bd8d-f93eeeffd02d')
  const callsAfterFirst = calls.length
  assert.equal((await art.relatedCards('Gor Muldrak, Amphinologist')).length, 1)
  assert.equal(calls.length, callsAfterFirst)

  const delver = await art.relatedCards('Delver of Secrets')
  assert.equal(delver.length, 1)
  assert.equal(delver[0].attach, 'transform')
  assert.equal(delver[0].name, 'Insectile Aberration')
  const backFace = await art.relatedCards('Insectile Aberration')
  assert.equal(backFace[0].name, 'Delver of Secrets')
  const dfcMeta = await art.cardMeta(['Delver of Secrets', 'Insectile Aberration'])
  assert.equal(dfcMeta['Delver of Secrets'].pt, '1/1')
  assert.equal(dfcMeta['Insectile Aberration'].pt, '3/2')
  assert.equal(dfcMeta['Insectile Aberration'].type, 'Creature — Human Insect')
  assert.equal(
    await art.picture('Insectile Aberration', 'a992bbe3-c389-4a4a-927b-dfc01a4cd9be'),
    'blob:mock-back',
  )
})

test('a failed web lookup can recover both Transform actions from a cached front face', async () => {
  let available = false
  const meta = {
    relatedChecked: true,
    transformFaces: [
      { name: 'Front', pt: '1/1' },
      { name: 'Back', pt: '3/2' },
    ],
  }
  const art = createWebArtResolver({
    metaStore: {
      getMany: async () => new Map(available ? [['front', { meta }]] : []),
    },
    maxRetries: 0,
    fetcher: async () => ({ ok: false, status: 503 }),
  })
  assert.deepEqual(await art.relatedCards('Front'), [])
  available = true
  assert.equal((await art.relatedCards('Front'))[0].pt, '3/2')
  assert.equal((await art.relatedCards('Back'))[0].pt, '1/1')
})

test('cached noncreature back faces do not inherit the front face P/T', async () => {
  const meta = {
    pt: '1/4',
    transformFaces: [
      { name: 'Esika, God of the Tree', pt: '1/4' },
      { name: 'The Prismatic Bridge', type: 'Legendary Enchantment', pt: '' },
    ],
  }
  const art = createWebArtResolver({
    metaStore: {
      getMany: async (keys) => new Map(keys.map((key) => [key, { meta }])),
    },
  })
  const names = meta.transformFaces.map((face) => face.name)
  const fromDisk = await art.cardMeta(names)
  assert.equal(fromDisk[names[0]].pt, '1/4')
  assert.equal(fromDisk[names[1]].pt, '')
  assert.deepEqual(await art.cardMeta(names), fromDisk)
})

test('formatRelatedLabel formats token, count, attach, emblem, and transform context menu labels', () => {
  assert.equal(
    formatRelatedLabel({ name: 'Salamander Warrior Token', pt: '4/3', isToken: true, count: 1 }),
    'Token: 4/3 Salamander Warrior Token',
  )
  assert.equal(
    formatRelatedLabel({ name: 'Soldier Token', pt: '1/1', isToken: true, count: 3 }),
    'Token: 3× 1/1 Soldier Token',
  )
  assert.equal(
    formatRelatedLabel({ name: 'Plant Token', pt: '0/1', isToken: true, variableCount: true }),
    'Token: X× 0/1 Plant Token',
  )
  assert.equal(
    formatRelatedLabel(
      { name: 'Phyrexian Germ Token', pt: '0/0', isToken: true, attach: 'attach' },
      { own: true, zone: 'table' },
    ),
    'Token: 0/0 Phyrexian Germ Token (attach)',
  )
  assert.equal(
    formatRelatedLabel(
      { name: 'Phyrexian Germ Token', pt: '0/0', isToken: true, attach: 'attach' },
      { own: false, zone: 'table' },
    ),
    'Token: 0/0 Phyrexian Germ Token',
  )
  assert.equal(
    formatRelatedLabel({
      name: "Elspeth, Sun's Champion Emblem",
      type: 'Emblem — Elspeth',
      isToken: true,
    }),
    "Emblem: Elspeth, Sun's Champion Emblem",
  )
  assert.equal(
    formatRelatedLabel({ name: 'Insectile Aberration', pt: '3/2', attach: 'transform' }),
    'Token: Transform into "3/2 Insectile Aberration"',
  )
  assert.equal(
    formatRelatedLabel({ name: 'The Prismatic Bridge', attach: 'transform' }),
    'Token: Transform into "The Prismatic Bridge"',
  )
})

test('cockatriceTokenName matches Cockatrice tokens.xml naming rule for subtype vs named tokens', () => {
  assert.equal(
    cockatriceTokenName('Salamander Warrior', 'Token Creature — Salamander Warrior'),
    'Salamander Warrior Token',
  )
  assert.equal(cockatriceTokenName('Treasure', 'Token Artifact — Treasure'), 'Treasure Token')
  assert.equal(cockatriceTokenName('Boo', 'Token Legendary Creature — Hamster'), 'Boo')
  assert.equal(cockatriceTokenName('Blue Horror', 'Token Creature — Demon Horror'), 'Blue Horror')
  assert.equal(cockatriceTokenName('Copy', 'Token'), 'Copy')
  assert.equal(
    cockatriceTokenName("Elspeth, Sun's Champion Emblem", 'Emblem — Elspeth'),
    "Elspeth, Sun's Champion Emblem",
  )
})

test('web art resolver coalesces sequential draws across in-flight batches and retries 429s without /cards/named fan-out', async () => {
  const collectionBatches = []
  let namedFallbackCalls = 0
  let collectionCalls = 0
  let cdnCalls = 0
  let releaseFirstBatch
  const firstBatchGate = new Promise((resolve) => {
    releaseFirstBatch = resolve
  })

  const art = createWebArtResolver({
    cdnGapMs: 0,
    apiGapMs: 0,
    batchWindowMs: 15,
    batchMaxWaitMs: 45,
    retryBaseMs: 5,
    maxRetries: 2,
    artCache: null,
    metaStore: null,
    createObjectURL: (b) => `blob:${b.label}`,
    fetcher: async (url, init) => {
      if (url === 'https://api.scryfall.com/cards/collection') {
        collectionCalls++
        const names = JSON.parse(init.body).identifiers.map((x) => x.name)
        if (collectionCalls === 1) {
          collectionBatches.push(names)
          await firstBatchGate
          // Simulate a 429 on first attempt -> must retry cleanly instead of falling back to /cards/named
          return { ok: false, status: 429 }
        }
        collectionBatches.push(names)
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: names.map((name, idx) => ({
              id: `00000000-0000-0000-0000-${String(idx + 1).padStart(12, '0')}`,
              name: name === 'Lorien Revealed' ? 'Lórien Revealed' : name,
              type_line: 'Instant',
              image_uris: {
                normal: `https://cards.scryfall.io/normal/front/0/0/${encodeURIComponent(name)}.jpg`,
              },
            })),
          }),
        }
      }
      if (url.startsWith('https://api.scryfall.com/cards/named')) {
        namedFallbackCalls++
        return { ok: false, status: 429 }
      }
      if (url.startsWith('https://cards.scryfall.io/')) {
        cdnCalls++
        // Simulate a transient 503 on the first CDN fetch -> must retry and succeed
        if (cdnCalls === 1) return { ok: false, status: 503 }
        const label = decodeURIComponent(url.split('/').pop().replace('.jpg', ''))
        return { ok: true, status: 200, blob: async () => ({ size: 128, label }) }
      }
      return { ok: false, status: 404 }
    },
  })

  // Draw 1 triggers the first batch; wait for it to enter the in-flight gate.
  const p1 = art.picture('Vineglimmer Snarl', '')
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(collectionCalls, 1)

  // While batch 1 is in flight, draw 8 more cards sequentially (spaced out, simulating rapid Ctrl+D).
  const sequential = []
  const names = [
    'Lorien Revealed',
    'Rampant Growth',
    'Cultivate',
    'Kodama Reach',
    'Arcane Signet',
    'Brainstorm',
    'Ponder',
    'Opt',
  ]
  for (const name of names) {
    sequential.push(art.picture(name, ''))
    await new Promise((r) => setTimeout(r, 8))
  }

  // Release batch 1 (which 429s and retries) — all 8 sequential draws should have coalesced into ONE batch!
  releaseFirstBatch()
  const results = await Promise.all([p1, ...sequential])
  assert.equal(results[0], 'blob:Vineglimmer Snarl')
  assert.equal(results[1], 'blob:Lorien Revealed')
  assert.equal(
    results.every((r) => typeof r === 'string' && r.startsWith('blob:')),
    true,
  )
  assert.equal(namedFallbackCalls, 0)
  // Batch 1 (429) + Batch 1 retry (1 card) + Batch 2 (all 8 coalesced cards) = 3 total API calls, not 9+
  assert.equal(collectionBatches.length, 3)
  assert.equal(collectionBatches[2].length, 8)
})

test('web art resolver uses short transient cooldown when /cards/collection fails after retries', async () => {
  let failMode = true
  let namedCalls = 0
  const art = createWebArtResolver({
    cdnGapMs: 0,
    apiGapMs: 0,
    batchWindowMs: 5,
    retryBaseMs: 1,
    maxRetries: 1,
    transientFailTtlMs: 25,
    failTtlMs: 60000,
    artCache: null,
    metaStore: null,
    createObjectURL: () => 'blob:recovered',
    fetcher: async (url) => {
      if (url === 'https://api.scryfall.com/cards/collection') {
        if (failMode) return { ok: false, status: 429 }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: '11111111-1111-1111-1111-111111111111',
                name: 'Vineglimmer Snarl',
                type_line: 'Land',
                image_uris: { normal: 'https://cards.scryfall.io/normal/front/1/1/snarl.jpg' },
              },
            ],
          }),
        }
      }
      if (url.startsWith('https://api.scryfall.com/cards/named')) {
        namedCalls++
        return { ok: false, status: 429 }
      }
      return { ok: true, status: 200, blob: async () => ({ size: 128 }) }
    },
  })

  assert.equal(await art.picture('Vineglimmer Snarl', ''), null)
  assert.equal(namedCalls, 0)
  failMode = false
  await new Promise((r) => setTimeout(r, 35))
  assert.equal(await art.picture('Vineglimmer Snarl', ''), 'blob:recovered')
})

test('web Feed rotates seats cyclically in ascending player_id turn order from the viewing player', () => {
  const arrivalOrder = [5, 0, 3, 1]
  const expected = {
    0: [0, 1, 3, 5],
    1: [1, 3, 5, 0],
    3: [3, 5, 0, 1],
    5: [5, 0, 1, 3],
  }
  for (const [me, order] of Object.entries(expected)) {
    const feed = new WebFeed()
    feed.packet({
      key: 'standalone-101',
      client: 'standalone',
      id: 101,
      join: { game_info: { game_id: 101 }, player_id: Number(me), spectator: false },
    })
    feed.packet({
      key: 'standalone-101',
      client: 'standalone',
      id: 101,
      event: {
        game_id: 101,
        event_list: [
          {
            '[Event_GameStateChanged.ext]': {
              game_started: true,
              active_player_id: order[1],
              player_list: arrivalOrder.map((pid) => ({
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
      `web seat order for viewer ${me}`,
    )
    assert.equal(view.active, 1)
  }
})

test('web Feed preserves mana counters for every seat and handles zero-value SetCounter updates', () => {
  const feed = new WebFeed()
  feed.packet({
    key: 'standalone-102',
    client: 'standalone',
    id: 102,
    join: { game_info: { game_id: 102 }, player_id: 0, spectator: false },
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
    key: 'standalone-102',
    client: 'standalone',
    id: 102,
    event: {
      game_id: 102,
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
        { player_id: 1, '[Event_SetCounter.ext]': { counter_id: 4, value: 2 } },
      ],
    },
  })
  let view = feed.state().current
  assert.equal(view.players[0].counters.length, 7)
  assert.equal(view.players[1].counters.length, 7)
  assert.equal(view.players[1].counters.find((c) => c.name === 'r')?.count, 2)

  feed.packet({
    key: 'standalone-102',
    client: 'standalone',
    id: 102,
    event: {
      game_id: 102,
      event_list: [{ player_id: 1, '[Event_SetCounter.ext]': { counter_id: 4 } }],
    },
  })
  view = feed.state().current
  assert.equal(view.players[1].counters.find((c) => c.name === 'r')?.count, 0)
  assert.ok(view.log.some((l) => l.who === 'Bob' && l.text === 'r is now 0 (-2)'))
})

test('buildWeb appends content hashes to style.css and scene.js in index.html', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manticore-web-'))
  try {
    await buildWeb(dir)
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
    const cssHash = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(dir, 'style.css')))
      .digest('hex')
      .slice(0, 8)
    const jsHash = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(dir, 'scene.js')))
      .digest('hex')
      .slice(0, 8)
    assert.ok(html.includes(`href="style.css?v=${cssHash}"`), 'index.html should cache-bust style.css')
    assert.ok(html.includes(`src="scene.js?v=${jsHash}"`), 'index.html should cache-bust scene.js')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('web Feed handles cross-player MoveCard with target owner logging and print preservation', () => {
  const feed = new WebFeed()
  feed.packet({
    key: 'standalone-102',
    client: 'standalone',
    id: 102,
    join: { game_info: { game_id: 102 }, player_id: 1, spectator: false },
  })
  feed.packet({
    key: 'standalone-102',
    client: 'standalone',
    id: 102,
    event: {
      game_id: 102,
      event_list: [
        {
          '[Event_GameStateChanged.ext]': {
            game_started: true,
            active_player_id: 1,
            active_phase: 3,
            player_list: [
              {
                properties: { player_id: 1, user_info: { name: 'Ari' } },
                zone_list: [
                  { name: 'deck', card_count: 98 },
                  {
                    name: 'table',
                    card_list: [{ id: 10, name: 'Gilded Drake', provider_id: 'uuid-drake', x: 0, y: 0 }],
                  },
                ],
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              },
              {
                properties: { player_id: 2, user_info: { name: 'Jace' } },
                zone_list: [{ name: 'deck', card_count: 99 }],
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              },
            ],
          },
        },
        {
          player_id: 1,
          '[Event_MoveCard.ext]': {
            start_player_id: 1,
            start_zone: 'table',
            card_id: 10,
            card_name: 'Gilded Drake',
            target_player_id: 2,
            target_zone: 'table',
            new_card_id: 21,
            x: 6,
            y: 0,
          },
        },
      ],
    },
  })
  const view = feed.state().current
  assert.equal(view.cards.length, 1)
  assert.equal(view.cards[0].ownerId, 2)
  assert.equal(view.cards[0].side, 1)
  assert.equal(view.cards[0].print, 'uuid-drake')
  assert.equal(view.cards[0].gx, 6)
  assert.equal(view.log.at(-1).text, 'moved Gilded Drake to Jace’s battlefield')
})

test('web proto and Feed match desktop wire encoding for zone properties, peeking, and reveals', () => {
  const cmd = {
    cmd_id: 77,
    game_id: 12,
    game_command: [
      {
        change_zone_properties: {
          zone_name: 'deck',
          always_reveal_top_card: true,
          always_look_at_top_card: false,
        },
      },
      {
        reveal_cards: {
          zone_name: 'table',
          card_id: [14],
          player_id: 1,
        },
      },
      {
        reveal_random_cards: {
          zone_name: 'hand',
          number_of_cards: 2,
          player_id: 2,
        },
      },
    ],
  }
  assert.deepEqual(
    Buffer.from(webProto.encode('CommandContainer', cmd)),
    nodeProto.encode('CommandContainer', cmd),
  )

  const feed = new WebFeed()
  feed.packet({
    key: 'standalone-12',
    client: 'standalone',
    id: 12,
    join: { game_info: { game_id: 12 }, player_id: 1, spectator: false },
  })
  feed.packet({
    key: 'standalone-12',
    client: 'standalone',
    id: 12,
    event: {
      game_id: 12,
      event_list: [
        {
          player_id: -1,
          '[Event_GameStateChanged.ext]': {
            game_started: true,
            active_player_id: 1,
            active_phase: 3,
            player_list: [
              {
                properties: { player_id: 1, user_info: { name: 'Ari' } },
                zone_list: [
                  { name: 'deck', card_count: 60 },
                  { name: 'table', card_list: [{ id: 14, name: '', face_down: true, x: 0, y: 0 }] },
                ],
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              },
              {
                properties: { player_id: 2, user_info: { name: 'Jace' } },
                zone_list: [{ name: 'deck', card_count: 60 }],
                counter_list: [{ id: 0, name: 'life', count: 40 }],
              },
            ],
          },
        },
        {
          player_id: 1,
          '[Event_ChangeZoneProperties.ext]': { zone_name: 'deck', always_look_at_top_card: true },
        },
        {
          player_id: 1,
          '[Event_RevealCards.ext]': {
            zone_name: 'deck',
            card_id: [0],
            number_of_cards: 1,
            cards: [{ id: 0, name: 'Sylvan Library', provider_id: 'pid-sl' }],
          },
        },
        {
          player_id: 1,
          '[Event_RevealCards.ext]': {
            zone_name: 'table',
            card_id: [14],
            other_player_id: 1,
            number_of_cards: 1,
            cards: [{ id: 14, name: 'Akroma, Angel of Fury', provider_id: 'pid-akroma', face_down: true }],
          },
        },
      ],
    },
  })
  const view = feed.state().current
  assert.equal(view.players[0].alwaysLookAtTopCard, true)
  assert.deepEqual(view.players[0].deckTop, { name: 'Sylvan Library', print: 'pid-sl', pt: '' })
  assert.equal(view.cards[0].hidden, true)
  assert.equal(view.cards[0].faceDown, true)
  assert.equal(view.cards[0].peeked, true)
  assert.equal(view.cards[0].name, 'Akroma, Angel of Fury')
})
