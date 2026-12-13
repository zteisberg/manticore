import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import * as T from 'three'
import { playmats, loadPlaymat } from '../src/playmats.js'
import { sceneSetting } from '../src/setting.js'

test('playmat settings whitelist bundled art and fall back to Astrolabe without storage', () => {
  assert.equal(new Set(playmats.map((mat) => mat.id)).size, playmats.length)
  for (const mat of playmats) {
    assert.equal(loadPlaymat({ getItem: () => mat.id }), mat)
    if (mat.image) {
      assert.ok(existsSync('assets/' + mat.image))
      assert.ok(existsSync(`assets/playmats/${mat.id}-small.webp`))
    } else assert.match(mat.color, /^#[a-f0-9]{6}$/i)
  }
  assert.equal(loadPlaymat({ getItem: () => 'unknown' }).id, 'classic')
  assert.equal(
    loadPlaymat({
      getItem() {
        throw new Error('Storage blocked')
      },
    }).id,
    'classic',
  )
})

// Exercise the real Three scene graph without a GPU. Only the browser's
// texture sources and the OS motion preference need stand-ins.
function setup(t) {
  const motion = { matches: false }
  globalThis.matchMedia = () => motion
  globalThis.Image = class {
    async decode() {}
  }
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop() {} }),
        fillRect() {},
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
      }),
    }),
  }
  t.after(() => {
    delete globalThis.matchMedia
    delete globalThis.Image
    delete globalThis.document
  })
  const scene = new T.Scene()
  const room = sceneSetting(scene, -0.55)
  const mat = scene.children.find((o) => o.isGroup)
  const surface = mat.children.find((o) => o.isMesh)
  return { room, motion, mat, surface }
}

test('animated scenes honor reduced motion, switch cleanly and leave felt free of props', async (t) => {
  const { room, motion, mat, surface } = setup(t)
  function pose() {
    mat.updateMatrixWorld()
    const result = []
    mat.traverse((obj) => result.push(...obj.matrixWorld.elements))
    assert.ok(result.every(Number.isFinite))
    return result
  }
  let disposed = 0
  for (const [index, theme] of [...playmats, playmats[0]].entries()) {
    assert.equal(await room.select(theme), true)
    assert.equal(disposed, index)
    surface.material.map.addEventListener('dispose', () => disposed++)
    assert.equal(mat.children.length, 2)
    room.align(-0.55, true)
    motion.matches = true
    const initial = pose()
    room.update(0.5)
    assert.deepEqual(pose(), initial)
    motion.matches = false
    room.update(0.5)
    if (theme.image) assert.notDeepEqual(pose(), initial)
    else {
      assert.deepEqual(pose(), initial)
      assert.equal(mat.children.find((o) => o.isGroup).children.length, 0)
      assert.equal(surface.material.color.getHexString(), theme.color.slice(1))
    }
  }
})

test('stale or failed image decodes cannot replace the current playmat', async (t) => {
  const { room, surface } = setup(t)
  const pending = Promise.withResolvers()
  globalThis.Image.prototype.decode = () => pending.promise
  const slow = room.select(playmats[1])
  await room.select(playmats.find((mat) => mat.color))
  const felt = surface.material.map
  pending.resolve()
  assert.equal(await slow, false)
  globalThis.Image.prototype.decode = () => Promise.reject(new Error('missing asset'))
  await assert.rejects(room.select(playmats[1]), /missing asset/)
  assert.equal(surface.material.map, felt)
})
