import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AUDIO_STORAGE_KEY,
  DEFAULT_AUDIO_SETTINGS,
  SOUND_CATEGORY,
  createSfx,
  deriveMatchCues,
  loadAudioSettings,
  zoneCue,
} from '../src/sfx.js'

function mockStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map),
  }
}

function mockAudioContext() {
  const events = []
  const param = (name) => ({
    value: 0,
    setValueAtTime(v, t) {
      assert.ok(Number.isFinite(v) && Number.isFinite(t), `${name}.setValueAtTime finite`)
    },
    linearRampToValueAtTime(v, t) {
      assert.ok(Number.isFinite(v) && Number.isFinite(t), `${name}.linearRamp finite`)
    },
    exponentialRampToValueAtTime(v, t) {
      assert.ok(Number.isFinite(v) && v > 0 && Number.isFinite(t), `${name}.expRamp positive`)
    },
  })
  const node = (kind) => ({
    kind,
    connect() {
      return this
    },
    start(...args) {
      events.push({ kind, op: 'start', args })
    },
    stop(...args) {
      events.push({ kind, op: 'stop', args })
    },
    frequency: param('freq'),
    Q: param('Q'),
    gain: param('gain'),
    threshold: param('threshold'),
    knee: param('knee'),
    ratio: param('ratio'),
    attack: param('attack'),
    release: param('release'),
    type: 'sine',
    buffer: null,
  })
  return {
    state: 'running',
    sampleRate: 44100,
    currentTime: 1.0,
    destination: { kind: 'destination' },
    events,
    createGain: () => node('gain'),
    createOscillator: () => node('osc'),
    createBiquadFilter: () => node('filter'),
    createDynamicsCompressor: () => node('comp'),
    createBufferSource: () => node('bufsrc'),
    createBuffer: (_ch, len, sr) => {
      const arr = new Float32Array(len)
      return { duration: len / sr, getChannelData: () => arr }
    },
    resume: async () => {},
  }
}

test('audio settings persist, sanitize out-of-range values, and fall back cleanly', () => {
  const storage = mockStorage({
    [AUDIO_STORAGE_KEY]: JSON.stringify({
      enabled: false,
      volume: 4.5,
      foley: false,
      alerts: true,
      alwaysMyTurn: false,
    }),
  })
  assert.deepEqual(loadAudioSettings(storage), {
    enabled: false,
    volume: 1,
    foley: false,
    alerts: true,
    alwaysMyTurn: false,
  })
  const corrupt = mockStorage({ [AUDIO_STORAGE_KEY]: '{bad json' })
  assert.deepEqual(loadAudioSettings(corrupt), DEFAULT_AUDIO_SETTINGS)
})

test('every cue synthesizes cleanly without invalid Web Audio parameters', () => {
  const ctx = mockAudioContext()
  let clock = 1000
  const sfx = createSfx({
    storage: mockStorage(),
    createContext: () => ctx,
    now: () => (clock += 1000),
  })
  for (const cue of Object.keys(SOUND_CATEGORY)) {
    const before = ctx.events.length
    const ok = sfx.play(cue, { count: 3, delta: -1 })
    assert.equal(ok, true, `expected ${cue} to play`)
    assert.ok(ctx.events.length > before, `expected ${cue} to schedule audio nodes`)
  }
  assert.equal(zoneCue('table'), 'play')
  assert.equal(zoneCue('grave'), 'grave')
  assert.equal(zoneCue('rfg'), 'exile')
  assert.equal(zoneCue('hand'), 'tuck')
})

test('gating respects mute, categories, volume=0, and alwaysMyTurn override', () => {
  const ctx = mockAudioContext()
  const storage = mockStorage()
  let clock = 1000
  const sfx = createSfx({
    storage,
    createContext: () => ctx,
    now: () => (clock += 1000),
  })

  sfx.setSettings({ enabled: false, alwaysMyTurn: true })
  assert.equal(sfx.play('play'), false)
  assert.equal(sfx.play('chat'), false)
  assert.equal(sfx.play('myTurn'), true, 'myTurn overrides mute when alwaysMyTurn is enabled')

  sfx.setSettings({ alwaysMyTurn: false })
  assert.equal(sfx.play('myTurn'), false)

  sfx.setSettings({ enabled: true, foley: false, alerts: true })
  assert.equal(sfx.play('draw'), false)
  assert.equal(sfx.play('chat'), true)

  sfx.setSettings({ foley: true, alerts: false })
  assert.equal(sfx.play('draw'), true)
  assert.equal(sfx.play('chat'), false)

  sfx.setSettings({ alerts: true, volume: 0, alwaysMyTurn: true })
  assert.equal(sfx.play('myTurn'), false, 'zero volume silences everything including myTurn')
})

test('local echo suppression deduplicates own server echoes while allowing opponent cues', () => {
  const ctx = mockAudioContext()
  let clock = 1000
  const sfx = createSfx({
    storage: mockStorage(),
    createContext: () => ctx,
    now: () => clock,
  })

  // Local batch play of 2 cards
  assert.equal(sfx.play('play', { local: true, count: 2, echoCount: 2 }), true)
  clock += 80
  // Own server echo #1 and #2 suppressed
  assert.equal(sfx.play('play', { fromServer: true, byMe: true }), false)
  clock += 80
  assert.equal(sfx.play('play', { fromServer: true, byMe: true }), false)
  // Opponent playing right after still fires
  clock += 60
  assert.equal(sfx.play('play', { fromServer: true, byMe: false }), true)
  // After consuming both echoes, a later own server-originated play fires
  clock += 80
  assert.equal(sfx.play('play', { fromServer: true, byMe: true }), true)
})

test('deriveMatchCues maps standalone events, turn alerts, life/arrows, and companion diffs', () => {
  const base = {
    key: 'g1',
    interactive: true,
    spectating: false,
    started: false,
    active: -1,
    phase: -1,
    meId: 1,
    players: [
      { id: 1, name: 'Alice', life: 40, counters: [{ id: 1, name: 'storm', count: 0 }], ready: true },
      { id: 2, name: 'Bob', life: 40, counters: [], ready: false },
    ],
    cards: [],
    arrows: [],
  }

  // Different match key produces no cues (prevents sound storm on join)
  assert.deepEqual(deriveMatchCues({ ...base, key: 'other' }, base, []), [])

  // Game start
  const started = { ...base, started: true, active: 0, phase: 0 }
  assert.deepEqual(
    deriveMatchCues(base, started, [{ kind: 'event', who: 'Game', text: 'started' }]).map((c) => c.cue),
    ['gameStart'],
  )

  // Turn passes to opponent, then back to seat 0 (myTurn)
  const bobTurn = { ...started, active: 1, phase: 0 }
  assert.deepEqual(
    deriveMatchCues(started, bobTurn, []).map((c) => c.cue),
    ['turn'],
  )
  const aliceTurn = { ...bobTurn, active: 0, phase: 0 }
  assert.deepEqual(
    deriveMatchCues(bobTurn, aliceTurn, []).map((c) => c.cue),
    ['myTurn'],
  )
  // Spectating seat 0 gets neutral 'turn', not 'myTurn'
  assert.deepEqual(
    deriveMatchCues({ ...bobTurn, spectating: true }, { ...aliceTurn, spectating: true }, []).map(
      (c) => c.cue,
    ),
    ['turn'],
  )

  // Phase 5 triggers combat, other phases trigger phase
  assert.deepEqual(
    deriveMatchCues(aliceTurn, { ...aliceTurn, phase: 3 }, []).map((c) => c.cue),
    ['phase'],
  )
  assert.deepEqual(
    deriveMatchCues({ ...aliceTurn, phase: 3 }, { ...aliceTurn, phase: 5 }, []).map((c) => c.cue),
    ['combat'],
  )

  // Standalone freshLog + life + arrows + chat (ignores own chat, plays opponent chat)
  const afterActions = {
    ...aliceTurn,
    players: [
      { id: 1, name: 'Alice', life: 37, counters: [{ id: 1, name: 'storm', count: 2 }], ready: true },
      { id: 2, name: 'Bob', life: 40, counters: [], ready: true },
    ],
    arrows: [{ id: 5, ownerId: 2, from: 'c1', to: 'player0', color: '#eb4040' }],
  }
  const log = [
    { kind: 'chat', who: 'Alice', text: 'glhf' },
    { kind: 'chat', who: 'Bob', text: 'u2!' },
    { kind: 'event', who: 'Bob', text: 'rolled 2 (d2)' },
    { kind: 'event', who: 'Bob', text: 'rolled 14 (d20)' },
    { kind: 'event', who: 'Bob', text: 'shuffled their library' },
    { kind: 'action', who: 'Bob', text: 'drew 3 cards' },
    { kind: 'action', who: 'Bob', text: 'played Sol Ring' },
    { kind: 'action', who: 'Bob', text: 'exiled Swords to Plowshares' },
    { kind: 'action', who: 'Bob', text: 'created token Treasure' },
  ]
  const derived = deriveMatchCues(aliceTurn, afterActions, log)
  const cueNames = derived.map((c) => c.cue)
  for (const expected of [
    'arrow',
    'lifeDown',
    'counter',
    'chat',
    'coin',
    'dice',
    'shuffle',
    'draw',
    'play',
    'exile',
    'token',
  ]) {
    assert.ok(cueNames.includes(expected), `expected ${expected} in ${JSON.stringify(cueNames)}`)
  }
  assert.equal(derived.find((c) => c.cue === 'draw')?.count, 3)

  // Companion mode card-diff fallback (interactive: false, empty log)
  const compPrev = {
    key: 'comp-1',
    interactive: false,
    started: true,
    active: 0,
    phase: 3,
    players: [{ id: 0, life: 20 }],
    cards: [
      { uid: 'a', zone: 'table', tapped: true },
      { uid: 'b', zone: 'table', tapped: true },
      { uid: 'c', zone: 'table', tapped: true },
      { uid: 'd', zone: 'hand', tapped: false },
    ],
    arrows: [],
  }
  const compNext = {
    ...compPrev,
    cards: [
      { uid: 'a', zone: 'table', tapped: false },
      { uid: 'b', zone: 'table', tapped: false },
      { uid: 'c', zone: 'table', tapped: false },
      { uid: 'd', zone: 'table', tapped: false },
      { uid: 'e', zone: 'hand', tapped: false },
    ],
  }
  const compCues = deriveMatchCues(compPrev, compNext, []).map((c) => c.cue)
  assert.ok(compCues.includes('untapAll'))
  assert.ok(compCues.includes('play'))
  assert.ok(compCues.includes('draw'))
})
