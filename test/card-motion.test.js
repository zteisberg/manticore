import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { tableImpact, travel, turnCard, lean } from '../src/card-motion.js'

test('flight is monotone and slows as the card approaches its slot', () => {
  assert.equal(travel(0), 0)
  assert.equal(travel(1), 1)
  assert.ok(travel(0.5) > 0.5)
  for (let i = 0; i < 100; i++) assert.ok(travel(i / 100) < travel((i + 1) / 100))
})

test('tap turns overshoot slightly, agree at different frame rates and reverse smoothly', () => {
  const node = () => ({ group: new T.Group(), yaw: -Math.PI / 2 })
  const a = node(),
    b = node()
  for (let i = 0; i < 10; i++) turnCard(a, 1 / 60)
  for (let i = 0; i < 5; i++) turnCard(b, 1 / 30)
  assert.ok(Math.abs(a.group.rotation.y - b.group.rotation.y) < 1e-8)
  assert.ok(a.group.rotation.y < a.yaw && a.group.rotation.y > a.yaw - 0.13)
  a.yaw = 0
  for (let i = 0; i < 55; i++) turnCard(a, 1 / 60)
  assert.equal(a.group.rotation.y, 0)
  assert.equal(a.turnVelocity, 0)
})

test('drag tilt follows travel in local axes, stays bounded and resets on release', () => {
  const g = new T.Group()
  lean(g, { x: 80, z: 0 }, 0, 1)
  assert.ok(g.rotation.z < 0 && g.rotation.z >= -0.22)
  g.rotation.y = -Math.PI / 2
  lean(g, { x: 80, z: 0 }, 0, 1)
  assert.ok(Math.abs(g.rotation.z) < 1e-10 && g.rotation.x < 0)
  lean(g, null, 0, 1)
  assert.equal(g.rotation.x, 0)
  assert.equal(g.rotation.z, 0)
})

test('only heavy combat losses trigger a brief, cancelable hit stop', () => {
  const impact = tableImpact()
  const g = { players: [{ id: 2, life: 40 }], phase: 7 }
  impact.observe(g, true)
  g.players[0].life -= 4
  impact.observe(g, false)
  assert.equal(impact.update(0.03), 0.03)
  g.players[0].life -= 6
  g.phase = 8
  impact.observe(g, false)
  assert.equal(impact.update(0.03), 0)
  assert.ok(Math.abs(impact.update(0.03) - 0.018) < 1e-8)
  const camera = new T.PerspectiveCamera(32, 1, 0.5, 140)
  impact.offset(camera, 27, 900)
  assert.ok(camera.position.length() > 0 && camera.position.length() < 0.06)
  impact.strike()
  assert.equal(impact.update(0.016, true), 0.016)
  camera.position.set(0, 0, 0)
  impact.offset(camera, 27, 900)
  assert.equal(camera.position.length(), 0)
  g.players[0].life -= 10
  impact.observe(g, false)
  assert.equal(impact.update(0.03), 0.03)
})
