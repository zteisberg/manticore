import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const { sin, cos, PI } = Math
const tau = 2 * PI
const ash = 0x85969e,
  chalk = 0xc6d3c6,
  lead = 0x465065,
  slate = 0x344561,
  iron = 0x182630,
  gilt = 0xcba367
const aqua = 0x0bdaaa,
  ice = 0x4ea6da,
  gold = 0xff9231
const box = new T.BoxGeometry()
const flagstone = new RoundedBoxGeometry(1, 1, 1, 1, 0.055)
const post = new T.CylinderGeometry(1, 1, 1, 8)
const hoop = new T.TorusGeometry(1, 0.075, 5, 32)
const bead = new T.OctahedronGeometry(1)

// Cross sections in the facade plane. Both sides of the pointed arch
// meet at a cusp, leaving a real opening through the cloister vault.
function relief(points) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
  const g = new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false })
  const { position: p, uv } = g.attributes
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 0.5, p.getY(i))
  return g.translate(0, 0, -0.5)
}
function ogive(r, b, h) {
  const points = []
  for (const s of [-1, 1])
    for (let i = 0; i <= 12; i++) {
      if (s === 1 && i === 0) continue
      const a = ((s < 0 ? i : 12 - i) * PI) / 36
      points.push([s * r * (2 * cos(a) - 1), b + (h * sin(a)) / sin(PI / 3)])
    }
  return points
}
const vault = relief([...ogive(0.5, 0, 1), ...ogive(0.39, 0, 0.8).reverse()])
const haunch = relief([...ogive(0.5, 0, 0.92), [0.5, 1], [-0.5, 1]])
const pane = relief([[-0.5, 0], ...ogive(0.5, 0.56, 0.44), [0.5, 0]])
const gable = relief([
  [-0.5, 0],
  [0, 1],
  [0.5, 0],
])
const petal = relief(
  Array.from({ length: 32 }, (_, i) => {
    const a = (i * tau) / 32
    return [0.5 * sin(a) * (0.83 - 0.17 * cos(a)), (1 - cos(a)) * 0.5]
  }),
)
const shaft = turned(
  [
    [1, 0],
    [1, 0.04],
    [0.74, 0.08],
    [0.62, 0.12],
    [0.56, 0.86],
    [0.84, 0.9],
    [0.78, 0.94],
    [1, 0.96],
    [1, 1],
  ],
  10,
)
const finial = turned(
  [
    [1, 0],
    [0.93, 0.08],
    [0.68, 0.11],
    [0.72, 0.16],
    [0.27, 0.65],
    [0.36, 0.7],
    [0.15, 0.76],
    [0, 1],
  ],
  8,
)

export {
  ash,
  chalk,
  lead,
  slate,
  iron,
  gilt,
  aqua,
  ice,
  gold,
  box,
  flagstone,
  post,
  hoop,
  bead,
  vault,
  haunch,
  pane,
  gable,
  petal,
  shaft,
  finial,
}

export function turned(profile, sides = 24) {
  return new T.LatheGeometry(
    profile.map(([r, h]) => new T.Vector2(r, h)),
    sides,
  )
}

export function rail(points, radius, segments = points.length * 2) {
  const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
  return new T.TubeGeometry(path, segments, radius, 6)
}
