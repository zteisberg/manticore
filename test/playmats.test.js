import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import * as T from 'three'
import { playmats, loadPlaymat, loadPlaymatGrid, savePlaymatGrid } from '../src/playmats.js'
import { sceneSetting } from '../src/setting.js'
import { playmatGeometry } from '../src/playmat-geometry.js'

test('playmat settings whitelist bundled art and fall back to Astrolabe without storage', () => {
  assert.equal(new Set(playmats.map((mat) => mat.id)).size, playmats.length)
  for (const mat of playmats) {
    assert.equal(loadPlaymat({ getItem: () => mat.id }), mat)
    if (mat.image) {
      assert.ok(existsSync('assets/' + mat.image))
      assert.ok(existsSync(`assets/playmats/${mat.id}-small.webp`))
      assert.ok(existsSync(`assets/playmats/${mat.id}-sky.webp`))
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

test('playmat grid defaults to on, honors saved opt-out, and handles blocked storage', () => {
  const store = new Map()
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  }
  assert.equal(loadPlaymatGrid(storage), true)
  assert.equal(savePlaymatGrid(false, storage), true)
  assert.equal(store.get('manticore:playmatGrid'), '0')
  assert.equal(loadPlaymatGrid(storage), false)
  assert.equal(savePlaymatGrid(true, storage), true)
  assert.equal(store.get('manticore:playmatGrid'), '1')
  assert.equal(loadPlaymatGrid(storage), true)

  const blocked = {
    getItem() {
      throw new Error('Storage blocked')
    },
    setItem() {
      throw new Error('Storage blocked')
    },
  }
  assert.equal(loadPlaymatGrid(blocked), true)
  assert.equal(savePlaymatGrid(false, blocked), false)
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
  return { scene, room, motion, mat, surface }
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

test('each illustrated mat owns one sky, pauses its clock and releases it on replacement', async (t) => {
  const { scene, room, motion } = setup(t)
  const floor = scene.children.find((o) => o.isMesh && o.receiveShadow)
  const released = []
  for (const theme of playmats) {
    await room.select(theme)
    const skies = scene.children.filter((o) => o.name === 'Playmat sky')
    assert.equal(floor.visible, !theme.image)
    assert.equal(skies.length, theme.image ? 1 : 0)
    if (!theme.image) continue
    const [{ material, geometry }] = skies
    const { panorama, t: clock } = material.uniforms
    assert.equal(panorama.value.image.src, `playmats/${theme.id}-sky.webp`)
    assert.equal(panorama.value.wrapS, T.RepeatWrapping)
    assert.equal(material.depthWrite, false)
    assert.equal(clock.value, 0)
    motion.matches = false
    room.update(0.25)
    motion.matches = true
    room.update(2)
    assert.equal(clock.value, 0.25)
    for (const resource of [geometry, material, panorama.value])
      resource.addEventListener('dispose', () => released.push(resource))
  }
  assert.equal(released.length, 3 * playmats.filter((m) => m.image).length)
  assert.equal(new Set(released).size, released.length)
})

test('each mat shares a distinct HDR probe across its scenery and disposes it on replacement', async (t) => {
  const { room, mat, surface } = setup(t)
  const colors = new Set()
  let released = 0
  for (const theme of playmats) {
    await room.select(theme)
    assert.equal(released, colors.size)
    assert.equal(surface.material.envMap, null)
    const probes = new Set()
    mat.traverse((o) => {
      if (o.material?.envMap) probes.add(o.material.envMap)
    })
    assert.equal(probes.size, theme.image ? 1 : 0)
    if (!theme.image) continue
    const [map] = probes
    assert.equal(map.mapping, T.EquirectangularReflectionMapping)
    assert.equal(map.type, T.HalfFloatType)
    assert.ok(map.image.data.some((v) => T.DataUtils.fromHalfFloat(v) > 4))
    colors.add(map.image.data.slice(0, 3).join())
    map.addEventListener('dispose', () => released++)
  }
  assert.equal(colors.size, 6)
})

function pickAt(room, mat, x, z) {
  mat.updateMatrixWorld()
  return room.pick(new T.Ray(new T.Vector3(x, 12, z + mat.position.z), new T.Vector3(0, -1, 0)))
}

test('only animated scenery responds, including after the corner moves or the theme changes', async (t) => {
  const { room, mat, motion } = setup(t)
  for (const [id, x, z] of [
    ['classic', -8.83, 5.66],
    ['tides', -8.82, 5.72],
    ['hollow', 10.96, -2.45],
    ['frost', -10.9, -1.4],
  ]) {
    await room.select(playmats.find((m) => m.id === id))
    room.align(-0.55, false)
    assert.equal(pickAt(room, mat, 0, 0), undefined)
    const tap = pickAt(room, mat, x, z)
    assert.equal(typeof tap, 'function', id)
    motion.matches = true
    assert.equal(pickAt(room, mat, x, z), undefined)
    motion.matches = false
    tap()
    room.update(0.25)
    room.align(0.7, true)
    if (id === 'classic' || id === 'tides') {
      assert.equal(pickAt(room, mat, x, z), undefined)
      assert.equal(pickAt(room, mat, -10.9, id === 'classic' ? z : 6.65), tap)
    } else assert.equal(pickAt(room, mat, x, z), tap)
  }
  await room.select(playmats.find((m) => m.color))
  assert.equal(pickAt(room, mat, -10.9, -1.4), undefined)
})

test('Corsair’s Chart animates the breakers and responds to taps on the kraken head and arms', async (t) => {
  const { room, mat, motion } = setup(t)
  await room.select(playmats.find((m) => m.id === 'tides'))
  const arms = mat.getObjectByName('Kraken tentacles')
  const falls = mat.getObjectByName('Island waterfalls')
  const reef = mat.getObjectByName('Reef breakers')
  const clock = falls.material.uniforms.time
  assert.equal(clock, reef.material.uniforms.time)
  const sheet = mat.children.find((o) => o.isMesh).geometry
  sheet.computeBoundingBox()
  assert.ok(sheet.boundingBox.max.z > 0.08 && sheet.boundingBox.max.z < 0.35)
  assert.ok(sheet.boundingBox.max.x > 14 && sheet.boundingBox.max.y > 9)
  assert.ok(pickAt(room, mat, -11.91, -5.95))
  assert.ok(pickAt(room, mat, 10.81, -2.13))
  const positions = arms.geometry.attributes.position.array
  const idle = positions.slice()
  for (const [x, z] of [
    [12.09, -5.68],
    [10.07, -4.94],
  ]) {
    const tap = pickAt(room, mat, x, z)
    assert.equal(typeof tap, 'function')
    tap()
    // Hold the idle clock fixed to isolate the tap response.
    room.update(0, 1.1)
    assert.ok(positions.some((v, i) => Math.abs(v - idle[i]) > 0.35))
    room.update(0, 1.5)
    assert.deepEqual(positions, idle)
  }
  room.update(0.37)
  assert.equal(clock.value, 0.37)
  const paused = positions.slice()
  motion.matches = true
  room.update(1)
  assert.deepEqual(positions, paused)
  assert.equal(clock.value, 0.37)
  assert.equal(pickAt(room, mat, 12.09, -5.68), undefined)
  motion.matches = false
  let released = 0
  for (const obj of [arms, falls, reef]) obj.geometry.addEventListener('dispose', () => released++)
  await room.select(playmats.find((m) => m.color))
  assert.equal(released, 3)
  assert.equal(pickAt(room, mat, 12.09, -5.68), undefined)
})

test('Corsair’s sea arch has two grounded feet and an open passage under the span', async (t) => {
  const { room, mat } = setup(t)
  await room.select(playmats.find((m) => m.id === 'tides'))
  mat.updateMatrixWorld()
  const arch = mat.getObjectByName('Sea arch')
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1))
  function crosses(x, y) {
    ray.ray.origin.set(x, y, 5 + mat.position.z)
    return ray.intersectObject(arch, false).length > 0
  }
  assert.ok(crosses(-13.04, 0.09))
  assert.ok(crosses(-10.81, 0.09))
  assert.ok(crosses(-11.91, 1.46))
  for (let x = -12.3; x <= -11.5; x += 0.1) assert.equal(crosses(x, 0.49), false)
})

test('Summer Mill plants all four edges and freezes wind and current with reduced motion', async (t) => {
  const { room, mat, motion } = setup(t)
  await room.select(playmats.find((m) => m.id === 'meadow'))
  const river = mat.getObjectByName('Mill stream')
  const grass = mat.getObjectByName('Meadow grass')
  const flowers = mat.getObjectByName('Pink cosmos')
  const edges = new Set()
  const matrix = new T.Matrix4()
  const point = new T.Vector3()
  for (let i = 0; i < grass.count; i++) {
    grass.getMatrixAt(i, matrix)
    point.setFromMatrixPosition(matrix)
    if (Math.abs(point.x) < 9) edges.add(point.z < 0 ? 'top' : 'bottom')
    if (Math.abs(point.z) < 6) edges.add(point.x < 0 ? 'left' : 'right')
  }
  assert.equal(edges.size, 4)
  river.geometry.computeBoundingBox()
  const bounds = river.geometry.boundingBox
  assert.ok(bounds.max.x < -9.85 && bounds.min.z < -7 && bounds.max.z > 7)
  assert.ok(bounds.max.y - bounds.min.y > 0.4)
  function clock(material) {
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }
    material.onBeforeCompile(shader)
    return shader.uniforms.breeze
  }
  const time = clock(river.material)
  assert.equal(clock(grass.material), time)
  assert.equal(clock(flowers.customDepthMaterial), time)
  room.update(0.125)
  assert.equal(time.value, 0.125)
  motion.matches = true
  room.update(1)
  assert.equal(time.value, 0.125)
  let released = 0
  for (const obj of [river.geometry, grass, flowers.customDepthMaterial])
    obj.addEventListener('dispose', () => released++)
  await room.select(playmats.find((m) => m.color))
  assert.equal(released, 3)
})

test('themes apply tailored key/fill/rim lighting and Summer Mill builds and disposes practical lights, contact AO and sunbeams', async (t) => {
  const { scene, room, mat, motion } = setup(t)
  const hemi = scene.children.find((o) => o.isHemisphereLight)
  const dirLights = scene.children.filter((o) => o.isDirectionalLight)
  assert.ok(hemi && dirLights.length === 2)
  const [key, rim] = dirLights

  await room.select(playmats.find((m) => m.id === 'meadow'))
  const meadowKey = { color: key.color.getHex(), intensity: key.intensity, y: key.position.y }
  const meadowHemi = hemi.intensity
  assert.ok(key.intensity > hemi.intensity * 3)

  const pointLights = []
  mat.traverse((obj) => {
    if (obj.isPointLight) pointLights.push(obj)
  })
  assert.equal(pointLights.length, 2)
  const ao = mat.getObjectByName('Contact shadows')
  const beams = mat.getObjectByName('Corner sunbeams')
  assert.ok(ao && beams)
  assert.equal(beams.material.uniforms.uTime.value, 0)
  room.update(0.25)
  assert.equal(beams.material.uniforms.uTime.value, 0.25)
  const lit = pointLights.map((p) => p.intensity)
  motion.matches = true
  room.update(0.5)
  assert.equal(beams.material.uniforms.uTime.value, 0.25)
  assert.deepEqual(
    pointLights.map((p) => p.intensity),
    lit,
  )

  let released = 0
  for (const obj of [ao.geometry, ao.material, beams.geometry, beams.material])
    obj.addEventListener('dispose', () => released++)

  await room.select(playmats.find((m) => m.id === 'hollow'))
  assert.equal(released, 4)
  assert.notEqual(key.color.getHex(), meadowKey.color)
  assert.notEqual(rim.color.getHex(), 0x8cc4f4)

  await room.select(playmats.find((m) => m.color))
  assert.ok(hemi.intensity > meadowHemi)
  assert.ok(key.position.y > meadowKey.y)
})

test('Frostfall keeps the lake level and joins the continuous shore to the entire rim without folds', async (t) => {
  const { room, surface, mat } = setup(t)
  await room.select(playmats.find((m) => m.id === 'frost'))
  const face = surface.geometry.attributes.position
  for (let i = 0; i < face.count; i++) assert.equal(face.getZ(i), 0)

  const shore = mat.getObjectByName('Frostfall shoreline')
  const p = shore.geometry.attributes.position
  const triangles = shore.geometry.index.array
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i],
      b = triangles[i + 1],
      c = triangles[i + 2]
    const area =
      (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))
    assert.ok(area > 0, 'fold at shoreline triangle ' + i / 3)
  }
  // The shore is in XZ while the rotated lake is modeled in XY.
  const seam = new Set()
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) === 0) seam.add(p.getX(i) + ',' + p.getZ(i))
  }
  const segments = surface.geometry.index.array.filter((i) => i === 0).length
  for (let i = face.count - segments; i < face.count; i++) {
    assert.ok(seam.has(face.getX(i) + ',' + -face.getY(i)))
  }
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0))
  function groundAt(x, z) {
    ray.ray.origin.set(x, 6, z)
    return ray.intersectObject(shore, false)[0]?.point.y
  }
  // Even the shallow snowbank underneath the far hand covers the water.
  for (let x = -9.5; x < -1.5; x += 0.25) assert.ok(groundAt(x, -7.85) > 0)
  // The main peak has substantial slopes on both sides, with a deeper
  // footprint than the low pass behind the far hand.
  for (let z = -8; z >= -10.25; z -= 0.25) assert.ok(groundAt(5.4, z) > 0.65)
  assert.ok(groundAt(5.4, -11.45) > 0)
  assert.equal(groundAt(-5.5, -11.45), undefined)
})

test('Frostfall animates only the lake shading and pauses the current with reduced motion', async (t) => {
  const { room, surface, motion } = setup(t)
  await room.select(playmats.find((m) => m.id === 'frost'))
  const { vertexShader, fragmentShader } = T.ShaderLib.standard
  const shader = { uniforms: {}, vertexShader, fragmentShader }
  surface.material.onBeforeCompile(shader)
  assert.equal(shader.vertexShader, vertexShader)
  assert.match(shader.fragmentShader, /uniform float playmatTime/)
  const clock = shader.uniforms.playmatTime
  const positions = surface.geometry.attributes.position.array.slice()
  room.update(0.5)
  assert.equal(clock.value, 0.5)
  motion.matches = true
  room.update(2)
  assert.equal(clock.value, 0.5)
  motion.matches = false
  room.update(0.25)
  assert.equal(clock.value, 0.75)
  assert.deepEqual(surface.geometry.attributes.position.array, positions)
})

test('Frostfall builds one snowball per tap and clears the snowman for another round', async (t) => {
  const { room, mat, motion } = setup(t)
  await room.select(playmats.find((m) => m.id === 'frost'))
  const patch = mat.getObjectByName('Snow patch')
  const mark = patch.getObjectByName('Snowflake')
  const fragments = patch.getObjectByName('Snowball fragments')
  const balls = ['Base', 'Body', 'Head'].map((name) => patch.getObjectByName('Snowman ' + name))
  const spot = () => pickAt(room, mat, patch.position.x, patch.position.z)
  const count = () => balls.filter((ball) => ball.visible).length
  assert.equal(mark.visible, true)
  assert.equal(count(), 0)
  for (let i = 1; i <= 3; i++) {
    spot()()
    room.update(0.55)
    assert.equal(count(), i)
    assert.equal(mark.visible, false)
  }
  // Click the head from a shallow angle, clear of the patch's own target.
  const head = balls[2].getWorldPosition(new T.Vector3())
  const direction = new T.Vector3(0, -Math.cos(0.83), -Math.sin(0.83))
  const ray = new T.Ray(head.clone().addScaledVector(direction, -20), direction)
  room.pick(ray)()
  room.update(0.16)
  assert.equal(count(), 0)
  assert.equal(fragments.visible, true)
  assert.equal(room.pick(ray), undefined)
  motion.matches = true
  assert.equal(spot(), undefined)
  room.update(3)
  assert.equal(fragments.visible, true)
  motion.matches = false
  room.update(1)
  assert.equal(fragments.visible, false)
  assert.equal(mark.visible, true)
  spot()()
  room.update(0.3)
  assert.equal(count(), 1)
})

test('Frostfall shakes, falls, shatters and regrows at the original anchor after two seconds', async (t) => {
  const { room, mat } = setup(t)
  const frost = playmats.find((m) => m.id === 'frost')
  await room.select(frost)
  const ice = mat.getObjectByName('Hanging icicle')
  const splinters = mat.getObjectByName('Ice splinters')
  const anchor = ice.position.clone()
  const spot = () => pickAt(room, mat, -10.69, 1.54)
  const rest = ice.rotation.z
  const tap = spot()
  for (let i = 0; i < 3; i++) {
    tap()
    room.update(0.05)
    assert.notEqual(ice.rotation.z, rest)
    assert.deepEqual(ice.position, anchor)
    assert.equal(spot(), tap)
  }
  tap()
  room.update(0.26)
  assert.ok(ice.position.y < anchor.y)
  assert.equal(spot(), undefined)
  tap() // a queued fifth click must not restart the fall
  room.update(0.27)
  assert.equal(ice.visible, false)
  assert.equal(splinters.visible, true)
  room.update(0.067, 1.9)
  assert.equal(splinters.visible, false)
  assert.equal(ice.visible, false)
  room.update(0.067, 0.41)
  assert.ok(ice.visible && ice.scale.y > 0 && ice.scale.y < 1)
  assert.deepEqual(ice.position, anchor)
  assert.equal(spot(), undefined)
  room.update(0.6)
  assert.equal(ice.scale.y, 1)
  assert.equal(spot(), tap)
  tap()
  room.update(0.05)
  assert.notEqual(ice.rotation.z, rest)
  let released = 0
  for (const name of ['Snowball fragments', 'Ice splinters']) {
    mat.getObjectByName(name).addEventListener('dispose', () => released++)
  }
  await room.select(playmats.find((m) => m.color))
  assert.equal(released, 2)
  assert.equal(spot(), undefined)
  await room.select(frost)
  assert.equal(mat.getObjectByName('Hanging icicle').rotation.z, rest)
  assert.equal(mat.getObjectByName('Snowflake').visible, true)
})

test('windmill taps accelerate continuously, cap repeated boosts and coast back to idle', async (t) => {
  const { room, mat } = setup(t)
  await room.select(playmats.find((m) => m.id === 'meadow'))
  const sails = mat.getObjectByName('Windmill sails')
  function speed() {
    const before = sails.rotation.z
    room.update(0.05)
    return (before - sails.rotation.z) / 0.05
  }
  const idle = speed()
  const tap = pickAt(room, mat, 11.14, 1.27)
  const before = sails.rotation.z
  tap()
  assert.equal(sails.rotation.z, before)
  const fast = speed()
  assert.ok(fast > 5 * idle)
  for (let i = 0; i < 50; i++) tap()
  const peak = speed()
  assert.ok(peak > fast && peak < 11)
  room.update(10)
  assert.ok(Math.abs(speed() - idle) < 0.001)
})

const ghostNames = ['Veiled Queen', 'Chapel Warden', 'Lost Pilgrim']

test('Ghostlight bell wakes a passing flock and the fountain and spillway share the scene clock', async (t) => {
  const { room, mat, motion } = setup(t)
  await room.select(playmats.find((m) => m.id === 'hollow'))
  const bell = mat.getObjectByName('Vesper bell')
  const flock = mat.getObjectByName('Belfry bats')
  const pool = mat.getObjectByName('Mourner pool')
  const cascade = mat.getObjectByName('Breach cascade')
  const clock = pool.material.uniforms.clock
  assert.equal(clock, cascade.material.uniforms.clock)
  const { x, z } = bell.position
  const tap = pickAt(room, mat, x, z)
  assert.equal(typeof tap, 'function')
  assert.equal(flock.visible, false)
  tap()
  room.update(0.05, 0.14)
  assert.ok(Math.abs(bell.rotation.z) > 0.5)
  assert.ok(flock.visible)
  const wings = flock.geometry.attributes.position.array.slice()
  const flight = flock.instanceMatrix.array.slice()
  const time = clock.value
  motion.matches = true
  assert.equal(pickAt(room, mat, x, z), undefined)
  room.update(0.2, 4)
  assert.equal(clock.value, time)
  assert.deepEqual(flock.instanceMatrix.array, flight)
  motion.matches = false
  room.update(0.05, 0.89)
  assert.ok(clock.value > time)
  assert.notDeepEqual(flock.geometry.attributes.position.array, wings)
  assert.notDeepEqual(flock.instanceMatrix.array, flight)
  pickAt(room, mat, x, z)()
  room.update(0.05, 2.4)
  assert.ok(flock.visible)
  room.update(0.05, 1)
  assert.ok(!flock.visible && Math.abs(bell.rotation.z) < 0.04)
  const disposed = new Set()
  for (const object of [flock, flock.geometry, pool.material, cascade.material]) {
    object.addEventListener('dispose', () => disposed.add(object))
  }
  await room.select(playmats.find((m) => m.color))
  assert.equal(disposed.size, 4)
  assert.equal(pickAt(room, mat, x, z), undefined)
})

test('Ghostlight spirits can be tapped independently in motion and during their return', async (t) => {
  const { room, mat, motion } = setup(t)
  await room.select(playmats.find((m) => m.id === 'hollow'))
  assert.equal(room.courtyard, true)
  const ghosts = ghostNames.map((name) => mat.getObjectByName(name))
  const bodies = ghosts.map((ghost) => ghost.getObjectByName('Apparition'))
  const pick = ({ position: p }) => pickAt(room, mat, p.x, p.z)
  const start = ghosts.map((ghost) => ghost.position.clone())
  const taps = ghosts.map(pick)
  assert.equal(new Set(taps).size, ghosts.length)
  room.update(2)
  ghosts.forEach((ghost, i) => {
    assert.ok(ghost.position.distanceTo(start[i]) > 0.2)
    assert.equal(pick(ghost), taps[i])
  })
  const layers = ['Cloister mist', 'Ghostlight stained glass', 'Eclipse standards'].map(
    (name) => mat.getObjectByName(name).material,
  )
  const clock = layers[0].uniforms.clock
  assert.ok(layers.every((m) => m.uniforms.clock === clock))
  const initialTime = clock.value
  taps[1]()
  room.update(0.05, 0.8)
  assert.ok(clock.value > initialTime)
  assert.deepEqual(
    bodies.map((body) => body.visible),
    [true, false, true],
  )
  motion.matches = true
  const paused = clock.value
  room.update(0.1, 3)
  assert.equal(clock.value, paused)
  assert.equal(pick(ghosts[1]), undefined)
  assert.equal(bodies[1].visible, false)
  motion.matches = false
  ghosts.forEach((ghost) => pick(ghost)())
  room.update(0.1)
  assert.ok(bodies.every((body) => body.visible))
  room.update(0.1, 0.8)
  assert.ok(bodies.every((body) => !body.visible))
  room.update(0.1, 2)
  assert.ok(bodies.every((body) => body.visible && body.scale.x > 0.8))
  const released = []
  for (const m of layers) m.addEventListener('dispose', () => released.push(m))
  await room.select(playmats.find((m) => m.color))
  assert.equal(room.courtyard, false)
  assert.equal(released.length, layers.length)
  assert.equal(new Set(released).size, layers.length)
  assert.ok(ghosts.every((ghost) => !mat.getObjectByName(ghost.name) && !pick(ghost)))
})

test('Caldera summits charge separately, erupt on tap three and cool before rearming', async (t) => {
  const { room, mat, motion } = setup(t)
  await room.select(playmats.find((m) => m.id === 'caldera'))
  const west = mat.getObjectByName('West volcano'),
    east = mat.getObjectByName('East volcano')
  const jet = west.getObjectByName('Eruption'),
    lake = west.getObjectByName('Magma lake')
  const a = pickAt(room, mat, -11.84, -5.56),
    b = pickAt(room, mat, 11.84, -5.14)
  room.update(0.1)
  const initial = lake.position.y
  a()
  room.update(0.5)
  const warm = lake.position.y
  assert.ok(warm > initial)
  b()
  a()
  room.update(0.5)
  assert.ok(lake.position.y > warm)
  assert.equal(jet.visible, false)
  a()
  room.update(0.42)
  assert.ok(jet.visible && jet.count > 0)
  assert.equal(east.getObjectByName('Eruption').visible, false)
  a()
  motion.matches = true
  assert.equal(pickAt(room, mat, -11.84, -5.56), undefined)
  const height = lake.position.y
  room.update(3)
  assert.equal(lake.position.y, height)
  motion.matches = false
  room.update(0.03, 3)
  assert.equal(jet.visible, false)
  assert.ok(lake.position.y < warm)
  b()
  b()
  room.update(0.4)
  assert.ok(east.getObjectByName('Eruption').visible)
})

test('Caldera’s western lake has two independent splash points that pause with the scene', async (t) => {
  const { room, mat, motion } = setup(t)
  await room.select(playmats.find((m) => m.id === 'caldera'))
  const lake = mat.getObjectByName('Western lava lake')
  const { clock, vents } = lake.material.uniforms
  assert.equal(clock, mat.getObjectByName('Magma lake').material.uniforms.clock)
  const [north, south] = vents.value
  const splash = pickAt(room, mat, -11.55, 0.58)
  const other = pickAt(room, mat, -11.06, 3.21)
  assert.notEqual(splash, other)
  splash()
  room.update(0.25)
  assert.equal(north.z, 0.25)
  assert.equal(south.z, 2)
  other()
  room.update(0.125)
  assert.equal(south.z, 0.125)
  motion.matches = true
  room.update(1)
  assert.equal(north.z, 0.375)
  assert.equal(south.z, 0.125)
  motion.matches = false
  room.update(2)
  assert.equal(north.z, 2)
  assert.equal(south.z, 2)
})

test('Caldera lava clears all four outlets, pauses with the pits and releases the basalt rim', async (t) => {
  const { room, mat, motion, surface } = setup(t)
  const rim = surface.children[0]
  const binding = rim.material
  await room.select(playmats.find((m) => m.id === 'caldera'))
  const sides = mat.getObjectsByProperty('name', 'Side spill')
  const front = mat.getObjectsByProperty('name', 'Front spill')
  assert.equal(sides.length, 2)
  assert.equal(front.length, 2)
  const { clock } = mat.getObjectByName('Magma lake').material.uniforms
  for (const spill of [...sides, ...front]) {
    assert.equal(spill.material.uniforms.clock, clock)
    const { position: p } = spill.geometry.attributes
    assert.ok(p.getY(0) > 0)
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0) assert.ok(sides.includes(spill) ? Math.abs(p.getX(i)) > 13.6 : p.getZ(i) > 8.7)
    }
    assert.ok(p.getY(p.count - 1) < -1.96)
  }
  room.update(0.33)
  assert.equal(clock.value, 0.33)
  motion.matches = true
  room.update(1)
  assert.equal(clock.value, 0.33)
  let disposed = 0
  for (const material of [rim.material, ...front.map((s) => s.material), ...sides.map((s) => s.material)]) {
    material.addEventListener('dispose', () => disposed++)
  }
  await room.select(playmats.find((m) => m.color))
  assert.equal(disposed, 5)
  assert.equal(rim.material, binding)
})

test('lava sprays from just the tapped vent in a fresh direction and releases its instances', async (t) => {
  const { room, mat } = setup(t)
  await room.select(playmats.find((m) => m.id === 'caldera'))
  const sprays = []
  mat.traverse((obj) => {
    if (obj.isInstancedMesh) sprays.push(obj)
  })
  const tap = pickAt(room, mat, -11.16, -2.46)
  assert.equal(typeof pickAt(room, mat, 11.29, 6.41), 'function')
  const random = t.mock.method(Math, 'random', () => 0.5)
  for (const direction of [1, -1]) {
    random.mock.mockImplementationOnce(() => (direction === 1 ? 0 : 0.5))
    tap()
    room.update(0.38)
    const active = sprays.filter((s) => s.visible)
    assert.equal(active.length, 1)
    const [spray] = active
    assert.ok(spray.count > 0)
    const pose = new T.Matrix4()
    spray.getMatrixAt(0, pose)
    const drop = new T.Vector3().setFromMatrixPosition(pose)
    assert.ok(drop.y > 1 && drop.x * direction > 0)
    room.update(1)
    assert.equal(spray.visible, false)
  }
  random.mock.restore()
  let released = 0
  for (const spray of sprays) spray.addEventListener('dispose', () => released++)
  await room.select(playmats.find((m) => m.color))
  assert.equal(released, sprays.length)
})

test('scenery shares local textures, keeps UVs in range and frees maps on a switch to felt', async (t) => {
  const { room, mat } = setup(t)
  await room.select(playmats.find((m) => m.id === 'tides'))
  const maps = new Map()
  const props = mat.children.find((o) => o.isGroup)
  props.traverse((obj) => {
    if (!obj.isMesh || !obj.material.map) return
    const { map, bumpMap, alphaTest } = obj.material
    const path = map.image.src
    assert.ok(existsSync('assets/' + path))
    if (maps.has(path)) assert.equal(map, maps.get(path))
    maps.set(path, map)
    if (path.endsWith('foliage.webp')) assert.ok(alphaTest > 0)
    else if (path.endsWith('dial.webp')) assert.equal(bumpMap, map)
    else {
      const { normalMap, roughnessMap, aoMap } = obj.material
      assert.equal(bumpMap, null)
      assert.equal(roughnessMap, aoMap)
      for (const [name, atlas] of [
        ['normal', normalMap],
        ['finish', roughnessMap],
      ]) {
        const src = 'playmats/' + name + '.webp'
        assert.ok(existsSync('assets/' + src))
        assert.equal(atlas.image.src, src)
        assert.equal(atlas.colorSpace, T.NoColorSpace)
        if (maps.has(src)) assert.equal(atlas, maps.get(src))
        maps.set(src, atlas)
      }
    }
    const { uv, normal, position } = obj.geometry.attributes
    assert.equal(uv.count, position.count)
    assert.equal(normal.count, position.count)
    assert.ok(normal.array.every(Number.isFinite))
    assert.ok(uv.array.every((value) => value >= 0 && value <= 1))
  })
  assert.deepEqual([...maps.keys()].sort(), [
    'playmats/dial.webp',
    'playmats/finish.webp',
    'playmats/foliage.webp',
    'playmats/normal.webp',
    'playmats/surfaces.webp',
  ])
  const released = []
  for (const map of maps.values()) map.addEventListener('dispose', () => released.push(map))
  await room.select(playmats.find((m) => m.color))
  assert.equal(released.length, maps.size)
  assert.equal(new Set(released).size, maps.size)
})

test('stale or failed image decodes cannot replace the current playmat', async (t) => {
  const { scene, room, surface } = setup(t)
  const pending = Promise.withResolvers()
  globalThis.Image.prototype.decode = function () {
    if (this.src.endsWith('-sky.webp')) return pending.promise
  }
  const slow = room.select(playmats[1])
  await room.select(playmats.find((mat) => mat.color))
  const felt = surface.material.map
  pending.resolve()
  assert.equal(await slow, false)
  assert.equal(scene.getObjectByName('Playmat sky'), undefined)
  globalThis.Image.prototype.decode = () => Promise.reject(new Error('missing asset'))
  await assert.rejects(room.select(playmats[1]), /missing asset/)
  assert.equal(surface.material.map, felt)
})

test('playmat shoulders stay outside the playing plane and meet the side wall without folds', () => {
  for (const theme of playmats) {
    const { face, wall, depth } = playmatGeometry(theme)
    const p = face.attributes.position
    const triangles = face.index.array
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) <= 9.65 && Math.abs(p.getY(i)) <= 6.5) assert.equal(p.getZ(i), 0)
    }
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i],
        b = triangles[i + 1],
        c = triangles[i + 2]
      const cross =
        (p.getX(b) - p.getX(a)) * (p.getY(c) - p.getY(a)) - (p.getY(b) - p.getY(a)) * (p.getX(c) - p.getX(a))
      assert.ok(cross > 0, theme.name)
    }
    wall.computeBoundingBox()
    assert.ok(Math.abs(wall.boundingBox.min.z + depth) < 1e-5)
    // The center fan has one triangle per perimeter segment.
    const segments = triangles.filter((i) => i === 0).length
    assert.ok(segments > 0)
    assert.deepEqual(p.array.slice(-3 * segments), wall.attributes.position.array.slice(0, 3 * segments))
  }
})

test('3D scenery leaves the battlefield and outer columns clear at each camera angle', async (t) => {
  const { room, mat } = setup(t)
  // Project vertices back onto the card plane from the closest default
  // camera positions. Reserve the lower left corner for custom layouts.
  const cameras = [
    [0.48, 0],
    [0.023, 0],
    [0.83, -0.21],
  ].map(([pitch, yaw]) =>
    new T.Vector3().setFromSphericalCoords(27.6, pitch, yaw).add(new T.Vector3(0, 0, 0.32)),
  )
  const p = new T.Vector3()
  const instance = new T.Matrix4()
  for (const theme of playmats.filter((m) => m.image)) {
    await room.select(theme)
    const props = mat.children.find((obj) => obj.isGroup)
    for (const clear of [false, true]) {
      room.align(-0.55, clear)
      for (let step = 0; step < 4; step++) {
        room.update(1.25)
        if (theme.id === 'hollow') {
          const bell = mat.getObjectByName('Vesper bell')
          pickAt(room, mat, bell.position.x, bell.position.z)()
          for (const name of ghostNames) {
            const { x, z } = mat.getObjectByName(name).position
            pickAt(room, mat, x, z)()
          }
          room.update([0.21, 0.44, 0.79, 1.65][step])
        }
        if (theme.id === 'caldera' && step % 2 === 0) {
          for (const tap of [pickAt(room, mat, -11.84, -5.56), pickAt(room, mat, 11.84, -5.14)]) {
            for (let i = 0; i < 3; i++) tap()
          }
          pickAt(room, mat, -11.55, 0.58)()
          pickAt(room, mat, -11.06, 3.21)()
          room.update(step === 0 ? 0.49 : 0.93)
        }
        if (theme.id === 'tides') {
          pickAt(room, mat, 12.09, -5.68)()
          room.update(0.98)
        }
        if (theme.id === 'frost' && !clear) {
          pickAt(room, mat, 11.06, -1.88)()
          pickAt(room, mat, -10.69, 1.54)()
          // Include the assembly bounce, wind-up, falling ice and debris.
          room.update(step === 3 ? 0.61 : 0.18)
        }
        mat.updateMatrixWorld()
        props.traverse((obj) => {
          if (!obj.isMesh || !obj.visible) return
          const vertices = obj.geometry.attributes.position
          // Check the transformed bounds of every instance, including room
          // for the GPU wind displacement on either side of the stem.
          if (obj.isInstancedMesh) obj.geometry.computeBoundingBox()
          const count = obj.isInstancedMesh ? obj.count * 8 : vertices.count
          for (let i = 0; i < count; i++) {
            if (obj.isInstancedMesh) {
              if (!(i % 8)) obj.getMatrixAt(i / 8, instance)
              const { min, max } = obj.geometry.boundingBox
              p.set(
                i & 1 ? max.x + 0.2 : min.x - 0.2,
                i & 2 ? max.y : min.y,
                i & 4 ? max.z + 0.2 : min.z - 0.2,
              )
              p.applyMatrix4(instance)
            } else p.fromBufferAttribute(vertices, i)
            p.applyMatrix4(obj.matrixWorld)
            for (const camera of cameras) {
              const f = p.y / (camera.y - p.y)
              const z = p.z + (p.z - camera.z) * f
              if (z < -6.15 || z > 5.25) continue
              const x = p.x + (p.x - camera.x) * f
              const left = !clear && z > 2.28 ? -7.4 : -9.65
              if (x > left && x < 9.65) assert.fail(`${theme.name} overlaps a card slot at ${x}, ${z}`)
            }
          }
        })
      }
    }
  }
})
