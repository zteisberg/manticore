import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COMMANDER_ENTRANCE_STORAGE_KEY,
  ENTRANCE_TIMELINE,
  buildFractureMesh,
  commanderIdentityKey,
  computeArtCrop,
  illustrationCrop,
  createCommanderTracker,
  detectCommanderCasts,
  evaluateEntrancePhase,
  loadCommanderEntranceEnabled,
  saveCommanderEntranceEnabled,
} from '../src/commander-entrance.js'
import { createCommanderSfx } from '../src/commander-sfx.js'
import { createCommanderOverlay } from '../src/commander-overlay.js'

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map),
  }
}

function makeGame(overrides = {}) {
  return {
    key: 'live-1',
    started: true,
    openingId: 1,
    commander: true,
    players: [
      { id: 0, name: 'Alice' },
      { id: 1, name: 'Bob' },
    ],
    cards: [],
    ...overrides,
  }
}

test('commander entrance setting defaults to enabled and persists toggles safely', () => {
  const empty = makeStorage()
  assert.equal(loadCommanderEntranceEnabled(empty), true)
  assert.equal(loadCommanderEntranceEnabled(null), true)

  saveCommanderEntranceEnabled(false, empty)
  assert.equal(empty.getItem(COMMANDER_ENTRANCE_STORAGE_KEY), '0')
  assert.equal(loadCommanderEntranceEnabled(empty), false)

  saveCommanderEntranceEnabled(true, empty)
  assert.equal(empty.getItem(COMMANDER_ENTRANCE_STORAGE_KEY), '1')
  assert.equal(loadCommanderEntranceEnabled(empty), true)

  // Storage errors fall back to enabled without throwing.
  const broken = {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  }
  assert.equal(loadCommanderEntranceEnabled(broken), true)
  assert.equal(saveCommanderEntranceEnabled(false, broken), false)
})

test('detectCommanderCasts detects first-time stack -> table moves and ignores non-cast moves', () => {
  const prev = makeGame({
    cards: [
      { uid: 'c1', ownerId: 0, side: 0, zone: 'stack', name: "Atraxa, Praetors' Voice", print: 'p1' },
      { uid: 'c2', ownerId: 0, side: 0, zone: 'hand', name: 'Sol Ring', print: 'p2' },
      { uid: 'c3', ownerId: 1, side: 1, zone: 'stack', name: 'Tymna the Weaver', print: 'p3' },
    ],
  })
  const next = makeGame({
    cards: [
      { uid: 'c1', ownerId: 0, side: 0, zone: 'table', name: "Atraxa, Praetors' Voice", print: 'p1' },
      { uid: 'c2', ownerId: 0, side: 0, zone: 'table', name: 'Sol Ring', print: 'p2' },
      { uid: 'c3', ownerId: 1, side: 1, zone: 'grave', name: 'Tymna the Weaver', print: 'p3' },
    ],
  })

  const casts = detectCommanderCasts(prev, next)
  assert.equal(casts.length, 1)
  assert.equal(casts[0].uid, 'c1')
  assert.equal(casts[0].name, "Atraxa, Praetors' Voice")
  assert.equal(casts[0].playerName, 'Alice')
  assert.equal(casts[0].side, 0)

  // Face-down casts from stack do not trigger.
  const nextFaceDown = makeGame({
    cards: [
      { uid: 'c1', ownerId: 0, side: 0, zone: 'table', name: "Atraxa, Praetors' Voice", faceDown: true },
    ],
  })
  assert.deepEqual(detectCommanderCasts(prev, nextFaceDown), [])
})

test('createCommanderTracker triggers once per commander per game, supports partners, mirrors, and resets on new game', () => {
  const tracker = createCommanderTracker()

  // Partner commanders for Alice + mirror commander for Bob.
  const g0 = makeGame({
    cards: [
      { uid: 'a1', ownerId: 0, side: 0, zone: 'stack', name: 'Tymna the Weaver' },
      { uid: 'a2', ownerId: 0, side: 0, zone: 'stack', name: 'Thrasios, Triton Hero' },
      { uid: 'b1', ownerId: 1, side: 1, zone: 'stack', name: 'Tymna the Weaver' },
    ],
  })
  // Cast Alice's first partner
  const g1 = makeGame({
    cards: [
      { uid: 'a1', ownerId: 0, side: 0, zone: 'table', name: 'Tymna the Weaver' },
      { uid: 'a2', ownerId: 0, side: 0, zone: 'stack', name: 'Thrasios, Triton Hero' },
      { uid: 'b1', ownerId: 1, side: 1, zone: 'stack', name: 'Tymna the Weaver' },
    ],
  })
  const c1 = tracker.observeTransition(g0, g1)
  assert.deepEqual(
    c1.map((x) => `${x.playerName}:${x.name}`),
    ['Alice:Tymna the Weaver'],
  )

  // Alice's Tymna returns to command zone and is cast a second time -> NO animation.
  const g2 = makeGame({
    cards: [
      { uid: 'a1', ownerId: 0, side: 0, zone: 'stack', name: 'Tymna the Weaver' },
      { uid: 'a2', ownerId: 0, side: 0, zone: 'stack', name: 'Thrasios, Triton Hero' },
      { uid: 'b1', ownerId: 1, side: 1, zone: 'stack', name: 'Tymna the Weaver' },
    ],
  })
  assert.deepEqual(tracker.observeTransition(g1, g2), [])

  // Second cast of Alice's Tymna + FIRST cast of Alice's Thrasios + FIRST cast of Bob's Tymna.
  const g3 = makeGame({
    cards: [
      { uid: 'a1', ownerId: 0, side: 0, zone: 'table', name: 'Tymna the Weaver' },
      { uid: 'a2', ownerId: 0, side: 0, zone: 'table', name: 'Thrasios, Triton Hero' },
      { uid: 'b1', ownerId: 1, side: 1, zone: 'table', name: 'Tymna the Weaver' },
    ],
  })
  const c3 = tracker.observeTransition(g2, g3)
  assert.deepEqual(
    c3.map((x) => `${x.playerName}:${x.name}`),
    ['Alice:Thrasios, Triton Hero', 'Bob:Tymna the Weaver'],
  )

  // New game (openingId increments) resets memory so Alice's Tymna triggers again!
  const newGameStart = makeGame({
    openingId: 2,
    cards: [{ uid: 'a1-new', ownerId: 0, side: 0, zone: 'stack', name: 'Tymna the Weaver' }],
  })
  assert.deepEqual(tracker.observeTransition(g3, newGameStart), [])
  const newGameCast = makeGame({
    openingId: 2,
    cards: [{ uid: 'a1-new', ownerId: 0, side: 0, zone: 'table', name: 'Tymna the Weaver' }],
  })
  const cNew = tracker.observeTransition(newGameStart, newGameCast)
  assert.equal(cNew.length, 1)
  assert.equal(cNew[0].name, 'Tymna the Weaver')
})

test('claimCast handles Practice mode in-place mutations and deduplicates repeat casts', () => {
  const tracker = createCommanderTracker()
  tracker.reset('practice-1')
  const game = makeGame({ key: undefined, openingId: undefined })
  const card = { uid: 'p-1', side: 0, zone: 'table', name: 'Krenko, Mob Boss' }

  const first = tracker.claimCast(game, card, 'stack')
  assert.ok(first)
  assert.equal(first.name, 'Krenko, Mob Boss')
  assert.equal(commanderIdentityKey(game, card), 'id:0|krenko, mob boss')

  // Second cast in same game is ignored.
  assert.equal(tracker.claimCast(game, card, 'stack'), null)
  // Cast from hand is ignored.
  assert.equal(
    tracker.claimCast(game, { uid: 'p-2', side: 0, zone: 'table', name: 'Sol Ring' }, 'hand'),
    null,
  )

  // Redeal resets tracker.
  tracker.reset('practice-2')
  assert.ok(tracker.claimCast(game, card, 'stack'))
})

test('computeArtCrop isolates the illustration window on portrait MTG cards and preserves landscape art', () => {
  // Standard Scryfall portrait card (488 x 680)
  const portrait = computeArtCrop(488, 680, 720, 420)
  assert.ok(portrait.sx >= 30 && portrait.sx < 120)
  assert.ok(portrait.sy >= 70 && portrait.sy < 150)
  assert.ok(portrait.sy + portrait.sh <= 680 * 0.57)
  assert.ok(Math.abs(portrait.sw / portrait.sh - 720 / 420) < 0.05)

  // Already-landscape art (1000 x 600)
  const landscape = computeArtCrop(1000, 600, 600, 400)
  assert.equal(landscape.sy, 0)
  assert.equal(landscape.sh, 600)
  assert.ok(Math.abs(landscape.sw - 900) < 1)
})

test('buildFractureMesh produces deterministic multi-chunk shatter geometry and tapered battlefield cracks', () => {
  const m1 = buildFractureMesh(1440, 820, 'Atraxa')
  const m2 = buildFractureMesh(1440, 820, 'Atraxa')
  assert.deepEqual(m1.aperture, m2.aperture)
  assert.deepEqual(m1.chunks, m2.chunks)

  assert.ok(m1.aperture.length >= 34)
  assert.ok(m1.chunks.length > 35)
  assert.equal(m1.chunks[0].isCore, true)
  assert.equal(m1.chunks[0].detachDelayMs, 0)
  const area = (pts) =>
    pts.reduce((sum, p, i) => {
      const q = pts[(i + 1) % pts.length]
      return sum + (p.x * q.y - p.y * q.x) * 0.5
    }, 0)
  for (const [w, h] of [
    [1440, 820],
    [390, 844],
    [844, 390],
    [320, 240],
  ]) {
    for (let seed = 1; seed <= 32; seed++) {
      const mesh = buildFractureMesh(w, h, seed)
      let sum = 0
      for (const chunk of mesh.chunks) {
        assert.ok(area(chunk.points) > 0)
        sum += area(chunk.points)
        if (chunk.id) assert.ok(chunk.detachDelayMs > 0 && chunk.detachDelayMs < 220)
      }
      assert.ok(Math.abs(sum - area(mesh.aperture)) < 1e-6)
      const seams = mesh.cracks.filter((c) => c.kind === 'rimSeam')
      assert.equal(seams.length, mesh.aperture.length)
      assert.ok(mesh.aperture.every((p) => p.x > 0 && p.x < w && p.y > 0 && p.y < h))
      assert.ok(mesh.apertureBounds.w / mesh.apertureBounds.h > 1)
      assert.ok(mesh.cracks.every((c) => c.startT < c.endT && c.endT <= 1))
    }
  }
  // Outer cracks taper naturally inside the viewport without hitting a box border.
  const outerCracks = m1.cracks.filter((c) => c.kind === 'outer')
  assert.equal(outerCracks.length, m1.aperture.length / 2)
  assert.ok(outerCracks.every((c) => c.taper === true))
  assert.ok(m1.particles.length >= 40)

  // Every aperture vertex stays strictly inside the viewport.
  for (const pt of m1.aperture) {
    assert.ok(pt.x > 0 && pt.x < 1440)
    assert.ok(pt.y > 0 && pt.y < 820)
  }
})

test('evaluateEntrancePhase progresses through impact, cracking, chunk drop, reveal, exit, and skip', () => {
  const start = evaluateEntrancePhase(0)
  assert.equal(start.chunkDetached, false)
  assert.equal(start.done, false)

  const cracking = evaluateEntrancePhase(500)
  assert.ok(cracking.crackProgress > 0.4 && cracking.crackProgress < 0.8)
  assert.equal(cracking.chunkDetached, false)

  const falling = evaluateEntrancePhase(ENTRANCE_TIMELINE.shatterMs + 160)
  assert.equal(falling.chunkDetached, true)
  assert.ok(falling.chunkFall > 0 && falling.chunkFall < 0.4)
  assert.ok(falling.artReveal > 0.5)

  const exiting = evaluateEntrancePhase(ENTRANCE_TIMELINE.exitStartMs + 350)
  assert.ok(exiting.exitProgress > 0.3 && exiting.exitProgress < 0.8)
  assert.equal(exiting.done, false)

  const contact = evaluateEntrancePhase(ENTRANCE_TIMELINE.landMs)
  assert.equal(contact.landing, 0)
  assert.equal(contact.exitProgress, 1)
  assert.equal(contact.done, false)
  assert.equal(evaluateEntrancePhase(ENTRANCE_TIMELINE.landMs - 1).landing < 0, true)
  const done = evaluateEntrancePhase(ENTRANCE_TIMELINE.totalMs + 20)
  assert.equal(done.done, true)

  // Skip rapidly fades out regardless of timeline position.
  const midSkip = evaluateEntrancePhase(300, { skipElapsedMs: ENTRANCE_TIMELINE.skipFadeMs * 0.5 })
  assert.ok(midSkip.exitProgress > 0.3 && midSkip.exitProgress < 0.7)
  assert.equal(midSkip.done, false)

  const endSkip = evaluateEntrancePhase(300, { skipElapsedMs: ENTRANCE_TIMELINE.skipFadeMs + 5 })
  assert.equal(endSkip.done, true)

  // Reduced motion completes faster without chunk-drop jitter.
  const rm = evaluateEntrancePhase(ENTRANCE_TIMELINE.reducedTotalMs + 5, { reducedMotion: true })
  assert.equal(rm.done, true)
})

test('createCommanderSfx respects audio settings, schedules crack/shatter nodes, and stops cleanly on skip', () => {
  const created = { osc: 0, buf: 0, stopped: 0, rampedDown: false }
  function makeMockParam(onRamp) {
    return {
      value: 0.5,
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime(v) {
        if (v <= 0.001) onRamp?.()
      },
      cancelScheduledValues() {},
    }
  }
  function makeMockCtx() {
    return {
      state: 'running',
      currentTime: 1.0,
      sampleRate: 44100,
      destination: { connect() {} },
      createBuffer: (_c, len) => ({ getChannelData: () => new Float32Array(len) }),
      createGain: () => ({
        gain: makeMockParam(() => {
          created.rampedDown = true
        }),
        connect() {},
      }),
      createBiquadFilter: () => ({
        type: 'bandpass',
        frequency: makeMockParam(),
        Q: makeMockParam(),
        connect() {},
      }),
      createStereoPanner: () => ({ pan: { value: 0 }, connect() {} }),
      createDynamicsCompressor: () => ({
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 1 },
        attack: { value: 0 },
        release: { value: 0 },
        connect() {},
      }),
      createOscillator: () => {
        created.osc++
        return {
          type: 'sine',
          frequency: makeMockParam(),
          connect() {},
          start() {},
          stop() {
            created.stopped++
          },
        }
      },
      createBufferSource: () => {
        created.buf++
        return {
          buffer: null,
          connect() {},
          start() {},
          stop() {
            created.stopped++
          },
        }
      },
    }
  }

  let settings = { enabled: false, volume: 0.8, foley: true }
  const sfx = createCommanderSfx({
    getAudioSettings: () => settings,
    createAudioContext: makeMockCtx,
  })
  assert.equal(sfx.play().played, false)

  // Force preview plays even when globally disabled if volume > 0.
  const forced = sfx.play({ force: true, hasTarget: true })
  assert.equal(forced.played, true)
  assert.ok(created.osc > 10 && created.buf > 10)
  forced.stop(60)
  assert.equal(created.rampedDown, true)
  assert.ok(created.stopped > 10)

  // Foley off blocks normal playback.
  settings = { enabled: true, volume: 0.72, foley: false }
  assert.equal(sfx.play().played, false)

  // Volume 0 blocks even forced preview.
  settings = { enabled: true, volume: 0, foley: true }
  assert.equal(sfx.play({ force: true }).played, false)
})

test('createCommanderOverlay respects disable setting and skips cleanly', () => {
  let enabled = false
  let audioStopped = false
  const listeners = new Map()
  const root = {
    hidden: true,
    getBoundingClientRect: () => ({ left: 0, top: 48, width: 1280, height: 672 }),
    classList: {
      set: new Set(),
      add(...cs) {
        for (const c of cs) this.set.add(c)
      },
      remove(...cs) {
        for (const c of cs) this.set.delete(c)
      },
      toggle(c, on) {
        if (on) this.set.add(c)
        else this.set.delete(c)
      },
    },
    addEventListener(ev, fn) {
      listeners.set(ev, fn)
    },
  }
  const canvas = {
    style: {},
    width: 0,
    height: 0,
    clientWidth: 1280,
    clientHeight: 720,
    getContext: () => ({
      clearRect() {},
    }),
  }

  // Stub minimal RAF/window for Node environment.
  const prevRaf = globalThis.requestAnimationFrame
  const prevCaf = globalThis.cancelAnimationFrame
  const prevWin = globalThis.window
  let frame
  globalThis.requestAnimationFrame = (fn) => {
    frame = fn
    return 42
  }
  globalThis.cancelAnimationFrame = () => {}
  globalThis.window = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
  }

  try {
    const overlay = createCommanderOverlay({
      root,
      canvas,
      sfx: {
        play: () => ({
          played: true,
          stop() {
            audioStopped = true
          },
        }),
      },
      isEnabled: () => enabled,
    })

    // Disabled blocks normal enqueue.
    assert.equal(overlay.enqueue({ name: 'Atraxa', playerName: 'Alice' }), false)
    assert.equal(overlay.isActive(), false)

    // Enabled allows enqueue.
    enabled = true
    assert.equal(overlay.enqueue({ name: 'Atraxa', playerName: 'Alice' }), true)
    assert.equal(overlay.isActive(), true)
    assert.equal(root.hidden, false)

    // Skipping stops audio immediately.
    assert.equal(overlay.skip(), true)
    assert.equal(audioStopped, true)

    frame(performance.now() + 60)
    assert.ok(+canvas.style.opacity > 0 && +canvas.style.opacity < 1)

    // Clear resets overlay cleanly.
    overlay.clear()
    assert.equal(overlay.isActive(), false)
    assert.equal(root.hidden, true)

    // Two commanders in the same snapshot must get separate RAF chains.
    let snapshots = 0
    window.matchMedia = () => ({ matches: true })
    const pair = createCommanderOverlay({
      root,
      canvas,
      captureBoard() {
        snapshots++
      },
    })
    pair.enqueue({ name: 'One' })
    pair.enqueue({ name: 'Two' })
    assert.equal(canvas.style.opacity, '')
    const first = frame
    frame = null
    first(performance.now() + ENTRANCE_TIMELINE.reducedTotalMs + 10)
    assert.ok(pair.isActive())
    assert.equal(typeof frame, 'function')
    frame(performance.now() + ENTRANCE_TIMELINE.reducedTotalMs + 10)
    assert.equal(pair.isActive(), false)
    assert.equal(snapshots, 0)
  } finally {
    globalThis.requestAnimationFrame = prevRaf
    globalThis.cancelAnimationFrame = prevCaf
    globalThis.window = prevWin
  }
})

test('demo art uses the original tile without crossing into a neighbouring card', () => {
  for (let index = 0; index < 10; index++) {
    const tile = { index, sx: 384, sy: 512, sw: 384, sh: 512 }
    for (const [width, height] of [
      [750, 565],
      [340, 285],
      [400, 800],
    ]) {
      const r = illustrationCrop(tile, width, height)
      assert.ok(r.sx >= 384 && r.sy >= 512 && r.sx + r.sw <= 768 && r.sy + r.sh <= 1024)
      assert.ok(Math.abs(r.sw / r.sh - width / height) < 1e-6)
    }
  }
})
