import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { bevelBox } from '../src/bevel.js'

test('long beams keep their envelope and a closed outward-facing bevel', () => {
  const box = new T.BoxGeometry()
  assert.equal(bevelBox(box, 1, 0.02, 0.4), box)
  const bevel = bevelBox(box, 3, 0.1, 0.3)
  const points = Array.from({ length: 24 }, (_, i) =>
    new T.Vector3().fromBufferAttribute(bevel.attributes.position, i).multiply(new T.Vector3(3, 0.1, 0.3)),
  )
  const size = new T.Box3().setFromPoints(points).getSize(new T.Vector3())
  assert.ok(size.distanceTo(new T.Vector3(3, 0.1, 0.3)) < 0.00001)
  const edges = new Map(),
    indices = bevel.index.array
  assert.equal(indices.length, 44 * 3)
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3)
    const tri = new T.Triangle(points[a], points[b], points[c])
    assert.ok(tri.getNormal(new T.Vector3()).dot(points[a]) > 0)
    for (const [s, t] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const k = Math.min(s, t) * 24 + Math.max(s, t)
      edges.set(k, (edges.get(k) || 0) + 1)
    }
  }
  assert.ok([...edges.values()].every((count) => count === 2))
})
