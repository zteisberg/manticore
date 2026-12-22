import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { travel, turnCard, lean } from '../src/card-motion.js'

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
