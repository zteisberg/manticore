import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { cardStencil, createBloom, emit, prepareBloom } from '../src/bloom.js'

function fakeRenderer() {
  return {
    getContext: () => ({ getContextAttributes: () => ({ stencil: true }) }),
    extensions: { has: () => true },
    getDrawingBufferSize: (size) => size.set(3840, 2160),
    autoClear: true,
    setRenderTarget(target) {
      this.target = target
    },
  }
}

test('bloom requires a stencil and HDR support', () => {
  const r = fakeRenderer()
  assert.equal(createBloom({ ...r, extensions: { has: () => false } }), null)
  assert.equal(
    createBloom({ ...r, getContext: () => ({ getContextAttributes: () => ({ stencil: false }) }) }),
    null,
  )
})

test('bloom bounds the source buffer, preserves cards and restores render state on failure', () => {
  const r = fakeRenderer(),
    camera = new T.PerspectiveCamera(),
    scene = new T.Scene(),
    props = new T.Group()
  const mat = emit(new T.MeshBasicMaterial({ color: 0xff0000 }), 4)
  const lamp = new T.Mesh(new T.BoxGeometry(), mat)
  const rock = new T.Mesh()
  const card = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial(cardStencil))
  props.add(lamp, rock)
  scene.add(props, card)
  assert.equal(prepareBloom(props), true)
  const bloom = createBloom(r)
  const sizes = []
  let proxy
  r.render = function (obj) {
    sizes.push(this.target?.width ?? 0)
    if (obj === scene) {
      assert.equal(this.target.texture.type, T.HalfFloatType)
      assert.ok(!card.layers.test(camera.layers))
      assert.ok(rock.layers.test(camera.layers))
      assert.equal(rock.material.color.getHex(), 0)
      assert.equal(lamp.material.color.r, 4)
      proxy = lamp.material
    }
    if (!this.target) {
      assert.equal(this.autoClear, false)
      assert.equal(obj.material.stencilFunc, T.EqualStencilFunc)
      assert.notEqual(obj.material.stencilRef, card.material.stencilRef)
    }
  }
  bloom.prepare(scene, camera, (depth, size) => {
    assert.ok(depth.isDepthTexture)
    assert.equal(size.x, 3840)
  })
  assert.equal(r.target, null)
  assert.equal(camera.layers.mask, 1)
  bloom.composite()
  assert.deepEqual(sizes, [1024, 512, 256, 128, 0])
  bloom.setOcclusion(true)
  sizes.length = 0
  bloom.composite(camera, false)
  assert.deepEqual(sizes, [1024, 0])
  bloom.setOcclusion(false)
  assert.equal(r.autoClear, true)
  assert.equal(lamp.material, mat)
  let disposed = false
  proxy.addEventListener('dispose', () => (disposed = true))
  r.render = () => {
    throw new Error('interrupted')
  }
  assert.throws(() => bloom.prepare(scene, camera), /interrupted/)
  assert.equal(camera.layers.mask, 1)
  assert.equal(lamp.material, mat)
  assert.equal(r.autoClear, true)
  assert.equal(r.target, null)
  mat.dispose()
  assert.ok(disposed)
  bloom.dispose()
})
