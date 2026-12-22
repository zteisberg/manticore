import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFractureMesh } from '../src/commander-entrance.js'
import { commanderGlass, shardGeometry } from '../src/commander-glass.js'

test('the glass batch has front, back, bevel and edge faces with finite motion attributes', () => {
  for (const [w, h] of [
    [1600, 900],
    [390, 844],
    [844, 390],
  ]) {
    const mesh = buildFractureMesh(w, h, 167)
    const geo = shardGeometry(mesh)
    const { position, normal, pivot } = geo.attributes
    for (const a of Object.values(geo.attributes)) {
      assert.equal(a.count, position.count)
      assert.ok(a.array.every(Number.isFinite))
    }
    let front = false,
      back = false,
      cut = false,
      edge = false
    const centers = new Set()
    for (let i = 0; i < position.count; i++) {
      if (pivot.getW(i) === 1) continue
      centers.add(pivot.getX(i))
      const z = normal.getZ(i)
      if (z > 0.999) front = true
      else if (z < -0.999) back = true
      else if (Math.abs(z) < 0.001) edge = true
      else cut = true
    }
    assert.equal(centers.size, mesh.chunks.length)
    assert.ok(front && back && cut && edge)
    geo.dispose()
  }
})

test('a denied second context falls back once without blocking the entrance', () => {
  const original = globalThis.document
  let attempts = 0
  globalThis.document = {
    createElement: () => ({
      getContext: () => {
        attempts++
        return null
      },
    }),
  }
  try {
    const glass = commanderGlass()
    glass.prime({}, 1)
    assert.equal(glass.draw({}, {}, {}, 0, 1), false)
    glass.release()
    assert.equal(attempts, 1)
  } finally {
    if (original === undefined) delete globalThis.document
    else globalThis.document = original
  }
})
