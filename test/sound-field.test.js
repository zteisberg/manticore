import { ambienceBuffer } from '../src/ambience.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { soundField } from '../src/sound-field.js'
import { deriveMatchCues } from '../src/sfx.js'
test('positioned voices reuse a single stereo panner and return to center', () => {
  let count = 0
  const pan = { value: 0 }
  const field = soundField(() => ({
    state: 'running',
    createStereoPanner: () => ({ pan, connect() {} }),
    createMediaElementSource() {
      count++
      return { connect() {} }
    },
  }))
  const voice = {}
  field.position(voice, -1)
  assert.equal(count, 0)
  field.unlock()
  field.position(voice, -1)
  assert.equal(pan.value, -0.68)
  field.position(voice, 0.4)
  assert.equal(pan.value, 0.4)
  field.position(voice, undefined)
  assert.equal(pan.value, 0)
  assert.equal(count, 1)
})
test('seat and card hints follow opponent events without panning alerts', () => {
  const game = { key: 1, players: [{ name: 'A' }, { name: 'B' }], arrows: [] }
  const cues = deriveMatchCues(game, { ...game, arrows: [{ from: 'c', to: 'd' }] }, [
    { kind: 'action', who: 'B', text: 'tapped a card' },
    { kind: 'chat', who: 'B', text: 'hi' },
  ])
  assert.equal(cues.find((c) => c.cue === 'tap').side, 1)
  assert.equal(cues.find((c) => c.cue === 'arrow').uid, 'c')
})

test('the six distinct stereo beds loop without clicks, clipping or silence', () => {
  const ctx = {
    createBuffer: (count, n) => {
      const data = Array.from({ length: count }, () => new Float32Array(n))
      return { getChannelData: (i) => data[i] }
    },
  }
  const levels = new Set()
  for (const id of ['meadow', 'hollow', 'classic', 'tides', 'caldera', 'frost']) {
    const loop = ambienceBuffer(ctx, id)
    for (let c = 0; c < 2; c++) {
      const data = loop.getChannelData(c)
      assert.ok(!data[0] && !data.at(-1))
      let peak = 0
      for (const value of data) peak = Math.max(peak, Math.abs(value))
      assert.ok(peak > 0.005 && peak < 0.8)
      levels.add(peak)
    }
  }
  assert.equal(levels.size, 12)
  assert.equal(ambienceBuffer(ctx, 'wine'), null)
})
test('ambience waits for a gesture, reuses the active loop and follows mute', () => {
  const events = []
  const field = soundField(
    () => ({ state: 'running' }),
    (_, id) => ({ id, volume: (v) => events.push(v), stop: () => events.push('stop') }),
  )
  field.ambience('tides', 0.5)
  assert.deepEqual(events, [])
  field.unlock()
  field.ambience('tides', 0.4)
  field.ambience('frost', 0.2)
  field.ambience(null, 0)
  assert.deepEqual(events, [0.5, 0.4, 'stop', 0.2, 'stop'])
})
