import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { finishMaterial } from './model-materials.js'
import { mesh, radiance } from './paint.js'
import {
  ash,
  chalk,
  iron,
  lead,
  gilt,
  box,
  post,
  bead,
  shaft,
  vault,
  finial,
  turned,
  rail,
} from './ghostlight-stonework.js'

const { cos, sin, PI } = Math

// Each wedge shares the same radius and angle as its tread and nosing.
function sector(inner, outer, angle) {
  const path = new T.Shape()
  const a = angle / 2
  path.absarc(0, 0, outer, PI / 2 - a, PI / 2 + a, false)
  path.absarc(0, 0, inner, PI / 2 + a, PI / 2 - a, true)
  const g = new T.ExtrudeGeometry(path, {
    depth: 0.96,
    curveSegments: 3,
    bevelSegments: 1,
    bevelSize: 0.009,
    bevelThickness: 0.02,
  })
  return g.rotateX(PI / 2).translate(0, -0.02, 0)
}

export function belfry(court, maps) {
  const { facade, shadows, root } = court
  const x = -11.53,
    z = 9.05
  const f = facade(x, z)
  shadows.push([x, z, 2.13, 2, 0.95])
  const foot = turned(
    [
      [0, -1.43],
      [1.29, -1.43],
      [1.39, -1.34],
      [1.45, -0.78],
      [1.65, -0.58],
      [1.68, -0.26],
      [1.79, -0.18],
      [1.79, 0.08],
      [1.62, 0.18],
      [0, 0.18],
    ],
    32,
  )
  f(foot, ash, 0, 0, 0, 1, 1, 1, 0, 'masonry')
  const rise = 0.121,
    count = 19,
    step = 0.244
  const yaw = -0.53
  const angle = (i) => 1.72 + yaw - step * i
  const tread = sector(0.255, 1.65, step - 0.006)
  const lip = sector(0.28, 1.69, step - 0.014)
  const skirt = sector(1.34, 1.61, step - 0.008)
  const balusters = []
  for (let i = 0; i < count; i++) {
    const h = 0.22 + rise * i
    const place = facade(x, z, angle(i))
    place(tread, lead, 0, h - 0.053, 0, 1, 0.29, 1, 0, 'masonry')
    place(lip, i % 4 === 0 ? ash : chalk, 0, h, 0, 1, 0.065, 1)
    place(skirt, i % 3 ? ash : lead, 0, h - 0.245, 0, 1, h, 1, 0, 'masonry')
    if (i > 15) continue
    const r = 1.59
    place(
      shaft,
      i % 4 ? iron : chalk,
      0,
      h,
      r,
      i % 4 ? 0.041 : 0.103,
      0.53,
      i % 4 ? 0.041 : 0.103,
      0,
      i % 4 ? 'brass' : 'granite',
    )
    balusters.push([r * sin(angle(i)), h + 0.535, r * cos(angle(i))])
    if (i % 4 === 0) place(bead, gilt, 0, h + 0.56, r, 0.074, 0.133, 0.074, 0, 'brass')
  }
  f(rail(balusters, 0.036), gilt, 0, 0, 0, 1, 1, 1, 0, 'brass')
  f(shaft, ash, 0, 0.09, 0, 0.49, 2.28, 0.49)
  f(post, lead, 0, 2.38, 0, 0.405, 0.14, 0.405)
  f(finial, gilt, 0, 2.45, 0, 0.163, 0.29, 0.163, 0, 'brass')
  // What remains of the wall rises behind the bell. The open face
  // exposes the winding stair all the way to the landing.
  const curved = sector(1.64, 1.89, 0.29)
  for (let i = 0; i < 9; i++) {
    const h = [1.05, 2.54, 3.17, 2.88, 2.42, 2.51, 2.54, 2.05, 0.91][i]
    const place = facade(x, z, 2.12 + yaw + i * 0.3)
    place(curved, ash, 0, h, 0, 1, h + 0.23, 1, 0, 'masonry')
    place(curved, chalk, 0, h + 0.1, 0, 1.035, 0.11, 1.035)
  }
  // Face the opening toward the court. The axle sits forward on two
  // projecting timbers, keeping the bell visible under the arch from above.
  const facing = 0.34
  const bx = x + 0.405,
    bz = z - 1.27
  const back = facade(bx, bz, facing)
  back(box, ash, 0, 2.26, 0, 2.21, 0.24, 0.81, 0, 'masonry')
  back(box, chalk, 0, 2.38, 0, 2.31, 0.098, 0.87)
  for (const s of [-1, 1]) {
    const u = 1.02 * s
    back(box, ash, u, 2.01, 0, 0.39, 4.13, 0.52, 0, 'masonry')
    for (const v of [-0.19, 0.19]) back(shaft, chalk, u + v * 0.68, 2.28, 0.27, 0.128, 1.79, 0.128)
    back(box, chalk, u, 4.04, 0, 0.62, 0.18, 0.7)
    back(finial, ash, u, 4.1, 0, 0.19, s < 0 ? 0.9 : 0.48, 0.19)
    back(bead, 0xffb13c, u, 4.19, 0.282, 0.085, 0.156, 0.095, 0, 'glass')
  }
  back(vault, ash, 0, 4.09, 0, 2.35, 1.2, 0.47)
  back(vault, chalk, 0, 4.09, 0.225, 2.48, 1.31, 0.13)
  back(vault, gilt, 0, 4.09, 0.295, 2.14, 1.06, 0.05, 0, 'brass')
  back(shaft, gilt, 0, 5.34, 0, 0.079, 0.61, 0.079, 0, 'brass')
  back(post, gilt, 0, 5.7, 0, 0.041, 0.43, 0.041, PI / 2, 'brass')
  for (const s of [-1, 1]) {
    back(box, 0x956140, s * 0.955, 3.94, 0.33, 0.197, 0.257, 1.12, 0, 'oak')
    back(box, gilt, s * 0.955, 3.94, 0.829, 0.214, 0.273, 0.06, 0, 'brass')
  }
  back(box, 0x9a6b47, 0, 3.96, 0.624, 2.15, 0.23, 0.196, 0, 'oak')
  back(bead, 0xffb62a, 0, 4.48, 0.12, 0.161, 0.34, 0.14, 0, 'glass')
  radiance(root, 0xff9b3d, 1.83, bx, 4.45, bz + 0.11, 0.64)
  bell(court, maps, bx + 0.624 * sin(facing), bz + 0.624 * cos(facing), facing)
}

// The shoulder and lip are a continuous hollow bronze casting. The
// clapper swings on its own pivot, lagging behind the turning headstock.
function bell({ root, effects }, maps, x, z, yaw) {
  const pivot = new T.Group()
  pivot.name = 'Vesper bell'
  pivot.position.set(x, 3.94, z)
  pivot.rotation.order = 'YXZ'
  pivot.rotation.y = yaw
  root.add(pivot)
  const bronze = finishMaterial(maps, 'brass', {
    color: 0xffc36e,
    roughness: 0.36,
    metalness: 0.67,
    emissive: 0x61370c,
  })
  const shell = turned(
    [
      [0, 0.87],
      [0.19, 0.85],
      [0.26, 0.78],
      [0.3, 0.49],
      [0.35, 0.31],
      [0.43, 0.15],
      [0.55, 0.025],
      [0.59, 0],
      [0.65, 0.03],
      [0.6, 0.09],
      [0.55, 0.11],
      [0.51, 0.16],
      [0.45, 0.27],
      [0.404, 0.44],
      [0.363, 0.73],
      [0.39, 0.75],
      [0.39, 0.79],
      [0.362, 0.8],
      [0.34, 0.87],
      [0.24, 0.94],
      [0.1, 0.96],
      [0.08, 1.12],
      [0, 1.12],
    ],
    36,
  )
  const bellParts = [shell]
  for (const [r, y] of [
    [0.474, 0.24],
    [0.418, 0.42],
    [0.39, 0.7],
  ])
    bellParts.push(new T.TorusGeometry(r, 0.017, 6, 32).rotateX(PI / 2).translate(0, y, 0))
  mesh(pivot, mergeGeometries(bellParts), bronze, 0, -1.18, 0)
  const tongue = mesh(
    pivot,
    mergeGeometries([
      new T.CylinderGeometry(0.035, 0.043, 1.05, 8).translate(0, -0.55, 0),
      new T.SphereGeometry(0.118, 12, 8).translate(0, -1.09, 0),
    ]),
    bronze,
    0,
    -0.21,
    0,
  )
  const glow = radiance(pivot, 0xffaa3b, 2.74, 0, -1.06, 0.47, 0.7)
  const flock = bats(root, x, z)
  let elapsed = Infinity
  effects.onTap(pivot, 1.04, -0.68, () => {
    elapsed = 0
  })
  effects.tick.push((t, dt, seconds) => {
    elapsed += seconds
    const k = Math.min(elapsed, 3.2)
    const decay = Math.exp(-1.17 * k) * (1 - T.MathUtils.smoothstep(k, 2.61, 3.2))
    pivot.rotation.z = 0.033 * sin(1.61 * t) + 0.68 * decay * sin(k * 10)
    tongue.rotation.z = -0.057 * sin(1.61 * t + 0.41) - 0.69 * decay * sin(k * 10 - 0.42)
    glow.material.opacity = 0.51 + 0.13 * sin(2.9 * t) + 0.48 * decay
    glow.scale.setScalar(2.15 + 3.7 * decay)
    flock(k)
  })
}

// One articulated silhouette is instanced around the outside of the
// stair. Move its shared wing joints, then bank each bat along its path.
function bats(root, x, z) {
  const outline = new T.Shape()
  outline.moveTo(0, 0.05)
  outline.bezierCurveTo(0.09, 0.18, 0.24, 0.29, 0.55, 0.21)
  outline.quadraticCurveTo(0.4, 0.16, 0.4, -0.05)
  outline.quadraticCurveTo(0.28, 0.02, 0.22, -0.13)
  outline.quadraticCurveTo(0.1, -0.04, 0, -0.18)
  outline.closePath()
  const right = new T.ShapeGeometry(outline, 6)
  const left = right.clone().scale(-1, 1, 1)
  const body = new T.SphereGeometry(1, 8, 6).scale(0.071, 0.15, 0.068)
  const ears = [-1, 1].map((s) =>
    new T.ConeGeometry(0.035, 0.11, 5).rotateZ(s * 0.23).translate(s * 0.041, 0.143, 0),
  )
  const geo = mergeGeometries([left, right, body, ...ears])
  const pos = geo.attributes.position
  const rest = pos.clone()
  const flock = new T.InstancedMesh(
    geo,
    new T.MeshStandardMaterial({ color: 0x39284f, emissive: 0x25183b, side: T.DoubleSide, roughness: 0.62 }),
    7,
  )
  flock.name = 'Belfry bats'
  flock.frustumCulled = false
  root.add(flock)
  const bat = new T.Object3D()
  return (t) => {
    flock.visible = t > 0.02 && t < 3.2
    if (!flock.visible) return
    for (let i = 0; i < pos.count; i++) {
      const u = rest.getX(i)
      const angle = sin(31 * t - 2.9 * Math.abs(u)) * 1.04
      pos.setXYZ(i, u * cos(angle), rest.getY(i), rest.getZ(i) + Math.abs(u) * sin(angle))
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    for (let i = 0; i < flock.count; i++) {
      const f = T.MathUtils.clamp((t - i * 0.088) / (2.08 + i * 0.092), 0, 1)
      const a = 8 * f + 0.78 * i
      const spread = sin(PI * f)
      bat.position.set(
        x + spread * (0.89 * cos(a) + 0.06),
        3.42 + spread * (2.19 + 0.43 * i) + 1.8 * f,
        z + 0.42 + spread * sin(a) * 1.77 - f * 6.25,
      )
      bat.rotation.set(-0.61 + 0.35 * cos(3 * a), sin(2 * a), 0.77 * cos(a))
      bat.scale.setScalar((0.74 + 0.16 * sin(i)) * Math.min(1, spread * 3.4))
      bat.updateMatrix()
      flock.setMatrixAt(i, bat.matrix)
    }
    flock.instanceMatrix.needsUpdate = true
  }
}
