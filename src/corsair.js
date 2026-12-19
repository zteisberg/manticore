import * as T from 'three'
import { mesh, radiance } from './paint.js'
import { finishMaterial } from './model-materials.js'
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
const lantern = new T.CylinderGeometry(0.65, 1, 1, 20)
const coin = new T.CylinderGeometry(1, 1, 1, 12)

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

// The rolled ends follow an open spiral, leaving a visible hollow and
// layers of shaded paper at either end. The first tangent lies on the mat.
function scrolls(parent, maps) {
  for (const side of [-1, 1]) {
    const g = new T.PlaneGeometry(1, 1, 84, 104)
    const { position: p, uv } = g.attributes
    const colors = []
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i)
      const a = u * PI * 3.73
      const z = (v - 0.5) * 19.22 + 0.067 * sin(3 * a + side) + 0.057 * sin(7 * a + v)
      const radius = 0.52 - 0.31 * u + 0.032 * sin(z * 1.4 + side) + 0.014 * sin(z * 4.1)
      p.setXYZ(
        i,
        side * (14.18 + radius * sin(a) + 0.081 * sin(z * 0.72)),
        0.5 - radius * cos(a) - 0.016 * cos(z * 1.4),
        z,
      )
      const border = Math.min(v, 1 - v)
      const band = border < 0.01 || Math.abs(border - 0.039) < 0.006 || u > 0.98
      const shade = (1 - 0.59 * u) * (0.94 + 0.06 * sin(z * 6.5 + sin(a)))
      const c = new T.Color(band ? 0x9e4921 : 0xffdc94).multiplyScalar(shade)
      colors.push(c.r, c.g, c.b)
      uv.setXY(i, u, T.MathUtils.pingpong(v * 5))
    }
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.computeVertexNormals()
    const paper = finishMaterial(maps, 'linen', { side: T.DoubleSide, vertexColors: true, bumpScale: 0.19 })
    mesh(parent, g, paper).name = 'Rolled parchment'
  }
}

// The dashed red course is laid on the flat ocean between the islands.
function route(part) {
  const points = [
    [-9.97, -5.5],
    [-9.37, -6.78],
    [-7.82, -7.27],
    [-4.35, -7.7],
    [-1.4, -7.48],
    [1.8, -6.82],
    [4.3, -7.66],
    [6.55, -6.91],
    [8.98, -7.17],
    [10.2, -6.29],
    [9.92, -4.5],
    [9.87, -2.98],
    [10.27, -0.69],
    [10.02, 1.72],
    [10.32, 3.15],
    [9.93, 5.55],
    [9.07, 6.54],
    [8, 7.6],
    [5.47, 7.89],
    [3.23, 7.15],
    [1.04, 7.72],
    [-1.5, 7.45],
    [-4.12, 7.8],
    [-6.17, 7.23],
    [-8.13, 7.53],
    [-10.56, 5.41],
    [-11.8, 3.73],
    [-10.01, 2.18],
    [-9.97, 0.39],
    [-10.1, -1.64],
    [-9.91, -3.8],
  ]
  const path = new T.CatmullRomCurve3(
    points.map(([x, z]) => new T.Vector3(x, 0.013, z)),
    true,
  )
  const n = Math.ceil(path.getLength() / 0.33)
  for (let i = 0; i < n; i++) {
    const p = path.getPointAt(i / n),
      dir = path.getTangentAt(i / n)
    const yaw = Math.atan2(dir.x, dir.z)
    part(box, 'linen', p.x, 0.014, p.z, 0.066, 0.009, 0.216, 0, yaw, 0, 0x6d150f)
    part(box, 'linen', p.x, 0.022, p.z, 0.051, 0.012, 0.203, 0, yaw, 0, 0xff5634)
  }
  for (const yaw of [-0.81, 0.81])
    part(box, 'linen', 10.28, 0.03, 0.65, 0.12, 0.024, 0.74, 0, yaw, 0, 0xff3820)
}

function harbor(part, x, z, side) {
  // The harbors face the near player. Stagger their streets on either side
  // of a domed customs house and an arcaded waterfront.
  function house(dx, dz, w, h, d, paint, cupola = false) {
    const px = x + side * dx,
      pz = z + dz,
      top = 0.32 + h
    part(box, 'plaster', px, 0.32 + h / 2, pz, w, h, d)
    part(box, 'masonry', px, 0.36, pz, w + 0.055, 0.1, d + 0.05)
    part(box, 'sand', px, top - 0.024, pz, w + 0.063, 0.08, d + 0.067)
    if (cupola) {
      part(dome, 'tile', px, top, pz, w * 0.57, w * 0.49, w * 0.57, 0, 0, 0, paint)
      part(post, 'brass', px, top + w * 0.5, pz, 0.018, 0.22, 0.018)
      part(round, 'brass', px, top + w * 0.61, pz, 0.042, 0.052, 0.042)
    } else {
      part(roof, 'tile', px, top + 0.103, pz, (w + 0.13) * 0.71, 0.24, (d + 0.13) * 0.71, 0, 0, 0, paint)
      part(box, 'tile', px, top + 0.222, pz, w * 0.48, 0.036, 0.065)
      part(box, 'masonry', px + w * 0.29, top + 0.2, pz - 0.08, 0.093, 0.29, 0.1)
    }
    const front = pz + d / 2
    for (const s of [-1, 1]) {
      const wx = px + s * w * 0.25
      part(box, 'oak', wx, top - 0.19, front, 0.111, 0.182, 0.026, 0, 0, 0, 0x4e4137)
      part(box, 'linen', wx, top - 0.19, front + 0.015, 0.073, 0.13, 0.012, 0, 0, 0, 0xffc465)
      part(box, 'oak', px + (s * w) / 2, top - 0.19, pz, 0.03, 0.16, 0.115, 0, 0, 0, 0x34201b)
      part(box, 'oak', wx, top - 0.285, front + 0.02, 0.143, 0.03, 0.058)
    }
    part(box, 'oak', px, 0.49, front, 0.185, 0.32, 0.044, 0, 0, 0, 0x694832)
    part(portal, 'sand', px, 0.61, front + 0.03, 0.111, 0.128, 0.14)
    if (!cupola) {
      for (let j = -3; j <= 3; j++)
        part(
          box,
          'linen',
          px + (j * w) / 8,
          0.74,
          front + 0.115,
          w / 8,
          0.025,
          0.28,
          0.34,
          0,
          0,
          j % 2 ? 0xffefd0 : 0xd83e22,
        )
      for (const s of [-1, 1]) part(post, 'oak', px + s * w * 0.414, 0.5, front + 0.23, 0.015, 0.4, 0.015)
    }
  }
  house(0.67, -0.36, 0.61, 0.89, 0.6, 0xffad72)
  house(-0.56, -0.37, 0.58, 0.73, 0.53, 0xf46246)
  house(0, -0.27, 0.54, 1.24, 0.57, side === 1 ? 0xcc493c : 0xffba64, true)
  house(0.48, 0.29, 0.69, 0.67, 0.47, 0xff8062)
  house(-0.32, 0.32, 0.71, 0.69, 0.56, 0xffc57a)
  part(box, 'masonry', x, 0.224, z + 0.8, 1.91, 0.27, 0.36)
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
        0.275,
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

function grotto(part, parent, random, rocks, tick) {
  const x = 12.34,
    z = 0.12
  // A recess behind the stone arch and a mound of doubloons spilling out.
  part(round, 'basalt', x, 0.63, z, 0.93, 0.95, 0.54, 0, 0, 0, 0x3e2720)
  for (let j = 0; j <= 14; j++) {
    const a = (PI * j) / 14
    part(
      rocks[j % 6],
      'granite',
      x + 0.914 * cos(a),
      0.36 + 1.12 * sin(a),
      z + 0.51,
      0.382,
      0.37,
      0.54,
      0,
      0,
      a,
      0xffcf8a,
    )
  }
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

export function archipelago(part, parent, random, effects, maps, rocks, volcano) {
  const time = { value: 0 }
  const { tick } = effects
  tick.push((t) => (time.value = t))
  const { foam, waterfall, spray, finish } = chartWater(parent, time)
  const spots = []
  scrolls(parent, maps)
  route(part)
  function palm(x, y, z, s) {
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
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        r = s * random() * 0.28
      const u = x + r * cos(a),
        v = z + r * sin(a)
      part(round, 'moss', u, y, v, s * 0.16, s * 0.16, s * 0.16)
      const size = s * (0.05 + random() * 0.062)
      for (let j = 0; j < 5; j++) {
        const b = (j * tau) / 5
        part(
          round,
          'linen',
          u + size * cos(b),
          y + 0.17 * s,
          v + size * sin(b),
          size * 0.79,
          size * 0.39,
          size,
          0.41,
          -b + PI / 2,
          0,
          i % 3 ? 0xff492d : 0xff7297,
        )
      }
      part(round, 'linen', u, y + 0.193 * s, v, size * 0.62, size * 0.6, size * 0.62, 0, 0, 0, 0xffc031)
    }
  }
  function island(x, z, w, d, h = 0.32) {
    const seed = random() * tau
    const g = new T.CylinderGeometry(1, 1, 1, 56, 8)
    const { position: p, uv } = g.attributes
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getZ(i),
        t = p.getY(i) + 0.5
      const a = Math.atan2(v, u)
      const r = coastline(a, seed) * (1.12 - 0.41 * t ** 1.41)
      p.setXYZ(i, u * r, t + 0.054 * sin(a * 11) * sin(t * PI), v * r)
      // Project across the sloping beach to avoid cylindrical texture streaks.
      uv.setXY(i, 0.5 + 0.34 * u * r, 0.5 + 0.34 * v * r)
    }
    g.computeVertexNormals()
    part(g, 'sand', x, -0.072, z, w, h + 0.072, d, 0, 0, 0, 0xffe4aa)
    foam(x, z, w * 1.09, d * 1.09, seed)
    spots.push([x, z, w * 1.27, d * 1.27, 0.53])
    for (let j = 0; j < Math.ceil(8 * (w + d)); j++) {
      const a = j * 2.4
      const r = coastline(a, seed)
      const size = (0.056 + 0.194 * random()) * Math.min(1, w + d)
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
  function cliffs(x, z, w, d, h) {
    // Interlocking buttresses with individual crowns, fissures and ledges.
    for (let i = 0; i < 19; i++) {
      const a = i * 2.4,
        r = Math.sqrt(i / 19)
      const u = x + w * 0.75 * r * cos(a),
        v = z + d * 0.74 * r * sin(a)
      const y = h * (1 - 0.43 * r + 0.24 * random())
      part(
        rocks[i % 6],
        'granite',
        u,
        0.15 + y * 0.37,
        v,
        w * 0.41,
        y * 0.74,
        d * 0.45,
        0.13 * sin(i),
        0,
        0.15 * cos(i),
        0xffcd85,
      )
      part(rocks[(i + 1) % 6], 'moss', u, 0.15 + y * 0.93, v, w * 0.36, 0.16, d * 0.41, 0, i * 0.13)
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

  island(-11.96, -0.38, 1.39, 1.46)
  island(-10.58, -0.78, 0.56, 0.65, 0.43)
  harbor(part, -11.99, -0.51, -1)
  lighthouse(part, parent, tick)
  palm(-13, 0.3, -0.16, 1.17)
  palm(-12.8, 0.31, -1.42, 0.89)
  flowers(-12.95, 0.34, 0.34, 0.92)

  // A freestanding weathered arch with a navigable opening and a pennant.
  for (const x of [-12.91, -10.89]) island(x, 3.29, 0.54, 0.63)
  for (let i = 0; i <= 18; i++) {
    const a = (PI * i) / 18
    const x = -11.91 + 1.02 * cos(a),
      y = 0.16 + 1.44 * sin(a)
    part(rocks[i % 6], 'granite', x, y, 3.29, 0.353, 0.357, 0.51, 0.17 * sin(i), 0, a, 0xffda95)
    if (i > 3 && i < 16) part(rocks[i % 6], 'moss', x, y + 0.228, 3.27, 0.25, 0.16, 0.37)
  }
  part(post, 'oak', -11.99, 2.04, 3.27, 0.023, 0.87, 0.023)
  part(box, 'linen', -11.76, 2.34, 3.27, 0.45, 0.21, 0.04, 0, -0.27, -0.09, 0xe62f1a)
  palm(-12.72, 1.24, 3.22, 0.64)
  island(-12.43, 6.32, 1.01, 1.66)
  cliffs(-12.59, 6.52, 0.65, 0.96, 0.59)
  palm(-12.74, 0.73, 6.45, 1.19)
  palm(-12.06, 0.54, 5.76, 0.91)
  flowers(-12.15, 0.59, 7.13, 1.21)
  flowers(-12.92, 0.42, 5.42, 0.85)

  // Leave a bay for the brass compass between the kraken and the cave.
  island(12.28, 0.41, 1.23, 1.53)
  cliffs(12.42, -0.42, 1.06, 0.89, 1.52)
  grotto(part, parent, random, rocks, tick)
  waterfall(11.67, 1.29, -0.21, 0.38, -0.85, 1.6)
  palm(12.08, 1.55, -0.54, 0.8)
  palm(13.11, 0.71, -0.69, 1.04)
  flowers(13.08, 1.32, 0.23, 0.81)
  flowers(11.68, 1.45, 0.24, 0.78)
  island(12.13, 3.98, 1.36, 1.57)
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
    island(x, z, w, d, 0.16)
    part(rocks[2], 'moss', x, 0.17, z, 0.69 * w, 0.15, 0.71 * d)
    palm(x - 0.17 * w, 0.21, z, s)
    if (w > 0.59) palm(x + 0.44 * w, 0.17, z + 0.07, s * 0.7)
  }
  for (const [x, z, s] of [
    [9.53, 7.62, 1.12],
    [8.97, 7.21, 0.73],
    [4.12, -8.08, 0.69],
    [13.06, -1.78, 0.91],
    [-12.61, 2.48, 0.65],
  ]) {
    for (let j = 0; j < 6; j++) {
      const h = s * (1.15 - 0.14 * j)
      part(
        rocks[j],
        'granite',
        x + 0.36 * sin(j * 4),
        h * 0.28,
        z + 0.32 * cos(j * 4),
        0.27,
        h,
        0.29,
        0.08,
        j,
        0.19,
        0xffdc9d,
      )
    }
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
