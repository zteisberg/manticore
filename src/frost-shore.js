import * as T from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { mesh } from './paint.js'
import { playmatContour } from './playmat-geometry.js'
import { alpineMaterial } from './model-materials.js'
import { overhang } from './frostfall.js'

const { abs, sin, cos, max, min, pow } = Math
const { smoothstep, lerp } = T.MathUtils
const noise = new ImprovedNoise()

// Measured along the back of the mat. Leave a low saddle for the far hand.
const skyline = [
  [-12, 1.55],
  [-10.85, 1.14],
  [-9.55, 0.15],
  [-8.8, 0.105],
  [-2.1, 0.105],
  [-1.2, 0.19],
  [0.46, 1.47],
  [1.17, 0.86],
  [1.87, 1.16],
  [2.64, 0.68],
  [3.56, 1.39],
  [4.14, 1.71],
  [4.41, 1.47],
  [5.54, 2.92],
  [5.91, 2.42],
  [6.32, 2.6],
  [7.13, 1.34],
  [7.52, 1.52],
  [8.41, 0.62],
  [9.1, 0.89],
  [10.16, 1.92],
  [10.67, 1.56],
  [11.44, 2.26],
  [12, 1.8],
]

function endHeight(x, z) {
  if (z > 0) return 0.31 + 0.12 * sin(1.75 * x) + max(0, 1.17 - abs(abs(x) - 10.46) * 0.43)
  const i = skyline.findIndex(([u]) => u >= x)
  const [x0, y0] = skyline[i - 1]
  const [x1, y1] = skyline[i]
  return lerp(y0, y1, (x - x0) / (x1 - x0))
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
  const rows = 28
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
    const height = lerp(endHeight(x, z), flank + summit, abs(nx)) + 2.49 * spur
    const startX = x + nx * 0.32 - Math.sign(x) * 1.81 * corner + 1.21 * spur
    const startZ = z + nz * 0.32
    // Interpolate actual rim vertices, including the rounded corners. The
    // final row joins the wall exactly and the first dips under the lake.
    const endX = lerp(a.cx + a.nx * (a.r - 0.04), b.cx + b.nx * (b.r - 0.04), f)
    const endZ = -lerp(a.cy + a.ny * (a.r - 0.04), b.cy + b.ny * (b.r - 0.04), f)
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      const outer = max(0, (t - 0.6) / 0.4)
      const inner = min(1, t / 0.6)
      const sx = lerp(lerp(startX, x + nx * 0.93 + 0.84 * spur, inner), endX, outer)
      const sz = lerp(lerp(startZ, z + nz * 0.93, inner), endZ, outer)
      // Erode the waterline in world space. Leave the outer seam untouched.
      const px = sx + (1 - inner) * nx * (0.12 * sin(sz * 2.56) + 0.064 * cos(sz * 5.3))
      const pz = sz + (1 - inner) * nz * (0.15 * cos(sx * 1.78) + 0.06 * sin(sx * 5.21))
      const y = j === rows ? 0 : j === 0 ? -0.045 : section(px, pz, height, t)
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
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const facing = geo.attributes.normal.getY(i)
    const drift = noise.noise(3.72 * x, 3 * y, 3.72 * z)
    const frost =
      facing + 0.32 * drift + 0.42 * smoothstep(y, 0.91, 2.75) + 0.13 * (1 - smoothstep(y, 0.18, 0.52))
    const shade = 0.55 + 0.43 * smoothstep(y, 0, 0.68) + 0.09 * drift
    colors.push(frost, shade, 1)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const shore = mesh(parent, geo, alpineMaterial(maps))
  shore.name = 'Frostfall shoreline'
  shore.castShadow = shore.receiveShadow = true
  return shore
}
