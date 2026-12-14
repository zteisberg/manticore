import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { radiance } from './paint.js'
import { landscape } from './model-materials.js'
import { lavaBurst } from './playmat-effects.js'

const tau = Math.PI * 2
const { sin, cos } = Math
const block = new T.BoxGeometry()
const stonework = new RoundedBoxGeometry(1, 1, 1, 1, 0.065)
const pillar = new T.CylinderGeometry(1, 1, 1, 16)
const tower = new T.CylinderGeometry(0.64, 1, 1, 20)
const spire = new T.ConeGeometry(1, 1, 16)
const branch = new T.CylinderGeometry(0.36, 1, 1, 7)
const petal = new T.SphereGeometry(1, 6, 4)
const berry = new T.SphereGeometry(1, 9, 7)
const arch = new T.TorusGeometry(1, 0.14, 10, 32, Math.PI)
const ring = new T.TorusGeometry(1, 0.09, 8, 24)

// The same displacement at both sides of each UV seam keeps the mesh closed.
function sculpt(geo, fn) {
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(p.getX(i), p.getY(i), p.getZ(i)))
  geo.computeVertexNormals()
  return geo
}

const rocks = Array.from({ length: 6 }, (_, i) =>
  sculpt(new T.SphereGeometry(1, 12, 8), (x, y, z) => {
    const f =
      0.87 + 0.075 * sin(x * 5 + y * 4 + i) + 0.07 * cos(z * 8 - x * 6 + i) + 0.055 * sin(y * 17 + z * 4 + i)
    return [x * f, y * f + 0.09 * sin(x * 4 + i), z * f]
  }),
)

// A folded, drooping spray of leaves. Overlap several around a branch
// at different inclinations to keep the canopy full in overhead views.
const spray = sculpt(new T.PlaneGeometry(1, 1, 4, 5), (x, y) => {
  const t = y + 0.5
  return [x, t, 0.56 * t * t + 0.32 * x * x]
})

function ruins(part, parent) {
  for (const side of [-1, 1]) {
    const x = side * 11.35,
      z = side === 1 ? -5.76 : -1.75
    for (const sign of [-1, 1]) {
      const px = x + sign * 0.84
      part(stonework, 'masonry', px, 0.24, z, 0.68, 0.48, 0.78)
      part(tower, 'tracery', px, 1.05, z, 0.29, 1.68, 0.29)
      for (let j = 0; j < 8; j++) {
        const a = (j * tau) / 8
        part(pillar, 'granite', px + 0.21 * cos(a), 1.05, z + 0.21 * sin(a), 0.057, 1.27, 0.057)
      }
      part(stonework, 'tracery', px, 1.8, z, 0.68, 0.32, 0.68)
      part(spire, 'jade', px, 2.34, z, 0.27, 0.86, 0.27)
      for (const y of [0.48, 1.64, 1.93]) part(pillar, 'brass', px, y, z, 0.34, 0.066, 0.34)
      for (let j = 0; j < 5; j++)
        part(spray, 'ivy', px, 1.97, z + 0.24, 0.5, 0.7 + j * 0.085, 0.56, 2.45, sign * (j - 2) * 0.64)
    }
    part(arch, 'masonry', x, 1.87, z, 0.86, 1.19, 1.64)
    part(arch, 'granite', x, 1.87, z + 0.18, 0.82, 1.12, 0.66)
    part(arch, 'brass', x, 1.87, z + 0.24, 0.75, 1.06, 0.16)
    part(ring, 'brass', x, 2.45, z + 0.19, 0.36, 0.36, 0.45)
    for (let i = 0; i < 6; i++) {
      const a = (tau * i) / 6
      part(ring, 'granite', x + 0.2 * sin(a), 2.45 + 0.2 * cos(a), z + 0.2, 0.13, 0.13, 0.28)
    }
    part(stonework, 'tracery', x, 2.97, z + 0.18, 0.32, 0.55, 0.26)
    radiance(parent, 0x14ffbc, 1.64, x, 2.47, z + 0.29, 0.94)
    for (let i = 0; i < 7; i++)
      part(
        stonework,
        'granite',
        x - 0.06 * side * i,
        0.31 - 0.05 * i,
        z + i * 0.26,
        1.58,
        0.16,
        0.29,
        0,
        side * i * 0.045,
      )
    for (let i = 0; i < 7; i++) {
      const px = side * (11.32 + 0.51 * sin(i * 8)),
        pz = side * 4.93 + i * 0.37
      const h = 0.56 + 0.24 * cos(i * 7)
      part(stonework, 'tracery', px, h / 2, pz, 0.48, h, 0.22, 0, i, 0.17 * sin(i))
      part(rocks[i % 6], 'granite', px, h, pz, 0.25, 0.15, 0.14, 0, i)
    }
  }
}

function palm(part, x, y, z, s) {
  part(tower, 'bark', x, y + s * 0.45, z, 0.066 * s, s, 0.066 * s, 0, 0, 0.14)
  for (let j = 0; j < 10; j++) {
    const a = (tau * j) / 10
    part(
      spray,
      'palm',
      x - 0.07 * s,
      y + s * 0.93,
      z,
      s * 0.38,
      s * 0.55,
      s * 0.55,
      j % 2 ? 1.47 : 0.89,
      a,
      0.12 * sin(j),
    )
  }
}

function islands(part, parent, random, effects) {
  for (const [x, z, s] of [
    [-11.46, -5.7, 1.14],
    [-11.5, 0, 0.88],
    [11.32, 3.37, 1.02],
    [8.4, 7.16, 0.72],
    [-11.91, 6.07, 0.57],
    [5.4, -7.62, 0.63],
  ]) {
    part(rocks[1], 'sand', x, 0.06, z, 1.43 * s, 0.22 * s, s)
    part(rocks[3], 'moss', x, 0.18, z, 1.18 * s, 0.33 * s, s * 0.86)
    for (let j = 0; j < 24; j++) {
      const a = (j * tau) / 24,
        r = 0.17 + 0.15 * random()
      part(
        rocks[j % 6],
        j % 4 ? 'granite' : 'moss',
        x + 1.07 * s * sin(a),
        0.1,
        z + 0.66 * s * cos(a),
        r * s,
        r * s * (0.4 + random()),
        r * s,
        0,
        a,
      )
    }
    palm(part, x + 0.71 * s, 0.32 * s, z + 0.28 * s, 0.78 * s)
    palm(part, x - 0.68 * s, 0.32 * s, z - 0.12 * s, 1.06 * s)
    if (z < -5 && x < 0) {
      part(volcano, 'basalt', x, 0.18, z, 0.95, 1.42, 0.93)
      part(pillar, 'lava', x, 1.46, z, 0.26, 0.04, 0.26)
      radiance(parent, 0xff6a21, 2.4, x, 1.66, z)
      lavaBurst(parent, effects, x, 1.46, z, 0.69)
    } else if (s > 0.8) {
      part(tower, 'plaster', x, 0.87, z, 0.28, 1.18, 0.28)
      part(pillar, 'masonry', x, 0.44, z, 0.32, 0.36, 0.32)
      part(pillar, 'brass', x, 1.44, z, 0.28, 0.11, 0.28)
      part(pillar, 'linen', x, 1.62, z, 0.17, 0.29, 0.17)
      for (let i = 0; i < 8; i++)
        part(
          pillar,
          'brass',
          x + 0.18 * cos((i * tau) / 8),
          1.61,
          z + 0.18 * sin((i * tau) / 8),
          0.018,
          0.3,
          0.018,
        )
      part(spire, 'tile', x, 1.9, z, 0.33, 0.36, 0.33)
      radiance(parent, 0xffbf42, 1.2, x, 1.62, z + 0.18)
      for (const sign of [-1, 1]) {
        part(block, 'plaster', x + sign * 0.42, 0.57, z + 0.34, 0.31, 0.36, 0.31)
        part(spire, 'tile', x + sign * 0.42, 0.87, z + 0.34, 0.3, 0.28, 0.3)
      }
    }
  }
}

function orchard(part, parent, random) {
  const x = 10.99,
    z = -6.51
  part(block, 'plaster', x, 0.62, z, 2.14, 1.23, 1.55)
  part(stonework, 'masonry', x, 0.17, z, 2.25, 0.39, 1.68)
  for (const side of [-1, 1]) {
    part(block, 'tile', x, 1.44, z + side * 0.48, 2.56, 0.15, 1.25, side * 0.62)
    part(block, 'oak', x, 1.09, z + side * 0.92, 2.57, 0.12, 0.1)
    part(block, 'oak', x + side * 1.04, 0.6, z, 0.105, 1.19, 1.68)
    part(block, 'oak', x + 0.67 * side, 0.71, z + 0.78, 0.46, 0.53, 0.06)
    part(block, 'linen', x + 0.67 * side, 0.71, z + 0.82, 0.34, 0.42, 0.06, 0, 0, 0, 0xffb337)
    part(block, 'oak', x + 0.67 * side, 0.71, z + 0.86, 0.045, 0.46, 0.06)
    part(block, 'oak', x + 0.67 * side, 0.71, z + 0.86, 0.36, 0.036, 0.06)
    radiance(parent, 0xffb536, 0.89, x + 0.67 * side, 0.72, z + 0.92, 0.89)
    for (let i = 0; i < 5; i++)
      part(block, 'oak', x + side * 1.074, 1.24 + 0.1 * i, z, 0.08, 0.11, 1.52 - i * 0.28)
  }
  part(block, 'oak', x, 0.47, z + 0.78, 0.43, 0.94, 0.11)
  part(berry, 'brass', x + 0.14, 0.46, z + 0.86, 0.042, 0.042, 0.042)
  part(block, 'masonry', x + 0.68, 1.98, z, 0.28, 0.92, 0.32)
  part(stonework, 'granite', x + 0.68, 2.44, z, 0.37, 0.13, 0.41)
  for (const [px, pz, s] of [
    [-11.46, -5.95, 1.16],
    [-12.05, -3.4, 0.81],
    [-11.84, 4.56, 0.78],
    [12.12, -3.81, 0.93],
    [11.62, 6.43, 0.75],
  ]) {
    part(tower, 'bark', px, 0.74 * s, pz, 0.19 * s, 1.52 * s, 0.19 * s)
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4
      part(
        branch,
        'bark',
        px + 0.27 * s * sin(a),
        1.14 * s,
        pz + 0.27 * s * cos(a),
        0.09 * s,
        0.94 * s,
        0.09 * s,
        0.71,
        a,
      )
      for (let j = 0; j < 6; j++) {
        const b = a + 0.48 * (j - 2.5)
        part(
          spray,
          'apple',
          px + 0.43 * s * sin(a),
          s * (1.27 + random() * 0.38),
          pz + 0.43 * s * cos(a),
          s * 0.83,
          s * (0.74 + 0.22 * random()),
          s * 0.62,
          random() * 1.42,
          b,
          random() * 0.38,
        )
      }
    }
    for (let j = 0; j < 9; j++) part(spray, 'apple', px, 1.68 * s, pz, 0.93 * s, s, 0.88 * s, 0.58, j * 2.4)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const px = side * (10.2 + i * 0.43)
      part(block, 'oak', px, 0.32, 5.72, 0.12, 0.74, 0.12, 0, 0, 0.08 * sin(i * 9))
      for (const y of [0.24, 0.52]) part(block, 'oak', px - side * 0.21, y, 5.69, 0.46, 0.11, 0.08)
    }
  }
}

// Wind-scoured ridges and strata. Build snow from the very same vertices
// as the crags, letting exposed rock break through the steeper slopes.
const noise = new ImprovedNoise()
function peak(seed, crater = false) {
  const rock = sculpt(new T.CylinderGeometry(1, 1, 1, 60, 28, true), (x, y, z) => {
    const t = y + 0.5,
      a = Math.atan2(x, z)
    const ridge =
      0.12 * sin(a * 7 + seed + t) + 0.08 * sin(a * 17 - t * 3) + 0.06 * sin(29 * a + t * 9 + seed)
    const r = (crater ? 0.32 + 0.68 * (1 - t) ** 1.52 : (1 - t) ** 0.91) * (1 + ridge)
    const px = r * x + 0.25 * t * sin(seed * 4),
      pz = r * z + 0.19 * t * cos(seed)
    const fractures =
      0.24 * noise.noise(px * 4, pz * 4, t * 3 + seed) + 0.08 * noise.noise(px * 13, t * 14, pz * 13 + seed)
    const elevation = t + fractures * Math.min(1, 5 * t) * (crater ? 0.43 : 1)
    return [px, elevation, pz]
  })
  if (crater) return rock
  const snow = rock.clone()
  const { position, normal } = snow.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const frost = 0.29 * (y - 0.66) + 0.19 * (normal.getY(i) - 0.53) + 0.07 * noise.noise(x * 9, z * 9, y * 6)
    position.setY(i, y + T.MathUtils.clamp(frost, -0.08, 0.027))
  }
  snow.computeVertexNormals()
  return [rock, snow]
}
const volcano = peak(3, true)
const mountains = []

function caldera(part, parent, random, effects) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const x = side * (10.48 + 0.61 * (i % 4) + 0.11 * sin(i))
      const z = side * (-4.82 + 0.55 * Math.floor(i / 4))
      const h = 0.37 + 1.78 * random()
      part(column, 'basalt', x, h / 2, z, 0.38, h, 0.38, 0, i, 0.08 * sin(i))
      part(rocks[i % 6], 'lava', x, 0.17, z, 0.49, 0.31, 0.52)
    }
    const x = side * 11.29,
      z = side * 6.57
    part(volcano, 'basalt', x, 0, z, 1.36, 1.62, 1.36)
    part(pillar, 'lava', x, 1.49, z - 0.16, 0.46, 0.12, 0.46)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4
      part(
        rocks[i % 6],
        'basalt',
        x + 1.06 * cos(a),
        0.16,
        z + 1.06 * sin(a),
        0.37,
        random() * 0.5 + 0.1,
        0.37,
      )
    }
    radiance(parent, 0xff530a, 3.2, x, 1.78, z, 1)
    radiance(parent, 0xffdf44, 1.4, x, 1.65, z, 1)
    lavaBurst(parent, effects, x, 1.49, z - 0.16, 0.89)
  }
}
const column = sculpt(new T.CylinderGeometry(0.86, 1, 1, 7, 4), (x, y, z) => [
  x,
  y + 0.048 * sin(5 * x + z) + 0.09 * z,
  z,
])

function glacier(part, parent, random) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const x = side * (10.58 + random() * 1.85),
        z = side * (3.19 + 3.38 * random())
      const h = 0.83 + random() * 1.03
      part(branch, 'bark', x, 0.49 * h, z, 0.066, h, 0.066)
      for (let k = 0; k < 6; k++) {
        const size = h * (0.32 - 0.033 * k)
        for (let j = 0; j < 5; j++) {
          const a = (j * tau) / 5 + k * 1.63
          part(
            spray,
            'spruce',
            x,
            h * (0.28 + 0.13 * k),
            z,
            size * 1.19,
            size,
            size * 0.72,
            1.14 + random() * 0.49 - k * 0.12,
            a,
          )
        }
      }
    }
    for (let i = 0; i < 5; i++) {
      const x = side * (10.96 + 0.41 * i),
        z = -side * (5.85 + sin(i * 2))
      const h = 1.27 + random() * 1.56
      const [rock, snow] = (mountains[i] ??= peak(i))
      part(rock, 'granite', x, 0, z, 1, h, 0.94, 0, i, 0, 0x91b9ef)
      part(snow, 'snow', x, 0, z, 1, h, 0.94, 0, i)
    }
  }
}

function ivy(part) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      for (let j = 0; j < 13; j++) {
        const x = sx * (12.41 + 0.24 * sin(j * 3)),
          z = sz * (5.1 + j * 0.22)
        part(spray, 'ivy', x, 0.07, z, 0.97, 0.91, 0.58, 1.22, j * 2.2)
        part(berry, 'brass', x + 0.17, 0.11, z, 0.08, 0.08, 0.08)
      }
    }
}

const regions = {
  classic: [ivy],
  hollow: [ruins, 'granite', 'moss'],
  meadow: [orchard, 'moss', 'moss'],
  tides: [islands],
  caldera: [caldera, 'basalt', 'lava'],
  frost: [glacier, 'ice', 'snow'],
}

export function terrain(parent, id, maps, effects) {
  const [build, low, high] = regions[id]
  const { part, finish } = landscape(maps)
  let seed = 911
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  if (low) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 100; i++) {
        const x = side * (11.36 + random() * 1.45),
          z = -7.18 + 14.36 * random()
        const size = 0.11 + 0.52 * random()
        const height = size * (0.37 + random())
        if (id === 'frost')
          part(
            column,
            i % 4 ? low : high,
            x,
            0.06,
            z,
            size,
            height,
            size * 0.73,
            0.4 * sin(i),
            i,
            0.49 * cos(i),
          )
        else part(rocks[i % 6], i % 4 ? low : high, x, 0.045, z, size, height * 0.85, size, 0, i)
        if (id === 'meadow' || id === 'hollow')
          part(spray, 'ivy', x, 0.19, z, size * 1.45, size * 1.2, size, 1.04, i)
        if (id === 'meadow') {
          const y = size + 0.21
          part(branch, 'moss', x, y / 2, z, 0.018, y, 0.018)
          for (let j = 0; j < 7; j++) {
            const a = (tau * j) / 7
            part(
              petal,
              'linen',
              x + sin(a) * 0.075,
              y,
              z + cos(a) * 0.075,
              0.041,
              0.018,
              0.079,
              -0.32,
              a,
              0,
              i % 2 ? 0xffa1bc : 0xfff9d6,
            )
          }
          part(berry, 'brass', x, y + 0.02, z, 0.038, 0.035, 0.038)
        }
      }
    }
  }
  build(part, parent, random, effects)
  finish(parent)
}
