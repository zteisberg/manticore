import { horizon } from './vertex-light.js'
import * as T from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { mesh } from './paint.js'
import { playmatContour } from './playmat-geometry.js'
import { alpineMaterial } from './model-materials.js'
import { overhang } from './frostfall.js'

const { abs, sin, cos, max, min, pow } = Math
const { smoothstep, lerp } = T.MathUtils
const noise = new ImprovedNoise()

// Summit x, distance behind the center, elevation, two base radii and
// shear. Offset the smaller spurs toward the lake and the snowfields
// behind the main summits so each massif has a distinct profile in plan.
const peaks = [
  [-11.2, 8.46, 2.08, 2.4, 2.16, 0.46],
  [-9.88, 9.1, 1.44, 1.76, 1.39, -0.73],
  [-8.77, 8.97, 0.76, 1.96, 1.13, 0.65],
  [-0.91, 9.1, 1.06, 2.21, 1.76, 0.31],
  [0.57, 8.93, 1.95, 2.18, 1.97, 0.56],
  [1.68, 9.44, 1.39, 1.87, 1.57, -0.48],
  [2.03, 8.22, 0.87, 1.53, 1.44, -0.52],
  [3.71, 8.58, 1.76, 1.64, 1.85, 0.85],
  [4.58, 10.15, 1.9, 2.56, 2.15, -0.49],
  [5.42, 8.52, 2.74, 3.02, 2.61, 0.32],
  [6.89, 9.57, 2.04, 1.94, 2.22, -0.42],
  [6.48, 8.06, 1.52, 1.35, 1.34, -0.47],
  [7.24, 7.66, 0.86, 1.02, 0.92, 0.55],
  [8.91, 8.55, 1.08, 1.92, 1.66, 0.89],
  [10.17, 8.8, 2.08, 2.25, 2.28, 0.55],
  [11.42, 8.06, 1.91, 1.96, 1.76, -0.63],
]

function mountainHeight(x, z, t) {
  const u = x + 0.38 * noise.noise(x * 0.85, z * 0.87, 1.4)
  const v = -z + 0.28 * noise.noise(z, x * 0.68, 2.78)
  let h = 0
  for (const [cx, cz, height, width, depth, skew] of peaks) {
    const dx = abs(u - cx - (v - cz) * skew) / width
    const dz = abs(v - cz) / depth
    if (dx > 1 || dz > 1) continue
    const r = 0.48 * Math.sqrt(dx * dx + dz * dz) + 0.52 * (dx + dz)
    h = max(h, height * (1 - r))
  }
  // Snow collects at the foot and between overlapping rock faces.
  const bank = 0.16 + 0.09 * noise.noise(x * 1.25, z, 3.8)
  const erosion =
    0.48 * (0.26 - abs(noise.noise(u * 2.2, v * 1.8, h * 0.46))) +
    0.21 * (0.27 - abs(noise.noise(x * 5.4, z * 4.3, h * 1.4))) +
    0.06 * noise.noise(x * 10, z * 9, h * 2.5)
  const taper = smoothstep(t, 0, 0.16) * smoothstep(1 - t, 0, 0.19)
  const hand = smoothstep(x, -10.5, -9.5) * (1 - smoothstep(x, -2.2, -1.18))
  const rise = 1 - hand * (1 - smoothstep(-z, 7.96, 8.68))
  return 0.024 + bank * sin(t * Math.PI) + (h + erosion * min(1.8, h)) * taper * rise
}

// Each cross section has a different crest and angle of repose. The same
// flutes cut through the rock from crest to foot, branching at lower levels.
function section(x, z, h, t) {
  const crest = 0.57 + 0.108 * noise.noise(x, z, 1.3) + 0.042 * sin(2.7 * x + 1.76 * z)
  const a = t < crest ? t / crest : (1 - t) / (1 - crest)
  const u = x + 0.28 * t,
    v = z - 0.19 * t
  const fold = abs(noise.noise(u * 1.84, v * 1.84, t * 1.78))
  const seam = abs(noise.noise(u * 4.67, v * 4.67, t * 3.5))
  const grain = noise.noise(u * 9.4, v * 9.4, t * 10.3)
  const rough = smoothstep(h, 0.19, 1.51)
  const flutes = (0.29 - fold) * 0.48 + (0.26 - seam) * 0.27 + 0.096 * grain
  const slope = pow(a, lerp(0.59, 0.91, rough) + 0.13 * sin(3.3 * u + 2.6 * v) * rough)
  const apron = 1 - 0.48 * rough * (1 - smoothstep(t, 0, 0.34))
  const elevation = h * (slope + flutes * (0.23 + 0.77 * rough) * Math.sqrt(a)) * apron
  const drift = noise.noise(1.7 * u, 1.7 * v, 3.42 * t) * 0.14
  return max(0.015, elevation + (0.048 + drift) * sin(t * Math.PI))
}

export function frostShore(parent, maps) {
  const { contour: outline } = playmatContour({ id: 'frost' })
  const columns = outline.length * 3
  const rows = 40
  const positions = [],
    uv = [],
    indices = [],
    colors = []
  for (let i = 0; i < columns; i++) {
    const k = Math.floor(i / 3)
    const a = outline[k],
      b = outline[(k + 1) % outline.length]
    const f = (i % 3) / 3
    const x = lerp(a.cx, b.cx, f)
    const z = -lerp(a.cy, b.cy, f)
    const nx = lerp(a.nx, b.nx, f),
      nz = -lerp(a.ny, b.ny, f)
    const d = abs(z)
    const corner = smoothstep(d, 2.87, 5.07) * smoothstep(abs(x), 6.3, 11.68)
    const flank =
      0.47 +
      0.18 * sin(z * 2.17 + x) +
      0.16 * cos(z * 4.3) +
      max(0, 1.6 - abs(d - 4.43) * 1.18, 1.19 - abs(d - 6.18) * 0.93)
    const summit = x * z < 0 ? max(0, 1.27 - 1.51 * abs(d - 5.85), 0.92 - 1.53 * abs(d - 5.17)) : 0
    // A spur behind the interactive icicle supports its projecting lip.
    const spur = x < 0 ? 1 - smoothstep(abs(z - overhang.z + 0.31), 0.12, 1.31) : 0
    const front = 0.31 + 0.12 * sin(1.75 * x) + max(0, 1.17 - abs(abs(x) - 10.46) * 0.43)
    const height = lerp(front, flank + summit, abs(nx)) + 2.49 * spur
    const back = smoothstep(-nz, 0.3, 1)
    const startX = x + nx * 0.32 - Math.sign(x) * 1.81 * corner + 1.21 * spur
    const startZ = z + nz * 0.32
    // Spread the extra depth across both slopes, keeping the waterline fixed.
    const midX = x + nx * 0.93 + 0.84 * spur + 0.6 * lerp(a.nx * a.extension, b.nx * b.extension, f)
    const midZ = z + nz * 0.93 - 0.6 * lerp(a.ny * a.extension, b.ny * b.extension, f)
    // Interpolate actual rim vertices, including the rounded corners. The
    // final row joins the wall exactly and the first dips under the lake.
    const endX = lerp(a.cx + a.nx * (a.r - 0.04), b.cx + b.nx * (b.r - 0.04), f)
    const endZ = -lerp(a.cy + a.ny * (a.r - 0.04), b.cy + b.ny * (b.r - 0.04), f)
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      const outer = max(0, (t - 0.6) / 0.4)
      const inner = min(1, t / 0.6)
      const sx = lerp(lerp(startX, midX, inner), endX, outer)
      const sz = lerp(lerp(startZ, midZ, inner), endZ, outer)
      // Erode the waterline in world space. Leave the outer seam untouched.
      const px = sx + (1 - inner) * nx * (0.12 * sin(sz * 2.56) + 0.064 * cos(sz * 5.3))
      const pz = sz + (1 - inner) * nz * (0.15 * cos(sx * 1.78) + 0.06 * sin(sx * 5.21))
      let y = 0
      if (j === 0) y = -0.045
      else if (j < rows) {
        if (back < 1) y = section(px, pz, height, t)
        if (back > 0) y = lerp(y, mountainHeight(px, pz, t), back)
      }
      positions.push(px, y, pz)
      uv.push(
        T.MathUtils.pingpong(0.36 * px + 0.21 * pz + 0.08 * y),
        T.MathUtils.pingpong(0.39 * pz - 0.19 * px + 0.32 * y),
      )
      if (j === rows) continue
      const p = i * (rows + 1) + j,
        q = ((i + 1) % columns) * (rows + 1) + j
      indices.push(p, p + 1, q, q, p + 1, q + 1)
    }
  }
  const geo = new T.BufferGeometry()
  const position = new T.Float32BufferAttribute(positions, 3)
  geo.setAttribute('position', position)
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const occlusion = horizon([position.array])
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const facing = geo.attributes.normal.getY(i)
    const drift = noise.noise(3.72 * x, 3 * y, 3.72 * z)
    const snowline = smoothstep(-z, 6.8, 7.8) * smoothstep(y, 0.12, 0.78) * (1 - smoothstep(y, 1.56, 2.86))
    const frost =
      facing +
      0.32 * drift +
      0.42 * smoothstep(y, 0.91, 2.75) +
      0.13 * (1 - smoothstep(y, 0.18, 0.52)) -
      snowline * (0.31 - 0.29 * noise.noise(1.2 * x, z, 1.6 * y))
    const shade = 0.55 + 0.43 * smoothstep(y, 0, 0.68) + 0.09 * drift
    const ao = occlusion(x, y, z, geo.attributes.normal.getX(i), geo.attributes.normal.getZ(i))
    colors.push(frost, shade * ao, ((1 - facing) * 0.56) / (1 + Math.max(y, 0) * 0.37))
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const shore = mesh(parent, geo, alpineMaterial(maps))
  shore.name = 'Frostfall shoreline'
  shore.castShadow = shore.receiveShadow = true
  return shore
}
