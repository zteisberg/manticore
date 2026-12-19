import * as T from 'three'
import { chartCliffs } from './chart-cliffs.js'
import { mesh, radiance } from './paint.js'
import { lavaBurst } from './playmat-effects.js'
import { chartWater, coastline } from './chart-water.js'

const { sin, cos, PI } = Math
const tau = 2 * PI
const box = new T.BoxGeometry()
const post = new T.CylinderGeometry(1, 1, 1, 9)
const cone = new T.ConeGeometry(1, 1, 16)
const round = new T.SphereGeometry(1, 8, 5)
const dome = new T.SphereGeometry(1, 18, 10, 0, tau, 0, PI / 2)
const stalk = new T.CylinderGeometry(0.52, 1, 1, 8, 6)
const frond = new T.PlaneGeometry(1, 1, 4, 8)
const roof = new T.CylinderGeometry(0.36, 1, 1, 4).rotateY(PI / 4)
const portal = new T.TorusGeometry(1, 0.18, 6, 18, PI)
const rib = new T.TorusGeometry(1, 0.023, 5, 18, PI)
const hibiscus = new T.SphereGeometry(1, 12, 7)
const blade = new T.SphereGeometry(1, 8, 5)
for (const g of [hibiscus, blade]) {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      t = (p.getZ(i) + 1) / 2
    const fold =
      g === blade
        ? 0.22 * sin(PI * t) - 0.18 * Math.abs(x)
        : 0.38 * t + 0.16 * x * x + 0.059 * sin(9 * x + 2 * t)
    p.setXYZ(i, x * (g === blade ? 0.24 : 0.57 * t ** 0.6), fold + p.getY(i) * 0.044, t)
  }
  g.computeVertexNormals()
}
const lantern = new T.CylinderGeometry(0.65, 1, 1, 20)
const coin = new T.CylinderGeometry(1, 1, 1, 12)
// Cut straight through the quayside arcade. Looking down the street
// reveals the water and the shaded entrances behind the colonnade.
const arcade = new T.Shape()
arcade.moveTo(-0.51, 0)
arcade.lineTo(-0.51, 1)
arcade.lineTo(0.51, 1)
arcade.lineTo(0.51, 0)
arcade.lineTo(0.41, 0)
arcade.absarc(0, 0.44, 0.41, 0, PI, false)
arcade.lineTo(-0.41, 0)
arcade.closePath()
const vault = new T.ExtrudeGeometry(arcade, { depth: 1, bevelEnabled: false, curveSegments: 9 }).translate(
  0,
  0,
  -0.5,
)
const canvasRoof = new T.PlaneGeometry(1, 1, 4, 10)
const cloth = canvasRoof.attributes.position
for (let i = 0; i < cloth.count; i++) {
  const u = cloth.getX(i),
    v = 0.5 - cloth.getY(i)
  cloth.setXYZ(i, u, 0.25 - 0.57 * v - 0.13 * sin(PI * v) - 0.12 * (1 - 4 * u * u) * v ** 12, v - 0.5)
}
canvasRoof.computeVertexNormals()

// Bend trunks and fold the fronds along their midribs. The leaf atlas has
// clear space between pinnae, letting the sun through the crown.
for (const g of [stalk, frond]) {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      t = p.getY(i) + 0.5
    if (g === stalk) p.setX(i, x + 2.6 * t * t)
    else p.setXYZ(i, x, 0.34 * sin(PI * t) - 0.22 * t * t - 0.32 * x * x, t)
  }
  g.computeVertexNormals()
}

function harbor(build, x, z, side) {
  // The harbors face the near player. Stagger their streets on either side
  // of a domed customs house and an arcaded waterfront.
  function house(dx, dz, w, h, d, paint, style = 'shop', yaw = 0) {
    const px = x + side * dx,
      pz = z + dz,
      top = 0.32 + h
    const cupola = style === 'dome'
    // Keep facade details registered as individual houses turn to face the bay.
    function part(g, finish, u, y, v, w, h, d, rx = 0, ry = 0, rz = 0, color) {
      const a = yaw * side
      build(
        g,
        finish,
        px + cos(a) * (u - px) + sin(a) * (v - pz),
        y,
        pz + cos(a) * (v - pz) - sin(a) * (u - px),
        w,
        h,
        d,
        rx,
        ry + a,
        rz,
        color,
      )
    }
    part(box, 'plaster', px, 0.32 + h / 2, pz, w, h, d)
    part(box, 'masonry', px, 0.36, pz, w + 0.055, 0.1, d + 0.05)
    part(box, 'sand', px, top - 0.024, pz, w + 0.063, 0.08, d + 0.067)
    if (cupola) {
      part(dome, 'tile', px, top, pz, w * 0.57, w * 0.49, w * 0.57, 0, 0, 0, paint)
      for (let i = 0; i < 5; i++) {
        part(rib, 'brass', px, top, pz, w * 0.58, w * 0.51, w * 0.58, 0, (PI * i) / 5)
      }
      part(box, 'sand', px, top - 0.36, pz, w + 0.067, 0.047, d + 0.067)
      part(box, 'oak', px, top - 0.39, pz, w + 0.037, 0.032, d + 0.037)
      part(post, 'brass', px, top + w * 0.5, pz, 0.018, 0.22, 0.018)
      part(round, 'brass', px, top + w * 0.61, pz, 0.042, 0.052, 0.042)
    } else {
      part(roof, 'tile', px, top + 0.103, pz, (w + 0.13) * 0.71, 0.24, (d + 0.13) * 0.71, 0, 0, 0, paint)
      part(box, 'tile', px, top + 0.222, pz, w * 0.48, 0.036, 0.065)
      part(box, 'masonry', px + w * 0.29, top + 0.2, pz - 0.08, 0.093, 0.29, 0.1)
      part(box, 'tile', px + w * 0.29, top + 0.351, pz - 0.08, 0.124, 0.031, 0.126)
    }
    const front = pz + d / 2
    for (const s of [-1, 1]) {
      const wx = px + s * w * 0.25
      part(box, 'oak', wx, top - 0.19, front, 0.109, 0.166, 0.026, 0, 0, 0, 0x342023)
      part(round, 'oak', wx, top - 0.116, front, 0.055, 0.064, 0.018, 0, 0, 0, 0x342023)
      part(portal, 'sand', wx, top - 0.119, front + 0.007, 0.062, 0.067, 0.098)
      part(box, 'linen', wx, top - 0.19, front + 0.015, 0.073, 0.13, 0.012, 0, 0, 0, 0xffc465)
      part(box, 'oak', px + (s * w) / 2, top - 0.19, pz, 0.03, 0.16, 0.115, 0, 0, 0, 0x34201b)
      part(box, 'oak', wx, top - 0.285, front + 0.02, 0.143, 0.03, 0.058)
    }
    part(box, 'oak', px, 0.49, front, 0.185, 0.32, 0.044, 0, 0, 0, 0x694832)
    part(portal, 'sand', px, 0.61, front + 0.03, 0.111, 0.128, 0.14)
    if (style === 'shop') {
      for (let j = -3; j <= 3; j++)
        part(
          canvasRoof,
          'linen',
          px + (j * w) / 8,
          0.74,
          front + 0.115,
          w / 8,
          0.15,
          0.28,
          0,
          0,
          0,
          j % 2 ? 0xffefd0 : side < 0 ? 0xd83e22 : 0xf5ba64,
        )
      for (const s of [-1, 1]) part(post, 'oak', px + s * w * 0.414, 0.5, front + 0.23, 0.015, 0.4, 0.015)
    } else if (style === 'balcony') {
      part(box, 'oak', px, top - 0.32, front + 0.064, w + 0.039, 0.035, 0.18)
      part(box, 'oak', px, top - 0.19, front + 0.143, w + 0.039, 0.018, 0.025)
      for (let i = -4; i <= 4; i++)
        part(post, 'brass', px + (i * w) / 8, top - 0.25, front + 0.142, 0.009, 0.13, 0.009)
    }
  }
  if (side < 0) {
    house(0.61, -0.24, 0.425, 1.27, 0.45, 0xffc361, 'dome', -0.12)
    house(0.031, -0.43, 0.636, 1.04, 0.48, 0xffbe75, 'balcony')
    house(-0.59, -0.36, 0.47, 0.727, 0.39, 0xba6454, 'shop', 0.2)
    house(-0.45, 0.238, 0.51, 0.764, 0.402, 0xff976e, 'shop', 0.14)
    house(0.753, 0.32, 0.389, 0.599, 0.34, 0xff925f, 'shop', -0.247)
  } else {
    house(0.29, -0.184, 0.39, 1.205, 0.442, 0xb03735, 'dome')
    house(-0.392, -0.53, 0.49, 0.944, 0.487, 0xea564a, 'balcony', 0.15)
    house(-0.658, 0.105, 0.47, 0.785, 0.437, 0xe06252, 'balcony', 0.24)
    house(0.784, -0.14, 0.38, 0.74, 0.41, 0xffbe6c, 'balcony', -0.16)
    house(0.589, 0.39, 0.58, 0.654, 0.35, 0xf2593e, 'shop', -0.17)
  }
  const part = build
  const plaza = x + (side < 0 ? -0.155 : 0.019)
  for (let i = -1; i <= 1; i++) {
    const u = plaza + i * 0.24
    part(vault, 'plaster', u, 0.31, z + 0.314, 0.24, 0.348, 0.29)
    part(portal, 'sand', u, 0.461, z + 0.464, 0.103, 0.143, 0.071)
  }
  part(box, 'tile', plaza, 0.682, z + 0.314, 0.781, 0.052, 0.369)
  part(box, 'plaster', plaza, 0.74, z + 0.483, 0.78, 0.079, 0.048)
  part(box, 'masonry', x, 0.183, z + 0.818, 1.91, 0.306, 0.374)
  part(box, 'sand', x, 0.334, z + 0.816, 1.968, 0.041, 0.418)
  for (let i = 0; i < 5; i++)
    part(box, 'sand', x - side * 0.155, 0.295 - i * 0.052, z + 1.046 + 0.057 * i, 0.32, 0.087, 0.102)
  for (const [offset, distance] of [
    [-0.82, 0.71],
    [-0.72, 0.81],
    [0.47, 0.832],
    [0.59, 0.75],
  ]) {
    const px = x + offset * side
    part(post, 'oak', px, 0.419, z + distance, 0.052, 0.143, 0.052)
    for (const y of [0.377, 0.46]) part(post, 'brass', px, y, z + distance, 0.057, 0.016, 0.057)
  }
  for (const [offset, length] of [
    [-0.62, 9],
    [0.28, 13],
  ]) {
    for (let j = 0; j < length; j++) {
      const px = x + side * (offset - j * 0.044),
        pz = z + 1 + j * 0.094
      part(
        box,
        'oak',
        px,
        0.309,
        pz,
        0.33 + 0.025 * sin(j * 6),
        0.051,
        0.095,
        0,
        -side * 0.438,
        0,
        j % 3 ? 0xffffff : 0xdca776,
      )
      if (j % 4 === 0 || j === length - 1)
        for (const s of [-1, 1]) {
          const u = px + s * 0.131,
            v = pz + side * s * 0.064
          part(post, 'bark', u, 0.19, v, 0.033, 0.431, 0.033)
          part(post, 'brass', u, 0.361, v, 0.038, 0.048, 0.038)
        }
    }
  }
}

function lighthouse(part, parent, tick) {
  const x = -10.54,
    z = -0.81
  part(lantern, 'plaster', x, 0.88, z, 0.29, 1.29, 0.29)
  for (const [h, r, mat] of [
    [0.39, 0.33, 'masonry'],
    [0.96, 0.245, 'tile'],
    [1.48, 0.31, 'sand'],
    [1.56, 0.3, 'brass'],
    [1.94, 0.29, 'brass'],
  ])
    part(post, mat, x, h, z, r, 0.083, r)
  for (let j = 0; j < 10; j++) {
    const a = (j * tau) / 10
    part(post, 'oak', x + 0.218 * cos(a), 1.75, z + 0.218 * sin(a), 0.014, 0.36, 0.014)
  }
  part(post, 'lava', x, 1.75, z, 0.148, 0.3, 0.148)
  part(cone, 'tile', x, 2.1, z, 0.343, 0.29, 0.343)
  part(round, 'brass', x, 2.27, z, 0.047, 0.062, 0.047)
  const light = new T.PointLight(0xffb543, 2.1, 3.5)
  parent.add(light)
  const glow = radiance(parent, 0xffc560, 1.28)
  tick.push((t) => {
    light.position.set(x + 0.31 * cos(t * 1.85), 1.75, z + 0.31 * sin(t * 1.85))
    glow.position.copy(light.position)
    glow.material.opacity = 0.52 + 0.34 * sin(t * 1.85)
  })
}

function pennant(part, parent, tick) {
  part(post, 'oak', -11.99, 2.02, 3.27, 0.019, 0.84, 0.019)
  part(round, 'brass', -11.99, 2.46, 3.27, 0.038, 0.047, 0.038)
  const cloth = new T.PlaneGeometry(1, 1, 20, 8)
  const { position: p, uv } = cloth.attributes
  const flag = mesh(
    parent,
    cloth,
    new T.MeshStandardMaterial({ color: 0xd22618, emissive: 0x700a02, side: T.DoubleSide }),
    -11.99,
    2.32,
    3.27,
  )
  flag.name = 'Sea arch pennant'
  tick.push((t) => {
    for (let i = 0; i < p.count; i++) {
      const s = uv.getX(i),
        h = uv.getY(i) - 0.5
      const wave = sin(s * 9 - t * 4.2)
      p.setXYZ(
        i,
        0.63 * s,
        0.235 * h * (1 - s ** 1.4) - s * 0.063 + 0.036 * s * wave,
        0.1 * s * wave + 0.048 * h,
      )
    }
    p.needsUpdate = true
    cloth.computeVertexNormals()
  })
}

function grotto(part, parent, random, tick) {
  const x = 12.34,
    z = 0.12
  // A recess behind the stone arch and a mound of doubloons spilling out.
  part(round, 'basalt', x, 0.63, z, 0.93, 0.95, 0.54, 0, 0, 0, 0x3e2720)
  for (let j = 0; j < 165; j++) {
    const a = j * 2.4,
      r = Math.sqrt(random())
    const px = x + 0.65 * cos(a) * r - 0.15,
      pz = z + 0.99 + 0.54 * sin(a) * r
    part(
      coin,
      'brass',
      px,
      0.36 + 0.34 * (1 - r) + 0.043 * random(),
      pz,
      0.069,
      0.032,
      0.069,
      random() * 0.7,
      a,
      0.3,
      0xffcd4f,
    )
  }
  part(box, 'oak', x + 0.18, 0.7, z + 0.86, 0.47, 0.24, 0.29)
  part(box, 'oak', x + 0.18, 0.905, z + 0.72, 0.47, 0.25, 0.079, -0.29)
  for (const sign of [-1, 1]) {
    part(box, 'brass', x + 0.18 + sign * 0.15, 0.71, z + 0.86, 0.048, 0.26, 0.31)
    part(box, 'brass', x + 0.18 + sign * 0.15, 0.909, z + 0.72, 0.048, 0.26, 0.09, -0.29)
  }
  for (let i = 0; i < 14; i++)
    part(
      round,
      'brass',
      x + 0.18 + 0.16 * sin(i * 3),
      0.83 + 0.06 * random(),
      z + 0.87 + 0.09 * cos(i),
      0.057,
      0.046,
      0.056,
    )
  const lamp = new T.PointLight(0xffa222, 1.24, 2.28)
  lamp.position.set(x - 0.1, 1.09, z + 1.07)
  parent.add(lamp)
  const gold = radiance(parent, 0xffb333, 1.54, x - 0.16, 0.83, z + 1.2)
  tick.push((t) => {
    gold.material.opacity = 0.52 + 0.09 * sin(3.8 * t)
    lamp.intensity = 1.31 + 0.25 * cos(4.3 * t) + 0.12 * sin(t * 9)
  })
}

function eruption(part, parent, volcano, effects) {
  const x = -11.72,
    z = -5.68
  part(volcano, 'basalt', x, 0.37, z, 1.45, 1.98, 1.44, 0, 0, 0, 0xffcca1)
  // Trace the actual irregular flutes of the crater from the vent down.
  const p = volcano.attributes.position
  const stride = volcano.parameters.radialSegments + 1
  for (const start of [0, 5, 9, 19, 25, 37, 46, 53]) {
    const path = []
    for (let i = 0; i <= 22; i++) {
      const j = i * stride + start + Math.round(1.1 * sin(i * 0.8))
      path.push(new T.Vector3(p.getX(j) * 1.47, 0.39 + p.getY(j) * 1.98, p.getZ(j) * 1.46))
    }
    part(new T.TubeGeometry(new T.CatmullRomCurve3(path), 36, 0.029, 6), 'lava', x, 0, z, 1, 1, 1)
  }
  const cx = x - 0.19,
    cz = z - 0.27
  part(post, 'lava', cx, 2.21, cz, 0.48, 0.18, 0.48)
  const light = new T.PointLight(0xff640d, 3.2, 3.8)
  light.position.set(cx, 2.6, cz)
  parent.add(light)
  const glow = radiance(parent, 0xff7d13, 2.22, cx, 2.47, cz)
  // A low, windblown steam plume. Each parcel expands and fades before
  // returning to the vent, keeping the lava and its tap target exposed.
  const vapor = new T.MeshStandardMaterial({
    transparent: true,
    depthWrite: false,
    opacity: 0.36,
    roughness: 1,
  })
  vapor.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
     diffuseColor.a *= smoothstep(0.0,0.84,dot(geometryNormal,geometryViewDir));
     #include <opaque_fragment>`,
    )
  }
  const steam = new T.InstancedMesh(new T.IcosahedronGeometry(1, 2), vapor, 22)
  steam.name = 'Volcanic steam'
  steam.frustumCulled = false
  parent.add(steam)
  const puff = new T.Object3D(),
    ember = new T.Color(0xff853c),
    ash = new T.Color(0x887979),
    color = new T.Color()
  const age = lavaBurst(parent, effects, cx, 2.32, cz, 0.77)
  effects.tick.push((t) => {
    const burst = Math.max(0, 1 - age())
    light.intensity = 3.18 + 0.5 * sin(10 * t) + 7 * burst
    glow.material.opacity = 0.7 + 0.13 * sin(t * 5) + 0.25 * burst
    for (let i = 0; i < steam.count; i++) {
      const f = (t * 0.34 + i / steam.count) % 1
      const r = (0.14 + f * 0.47) * sin(PI * f) ** 0.54
      puff.position.set(
        cx - f * f * 1.64 + 0.21 * sin(i * 4 + f * 5),
        2.42 + 1.5 * f + 0.13 * sin(i * 3),
        cz - 0.78 * f + 0.21 * cos(i * 4),
      )
      puff.rotation.set(f, i, f * 4)
      puff.scale.set(r * 1.27, r, r)
      puff.updateMatrix()
      steam.setMatrixAt(i, puff.matrix)
      steam.setColorAt(i, color.lerpColors(ember, ash, Math.min(1, 3 * f)))
    }
    steam.instanceMatrix.needsUpdate = steam.instanceColor.needsUpdate = true
  })
}

export function archipelago(part, parent, random, effects, rocks, volcano, maps) {
  const time = { value: 0 }
  const { tick } = effects
  tick.push((t) => (time.value = t))
  const { foam, waterfall, spray, finish } = chartWater(parent, time)
  const spots = []
  const { cliffs, ground } = chartCliffs(parent, maps)

  for (const yaw of [-0.81, 0.81])
    part(box, 'linen', 10.18, 0.03, 0.65, 0.09, 0.024, 0.56, 0, yaw, 0, 0xff3820)
  function palm(x, y, z, s) {
    if (y > 0.4) y = ground(x, z) - 0.04
    const yaw = random() * tau
    part(stalk, 'bark', x, y + s * 0.45, z, 0.059 * s, s, 0.059 * s, 0, yaw)
    const u = x + 0.154 * s * cos(yaw),
      v = z - 0.154 * s * sin(yaw)
    for (let j = 0; j < 11; j++) {
      const a = j * 2.4 + yaw
      part(
        frond,
        'palm',
        u,
        y + 0.935 * s,
        v,
        0.385 * s,
        0.69 * s,
        (j < 7 ? 0.69 : 0.54) * s,
        j < 7 ? 0.06 : -0.69,
        a,
        0.15 * sin(j),
        j % 2 ? 0xffff8f : 0xbdff98,
      )
    }
    for (let i = 0; i < 3; i++)
      part(
        round,
        'bark',
        u + 0.063 * s * cos(2 * i),
        y + 0.874 * s,
        v + 0.06 * s * sin(2 * i),
        0.061 * s,
        0.084 * s,
        0.061 * s,
      )
  }
  function flowers(x, y, z, s) {
    if (y > 0.4) y = ground(x, z)
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4
      const len = s * (0.31 + 0.26 * random())
      part(
        blade,
        'linen',
        x,
        y - 0.029,
        z,
        len,
        len,
        len,
        -0.08 - 0.47 * random(),
        a,
        0.22 * cos(a),
        [0x508027, 0x95b329, 0x386523, 0x729d2c][i % 4],
      )
    }
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4
      const r = i === 0 ? 0 : s * (0.17 + random() * 0.153)
      const u = x + r * cos(a),
        v = z + r * sin(a)
      const h = s * (i ? 0.19 : 0.28)
      const size = s * (i ? 0.118 + random() * 0.058 : 0.208)
      part(post, 'bark', u, y + h / 2 - 0.066, v, 0.012, h + 0.18, 0.012)
      for (let j = 0; j < 5; j++) {
        const b = a + (j * tau) / 5
        part(
          hibiscus,
          'linen',
          u,
          y + h,
          v,
          size,
          size,
          size,
          0.23 * sin(a + b),
          b,
          0.3,
          i % 3 ? 0xff4828 : 0xff2f57,
        )
      }
      part(
        post,
        'linen',
        u,
        y + h + size * 0.36,
        v,
        size * 0.049,
        size * 0.84,
        size * 0.049,
        0.2,
        a,
        0,
        0xffb224,
      )
      part(
        round,
        'linen',
        u + size * 0.08 * sin(a),
        y + h + size * 0.79,
        v + size * 0.08 * cos(a),
        size * 0.126,
        size * 0.092,
        size * 0.126,
        0,
        0,
        0,
        0xffb313,
      )
    }
  }
  function island(x, z, w, d, h = 0.32, quay = false) {
    const seed = random() * tau
    const g = new T.CylinderGeometry(1, 1, 1, 56, 8)
    const { position: p, uv } = g.attributes
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getZ(i),
        t = p.getY(i) + 0.5
      const a = Math.atan2(v, u)
      const r = coastline(a, seed) * (1.12 - 0.41 * t ** 1.41)
      const shore = quay ? Math.min(v * r, 0.87 / d) : v * r
      p.setXYZ(i, u * r, t + 0.054 * sin(a * 11) * sin(t * PI), shore)
      // Project across the sloping beach to avoid cylindrical texture streaks.
      uv.setXY(i, 0.5 + 0.34 * u * r, 0.5 + 0.34 * v * r)
    }
    g.computeVertexNormals()
    part(g, 'sand', x, -0.072, z, w, h + 0.072, d, 0, 0, 0, 0xffe4aa)
    foam(x, z, w * 1.09, d * 1.09, seed, 0.015, quay)
    spots.push([x, z, w * 1.22, d * 1.22, 0.32])
    for (let j = 0; j < Math.ceil(8 * (w + d)); j++) {
      const a = j * 2.4
      const r = coastline(a, seed)
      const size = (0.037 + 0.147 * random()) * Math.min(1, w + d)
      if ((quay && sin(a) > 0.32) || sin(a * 3 + seed) < 0.12) continue
      part(
        rocks[j % 6],
        j % 5 ? 'granite' : 'moss',
        x + w * r * cos(a),
        0.046,
        z + d * r * sin(a),
        size,
        size * (0.6 + random()),
        size * 0.91,
        0,
        a,
        0,
        0xffdb99,
      )
    }
  }
  // Smoking caldera and its two spillways.
  island(-11.72, -5.38, 1.45, 1.92)
  island(-11.94, -3.24, 1.19, 0.96)
  cliffs(-12.02, -4.29, 1.23, 1.14, 1.31)
  eruption(part, parent, volcano, effects)
  waterfall(-11.92, 1.37, -3.75, 0.64, 0.16, 1.83)
  waterfall(-11.05, 1.16, -4.37, 0.35, 1.22, 0.98)
  palm(-12.76, 0.82, -3.56, 0.91)
  palm(-11.18, 0.77, -3.07, 0.72)
  palm(-12.92, 0.36, -5.64, 1.12)
  flowers(-12.52, 1.23, -3.89, 0.82)
  palm(-12.64, 0.32, -2.91, 0.72)
  palm(-12.83, 0.31, -3.1, 0.43)
  flowers(-11.26, 0.32, -3.42, 0.67)

  island(-11.96, -0.38, 1.39, 1.46, 0.32, true)
  island(-10.58, -0.78, 0.56, 0.65, 0.43)
  harbor(part, -11.99, -0.51, -1)
  lighthouse(part, parent, tick)
  palm(-13.16, 0.24, -0.16, 0.89)
  palm(-12.8, 0.31, -1.42, 0.89)
  flowers(-12.95, 0.34, 0.34, 0.92)
  palm(-11.08, 0.31, -0.94, 0.41)
  flowers(-10.72, 0.36, -0.52, 0.39)

  for (const x of [-13.05, -10.82]) {
    foam(x, 3.34, 0.61, 0.72, x)
    spots.push([x, 3.34, 0.74, 0.89, 0.65])
  }
  pennant(part, parent, tick)
  palm(-12.69, 1.59, 3.17, 0.54)
  island(-12.43, 6.32, 1.01, 1.66)
  cliffs(-12.59, 6.52, 0.65, 0.96, 0.59)
  palm(-12.74, 0.73, 6.45, 1.19)
  palm(-12.06, 0.54, 5.76, 0.91)
  flowers(-12.15, 0.59, 7.13, 1.21)
  flowers(-12.92, 0.42, 5.42, 0.85)
  flowers(-12.84, 0.26, 7.51, 1.51)
  palm(-11.96, 0.29, 6.82, 0.63)

  // Leave a bay for the brass compass between the kraken and the cave.
  island(12.28, 0.41, 1.23, 1.53)
  cliffs(12.42, -0.42, 1.06, 0.89, 1.52)
  grotto(part, parent, random, tick)
  waterfall(11.67, 1.29, -0.21, 0.38, -0.85, 1.6)
  palm(12.08, 1.55, -0.54, 0.8)
  palm(13.11, 0.71, -0.69, 1.04)
  flowers(13.08, 1.32, 0.23, 0.81)
  flowers(11.68, 1.45, 0.24, 0.78)
  island(12.13, 3.98, 1.36, 1.57, 0.32, true)
  cliffs(12.65, 2.93, 0.79, 0.77, 1.18)
  waterfall(12.29, 1.37, 2.9, 0.48, -2.11, 1.36)
  harbor(part, 11.96, 4.04, 1)
  island(10.27, 4.21, 0.285, 0.46, 0.36)
  palm(10.19, 0.33, 4.04, 0.46)
  for (let i = 0; i < 2; i++) {
    const x = 10.35 + i * 0.594
    part(portal, 'masonry', x, 0.03, 4.19, 0.31, 0.42, 0.81)
    part(box, 'sand', x, 0.48, 4.19, 0.608, 0.083, 0.32)
    part(box, 'masonry', x, 0.545, 4.35, 0.608, 0.09, 0.06)
  }
  palm(13.14, 0.35, 4.47, 1.14)
  palm(12.98, 1.18, 2.82, 0.79)
  flowers(13.02, 0.48, 4.95, 0.93)
  palm(11.22, 0.31, 3.51, 0.63)
  palm(11.02, 0.29, 3.82, 0.43)
  flowers(11.18, 0.34, 3.76, 0.48)

  // A tiny stilt landing on the northern route.
  for (const dx of [-0.32, 0.32]) {
    for (const dz of [-0.16, 0.16]) part(post, 'oak', -1.82 + dx, 0.187, -7.69 + dz, 0.037, 0.413, 0.037)
  }
  for (let i = 0; i < 10; i++) part(box, 'oak', -2.27 + i * 0.1, 0.31, -7.69, 0.091, 0.065, 0.382)
  part(post, 'oak', -1.84, 0.53, -7.69, 0.024, 0.45, 0.024)
  part(box, 'linen', -1.69, 0.684, -7.69, 0.29, 0.15, 0.02, 0.38, 0, 0, 0xe4391a)

  // Small cays break up the long edges. Leave shallow water at both hands.
  for (const [x, z, w, d, s] of [
    [-12.38, -7.98, 0.52, 0.39, 0.59],
    [-9.82, -7.79, 0.87, 0.46, 0.72],
    [-8.49, -8.12, 0.32, 0.25, 0.32],
    [-5.54, -7.87, 0.81, 0.32, 0.63],
    [-9.31, -6.94, 0.51, 0.29, 0.51],
    [-2.47, -8.34, 0.46, 0.31, 0.42],
    [-0.61, -7.86, 1.12, 0.55, 0.91],
    [1.06, -8.24, 0.39, 0.26, 0.53],
    [3.26, -7.37, 0.5, 0.33, 0.46],
    [5.83, -8.04, 0.91, 0.54, 0.76],
    [7.2, -7.79, 0.38, 0.28, 0.46],
    [8.65, -7.76, 0.62, 0.39, 0.71],
    [12.91, -2.51, 0.47, 0.51, 0.65],
    [12.62, 6.9, 0.79, 0.96, 0.85],
    [10.51, 7.76, 0.57, 0.41, 0.61],
    [8.49, 7.09, 0.84, 0.41, 0.54],
    [6.3, 7.41, 0.37, 0.26, 0.46],
    [4.41, 8.16, 0.94, 0.44, 0.65],
    [2.41, 7.94, 0.45, 0.33, 0.49],
    [-3.15, 8.12, 0.46, 0.31, 0.41],
    [-5.04, 7.49, 0.61, 0.32, 0.58],
    [-7.12, 8.12, 1.04, 0.46, 0.75],
    [-9.07, 7.85, 0.43, 0.28, 0.46],
    [-11.18, 8.11, 0.44, 0.27, 0.45],
  ]) {
    island(x, z, w * 0.83, d * 0.86, 0.113)
    part(rocks[2], 'moss', x - w * 0.15, 0.106, z, 0.47 * w, 0.108, 0.53 * d)
    palm(x - 0.17 * w, 0.14, z, s)
    if (w > 0.59) palm(x + 0.38 * w, 0.106, z + 0.04, s * 0.7)
  }
  for (const [x, z, s] of [
    [9.53, 7.62, 1.12],
    [8.97, 7.21, 0.73],
    [4.12, -8.08, 0.69],
    [13.06, -1.78, 0.91],
    [-12.61, 2.48, 0.65],
  ]) {
    cliffs(x, z, 0.48, 0.51, s, true)
    foam(x, z, 0.69, 0.59, s)
  }
  foam(12.09, -5.68, 1.09, 0.97, 2)
  foam(11.31, -5.26, 0.45, 0.42, 3)
  foam(11.98, -3.88, 0.43, 0.33, 0.73)
  spray(11.98, -3.88, 0.42)
  spray(11.33, -5.43, 0.47)
  spray(12.98, -6.41, 0.47)
  finish()
  return { spots, time }
}
