import { emit } from './bloom.js'
import * as T from 'three'
import { mesh, radiance, sharedGlow } from './paint.js'
import { finishMaterial, landscape } from './model-materials.js'
import { pulse } from './playmat-effects.js'

const { sin, cos, PI } = Math
const tau = PI * 2
const { smoothstep } = T.MathUtils

export const snowPatch = { x: 11.06, z: -1.88 }
export const overhang = { x: -11.06, z: 0.75 }

function group(parent, name, x, y, z) {
  const g = new T.Group()
  g.name = name
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

// One short, reusable burst per interaction. Fragments start at different
// heights and bounce once before sinking into the snow.
function debris(parent, maps, ice) {
  const geometry = new T.IcosahedronGeometry(1)
  const material = finishMaterial(maps, ice ? 'ice' : 'snow', { flatShading: true })
  const pieces = new T.InstancedMesh(geometry, material, 42)
  pieces.name = ice ? 'Ice splinters' : 'Snowball fragments'
  pieces.frustumCulled = false
  pieces.visible = false
  parent.add(pieces)
  const piece = new T.Object3D()
  return (age) => {
    pieces.visible = age >= 0 && age < 1.05
    if (!pieces.visible) return
    const fade = 1 - smoothstep(age, 0.55, 1.05)
    for (let i = 0; i < pieces.count; i++) {
      const a = i * 2.4
      const height = ice ? 0.12 : 0.28 + (i % 7) * 0.18
      const speed = 1.3 + 1.12 * cos(i * 9.7)
      const impact = (speed + Math.sqrt(speed * speed + 24 * height)) / 12
      const y =
        age < impact
          ? height + speed * age - 6 * age * age
          : Math.max(0, (age - impact) * (1.15 - 6 * (age - impact)))
      const r = (0.56 + 0.4 * sin(23 * i)) * (1 - Math.exp(-age * 4))
      piece.position.set(r * cos(a) * (ice ? 0.39 : 1), y + 0.04, r * sin(a))
      const size = fade * (0.064 + 0.045 * sin(7 * i))
      piece.scale.set(size, size * (ice ? 2.25 : 1.12), size)
      piece.rotation.set(a + age * 7, age * 3, i - age * 6)
      piece.updateMatrix()
      pieces.setMatrixAt(i, piece.matrix)
    }
    pieces.instanceMatrix.needsUpdate = true
  }
}

// A six-armed snowflake inlaid in the drift. Keep its core legible on
// bright snow, with just a soft pulse of light around it.
function snowflake(parent) {
  const shape = new T.Shape()
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6
    function point(r, w, first = false) {
      const x = r * cos(a) - w * sin(a),
        y = r * sin(a) + w * cos(a)
      if (first) shape.moveTo(x, y)
      else shape.lineTo(x, y)
    }
    point(0.064, -0.034, i === 0)
    for (const [r, w] of [
      [0.19, -0.028],
      [0.27, -0.12],
      [0.315, -0.09],
      [0.265, -0.025],
      [0.4, 0],
      [0.265, 0.025],
      [0.315, 0.09],
      [0.27, 0.12],
      [0.19, 0.028],
      [0.064, 0.034],
    ])
      point(r, w)
  }
  const mark = group(parent, 'Snowflake', 0, 0.019, 0)
  mark.rotation.x = -PI / 2
  const core = new T.MeshBasicMaterial({ color: 0xffffcf, toneMapped: false })
  const halo = new T.MeshBasicMaterial({
    color: 0x204a86,
    map: sharedGlow(),
    transparent: true,
    depthWrite: false,
  })
  mesh(mark, new T.PlaneGeometry(2.12, 2.12), halo)
  mesh(mark, new T.ShapeGeometry(shape), core, 0, 0, 0.005)
  const light = radiance(mark, 0x7afaff, 1.65, 0, 0, 0.06)
  return { mark, light }
}

function buildSnowman(root, maps, { tick, onTap }) {
  const patch = group(root, 'Snow patch', snowPatch.x, 0.47, snowPatch.z)
  const snow = finishMaterial(maps, 'snow', { normalScale: new T.Vector2(0.52, 0.52) })
  const drift = new T.SphereGeometry(1, 36, 16)
  const { position, uv } = drift.attributes
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, 0.5 + 0.45 * position.getX(i), 0.5 + 0.45 * position.getZ(i))
  mesh(patch, drift, snow, 0, -0.23, 0).scale.set(1.07, 0.23, 1.13)
  const { mark, light } = snowflake(patch)
  const shadow = mesh(
    patch,
    new T.PlaneGeometry(1.64, 1.64),
    new T.MeshBasicMaterial({ map: sharedGlow(), transparent: true, depthWrite: false, color: 0x12264d }),
    0,
    0.006,
    0,
  )
  shadow.rotation.x = -PI / 2
  const scatter = debris(patch, maps, false)
  const balls = []
  const red = 0xed2139,
    coal = 0x241934
  const bead = new T.SphereGeometry(1, 12, 8)
  for (const [name, y, r] of [
    ['Base', 0.41, 0.54],
    ['Body', 1.06, 0.429],
    ['Head', 1.64, 0.352],
  ]) {
    const ball = group(patch, 'Snowman ' + name, 0, y, 0)
    mesh(ball, new T.SphereGeometry(r, 28, 20), snow).scale.y = 0.94
    balls.push(ball)
  }
  const [, body, head] = balls
  // Tip the face upward so the carrot and smile read in Table and Overhead.
  head.rotation.set(-0.73, -0.52, 0.09, 'YXZ')
  const face = landscape(maps)
  for (const side of [-1, 1]) {
    face.part(bead, 'basalt', side * 0.127, 0.067, 0.32, 0.039, 0.046, 0.035, 0, 0, 0, coal)
    face.part(bead, 'snow', side * 0.127 - 0.01, 0.081, 0.35, 0.011, 0.011, 0.01)
    face.part(bead, 'linen', side * 0.2, -0.041, 0.281, 0.048, 0.029, 0.016, 0, side * 0.59, 0, 0xff8190)
  }
  for (let i = -2; i <= 2; i++) {
    face.part(
      bead,
      'basalt',
      0.057 * i,
      -0.138 + 0.011 * i * i,
      0.321 - 0.002 * i * i,
      0.021,
      0.021,
      0.021,
      0,
      0,
      0,
      coal,
    )
  }
  face.part(
    new T.ConeGeometry(1, 1, 12),
    'linen',
    -0.035,
    -0.022,
    0.481,
    0.07,
    0.33,
    0.07,
    1.6,
    -0.24,
    0,
    0xff911d,
  )
  // Ribbed wool cap with a folded cuff and pompom.
  face.part(bead, 'linen', 0, 0.232, -0.035, 0.35, 0.31, 0.35, 0, 0, 0, red)
  for (let i = 0; i < 32; i++) {
    const a = (i * tau) / 32
    face.part(
      bead,
      'linen',
      0.336 * cos(a),
      0.176,
      0.336 * sin(a),
      0.055,
      0.079,
      0.055,
      0,
      a,
      0,
      i % 4 === 0 ? 0xfff4cb : red,
    )
  }
  face.part(bead, 'snow', 0.064, 0.56, -0.072, 0.12, 0.12, 0.12)
  face.finish(head)
  const coat = landscape(maps)
  for (let i = -1; i <= 1; i++)
    coat.part(bead, 'basalt', 0, i * 0.155, 0.431 - 0.03 * i * i, 0.046, 0.046, 0.043, 0, 0, 0, coal)
  const twig = new T.CylinderGeometry(0.68, 1, 1, 7)
  for (const side of [-1, 1]) {
    coat.part(twig, 'bark', side * 0.641, 0.12, 0, 0.043, 0.72, 0.043, 0, 0, -side * 1.18)
    coat.part(twig, 'bark', side * 0.83, 0.307, 0, 0.028, 0.3, 0.028, 0, 0, -side * 0.25)
    coat.part(twig, 'bark', side * 0.93, 0.144, 0, 0.024, 0.2, 0.024, 0, 0, side * 1.07)
  }
  coat.finish(body)
  const scarf = landscape(maps)
  scarf.part(new T.TorusGeometry(0.307, 0.087, 10, 36), 'linen', 0, 0.307, 0, 1, 1, 1, PI / 2, 0, 0, red)
  for (let i = 0; i < 8; i++)
    scarf.part(
      bead,
      'linen',
      0.24 + 0.025 * i,
      0.309 - i * 0.07,
      0.272 + 0.046 * sin(0.5 * i),
      0.098,
      0.071,
      0.054,
      0,
      0,
      0.31,
      i === 5 || i === 7 ? 0xffedb5 : red,
    )
  const wrap = group(body, 'Striped scarf', 0, 0, 0)
  scarf.finish(wrap)

  let stage = 0,
    age = Infinity
  function tap() {
    stage = (stage + 1) % 4
    age = 0
  }
  onTap(patch, 0.94, 0.28, tap)
  // A second target keeps the head clickable from shallow angles.
  onTap(head, 0.6, 0, tap)
  tick.push((t, dt, elapsed) => {
    age += elapsed
    const pop = pulse(age, 0.46)
    for (const [i, ball] of balls.entries()) {
      ball.visible = i < stage
      const current = stage === i + 1
      const size = current ? 0.12 + 0.88 * smoothstep(age, 0, 0.23) + 0.14 * pop : 1
      ball.scale.set(size, size * (1 - 0.1 * pop), size)
    }
    wrap.visible = stage === 3
    wrap.rotation.y = 0.055 * sin(t * 2.8)
    shadow.visible = stage > 0
    mark.visible = !stage && age > 0.45
    light.material.opacity = 0.31 + 0.14 * sin(t * 2.7)
    mark.scale.setScalar(1 + 0.036 * sin(2.7 * t))
    scatter(stage === 0 ? age : Infinity)
  })
}

function fallingIce(root, maps, { tick, onTap }) {
  const ledge = group(root, 'Icicle ledge', overhang.x, 0, overhang.z)
  const hook = group(ledge, 'Hanging icicle', 0, 2.08, 0.23)
  // A skewed, faceted taper projects out from the lip, visible from above.
  const profile = [
    [0, 0],
    [0.24, 0],
    [0.296, -0.12],
    [0.24, -0.32],
    [0.223, -0.4],
    [0.24, -0.46],
    [0.158, -0.71],
    [0.134, -0.94],
    [0.088, -1],
    [0, -1.55],
  ]
  const geometry = new T.LatheGeometry(
    profile.map(([r, h]) => new T.Vector2(r, -h)),
    7,
  )
  geometry.rotateX(PI)
  const ice = finishMaterial(maps, 'ice', { roughness: 0.76, envMapIntensity: 0.96, flatShading: true })
  const shard = mesh(hook, geometry, ice)
  const glow = radiance(hook, 0x87faff, 1.2, 0, -1.48, 0)
  const fracture = emit(new T.MeshBasicMaterial({ color: 0xe5ffff }), 6, 0x4feaff)
  const cracks = []
  for (let j = 0; j < 3; j++) {
    const points = []
    for (let i = 0; i <= 14; i++) {
      const a = (i * PI) / 7
      const r = [0.25, 0.234, 0.157][j]
      points.push(new T.Vector3(r * cos(a), -0.26 - 0.22 * j + 0.048 * sin(5 * a + j), r * sin(a)))
    }
    cracks.push(mesh(hook, new T.TubeGeometry(new T.CatmullRomCurve3(points), 28, 0.011, 4), fracture))
  }
  const landing = group(ledge, 'Icicle landing', 0.74, 0.16, 1.73)
  const shatter = debris(landing, maps, true)
  const target = group(ledge, 'Icicle target', 0.37, 1.52, 0.79)
  let hits = 0,
    age = Infinity
  const impact = 0.48,
    thaw = impact + 2,
    ready = thaw + 0.86
  onTap(target, 0.98, 0, () => {
    if (hits === 4) return
    hits++
    age = 0
  })
  tick.push((t, dt, elapsed) => {
    age += elapsed
    if (hits === 4 && age >= ready) hits = 0
    const broken = hits === 4
    const fall = broken && age < impact ? age / impact : 0
    const shake = hits ? (0.055 + 0.043 * hits) * Math.exp(-age * 4.5) * sin(32 * age) : 0
    const growth = broken && age >= impact ? smoothstep(age, thaw, ready) : 1
    target.visible = !broken
    hook.visible = growth > 0
    hook.scale.set(Math.sqrt(growth), growth, Math.sqrt(growth))
    hook.position.set(0.26 * fall, 2.08 - 1.24 * fall * fall, 0.23 + 0.19 * fall)
    hook.rotation.set(-0.74 - 0.25 * fall + shake * 0.36, 0, 0.61 + shake, 'ZXY')
    shard.rotation.y = shake * 0.67
    for (const [i, crack] of cracks.entries()) crack.visible = i < hits && growth === 1
    const flash = pulse(age, 0.42)
    glow.material.opacity = 0.46 + 0.19 * sin(t * 3.4) + flash * 0.55
    ice.emissive.setHex(0x2382bf).multiplyScalar(0.54 + flash * 1.2 + 0.48 * (1 - growth))
    shatter(broken ? age - impact : Infinity)
  })
}

export function frostfallProps(parent, maps, effects) {
  buildSnowman(parent, maps, effects)
  fallingIce(parent, maps, effects)
}
