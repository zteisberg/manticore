import { radiance } from './paint.js'
import {
  ash,
  lead,
  chalk,
  gilt,
  iron,
  box,
  flagstone,
  post,
  shaft,
  hoop,
  bead,
  finial,
  pane,
  rail,
  turned,
} from './ghostlight-stonework.js'
const { sin, cos, PI } = Math

// Forge each leaf around its hinge, so the rails and scrolls follow
// the changing height of the spearheads as they meet at the centre.
function gateLeaf(f, side) {
  const w = 1.52
  const top = (t) => 1.29 + 0.6 * t * t + 0.15 * sin(2 * PI * t)
  const bar = (points, r) =>
    f(
      rail(
        points.map(([x, y]) => [side * x, y, 0.018]),
        r,
        24,
      ),
      gilt,
      0,
      0,
      0,
      1,
      1,
      1,
      0,
      'brass',
    )
  for (let i = 0; i <= 8; i++) {
    const u = i / 8
    const h = top(u)
    const r = i === 0 || i === 8 ? 0.043 : 0.023
    f(post, iron, side * u * w, h / 2 + 0.14, 0, r, h - 0.17, r, 0, 'brass')
    f(bead, gilt, side * u * w, h + 0.122, 0, 0.056, 0.159, 0.048, 0, 'brass')
    f(post, gilt, side * u * w, h + 0.003, 0, 0.053, 0.039, 0.053, 0, 'brass')
    if (i === 8) f(hoop, gilt, side * (w - 0.105), 0.901, 0.051, 0.091, 0.12, 0.16, 0, 'brass')
  }
  for (const h of [0.247, 0.414]) f(box, gilt, side * 0.76, h, 0, w, 0.049, 0.072, 0, 'brass')
  for (const dh of [-0.126, 0]) {
    bar(
      Array.from({ length: 17 }, (_, i) => [(i * w) / 16, top(i / 16) + dh]),
      0.032,
    )
  }
  const flourish = [
    [0.525, 0.784],
    [0.48, 0.84],
    [0.386, 0.802],
    [0.372, 0.69],
    [0.54, 0.612],
    [0.721, 0.79],
    [0.624, 1.016],
    [0.312, 1.079],
    [0, 0.8],
  ]
  for (const k of [-1, 1]) {
    bar(
      flourish.map(([x, y]) => [k < 0 ? w - x : x, y]),
      0.025,
    )
    bar(
      [
        [w / 2, 0.431],
        [w / 2 + 0.218 * k, 0.536],
        [w / 2 + 0.408 * k, 0.611],
        [w / 2 + 0.65 * k, 0.49],
      ],
      0.018,
    )
  }
  f(bead, 0x4cc892, side * 0.76, 0.821, 0.051, 0.082, 0.18, 0.031, 0, 'glass')
}

function gate({ facade, root, shadows }) {
  const cap = turned(
    [
      [0.35, 0],
      [0.27, 0.106],
      [0.18, 0.137],
      [0.038, 0.328],
      [0, 0.338],
    ],
    6,
  )
  for (const side of [-1, 1]) {
    const x = -6.6 + side * 1.825,
      z = 8.39 + side * 0.247
    const f = facade(x, z, -0.135)
    const h = side === 1 ? 2.08 : 1.83
    f(flagstone, lead, 0, 0.194, 0, 0.842, 0.414, 0.876, 0, 'masonry')
    f(box, ash, 0, h / 2, 0, 0.588, h, 0.58, 0, 'masonry')
    for (const k of [-1, 1]) {
      f(shaft, chalk, k * 0.202, 0.31, 0.293, 0.098, h - 0.36, 0.098)
      f(box, chalk, 0, k < 0 ? 0.41 : h, 0, 0.786, 0.138, 0.782)
    }
    f(pane, lead, 0, 0.533, 0.301, 0.28, h * 0.545, 0.061)
    f(pane, 0x279f8f, 0, 0.623, 0.336, 0.161, h * 0.393, 0.012, 0, 'glass')
    f(post, iron, 0, h + 0.133, 0, 0.314, 0.162, 0.314)
    f(cap, gilt, 0, h + 0.717, 0, 1, 1, 1, 0, 'brass')
    f(bead, 0xffb646, 0, h + 0.44, 0, 0.23, 0.372, 0.23, 0, 'glass')
    for (let j = 0; j < 6; j++) {
      const a = (j * PI) / 3
      f(post, iron, 0.26 * sin(a), h + 0.453, 0.26 * cos(a), 0.027, 0.573, 0.027, 0, 'brass')
    }
    radiance(root, 0xff9229, 2.55, x, h + 0.43, z + 0.149, 0.97)
    shadows.push([x, z, 0.85, 0.78, 0.89])
    const swing = side === 1 ? 1.012 : -0.76
    gateLeaf(facade(x - side * 0.317, z + 0.086, swing), -side)
  }
}

// A stone causeway leads off at an angle. It narrows and turns to
// follow the surviving abutment, then breaks off in the fog.
function causeway({ facade, random }) {
  for (let i = 0; i < 13; i++) {
    const t = i / 12
    const z = 7.084 + 0.397 * i
    const x = -6.55 - 0.25 * t + 1.12 * t * t
    const yaw = -0.13 + t * 0.46
    const f = facade(x, z, yaw)
    const drop = Math.max(0, i - 8)
    const h = 0.141 - 0.154 * drop
    const w = (i < 3 ? 1.51 : 1.8) - 0.055 * drop
    const left = -w + (i === 11 ? 0.7 : i === 12 ? 0.96 : 0)
    const right = w - (i === 12 ? 0.7 : i === 10 ? 0.48 : 0)
    f(box, lead, (left + right) / 2, h - 0.317, 0, right - left - 0.11, 0.436, 0.473, 0, 'masonry')
    const n = i % 2 ? 4 : 5
    let a = left
    for (let j = 0; j < n; j++) {
      const b = left + ((right - left) * (j + 1 + (j === n - 1 ? 0 : random() * 0.52 - 0.26))) / n
      const breakage = drop * 0.026
      const sink = random() * breakage
      f(
        flagstone,
        random() > 0.5 ? chalk : ash,
        (a + b) / 2,
        h - 0.093 - sink,
        0,
        b - a - 0.014,
        0.22,
        0.476,
        sink,
        'masonry',
        breakage,
      )
      a = b
    }
    if (i < 4 || i > 10) continue
    for (const s of [-1, 1]) {
      if (s > 0 && i > 8) continue
      f(flagstone, ash, s * w, h + 0.107, 0, 0.34, 0.266, 0.43, 0, 'masonry')
      if (i === 6 || i === 9) {
        f(shaft, chalk, s * w, h + 0.21, 0, 0.184, 0.62, 0.184)
        f(finial, gilt, s * w, h + 0.81, 0, 0.105, 0.371, 0.105, 0, 'brass')
      }
    }
  }
}

// A lid slid aside reveals a narrow green light in the family tomb.
function tomb({ facade, root, shadows }) {
  const x = 6.23,
    z = 7.886,
    yaw = -0.51
  const f = facade(x, z, yaw)
  f(flagstone, lead, 0, 0.089, 0, 2.9, 0.235, 1.41, 0, 'masonry')
  f(flagstone, ash, 0, 0.441, 0, 2.51, 0.604, 1.125)
  f(box, 0x31d9a7, 0, 0.76, 0, 2.27, 0.079, 0.964, 0, 'glass')
  for (let i = -2; i <= 2; i++) {
    const u = 0.436 * i
    f(pane, lead, u, 0.284, 0.561, 0.327, 0.391, 0.047)
    f(pane, iron, u, 0.318, 0.592, 0.233, 0.288, 0.031)
    f(bead, gilt, u, 0.454, 0.609, 0.062, 0.126, 0.027, 0, 'brass')
  }
  for (const s of [-1, 1]) f(shaft, chalk, s * 1.175, 0.208, 0.534, 0.14, 0.546, 0.14)
  const lid = facade(x + 0.115, z - 0.163, yaw - 0.24)
  lid(flagstone, chalk, 0, 0.877, 0, 2.68, 0.205, 1.304)
  lid(flagstone, 0x93959e, 0, 1.012, 0, 2.383, 0.117, 1.027, 0, 'masonry')
  lid(box, gilt, 0, 1.085, 0, 1.736, 0.053, 0.094, 0, 'brass')
  lid(box, gilt, -0.426, 1.094, 0, 0.096, 0.051, 0.702, 0, 'brass')
  lid(hoop, gilt, -0.426, 1.092, 0, 0.236, 0.236, 0.31, 0, 'brass', PI / 2)
  radiance(root, 0x54ffda, 1.81, x + 0.54, 0.784, z + 0.778, 0.76)
  shadows.push([x, z, 1.84, 1.18, 0.93])
}

function votives({ facade, random, root }, x, z, y, count) {
  const f = facade(x, z)
  for (let i = 0; i < count; i++) {
    const dx = 0.166 * Math.sqrt(i) * cos(2.4 * i),
      dz = 0.134 * Math.sqrt(i) * sin(2.4 * i)
    const h = 0.15 + random() * 0.31
    f(post, 0xffdc97, dx, y + h / 2, dz, 0.061, h, 0.061, 0, 'plaster')
    f(bead, 0xffbc47, dx, y + h + 0.081, dz, 0.036, 0.099, 0.04, 0, 'glass')
  }
  radiance(root, 0xff9036, 1.65, x, y + 0.365, z, 0.86)
}

export function approach(court) {
  const { facade, shadows } = court
  causeway(court)
  gate(court)
  tomb(court)
  // Remnants of the old abbey wall sink toward the flooded breach.
  for (const [x, z, h, w, a] of [
    [-9.4, 8.99, 0.664, 1.64, 0.48],
    [-3.91, 8.92, 1.02, 1.02, -0.26],
    [-3.106, 9.1, 0.59, 0.77, -0.12],
    [-2.48, 9.24, 0.29, 0.68, -0.17],
    [2.38, 9.59, 0.29, 0.836, 0.17],
    [3.34, 9.45, 0.495, 1.03, 0.09],
    [4.63, 9.418, 0.604, 1.49, -0.088],
    [6.51, 9.49, 0.38, 2.29, 0.021],
    [8.454, 9.368, 0.614, 1.65, 0.096],
    [9.516, 9.538, 0.735, 0.832, -0.055],
    [13.15, 8.46, 0.62, 2.05, 1.093],
  ]) {
    const f = facade(x, z, a)
    f(flagstone, ash, 0, h / 2 - 0.14, 0, w, h + 0.29, 0.83, 0, 'masonry')
    f(flagstone, chalk, 0, h, 0, w + 0.03, 0.175, 0.866, 0, 'granite', 0.12 * cos(x * 2))
    shadows.push([x, z, w * 0.78, 0.64, 0.77])
  }
  for (const [x, z, h, a, r] of [
    [3.98, 8.057, 1.27, 0.23, -0.14],
    [8.02, 7.782, 1.51, -0.39, 0.123],
  ]) {
    const f = facade(x, z, a)
    f(flagstone, ash, 0, 0.124, 0, 0.917, 0.258, 0.662, 0, 'masonry')
    f(box, chalk, 0, 0.19 + h * 0.49, 0, 0.179, h, 0.206, r)
    f(box, chalk, -r * h * 0.22, 0.19 + h * 0.72, 0, 0.71, 0.158, 0.23, r)
    f(hoop, gilt, -r * h * 0.22, 0.19 + h * 0.72, 0, 0.255, 0.255, 0.42, r, 'brass')
    shadows.push([x, z, 0.672, 0.638, 0.89])
  }
  for (const args of [
    [-9.19, 8.996, 0.75, 5],
    [-3.977, 8.93, 1.1, 3],
    [-3.418, 8.14, 0.03, 5],
    [3.58, 8.359, 0.04, 4],
    [7.557, 8.902, 0.037, 7],
    [9.52, 9.51, 0.82, 3],
  ])
    votives(court, ...args)
}
