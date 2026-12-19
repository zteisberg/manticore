import * as T from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { mesh, radiance } from './paint.js'
import { lavaBurst } from './playmat-effects.js'
import { molten } from './caldera-materials.js'

const { smoothstep, lerp, pingpong } = T.MathUtils
const level = 0.29
export const lakeVents = [
  [-11.55, 0.58],
  [-11.06, 3.21],
]

// The two shores move independently. A narrow inlet opens into a sunken
// bowl with a hooked headland, then drains over a low sill in the south.
// Each section gives z, outer shoreline x, inner shoreline x.
const shores = [
  [-1.42, -11.62, -11.09],
  [-1.02, -11.97, -10.94],
  [-0.63, -12.47, -10.53],
  [-0.2, -12.62, -10.38],
  [0.46, -12.98, -10.46],
  [1.17, -12.84, -10.32],
  [1.68, -12.64, -10.51],
  [2.21, -12.99, -11.08],
  [2.84, -12.94, -10.54],
  [3.43, -12.7, -10.24],
  [3.96, -12.76, -10.27],
  [4.61, -12.48, -10.36],
  [5.07, -12.1, -10.22],
  [5.62, -12.2, -10.41],
  [6.05, -11.92, -10.73],
  [6.5, -11.69, -10.69],
  [7.1, -11.31, -10.74],
  [7.48, -11.19, -10.81],
]

export function lavaLake(parent, stone, clock, pressure, effects) {
  const noise = new ImprovedNoise()
  const cols = 70,
    rows = 176
  const floor = new T.PlaneGeometry(1, 1, cols, rows)
  const surface = new T.PlaneGeometry(1, 1, cols, rows)
  const geology = []
  let section = 0
  for (let j = 0; j <= rows; j++) {
    const z = lerp(shores[0][0], shores.at(-1)[0], j / rows)
    while (z > shores[section + 1][0]) section++
    const a = shores[section],
      b = shores[section + 1]
    const t = (z - a[0]) / (b[0] - a[0])
    const left = lerp(a[1], b[1], t),
      right = lerp(a[2], b[2], t)
    const outer = -13.42 + 1.39 * smoothstep(z, 5.42, 7.48)
    const end = smoothstep(z, -1.42, -0.9) * (1 - smoothstep(z, 6.9, 7.48))
    const inner = -9.92 + 0.27 * noise.noise(5.75, z * 1.4, 3)
    for (let i = 0; i <= cols; i++) {
      const k = j * (cols + 1) + i
      const x = lerp(outer, inner, i / cols)
      const fold = noise.noise(2.46 * x, 1.83 * z, 6.8)
      const grain = noise.noise(8.4 * x, 7.5 * z, 1.54)
      const shore = Math.max(left - x, x - right) + 0.24 * fold + 0.105 * grain
      // An exposed tilted rib of the lake bed breaks the surface between
      // the vents. The roughness of its submerged foot shapes the waterline.
      const rib = 0.29 - Math.hypot(x + 12.18 - 0.31 * (z - 2.7), (z - 2.7) * 0.36) + 0.18 * fold
      const edge = Math.max(shore, rib)
      const cliff = smoothstep(edge, -0.12, 0.26)
      const fracture = Math.abs(Math.sin(7.3 * x - 3.2 * z + 2.7 * fold + 0.6 * grain))
      const peak = 0.23 + 0.25 * Math.sin(2.57 * z + x) + 0.18 * grain + 0.42 * fold + 0.17 * fracture
      const apron = smoothstep(Math.min(x - outer, inner - x), 0, 0.44)
      const y = lerp(-0.06, level - 0.16 + cliff * (0.27 + Math.max(0.02, peak)), apron * end)
      floor.attributes.position.setXYZ(k, x, y, z)
      floor.attributes.uv.setXY(k, pingpong(x * 0.66), pingpong(z * 0.61 + y * 0.44))
      const crack = (1 - smoothstep(fracture, 0.02, 0.24)) * 0.49
      geology.push(crack, z * 0.23, (1 - smoothstep(edge, 0, 0.26)) * 1.43 + crack)
      // Turn the molten surface under the rock so no flat cut edge can
      // show at a grazing angle. The inlet and outlet overlap the falls.
      const lip = smoothstep(shore, 0.01, 0.16)
      surface.attributes.position.setXYZ(k, x, lerp(-0.055, level, (1 - lip) * end), z)
      surface.attributes.uv.setXY(k, x, z)
    }
  }
  floor.setAttribute('geology', new T.Float32BufferAttribute(geology, 3))
  floor.computeVertexNormals()
  mesh(parent, floor, stone).name = 'Western basin'
  const material = molten(clock, pressure, 1.76, 'lake')
  const lake = mesh(parent, surface, material)
  lake.name = 'Western lava lake'
  // The shader uses the first two components for the horizontal position
  // and the third for the age of that vent's splash.
  const vents = lakeVents.map(([x, z]) => new T.Vector3(x, z, 2))
  material.uniforms.vents = { value: vents }
  for (const vent of vents) {
    const age = lavaBurst(parent, effects, vent.x, level, vent.y, 0.78)
    const glow = radiance(parent, 0xff5a0b, 2.12, vent.x, level + 0.12, vent.y)
    effects.tick.push((t) => {
      vent.z = Math.min(2, age())
      glow.material.opacity = 0.31 + 0.08 * Math.sin(t * 2.1 + vent.y) + 0.45 * (1 - smoothstep(vent.z, 0, 1))
    })
  }
}
