import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { arrival, cardSparks } from '../src/card-sparks.js'

test('landing cues ignore reorders, hidden types and piles that just lost a card', () => {
  const land = { zone: 'table', name: 'Island' }
  assert.equal(arrival(land, 'hand'), 'land')
  assert.equal(arrival(land, 'table'), null)
  assert.equal(arrival({ ...land, faceDown: true }, 'hand'), null)
  assert.equal(arrival({ ...land, hidden: true }, 'hand'), null)
  assert.equal(arrival({ zone: 'table', type: 'Token' }), 'token')
  for (const zone of ['grave', 'rfg']) {
    assert.equal(arrival({ zone, count: 2 }, 'table', 1), zone)
    assert.equal(arrival({ zone, count: 2 }, undefined, 3), null)
    assert.equal(arrival({ zone, count: 2 }, undefined, 2), null)
  }
})

test('particle bursts reuse a bounded geometry and leave no idle draw', () => {
  const scene = new T.Scene()
  const sparks = cardSparks(scene)
  const [points] = scene.children
  const geo = points.geometry
  assert.equal(points.visible, false)
  for (let i = 0; i < 8; i++) sparks.start('land', new T.Vector3(i, 0, 0), 1, 0)
  sparks.update(0.1, 900)
  assert.equal(points.visible, true)
  assert.equal(geo.drawRange.count, geo.attributes.position.count)
  assert.ok(geo.attributes.position.array.every(Number.isFinite))
  sparks.update(0.5, 900)
  assert.equal(points.visible, false)
  sparks.start('rfg', new T.Vector3(), 0.72, 0.5)
  sparks.update(0.05, 900)
  assert.equal(points.geometry, geo)
  assert.equal(geo.drawRange.count, 24)
  sparks.clear()
  sparks.update(0.02, 900)
  assert.equal(points.visible, false)
})
