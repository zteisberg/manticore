import * as T from 'three'
import { radiance } from './paint.js'
import { rail } from './ghostlight-stonework.js'

const { PI, sin, cos } = Math
const tau = 2 * PI
const { lerp } = T.MathUtils

// Sweep a ridged, tapering section along the actual branch, using the
// transported frame so the bark continues around the elbows of the tree.
function limb(path, sections) {
  const curve = new T.CatmullRomCurve3(path.map(([x, y, z]) => new T.Vector3(x, y, z)))
  const rows = (path.length - 1) * 3
  const frames = curve.computeFrenetFrames(rows, false)
  const g = new T.PlaneGeometry(1, 1, sections, rows)
  const p = new T.Vector3()
  for (let j = 0; j <= rows; j++) {
    const center = curve.getPointAt(j / rows)
    const i = Math.min(path.length - 2, Math.floor(j / 3))
    const radius = lerp(path[i][3], path[i + 1][3], j / 3 - i)
    for (let k = 0; k <= sections; k++) {
      const a = (k * tau) / sections
      const r = radius * (1 + 0.13 * cos(5 * a + j * 0.41) + 0.09 * sin(3 * a - j * 0.65))
      p.copy(center)
        .addScaledVector(frames.normals[j], cos(a) * r)
        .addScaledVector(frames.binormals[j], -sin(a) * r)
      g.attributes.position.setXYZ(j * (sections + 1) + k, p.x, p.y, p.z)
    }
  }
  g.computeVertexNormals()
  return g
}
const leaf = new T.PlaneGeometry(1, 1, 4, 5)
const petal = new T.PlaneGeometry(1, 1, 6, 8)
const pad = new T.CircleGeometry(1, 23, 0.11, tau - 0.29)
const bud = new T.SphereGeometry(1, 7, 5)
for (const g of [leaf, petal, pad]) {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      t = p.getY(i) + 0.5
    if (g === leaf) p.setXYZ(i, x, -t, 0.14 * sin(t * PI) + 0.23 * x * x)
    if (g === petal) p.setXYZ(i, x * (0.06 + sin(PI * t) ** 0.68), t * t * 0.73 + 0.33 * x * x, t)
    if (g === pad) p.setZ(i, 0.11 * sin(7 * x + 4 * t) * cos(8 * t))
  }
  g.computeVertexNormals()
}

export function garden(part, root, glass, random, shadows) {
  function ivy(x, y, z, w, h, a) {
    for (let j = 0; j < 5; j++) {
      const u = (j - 2) * w * 0.19
      part(
        leaf,
        'ivy',
        x + u * cos(a),
        y - 0.05 * random(),
        z - u * sin(a),
        w * (0.54 + 0.31 * random()),
        h * (0.43 + 0.69 * random()),
        0.94,
        -0.17 + 0.27 * random(),
        a,
        0.39 * sin(j * 3.7 + x),
        0x73b7a3,
      )
    }
  }
  function tree(x, z, scale, lean) {
    function branch(path, n = 7) {
      part(limb(path, n), 'bark', x, 0, z, scale, scale, scale, 0, lean, 0, 0x79696c)
    }
    branch(
      [
        [0, -0.05, 0, 0.54],
        [-0.21, 0.51, 0.11, 0.42],
        [-0.03, 1.12, 0.06, 0.34],
        [0.21, 1.55, -0.15, 0.28],
        [0.06, 2.21, -0.08, 0.22],
        [-0.33, 2.64, 0.04, 0.164],
        [-0.17, 3.02, 0.13, 0.103],
        [0.38, 3.37, 0, 0.062],
        [0.52, 3.89, -0.21, 0.012],
      ],
      13,
    )
    for (let j = 0; j < 7; j++) {
      const a = j * 2.4
      branch([
        [0, 0.85, 0, 0.22],
        [0.43 * cos(a), 0.29, 0.43 * sin(a), 0.16],
        [0.84 * cos(a + 0.28), 0.16, 0.81 * sin(a + 0.28), 0.086],
        [1.1 * cos(a), 0, 1.11 * sin(a), 0.007],
      ])
    }
    for (const s of [-1, 1]) {
      const a = s === 1 ? 0.41 : 0
      branch(
        [
          [0.12, 1.39 + a, -0.09, 0.24],
          [s * 0.58, 1.71 + a, 0.19, 0.176],
          [s * 0.78, 2.24 + a, 0.34, 0.118],
          [s * 1.22, 2.45 + a, 0.18, 0.092],
          [s * 1.48, 2.42 + a, 0.29, 0.06],
          [s * 1.88, 2.8 + a, 0.24, 0.007],
        ],
        9,
      )
      branch([
        [-0.3, 2.55, 0.08, 0.136],
        [-0.46, 2.93, s * 0.46, 0.089],
        [-0.9, 3.05, s * 0.7, 0.064],
        [-1, 3.47, s * 0.86, 0.009],
      ])
      for (let i = 0; i < 6; i++) {
        const f = i / 6
        const u = s * (0.72 + f * 0.96),
          y = 2.18 + a + f * 0.39
        const d = 0.2 + 0.28 * random(),
          k = i % 2 ? -1 : 1
        branch(
          [
            [u, y, 0.26, 0.069],
            [u + 0.22 * s, y + 0.13, 0.26 + d * k, 0.046],
            [u + 0.16 * s, y + 0.39, 0.31 + 1.4 * d * k, 0.036],
            [u + s * (0.27 + 0.26 * random()), y + 0.53 + 0.36 * random(), 0.36 + 1.76 * d * k, 0.004],
          ],
          6,
        )
      }
    }
    ivy(x - 0.19, 1.66 * scale, z + 0.18, 0.7, 1.31 * scale, lean)
    shadows.push([x, z, 1.35 * scale, 1.24 * scale, 0.89])
  }
  // Twisted yews grow through the collapsed bays. The smaller tree on
  // the balustrade leans out over the water.
  tree(-13.12, 4.57, 1.05, 1.18)
  tree(13.16, -4.97, 0.93, -1.14)
  tree(8.91, 8.54, 0.71, 0.71)

  function lily(x, z, r) {
    for (let j = 0; j < 7; j++) {
      const a = j * 2.4
      const w = r * (0.42 + 0.46 * random())
      part(
        pad,
        'jade',
        x + cos(a) * r * 1.04,
        0.058 + 0.008 * j,
        z + sin(a) * r * 1.04,
        w,
        w,
        0.13,
        -PI / 2,
        a,
        0,
        0x87b789,
      )
    }
    for (let j = 0; j < 14; j++) {
      const a = j * 2.4,
        k = j / 14
      const radius = r * (1 - 0.53 * k)
      part(petal, 'jade', x, 0.073, z, radius * 0.76, radius, radius, -k * 0.69, a, 0, 0x6bffe0)
      glass(
        petal,
        j % 2 ? 0x25bfb8 : 0x4ec6a0,
        x,
        0.084,
        z,
        radius * 0.64,
        radius * 1.09,
        radius * 0.92,
        a,
        0,
      )
    }
    for (let j = 0; j < 7; j++)
      glass(
        bud,
        0xffc458,
        x + 0.09 * cos(2.4 * j),
        0.16 + 0.25 * r,
        z + 0.09 * sin(2.4 * j),
        0.035,
        0.079,
        0.035,
        0,
        0,
      )
    radiance(root, 0x2affbc, 1.24, x, 0.18 + r * 0.36, z, 0.49)
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 12; j++) {
      const x = s * (4.06 + 0.61 * j)
      ivy(x, 2.54, -7.78, 0.61, 0.36 + 1.14 * random() ** 2, 0)
    }
    ivy(s * 1.95, 3.66, -7.21, 0.73, 1.15, 0)
    for (let j = 0; j < 8; j++) {
      const z = (j - 3.5) * 1.76
      if (Math.abs(z) > 1 && z < 4.3)
        ivy(s * 12.84, 3.28 - z * 0.078, z, 1.42, 1.38 * random() + 0.47, (-s * PI) / 2)
      ivy(s * 12.7, 0.51, z, 1.12, 0.65, (-s * PI) / 2)
    }
    for (const [x, z, r] of [
      [10.72, -5.66, 0.39],
      [11.39, -5.98, 0.26],
      [10.62, 0.03, 0.25],
      [10.56, 5.26, 0.32],
    ]) {
      lily(s * x, z + 0.16 * random(), r)
    }
  }
  // Trailing growth bridges the joins in the ruin. Small clusters of
  // unfurling red roses echo the silk standards across the courtyard.
  for (const [x, y, z, w, h, a] of [
    [-12.007, 4.18, 8.43, 0.68, 1.31, 0.34],
    [-10.003, 2.49, 7.827, 0.48, 0.92, 0.33],
    [-9.46, 0.73, 9.41, 0.7, 1.032, 0.48],
    [-8.736, 1.942, 8.427, 0.61, 1.24, -0.14],
    [-4.122, 1.088, 9.38, 1.24, 1.51, -0.22],
    [-3.08, 0.658, 9.587, 1.57, 1.19, -0.026],
    [3.47, 0.587, 9.905, 1.38, 1.39, 0.096],
    [4.944, 0.668, 9.792, 1.42, 1.29, 0.04],
    [7.67, 0.501, 9.883, 1.42, 1.46, 0.15],
    [8.72, 0.685, 9.726, 1.41, 1.28, 0.24],
    [12.83, 0.697, 9.394, 1.426, 1.28, 0.87],
    [13.18, 0.578, 8.427, 1.326, 1.03, 1.18],
  ])
    ivy(x, y, z, w, h, a)

  function briar(path) {
    const stem = rail(path, 0.029, 28)
    part(stem, 'bark', 0, 0, 0, 1, 1, 1)
    const vine = stem.parameters.path
    for (let i = 0; i < 18; i++) {
      const u = i / 17,
        a = i * 2.4
      const { x, y, z } = vine.getPointAt(u)
      part(petal, 'moss', x, y, z, 0.214, 0.083, 0.35, 0.35 * sin(i), a, 0.22, 0xaeda84)
      if (i % 3 !== 1) continue
      const size = 0.108 + random() * 0.125
      // Cupped outer petals and a tighter spiral of inner petals.
      for (let j = 0; j < 13; j++) {
        const k = j / 13
        part(
          petal,
          'plaster',
          x + 0.05 * cos(a),
          y + 0.049,
          z + 0.061,
          size * (1 - 0.42 * k),
          size * 0.91,
          size * (0.89 - 0.446 * k),
          -k * 0.97,
          2.4 * j + a,
          0.16 * cos(j),
          j < 6 ? 0xb01943 : 0xff4e6b,
        )
      }
    }
  }
  briar([
    [-9.174, 0.201, 8.29],
    [-8.734, 0.866, 8.412],
    [-8.815, 1.611, 8.27],
    [-8.46, 1.938, 8.4],
  ])
  briar([
    [4.18, 0.628, 9.43],
    [4.792, 0.776, 9.672],
    [5.466, 0.755, 9.322],
    [6.139, 0.583, 9.614],
    [6.81, 0.22, 9.984],
  ])
  briar([
    [5.121, 0.162, 7.46],
    [5.024, 0.936, 7.151],
    [5.52, 1.121, 7.18],
    [6.064, 1.145, 7.262],
  ])
  briar([
    [8.78, 0.172, 8.268],
    [8.9, 0.51, 8.43],
    [8.72, 0.974, 8.421],
    [8.99, 1.32, 8.653],
  ])
  for (const [x, z, r] of [
    [-13.841, 8.625, 0.45],
    [-10.39, 6.71, 0.42],
    [-9.79, 7.018, 0.246],
    [-4.39, 7.654, 0.339],
    [-2.95, 8.618, 0.254],
    [2.877, 8.804, 0.396],
    [2.47, 8.298, 0.219],
    [7.975, 6.931, 0.286],
    [13.75, 9.31, 0.26],
  ])
    lily(x, z, r)
}
