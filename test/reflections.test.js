import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { mirrorView, waterSurface, waterReflections } from '../src/reflections.js'

test('mirrored camera projects the shoreline in place and clips submerged rock', () => {
  const eye = new T.PerspectiveCamera(32, 1.6, 0.5, 140),
    mirror = new T.PerspectiveCamera()
  eye.position.set(3, 12, 8)
  eye.lookAt(0, 0, -3)
  eye.updateMatrixWorld()
  mirrorView(mirror, eye)
  const p = new T.Vector3(1, 0, -2),
    a = p.clone().project(eye),
    b = p.clone().project(mirror)
  assert.ok(Math.abs(a.x + b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6)
  assert.ok(p.clone().setY(-1).project(mirror).z < -1)
  assert.ok(p.clone().setY(1).project(mirror).z > -1)
})

test('only water mats reflect scenery, restoring render state even on error', () => {
  const props = new T.Group(),
    wall = new T.Mesh(),
    fog = new T.Mesh(),
    camera = new T.PerspectiveCamera(),
    scene = new T.Scene()
  fog.material.transparent = true
  props.add(wall, fog)
  assert.equal(waterSurface('frost', props), null)
  const water = waterSurface('hollow', props)
  camera.position.y = 12
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  scene.background = new T.Color()
  const r = {
    shadowMap: { enabled: true },
    getDrawingBufferSize: (v) => v.set(3840, 2160),
    getClearAlpha: () => 1,
    getClearColor() {},
    setClearColor() {},
    setRenderTarget(t) {
      this.target = t
    },
    render(scene, view) {
      assert.ok(wall.layers.test(view.layers) && !fog.layers.test(view.layers))
      assert.equal(this.target.width, 896)
      throw Error('interrupted')
    },
  }
  const mirror = waterReflections(r)
  assert.throws(() => mirror.render(scene, camera, water, true), /interrupted/)
  assert.equal(r.target, null)
  assert.ok(scene.background && r.shadowMap.enabled)
  mirror.render(scene, camera, water, false)
  assert.equal(water.reflected.value, null)
})
