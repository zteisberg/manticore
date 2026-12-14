import * as T from 'three'
import { surface, image, texture, mesh, radiance, sharedGlow } from './paint.js'
import { scenery, surfaceLighting } from './scenery.js'
import { playmatGeometry } from './playmat-geometry.js'
import { playmatEffects, pulse } from './playmat-effects.js'
import { terrain } from './terrain.js'
import { loadDetails, dressProps, finishMaterial } from './model-materials.js'

const tau = 2 * Math.PI
function candle(parent, x, z, h, r, { gold, wax, dark }, onTap) {
  const group = new T.Group()
  parent.add(group)
  group.position.set(x, 0, z)
  const ring = (rad, y, width) =>
    (mesh(group, new T.TorusGeometry(rad, width, 8, 40), gold, 0, y).rotation.x = Math.PI / 2)
  const cylinder = (top, base, height, y, mat) =>
    mesh(group, new T.CylinderGeometry(top, base, height, 36), mat, 0, y)
  cylinder(r * 1.5, r * 1.72, 0.08, 0.05, dark)
  ring(r * 1.67, 0.09, 0.04)
  cylinder(r * 1.3, r * 1.35, 0.11, 0.14, gold)
  ring(r * 1.25, 0.18, 0.035)
  const profile = [
    [0, 0.15],
    [r, 0.15],
    [r, h - 0.045],
    [r * 0.96, h],
    [r * 0.74, h - 0.055],
    [r * 0.52, h - 0.108],
    [0, h - 0.11],
  ]
  const body = new T.LatheGeometry(
    profile.map(([u, v]) => new T.Vector2(u, v)),
    48,
  )
  const p = body.attributes.position
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i))
    if (p.getY(i) > h - 0.09) p.setY(i, p.getY(i) + 0.024 * Math.sin(5 * a) + 0.018 * Math.cos(9 * a))
  }
  body.computeVertexNormals()
  mesh(group, body, wax).castShadow = true
  ring(r * 1.03, 0.23, 0.035)
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12,
      d = (0.08 + 0.23 * (Math.cos(i * 48.24) * 0.5 + 0.5)) * (h - 0.16)
    const drip = mesh(
      group,
      new T.SphereGeometry(0.047, 8, 10),
      wax,
      Math.cos(a) * r * 0.96,
      h - d * 0.5,
      Math.sin(a) * r * 0.96,
    )
    drip.scale.y = 1 + d * 11
  }
  cylinder(0.018, 0.025, 0.18, h + 0.05, dark)
  const flameProfile = [
    [0, -1],
    [0.63, -0.88],
    [0.91, -0.57],
    [1, -0.2],
    [0.86, 0.09],
    [0.56, 0.43],
    [0.21, 0.83],
    [0, 1.35],
  ]
  const flame = mesh(
    group,
    new T.LatheGeometry(
      flameProfile.map(([u, v]) => new T.Vector2(u, v)),
      20,
    ),
    new T.MeshBasicMaterial({ color: 0xfff8c6 }),
    0,
    h + 0.265,
  )
  const aura = radiance(group, 0xff8d25, 2.6, 0, h + 0.36, 0, 1)
  radiance(group, 0xffce54, 1.1, 0, h + 0.26, 0, 0.93)
  const age = onTap(group, r + 0.27, h)
  return (t) => {
    const f = 0.92 + 0.07 * Math.sin(t * 8 + x) + 0.08 * Math.cos(t * 11 + z)
    const flick = pulse(age(), 0.96)
    flame.scale.set(0.086 + 0.06 * flick, 0.26 * f + 0.38 * flick, 0.086 + 0.06 * flick)
    flame.position.y = h + flame.scale.y
    flame.rotation.z = 0.13 * Math.sin(t * 6 + x) + 0.52 * flick * Math.sin(t * 14)
    aura.scale.setScalar(2.8 * f + 2.2 * flick)
  }
}
function crystals(scene, x, z, tint, maps, { tick, onTap }) {
  const group = new T.Group()
  scene.add(group)
  group.position.set(x, 0, z)
  const mat = finishMaterial(maps, 'ice', {
    color: tint,
    metalness: 0.32,
    roughness: 0.14,
    flatShading: true,
    emissive: tint,
    emissiveIntensity: 0.15,
    envMapIntensity: 0.85,
  })
  const fill = new T.PointLight(tint, 2.3, 3.2, 1.6)
  fill.position.set(0.58, 1.65, 0.45)
  group.add(fill)
  for (let i = 0; i < 7; i++) {
    const a = (tau * i) / 6,
      r = i === 6 ? 0 : 0.34,
      h = i === 6 ? 1.36 : 0.36 + (1 + Math.cos(i * 9)) * 0.23
    const prism = new T.Group()
    group.add(prism)
    prism.position.set(r * Math.cos(a), 0, r * Math.sin(a))
    prism.rotation.z = -r * 1.46 * Math.cos(a)
    prism.rotation.x = 1.46 * r * Math.sin(a)
    mesh(prism, new T.CylinderGeometry(0.16, 0.21, h, 5), mat, 0, h * 0.5).castShadow = true
    mesh(prism, new T.ConeGeometry(0.16, 0.42, 5), mat, 0, h + 0.207)
  }
  const glow = radiance(group, tint, 2.2, 0, 0.9, 0, 0.54)
  const age = onTap(group, 0.97, 0.85)
  tick.push(() => {
    const flash = pulse(age(), 1.15)
    glow.scale.setScalar(2.2 + 2 * flash)
    mat.emissiveIntensity = 0.15 + 2.4 * flash
    fill.intensity = 2.3 + 11 * flash
    group.scale.y = 1 + 0.36 * flash
  })
}
// Horizontal center line of assets/board.webp (y ≈ 448.38 of 941) in local plane Z coordinates.
export const PLAYMAT_LINE_Z = (448.38 / 941 - 0.5) * 17.8
function felt() {
  const ctx = surface(256, 256)
  const pixels = ctx.createImageData(256, 256)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const x = (i / 4) % 256,
      y = Math.floor(i / 1024)
    const thread = (x + y) % 4 < 2 ? 6 : -6
    const shade = 224 + thread + 44 * (Math.random() - 0.5)
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade
    pixels.data[i + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  const map = texture(ctx)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(7, 4.5)
  return map
}

export function sceneSetting(scene, centerZ) {
  const playmat = new T.Group()
  playmat.position.z = centerZ - PLAYMAT_LINE_Z
  scene.add(playmat)
  const mat = new T.MeshStandardMaterial({ roughness: 0.79, metalness: 0.07, vertexColors: true })
  const table = mesh(playmat, new T.BufferGeometry(), mat)
  const rim = mesh(
    table,
    new T.BufferGeometry(),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: T.DoubleSide }),
  )
  rim.castShadow = table.castShadow = true
  mat.shadowSide = T.DoubleSide
  table.rotation.x = -Math.PI / 2
  table.receiveShadow = true
  const under = mesh(
    scene,
    new T.BoxGeometry(80, 0.45, 60),
    new T.MeshStandardMaterial({ color: 0x110f10 }),
    0,
    -1.27,
    0,
  )
  under.receiveShadow = true
  scene.add(new T.HemisphereLight(0xfff9fa, 0x7499bb, 1.54))
  const key = new T.DirectionalLight(0xffebcf, 1.94)
  key.position.set(-6, 12, -5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -15, right: 15, bottom: -12, top: 12, near: 0.1, far: 42 })
  key.shadow.normalBias = 0.015
  key.shadow.bias = -0.00018
  key.shadow.radius = 3
  scene.add(key)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const time = { value: 0 }
  let props,
    maps,
    effects,
    alignProps,
    clearCorner,
    request = 0
  async function select(theme) {
    const version = ++request
    let art, createMaps
    if (theme.image) {
      try {
        ;[art, createMaps] = await Promise.all([image(theme.image), loadDetails(theme.id)])
      } catch (err) {
        if (version !== request) return false
        throw err
      }
    }
    // Keep the old scene until the latest requested image is decoded.
    if (version !== request) return false
    const { face, wall, depth } = playmatGeometry(theme)
    table.geometry.dispose()
    rim.geometry.dispose()
    table.geometry = face
    rim.geometry = wall
    under.position.y = -depth - 0.22
    if (props) discard(props)
    if (maps) for (const map of Object.values(maps)) map.dispose()
    maps = createMaps?.()
    mat.map?.dispose()
    mat.map = art ? texture(art) : felt()
    mat.color.set(theme.color ?? 0xffffff)
    surfaceLighting(mat, theme.id, time)
    props = new T.Group()
    playmat.add(props)
    effects = maps && playmatEffects()
    alignProps = undefined
    if (maps) {
      terrain(props, theme.id, maps, effects)
      alignProps =
        theme.id === 'classic' ? astrolabe(props, maps, effects) : scenery(props, theme.id, maps, effects)
    }
    dressProps(props)
    alignProps?.(clearCorner)
    time.value = 0
    effects?.update(0, 0)
    return true
  }
  return {
    select,
    align(z, clear) {
      playmat.position.z = z - PLAYMAT_LINE_Z
      clearCorner = clear
      alignProps?.(clear)
    },
    pick(ray) {
      if (!reduced.matches) return effects?.pick(ray)
    },
    update(dt) {
      if (!effects || reduced.matches) return
      time.value += dt
      effects.update(time.value, dt)
    },
  }
}

function astrolabe(playmat, maps, effects) {
  const gold = finishMaterial(maps, 'brass')
  const metals = {
    gold,
    wax: finishMaterial(maps, 'plaster', { color: 0xfbd899, bumpScale: 0.18 }),
    dark: finishMaterial(maps, 'brass', { color: 0x623e2c }),
  }
  const { tick, onTap } = effects
  const nearCorner = new T.Group()
  playmat.add(nearCorner)
  for (const side of [-1, 1]) {
    const corner = side === 1 ? playmat : nearCorner
    const x = side === 1 ? 10.84 : -8.83,
      z = side === 1 ? -4.22 : 5.66
    tick.push(
      candle(corner, x, z, 1.75, 0.42, metals, onTap),
      candle(corner, x - 0.56 * side, z + 0.75 * side, 1.12, 0.32, metals, onTap),
      candle(corner, x + 0.24 * side, z + 1.04 * side, 0.8, 0.28, metals, onTap),
    )
    const light = new T.PointLight(0xff892e, 18, 7, 1.65)
    light.position.set(x - 0.5 * side, 2.92, z + 0.38 * side)
    corner.add(light)
    tick.push((t) => (light.intensity = 13 + 1.72 * Math.sin(t * 7 * side) + 1.16 * Math.sin(t * 13)))
    crystals(
      playmat,
      side === 1 ? -10.77 : 10.33,
      side === 1 ? -1.1 : 1.34,
      side === 1 ? 0xb65aff : 0x127694,
      maps,
      effects,
    )
    for (let j = 0; j < 9; j++) {
      const u = x + side * Math.sin(j * 43) * 0.88,
        v = z + side * (1.52 + 0.58 * Math.cos(j * 65))
      const coin = mesh(corner, new T.CylinderGeometry(0.18, 0.19, 0.05, 24), gold, u, 0.04 + j * 0.014, v)
      coin.rotation.z = Math.sin(j * 5) * 0.18
      coin.castShadow = true
      mesh(coin, new T.TorusGeometry(0.126, 0.013, 5, 22), gold, 0, 0.031, 0).rotation.x = Math.PI / 2
      const age = onTap(coin, 0.27)
      tick.push(() => {
        const u = Math.min(1, age() / 0.74)
        coin.position.y = 0.04 + j * 0.014 + 4.8 * u * (1 - u)
        coin.rotation.x = u * tau * 2
      })
    }
  }
  const motes = new Float32Array(175 * 3)
  for (let i = 0; i < motes.length; i += 3) {
    motes[i] = Math.random() * 24 - 12
    motes[i + 1] = Math.random() * 3
    motes[i + 2] = Math.random() * 15 - 7.5
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(motes, 3))
  const dust = new T.Points(
    geo,
    new T.PointsMaterial({
      size: 0.128,
      color: 0xffcd71,
      map: sharedGlow(),
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      opacity: 0.79,
    }),
  )
  playmat.add(dust)
  const heart = radiance(playmat, 0x3aede7, 1.5, 0, 0.23, PLAYMAT_LINE_Z, 0.7)
  tick.push((t, dt) => {
    for (let i = 0; i < motes.length; i += 3) {
      motes[i + 1] = (motes[i + 1] + dt * (0.07 + 0.06 * Math.sin(i))) % 3
      motes[i] += 0.046 * Math.sin(t + i) * dt
    }
    geo.attributes.position.needsUpdate = true
    heart.material.opacity = 0.58 + 0.16 * Math.cos(t * 1.8)
  })
  return (clearCorner) => {
    nearCorner.position.x = clearCorner ? -2.27 : 0
  }
}
export function targeting(scene, from, to, color) {
  const group = new T.Group()
  scene.add(group)
  const a = from.clone(),
    b = to.clone(),
    dir = b.clone().sub(a).normalize()
  a.addScaledVector(dir, 0.46)
  b.addScaledVector(dir, -0.45)
  a.y += 0.22
  b.y += 0.22
  const mid = a.clone().lerp(b, 0.52)
  mid.y += Math.min(3, a.distanceTo(b) * 0.56)
  mid.x += 0.45
  const curve = new T.QuadraticBezierCurve3(a, mid, b)
  const layers = []
  for (const [r, alpha, col] of [
    [0.14, 0.11, color],
    [0.076, 0.46, color],
    [0.031, 1, 0xffefd6],
  ]) {
    const mat = new T.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: alpha,
      blending: T.AdditiveBlending,
      depthWrite: false,
    })
    mesh(group, new T.TubeGeometry(curve, 40, r, 8, false), mat)
    layers.push(mat)
  }
  const tangent = curve.getTangent(1)
  const arrow = mesh(group, new T.ConeGeometry(0.19, 0.53, 10), new T.MeshBasicMaterial({ color }))
  arrow.position.copy(b)
  arrow.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), tangent)
  const startGlow = radiance(group, color, 1.25)
  startGlow.position.copy(a)
  const endGlow = radiance(group, color, 1.5)
  endGlow.position.copy(b)
  const sparks = Array.from({ length: 7 }, () => radiance(group, color, 0.41))
  let highlighted = false
  group.userData.curve = curve
  group.userData.tip = b.clone().addScaledVector(tangent, 0.265)
  group.userData.setHighlight = (active) => {
    const next = Boolean(active)
    if (next === highlighted) return
    highlighted = next
    layers[0].opacity = next ? 0.28 : 0.11
    layers[1].opacity = next ? 0.78 : 0.46
    arrow.scale.setScalar(next ? 1.2 : 1)
    startGlow.scale.setScalar(next ? 1.55 : 1.25)
    endGlow.scale.setScalar(next ? 1.85 : 1.5)
  }
  group.userData.animate = (t) =>
    sparks.forEach((s, i) => s.position.copy(curve.getPointAt((t * 0.74 + i / 7) % 1)))
  return group
}
export function discard(obj) {
  obj.removeFromParent()
  obj.traverse((m) => {
    if (m.isInstancedMesh) m.dispose()
    if (m.isMesh || m.isPoints) m.geometry.dispose()
    if (m.material) m.material.dispose()
  })
}
