import * as T from 'three'
import { mesh, radiance } from './paint.js'

const tau = Math.PI * 2
const { sin, cos } = Math
const stone = new T.DodecahedronGeometry(1)
const block = new T.BoxGeometry(1, 1, 1)
const pillar = new T.CylinderGeometry(1, 1, 1, 7)
const tower = new T.CylinderGeometry(0.64, 1, 1, 9)
const spire = new T.ConeGeometry(1, 1, 7)
const leaf = new T.OctahedronGeometry(1)
const arch = new T.TorusGeometry(1, 0.14, 6, 18, Math.PI)

// Bake the fixed miniature landscape into a single indexed, vertex-colored
// mesh. The source shapes never reach the GPU. Local +Y is height.
function landscape() {
  const xyz = [],
    colors = [],
    indices = []
  const rotation = new T.Euler(),
    v = new T.Vector3(),
    tint = new T.Color()
  function part(shape, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const start = xyz.length / 3
    const pos = shape.attributes.position
    rotation.set(rx, ry, rz, 'YXZ')
    tint.set(color)
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      v.set(v.x * w, v.y * h, v.z * d).applyEuler(rotation)
      xyz.push(x + v.x, y + v.y, z + v.z)
      const shade = 0.68 + 0.32 * T.MathUtils.clamp((v.y / h) * 1.75, -1, 1)
      colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
    }
    if (shape.index) for (const i of shape.index.array) indices.push(start + i)
    else for (let i = 0; i < pos.count; i++) indices.push(start + i)
  }
  function finish(parent) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const model = mesh(parent, geo, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }))
    model.castShadow = model.receiveShadow = true
    return model
  }
  return { part, finish }
}

function ruins(part, parent) {
  const shale = 0x30454a,
    patina = 0x627367
  for (const side of [-1, 1]) {
    // Carved ribs, paired columns and a broken stair on opposite banks.
    const x = side * 11.35,
      z = side === 1 ? -5.76 : -1.75
    for (const sign of [-1, 1]) {
      const px = x + sign * 0.84
      part(block, shale, px, 0.24, z, 0.68, 0.48, 0.78)
      part(tower, patina, px, 1.05, z, 0.29, 1.68, 0.29)
      part(pillar, shale, px, 1.8, z, 0.34, 0.2, 0.34)
      part(spire, shale, px, 2.24, z, 0.27, 0.78, 0.27)
      for (const y of [0.48, 1.64, 1.93]) part(pillar, 0x91886a, px, y, z, 0.32, 0.07, 0.32)
    }
    part(arch, shale, x, 1.87, z, 0.86, 1.19, 1.64)
    part(arch, patina, x, 1.87, z + 0.18, 0.82, 1.12, 0.66)
    part(leaf, 0x62ffcc, x, 2.82, z + 0.23, 0.16, 0.4, 0.14)
    radiance(parent, 0x14ffbc, 1.5, x, 2.66, z + 0.37, 0.94)
    for (let i = 0; i < 5; i++)
      part(
        block,
        i % 2 ? shale : patina,
        x - 0.09 * side * i,
        0.21 - 0.046 * i,
        z + i * 0.34,
        1.63,
        0.15,
        0.36,
        0,
        side * i * 0.06,
      )
    for (let i = 0; i < 8; i++) {
      const px = side * (11.68 + 0.51 * sin(i * 8))
      const pz = side * 4 + i * 0.39
      const h = 0.46 + 0.22 * cos(i * 7)
      part(block, shale, px, h / 2, pz, 0.42, h, 0.22, 0, i, 0.17 * sin(i))
      part(stone, patina, px, h, pz, 0.21, 0.14, 0.12, 0, i)
    }
  }
}

function palm(part, x, y, z, s) {
  part(tower, 0x885126, x, y + s * 0.45, z, 0.075 * s, s, 0.075 * s, 0, 0, 0.14)
  for (let j = 0; j < 8; j++) {
    const a = (tau * j) / 8
    part(
      leaf,
      j % 2 ? 0x60932f : 0x9cb938,
      x + s * (0.27 * sin(a) - 0.07),
      y + s * (0.96 + 0.06 * sin(j * 14)),
      z + s * 0.27 * cos(a),
      s * 0.135,
      s * 0.083,
      s * 0.43,
      j % 2 ? 0.46 : 0.12,
      a,
    )
  }
}

function islands(part, parent) {
  for (const [x, z, s] of [
    [-11.46, -5.7, 1.14],
    [-11.5, 0, 0.88],
    [11.49, 3.68, 1.02],
    [8.4, 7.16, 0.72],
    [-11.91, 6.07, 0.57],
    [5.4, -7.62, 0.63],
  ]) {
    part(stone, 0x3aafb1, x, 0.04, z, 1.58 * s, 0.15 * s, s * 1.11)
    part(stone, 0xffce77, x, 0.11, z, 1.42 * s, 0.25 * s, s)
    part(stone, 0x628838, x, 0.28 * s, z, 1.13 * s, 0.25 * s, s * 0.82)
    palm(part, x + 0.71 * s, 0.38 * s, z + 0.28 * s, 0.78 * s)
    palm(part, x - 0.68 * s, 0.38 * s, z - 0.12 * s, 1.06 * s)
    if (z < -5 && x < 0) {
      part(tower, 0x683527, x, 0.93, z, 0.81, 1.44, 0.79)
      part(pillar, 0xff8b21, x, 1.67, z, 0.49, 0.07, 0.49)
      radiance(parent, 0xff6a21, 2.4, x, 1.84, z)
    } else if (s > 0.8) {
      part(tower, 0xffecc1, x, 0.87, z, 0.28, 1.18, 0.28)
      part(pillar, 0xa43d23, x, 1.44, z, 0.28, 0.11, 0.28)
      part(pillar, 0xffcd60, x, 1.62, z, 0.17, 0.29, 0.17)
      part(spire, 0xcc4726, x, 1.9, z, 0.33, 0.36, 0.33)
      radiance(parent, 0xffbf42, 1.2, x, 1.62, z + 0.18)
      for (const sign of [-1, 1]) {
        part(block, 0xffdda1, x + sign * 0.42, 0.57, z + 0.34, 0.31, 0.36, 0.31)
        part(spire, 0xd55921, x + sign * 0.42, 0.87, z + 0.34, 0.3, 0.28, 0.3)
      }
    }
  }
}

function orchard(part, parent, random) {
  const x = 10.77,
    z = -6.51
  // Plaster cottage with a pitched roof, half-timbering and warm windows.
  part(block, 0xffdfaa, x, 0.62, z, 2.14, 1.23, 1.55)
  for (const side of [-1, 1]) {
    part(block, 0x984026, x, 1.44, z + side * 0.48, 2.56, 0.15, 1.25, side * 0.62)
    for (let i = 0; i < 12; i++)
      part(block, 0xd46335, x - 1.17 + i * 0.21, 1.5, z + side * 0.48, 0.1, 0.1, 1.24, side * 0.62)
    part(block, 0x754121, x + 0.67 * side, 0.71, z + 0.78, 0.46, 0.53, 0.06)
    part(block, 0xffba46, x + 0.67 * side, 0.71, z + 0.82, 0.34, 0.42, 0.06)
    part(block, 0x754121, x + 0.67 * side, 0.71, z + 0.86, 0.05, 0.46, 0.06)
    radiance(parent, 0xffc452, 0.9, x + 0.67 * side, 0.72, z + 0.9, 0.62)
  }
  part(block, 0x783818, x, 0.47, z + 0.78, 0.43, 0.94, 0.11)
  part(block, 0x97664d, x + 0.68, 1.98, z, 0.28, 0.92, 0.32)
  part(block, 0xd58655, x + 0.68, 2.44, z, 0.37, 0.13, 0.41)
  for (const [px, pz, s] of [
    [-11, -5.95, 1.24],
    [-12.05, -3.4, 0.81],
    [-11.84, 4.56, 0.78],
    [12.12, -3.81, 0.93],
    [11.62, 6.43, 0.75],
  ]) {
    part(tower, 0x775033, px, 0.76 * s, pz, 0.23 * s, 1.52 * s, 0.24 * s)
    for (let j = 0; j < 12; j++) {
      const a = (tau * j) / 12
      const y = s * (1.38 + random() * 0.68)
      const cx = px + 0.64 * s * sin(a),
        cz = pz + 0.64 * s * cos(a)
      part(stone, [0x739a29, 0xa6bc32, 0x4e8028][j % 3], cx, y, cz, 0.61 * s, 0.5 * s, 0.53 * s, 0, a)
      part(
        stone,
        0xf56329,
        cx + 0.45 * s * sin(a),
        y + 0.19 * s,
        cz + 0.42 * s * cos(a),
        0.12 * s,
        0.15 * s,
        0.12 * s,
      )
    }
    part(stone, 0xa8b83c, px, 2.09 * s, pz, 0.77 * s, 0.58 * s, 0.77 * s)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const px = side * (10.2 + i * 0.43)
      part(block, 0xe4ad65, px, 0.32, 5.72, 0.12, 0.74, 0.12, 0, 0, 0.08 * sin(i * 9))
      for (const y of [0.24, 0.52]) part(block, 0xdba466, px - side * 0.21, y, 5.69, 0.46, 0.11, 0.08)
    }
  }
}

function caldera(part, parent, random) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const x = side * (10.51 + 0.63 * (i % 3) + 0.11 * sin(i))
      const z = side * (-4.7 + 0.55 * Math.floor(i / 3))
      const h = 0.37 + 1.78 * random()
      part(pillar, 0x482936, x, h / 2, z, 0.38, h, 0.38)
      part(pillar, 0xff621b, x, h * 0.76, z, 0.385, 0.06, 0.385)
    }
    const x = side * 11.16,
      z = side * 6.62
    for (let i = 0; i < 14; i++) {
      const a = (tau * i) / 14,
        height = 1.36 + 0.35 * random()
      part(
        tower,
        i % 3 ? 0x56353a : 0x422838,
        x + 0.86 * sin(a),
        height / 2 - 0.07,
        z + 0.86 * cos(a),
        0.36,
        height,
        0.52,
        -0.55,
        a,
      )
      if (i % 2 === 0)
        part(leaf, 0xff7822, x + 1.12 * sin(a), 0.67, z + 1.12 * cos(a), 0.085, 0.94, 0.17, -0.56, a)
    }
    part(tower, 0x562931, x, 0.57, z, 1.22, 1.14, 1.22)
    part(pillar, 0xff9225, x, 1.16, z, 0.68, 0.12, 0.68)
    radiance(parent, 0xff530a, 3.2, x, 1.44, z, 1)
    radiance(parent, 0xffdf44, 1.4, x, 1.3, z, 1)
  }
}

function glacier(part, parent, random) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4,
        x = side * (11.18 + 1.02 * sin(a)),
        z = side * (4.83 + 1.9 * cos(a))
      const h = 0.75 + random() * 1.06
      part(pillar, 0x416379, x, 0.29, z, 0.066, 0.6, 0.066)
      for (let k = 0; k < 3; k++) {
        const r = h * (0.28 - 0.046 * k),
          y = h * (0.39 + 0.19 * k)
        part(spire, 0x214458, x, y, z, r, h * 0.62, r)
        part(spire, 0xddf8ff, x, y + h * 0.075, z, r * 0.89, h * 0.53, r * 0.89)
      }
    }
    for (let i = 0; i < 5; i++) {
      const x = side * (10.78 + 0.47 * i),
        z = -side * (5.82 + sin(i * 2))
      const h = 1.12 + random() * 1.64
      part(spire, 0x4978b8, x, h / 2, z, 1.04, h, 0.92, 0, i)
      part(spire, 0xdfedff, x, h * 0.79, z, 0.54, h * 0.52, 0.48, 0, i)
    }
  }
}

function ivy(part) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      for (let j = 0; j < 13; j++) {
        const x = sx * (12.45 + 0.24 * sin(j * 3)),
          z = sz * (5.1 + j * 0.24)
        part(leaf, j % 2 ? 0x506e38 : 0x3b522c, x, 0.17, z, 0.34, 0.11, 0.54, -0.15, j * 2.2)
        part(stone, 0xb74b28, x + 0.17, 0.26, z, 0.09, 0.1, 0.09)
      }
    }
}

const regions = {
  classic: [ivy],
  hollow: [ruins, 0x1c343b, 0x48645b],
  meadow: [orchard, 0x52832b, 0x93af42],
  tides: [islands],
  caldera: [caldera, 0x281f2c, 0x653636],
  frost: [glacier, 0x6e9fc9, 0xcbefff],
}

export function terrain(parent, id) {
  const [build, low, high] = regions[id]
  const { part, finish } = landscape()
  // Stable placement when a player switches back to the same scene.
  let seed = 911
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  if (low) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 90; i++) {
        const x = side * (11.4 + random() * 1.46),
          z = -7.18 + 14.36 * random()
        const size = 0.13 + 0.46 * random()
        part(stone, i % 3 ? low : high, x, 0.14, z, size, size * (0.47 + random()), size, 0, i)
        if (id === 'meadow') {
          const y = size + 0.21
          part(pillar, 0x457837, x, y / 2, z, 0.022, y, 0.022)
          for (let j = 0; j < 5; j++) {
            const a = (tau * j) / 5
            part(
              leaf,
              i % 2 ? 0xffabbd : 0xfff9d6,
              x + sin(a) * 0.09,
              y,
              z + cos(a) * 0.09,
              0.056,
              0.042,
              0.096,
              -0.32,
              a,
            )
          }
          part(stone, 0xffad13, x, y + 0.04, z, 0.056, 0.055, 0.056)
        }
      }
    }
  }
  build(part, parent, random)
  return finish(parent)
}
