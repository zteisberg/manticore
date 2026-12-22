import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createMenuMusic } from '../src/menu-music.js'
import {
  AUDIO_STORAGE_KEY,
  CUE_BANK,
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

function mockAudioPool() {
  const played = []
  const created = []
  const createAudio = (src) => {
    const inst = {
      src,
      paused: true,
      ended: false,
      volume: 1,
      playbackRate: 1,
      preservesPitch: true,
      currentTime: 0,
      load() {},
      pause() {
        this.paused = true
      },
      play() {
        this.paused = false
        played.push({ src, volume: this.volume, playbackRate: this.playbackRate })
        return Promise.resolve()
      },
    }
    created.push(inst)
    return inst
  }
  return { played, created, createAudio }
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
    music: false,
    ambience: false,
    volume: 1,
    foley: false,
    alerts: true,
    alwaysMyTurn: false,
  })
  const corrupt = mockStorage({ [AUDIO_STORAGE_KEY]: '{bad json' })
  assert.deepEqual(loadAudioSettings(corrupt), DEFAULT_AUDIO_SETTINGS)
})

test('menu music stays muted on fresh loads and for settings from before music was added', () => {
  for (const initial of [{}, { [AUDIO_STORAGE_KEY]: JSON.stringify({ enabled: false }) }]) {
    const storage = mockStorage(initial)
    const calls = []
    const player = createMenuMusic(
      {
        async play() {
          calls.push('play')
        },
      },
      (state) => calls.push(state),
    )
    const settings = createSfx({ storage }).getSettings()
    player.sync(true, settings)
    player.sync(true, settings)
    assert.deepEqual(calls, ['muted'])
    assert.equal(player.retry(), false)
    assert.deepEqual(storage.dump(), initial)
  }
})

test('menu mute survives reloads independently of effects and does not start the track muted', () => {
  const storage = mockStorage()
  const audio = createSfx({ storage })
  audio.setSettings({ music: false })
  audio.setSettings({ volume: 0.5 })

  const reloaded = createSfx({ storage })
  const states = []
  const player = createMenuMusic({ play: () => assert.fail('unexpected playback') }, (s) => states.push(s))
  player.sync(true, reloaded.getSettings())
  assert.deepEqual(states, ['muted'])
  assert.equal(player.retry(), false)
  assert.equal(reloaded.getSettings().enabled, true)
  reloaded.setSettings({ music: true, enabled: false })
  assert.equal(loadAudioSettings(storage).music, true)
  assert.equal(loadAudioSettings(storage).enabled, false)
})

test('menu music follows master volume and visibility without restarting on menu updates', () => {
  const calls = []
  const track = {
    currentTime: 33,
    async play() {
      calls.push('play')
    },
    pause() {
      calls.push('pause')
    },
  }
  const player = createMenuMusic(track, () => {})
  const settings = { music: true, volume: 1, enabled: false }
  player.sync(true, settings)
  const full = track.volume
  assert.ok(full > 0 && full <= 1)
  player.sync(true, { ...settings, volume: 0.5 })
  assert.equal(track.volume, full / 2)
  player.sync(false, settings)
  player.sync(false, settings)
  player.sync(true, settings)
  player.sync(true, { ...settings, volume: 0 })
  player.sync(true, settings)
  player.sync(true, { ...settings, music: false })
  assert.deepEqual(calls, ['play', 'pause', 'play', 'pause', 'play', 'pause'])
  assert.equal(track.currentTime, 33)
})

test('muting before the first gesture cancels pending autoplay across reloads', async () => {
  const storage = mockStorage({ [AUDIO_STORAGE_KEY]: JSON.stringify({ music: true }) })
  const audio = createSfx({ storage })
  let attempts = 0
  const player = createMenuMusic(
    {
      async play() {
        attempts++
        throw new DOMException('Gesture required', 'NotAllowedError')
      },
      pause() {},
    },
    () => {},
  )
  player.sync(true, audio.getSettings())
  await Promise.resolve()
  assert.equal(loadAudioSettings(storage).music, true)
  player.sync(true, audio.setSettings({ music: false }))
  assert.equal(player.retry(), false)
  assert.equal(loadAudioSettings(storage).music, false)
  assert.equal(attempts, 1)
})

test('blocked autoplay waits for a gesture and stale requests cannot override mute', async () => {
  const states = []
  const pending = []
  const track = {
    play: () => new Promise((resolve, reject) => pending.push(reject)),
    pause() {},
  }
  const player = createMenuMusic(track, (state) => states.push(state))
  const settings = { ...DEFAULT_AUDIO_SETTINGS, music: true }
  player.sync(true, settings)
  pending[0](new DOMException('Gesture required', 'NotAllowedError'))
  await Promise.resolve()
  player.sync(true, settings)
  assert.equal(pending.length, 1)
  assert.equal(states.at(-1), 'blocked')
  assert.equal(player.retry(), true)
  assert.equal(player.retry(), false)
  player.sync(true, { ...settings, music: false })
  pending[1](new DOMException('Interrupted', 'AbortError'))
  await Promise.resolve()
  assert.deepEqual(states, ['on', 'blocked', 'on', 'muted'])
  assert.equal(player.retry(), false)
})

test('every cue maps to existing MP3 assets on disk and plays cleanly', () => {
  const pool = mockAudioPool()
  const scheduled = []
  let clock = 1000
  const sfx = createSfx({
    storage: mockStorage(),
    createAudio: pool.createAudio,
    schedule: (fn, ms) => scheduled.push({ fn, ms }),
    now: () => (clock += 1000),
  })

  for (const cue of Object.keys(SOUND_CATEGORY)) {
    const spec = CUE_BANK[cue]
    assert.ok(spec && spec.files.length > 0, `CUE_BANK missing files for ${cue}`)
    for (const rel of spec.files) {
      const full = path.resolve('assets', rel)
      assert.ok(fs.existsSync(full), `missing audio file: ${full}`)
      assert.ok(fs.statSync(full).size > 200, `audio file too small: ${full}`)
    }
    const before = pool.played.length
    const ok = sfx.play(cue, { count: 3, delta: -1 })
    assert.equal(ok, true, `expected ${cue} to play`)
    assert.ok(pool.played.length > before, `expected ${cue} to trigger audio playback`)
  }
  // Multi-card draw/play staggered follow-up hits
  assert.ok(scheduled.length >= 4, 'expected staggered follow-up hits for draw/play count=3')
  for (const item of scheduled) item.fn()
  for (const hit of pool.played) {
    assert.ok(hit.volume > 0 && hit.volume <= 1, `volume in bounds: ${hit.volume}`)
    assert.ok(hit.playbackRate >= 0.7 && hit.playbackRate <= 1.35, `rate in bounds: ${hit.playbackRate}`)
  }

  assert.equal(zoneCue('table'), 'play')
  assert.equal(zoneCue('grave'), 'grave')
  assert.equal(zoneCue('rfg'), 'exile')
  assert.equal(zoneCue('hand'), 'tuck')
})

test('gating respects mute, categories, volume=0, and alwaysMyTurn override', () => {
  const pool = mockAudioPool()
  const storage = mockStorage()
  let clock = 1000
  const sfx = createSfx({
    storage,
    createAudio: pool.createAudio,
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

test('fast phase and turn cues replace one another without cutting off table foley', () => {
  const pool = mockAudioPool()
  const sfx = createSfx({ createAudio: pool.createAudio })
  const playing = () => pool.created.filter((voice) => !voice.paused).map((voice) => voice.src)
  sfx.play('shuffle')
  sfx.play('phase')
  sfx.play('turn')
  assert.deepEqual(playing(), ['sfx/shuffle.mp3', 'sfx/turn.mp3'])
  sfx.play('combat')
  assert.deepEqual(playing(), ['sfx/shuffle.mp3', 'sfx/combat.mp3'])
})

test('local echo suppression deduplicates own server echoes while allowing opponent cues', () => {
  const pool = mockAudioPool()
  let clock = 1000
  const sfx = createSfx({
    storage: mockStorage(),
    createAudio: pool.createAudio,
    schedule: () => {},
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

  // Cross-player move log messages map to appropriate foley cues
  const crossCues = deriveMatchCues(aliceTurn, aliceTurn, [
    { kind: 'action', who: 'Bob', text: 'moved Sol Ring to Alice’s battlefield' },
    { kind: 'action', who: 'Bob', text: 'moved Sol Ring to Alice’s graveyard' },
    { kind: 'action', who: 'Bob', text: 'moved Sol Ring to Alice’s exile' },
  ]).map((c) => c.cue)
  assert.deepEqual(crossCues, ['play', 'grave', 'exile'])
})
