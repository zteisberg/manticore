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
