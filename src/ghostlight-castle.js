import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { banners } from './ghostlight-banners.js'
import { garden } from './ghostlight-garden.js'
import { churchMist } from './ghostlight-light.js'
import { mesh, radiance } from './paint.js'

const { sin, cos, PI } = Math
const tau = PI * 2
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
const shaft = new T.LatheGeometry(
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
  ].map(([x, y]) => new T.Vector2(x, y)),
  10,
)
const finial = new T.LatheGeometry(
  [
    [1, 0],
    [0.93, 0.08],
    [0.68, 0.11],
    [0.72, 0.16],
    [0.27, 0.65],
    [0.36, 0.7],
    [0.15, 0.76],
    [0, 1],
  ].map(([x, y]) => new T.Vector2(x, y)),
  8,
)

// All panes and lantern flames share one luminous mesh. Grain and a
// traveling sweep of light stay in the local coordinates of the castle.
function glazing(root, clock) {
  const points = [],
    colors = [],
    indices = []
  const v = new T.Vector3(),
    color = new T.Color()
  function glass(shape, tint, x, y, z, w, h, d, yaw, roll) {
    const start = points.length / 3
    const p = shape.attributes.position
    const rotation = new T.Euler(0, yaw, roll, 'YXZ')
    color.set(tint)
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i) * w, p.getY(i) * h, p.getZ(i) * d).applyEuler(rotation)
      points.push(v.x + x, v.y + y, v.z + z)
      colors.push(color.r, color.g, color.b)
    }
    if (shape.index) for (const i of shape.index.array) indices.push(start + i)
    else for (let i = 0; i < p.count; i++) indices.push(start + i)
  }
  function finish() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    const glass = mesh(
      root,
      geo,
      new T.ShaderMaterial({
        uniforms: { clock },
        vertexColors: true,
        side: T.DoubleSide,
        vertexShader: `
       varying vec3 p,tint;
       void main(){
         p=position;
         tint=color;
         gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
       }`,
        fragmentShader: `
       varying vec3 p,tint;
       uniform float clock;
       void main(){
         float shimmer=0.62+0.2*sin(dot(p,vec3(3.3,4.8,1.7))-clock*1.4);
         float grit=fract(sin(dot(floor(p*44.0),vec3(77.3,28.9,34.7)))*2358.4);
         vec2 uv=vec2(p.x+p.z,p.y);
         vec2 lead=abs(fract(vec2(uv.x*6.2+uv.y*4.0,uv.x*6.2-uv.y*4.0))-0.5);
         float crossbar=smoothstep(0.39,0.49,max(lead.x,lead.y));
         vec3 light=tint*(shimmer+grit*0.45)*(0.44+0.41*sin(p.y*3.0))*(1.0-crossbar*0.66);
         light+=tint*tint*0.32;
         gl_FragColor=vec4(light,1.0);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`,
      }),
    )
    glass.name = 'Ghostlight stained glass'
  }
  return { glass, finish }
}

export function castle(part, root, random, effects) {
  const clock = { value: 0 }
  effects.tick.push((t) => (clock.value = t))
  const { glass, finish } = glazing(root, clock)
  const shadows = []
  // Lay out each bay facing along its own positive z, then batch all
  // transformed stonework, lead, slate and vegetation by material.
  function facade(x, z, yaw = 0) {
    const c = cos(yaw),
      s = sin(yaw)
    return (shape, tint, u, y, v, w, h, d, roll = 0, texture = 'granite', pitch = 0) => {
      const px = x + c * u + s * v,
        pz = z - s * u + c * v
      if (texture === 'glass') glass(shape, tint, px, y, pz, w, h, d, yaw, roll)
      else part(shape, texture, px, y, pz, w, h, d, pitch, yaw, roll, tint)
    }
  }
  function lancet(f, x, y, z, w, h, tint, split = false) {
    f(pane, lead, x, y - 0.035, z, w * 1.32, h * 1.1, 0.086)
    f(pane, iron, x, y, z + 0.046, w * 1.13, h * 1.04, 0.04)
    f(pane, tint, x, y + 0.02, z + 0.07, w, h, 0.028, 0, 'glass')
    f(box, chalk, x, y - 0.02, z + 0.05, w * 1.36, 0.054, 0.17)
    if (split) {
      f(box, iron, x, y + h * 0.36, z + 0.094, 0.045, h * 0.72, 0.06)
      f(hoop, iron, x, y + h * 0.76, z + 0.097, w * 0.19, w * 0.19, w * 0.31)
      for (const s of [-1, 1])
        f(vault, iron, x + s * w * 0.25, y + h * 0.52, z + 0.092, w * 0.5, h * 0.19, 0.055)
    }
    for (const k of [0.24, 0.53]) f(box, iron, x, y + h * k, z + 0.088, w, 0.021, 0.04)
  }
  function rose(f, x, y, z, r) {
    for (const [scale, color, offset] of [
      [1.09, ash, 0],
      [1, iron, 0.04],
      [0.94, gilt, 0.07],
      [0.28, gilt, 0.14],
    ])
      f(
        hoop,
        color,
        x,
        y,
        z + offset,
        r * scale,
        r * scale,
        r * 1.28,
        0,
        color === gilt ? 'brass' : 'granite',
      )
    f(post, iron, x, y, z - 0.064, r, 0.12, r, 0, 'basalt', PI / 2)
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12
      f(
        petal,
        i % 3 ? aqua : ice,
        x + sin(a) * r * 0.23,
        y + cos(a) * r * 0.23,
        z + 0.023,
        r * 0.3,
        r * 0.63,
        0.049,
        -a,
        'glass',
      )
      f(hoop, ash, x + sin(a) * r * 0.704, y + cos(a) * r * 0.704, z + 0.068, r * 0.162, r * 0.162, r * 0.37)
      f(
        bead,
        gold,
        x + sin(a) * r * 0.71,
        y + cos(a) * r * 0.71,
        z + 0.108,
        r * 0.048,
        r * 0.074,
        r * 0.04,
        -a,
        'glass',
      )
    }
    f(bead, aqua, x, y, z + 0.1, r * 0.24, r * 0.24, r * 0.17, 0, 'glass')
  }
  function pier(f, x, z, h, w) {
    f(box, ash, x, h * 0.46, z, w, h * 0.98, w, 0, 'masonry')
    for (const m of [-1, 1])
      f(shaft, chalk, x + m * w * 0.38, 0.12, z + w * 0.48, w * 0.16, h * 0.87, w * 0.16)
    for (const [k, scale] of [
      [0.07, 1.4],
      [0.52, 1.15],
      [0.88, 1.1],
      [0.97, 1.33],
    ])
      f(box, chalk, x, k * h, z, w * scale, 0.11, w * scale)
    f(finial, ash, x, h, z, w * 0.59, w * 2.23, w * 0.59)
  }
  function tower(x, z, r, h, roof, phase) {
    const n = 8
    const place = facade(x, z, PI / 8)
    const drum = new T.CylinderGeometry(1, 1, 1, n, 1, false)
    place(drum, ash, 0, h / 2 - 0.03, 0, r, h, r, 0, 'masonry')
    shadows.push([x, z, r * 1.52, r * 1.43, 0.94])
    for (const [k, radius, dy] of [
      [0.055, 1.12, 0.32],
      [0.12, 1.08, 0.095],
      [0.46, 1.06, 0.11],
      [0.5, 1.03, 0.06],
      [0.9, 1.04, 0.1],
      [0.95, 1.14, 0.18],
      [1, 1.17, 0.095],
    ]) {
      place(drum, k === 0.95 ? lead : chalk, 0, k * h, 0, r * radius, dy, r * radius)
    }
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n
      const f = facade(x, z, a)
      lancet(f, 0, h * 0.56, r * 0.924, r * 0.35, h * 0.285, (i + phase) % 3 === 0 ? gold : aqua)
      f(shaft, chalk, r * 0.355, h * 0.13, r * 0.89, 0.104, h * 0.77, 0.104)
      f(box, lead, 0, h * 0.89, r * 0.966, r * 0.26, 0.31, 0.22)
      if (i % 2 === 0) lancet(f, 0, h * 0.19, r * 0.925, r * 0.17, h * 0.19, ice)
      if (!roof) {
        f(box, ash, 0, h + 0.24, r * 0.94, r * 0.52, 0.42, r * 0.31, 0, 'masonry')
        f(box, chalk, 0, h + 0.464, r * 0.94, r * 0.57, 0.08, r * 0.37)
      }
    }
    if (!roof) return
    const shape = (t) => r * (1.13 * (1 - t) ** 1.53 + 0.044)
    for (let i = 0; i < 11; i++) {
      const a = i / 11,
        b = (i + 1) / 11
      const tile = new T.CylinderGeometry(shape(b), shape(a) + 0.042, roof / 11 + 0.04, 8, 1, true)
      place(tile, i % 2 ? slate : 0x455575, 0, h + (roof * (a + b)) / 2, 0, 1, 1, 1, 0, 'tile')
    }
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) * tau) / n
      const f = facade(x, z, a)
      f(finial, lead, 0, h - 0.17, r * 1.01, 0.146, 0.86, 0.146)
      if (i % 2 === 0) {
        f(gable, ash, 0, h + 0.14, r * 0.87, r * 0.59, 0.65, r * 0.3)
        lancet(f, 0, h + 0.16, r * 1.025, 0.16, 0.31, gold)
      }
    }
    place(finial, gilt, 0, h + roof - 0.09, 0, 0.13, 0.71, 0.13, 0, 'brass')
    place(bead, gold, 0, h + roof + 0.13, 0, 0.086, 0.16, 0.086, 0, 'glass')
  }

  // West and east belfries have different crowns. The nearer towers
  // lose height toward the player so the outer cards remain readable.
  for (const s of [-1, 1]) {
    tower(s * 12.37, -7.95, 1.36, s < 0 ? 4.47 : 4.04, s < 0 ? 2.74 : 0, 1)
    tower(s * 3.17, -8.5, 1.015, 3.82, s < 0 ? 2.02 : 2.52, 0)
    tower(s * 13.49, s < 0 ? 0.54 : -0.35, 0.91, s < 0 ? 2.57 : 3.25, s < 0 ? 0 : 1.96, 1)
    tower(s * 12.78, 7.89, 1.14, s < 0 ? 1.28 : 1.67, 0, 1)
  }

  const gate = facade(0, -8.63)
  gate(box, ash, 0, 1.92, 0, 4.85, 3.92, 1.65, 0, 'masonry')
  gate(gable, ash, 0, 3.84, 0, 4.84, 1.56, 1.65, 0, 'masonry')
  for (const s of [-1, 1]) {
    gate(box, lead, s * 1.18, 4.66, 0, 2.98, 0.19, 2.05, -s * 0.575, 'basalt')
    gate(box, chalk, s * 1.18, 4.66, 1.04, 3, 0.12, 0.13, -s * 0.575)
    pier(gate, s * 1.95, 0.99, 4.09, 0.46)
    lancet(gate, s * 1.43, 0.72, 0.84, 0.34, 2.28, ice, true)
  }
  gate(finial, gilt, 0, 5.37, 0, 0.16, 0.83, 0.16, 0, 'brass')
  rose(gate, 0, 3.79, 0.98, 0.96)
  // Three successive archivolts, deep doors, studs, iron hinges and steps.
  gate(pane, iron, 0, 0.13, 0.86, 2.29, 2.83, 0.22, 0, 'basalt')
  gate(pane, 0x593c33, 0, 0.26, 1.001, 1.79, 2.34, 0.12, 0, 'oak')
  for (let j = 0; j < 3; j++) {
    const w = 2.63 - 0.25 * j
    gate(vault, j === 1 ? lead : chalk, 0, 1.49, 1.02 + 0.088 * j, w, 1.72 - 0.2 * j, 0.27)
    for (const s of [-1, 1])
      gate(shaft, j === 1 ? lead : chalk, s * w * 0.447, 0.22, 1.04 + j * 0.09, 0.137, 1.32, 0.137)
  }
  for (let i = -4; i <= 4; i++)
    gate(
      box,
      i === 0 ? aqua : iron,
      i * 0.18,
      1.15,
      1.07,
      0.023,
      1.65 - 0.14 * Math.abs(i),
      0.036,
      0,
      i === 0 ? 'glass' : 'brass',
    )
  for (const s of [-1, 1])
    for (const h of [0.68, 1.47]) {
      gate(box, gilt, s * 0.51, h, 1.11, 0.71, 0.08, 0.065, 0, 'brass')
      for (let j = 1; j < 5; j++) gate(bead, gold, s * j * 0.17, h, 1.15, 0.029, 0.029, 0.037, 0, 'glass')
    }
  for (let i = 0; i < 6; i++)
    gate(flagstone, chalk, 0, 0.29 - 0.054 * i, 1.26 + i * 0.14, 2.57 + i * 0.14, 0.12, 0.24)
  shadows.push([0, -8.45, 3.2, 1.72, 0.87])
  for (const s of [-1, 1]) {
    const rear = facade(s * 7.57, -8.64)
    rear(box, ash, 0, 1.19, 0, 7.6, 2.44, 1.31, 0, 'masonry')
    for (const h of [0.22, 1.87, 2.43]) rear(box, chalk, 0, h, 0, 7.59, 0.14, 1.49)
    for (let i = -2; i <= 2; i++) {
      const x = 1.4 * i
      lancet(rear, x, 0.37, 0.69, 0.76, 1.39, (s + i) % 3 ? aqua : gold, true)
      pier(rear, x + 0.7, 0.73, 2.57, 0.34)
    }
    for (let i = -5; i <= 5; i++) {
      rear(box, ash, i * 0.68, 2.65, 0.22, 0.4, 0.33, 0.97)
      rear(box, chalk, i * 0.68, 2.83, 0.22, 0.44, 0.067, 1.01)
    }
    const walk = facade(s * 13.63, 0, (-s * PI) / 2)
    walk(box, lead, 0, 0.12, 0, 15.5, 0.27, 1.79, 0, 'masonry')
    for (let i = 0; i < 35; i++) {
      walk(flagstone, i % 3 ? chalk : ash, (i - 17) * 0.44, 0.259, 0, 0.425, 0.06, 1.79)
    }
    for (let j = 0; j < 8; j++) {
      const x = (j - 3.5) * 1.76
      const h = 1.86 - 0.078 * s * j + 0.062 * sin(3 * j)
      if (j === 3 || j === 4) continue
      const broken = (s === 1 && j === 6) || (s === -1 && j === 1)
      for (const m of [-1, 1]) {
        const px = x + m * 0.78
        for (const z of [-0.49, 0.49]) walk(shaft, chalk, px, 0.22, z, 0.16, h, 0.16)
        walk(box, ash, px, h + 0.19, 0, 0.38, 0.19, 1.35)
      }
      if (broken) {
        for (const m of [-1, 1]) {
          walk(finial, chalk, x + m * 0.78, h + 0.35, 0.49, 0.16, 0.98, 0.16)
          walk(finial, ash, x + m * 0.78, h + 0.35, -0.49, 0.2, 0.75, 0.2)
        }
      }
      if (!broken) {
        for (const z of [-0.52, 0.52]) walk(vault, ash, x, h + 0.23, z, 1.78, 1.1, 0.27)
        walk(haunch, ash, x, h + 0.23, 0, 1.73, 1.11, 1.11, 0, 'masonry')
        for (const m of [-1, 1]) {
          walk(hoop, chalk, x + 0.61 * m, h + 1.022, 0.57, 0.146, 0.146, 0.38)
          walk(bead, aqua, x + 0.61 * m, h + 1.022, 0.59, 0.06, 0.105, 0.04, 0, 'glass')
        }
        walk(box, ash, x, h + 1.32, 0, 1.78, 0.17, 1.44)
        walk(box, chalk, x, h + 1.44, 0, 1.79, 0.09, 1.53)
        for (const m of [-1, 1]) walk(box, ash, x + m * 0.45, h + 1.61, -0.4, 0.46, 0.32, 0.49)
      }
      shadows.push([s * 13.58, s * x, 1.22, 1.59, 0.78])
    }
  }
  // The near wall is a broken balustrade. Its central breach leaves the
  // hand fan unobstructed. Lanterns mark the two ends of the old bridge.
  function brazier(x, z, y, r) {
    const f = facade(x, z)
    f(shaft, lead, 0, y, 0, r, 0.67, r)
    f(post, gilt, 0, y + 0.64, 0, r * 1.28, 0.09, r * 1.28, 0, 'brass')
    f(post, iron, 0, y + 0.76, 0, r * 1.17, 0.18, r * 1.17, 0, 'basalt')
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6
      f(finial, gilt, cos(a) * r, y + 0.77, sin(a) * r, r * 0.23, 0.39, r * 0.23, 0, 'brass')
      f(
        bead,
        0xffdd7a,
        cos(a) * r * 0.49,
        y + 0.92,
        sin(a) * r * 0.49,
        0.073,
        0.13 + 0.12 * random(),
        0.074,
        0,
        'glass',
      )
    }
    const halo = radiance(root, 0xff923e, 2.12, x, y + 1.04, z, 0.94)
    effects.tick.push((t) => {
      const k = 0.22 * sin(6.1 * t + x) + 0.12 * sin(9.4 * t + z) + 0.067 * sin(18 * t + z)
      halo.scale.setScalar(2.38 + k)
      halo.material.opacity = 0.81 + k * 0.38
    })
  }
  for (const s of [-1, 1]) {
    const front = facade(s * 8.44, 8.87)
    front(box, ash, 0, 0.12, 0, 7.38, 0.27, 0.94, 0, 'masonry')
    for (let i = 0; i < 20; i++) {
      const x = (i - 9.5) * 0.358
      front(shaft, chalk, x, 0.23, 0, 0.133, 0.48, 0.133)
    }
    for (let i = -3; i <= 3; i++) front(box, ash, i * 1.034, 0.75, 0, 1.02, 0.18, 0.68)
    for (const x of [-3.54, 0.16, 3.54]) {
      front(box, ash, x, 0.5, 0, 0.55, 1.04, 0.61, 0, 'masonry')
      front(box, chalk, x, 1.01, 0, 0.64, 0.14, 0.71)
    }
    brazier(s * 4.9, 8.87, 1.08, 0.18)
    brazier(s * 2.02, -7.04, 0.03, 0.22)
    for (const z of [-5.23, -1.11, 3.88, 6.72]) brazier(s * 12.69, z, 0.23, 0.163)
    // Votive candles and worn headstones tucked into the lower court.
    for (const [i, u] of [6.42, 7.21, 7.89, 10.2, 10.89].entries()) {
      const x = u * s
      const f = facade(x, 8.16 + 0.19 * sin(i * 5.8), s * 0.34 * cos(i * 2))
      const h = 0.49 + 0.45 * random()
      f(box, ash, 0, 0.104, 0, 0.63, 0.23, 0.45)
      f(pane, chalk, 0, 0.19, 0, 0.43, h, 0.172, 0.086 * sin(4 * i))
      f(pane, lead, 0, 0.26, 0.084, 0.32, h * 0.81, 0.046)
      f(hoop, gilt, 0, 0.21 + h * 0.59, 0.114, 0.086, 0.086, 0.18, 0, 'brass')
      for (let n = 0; n < 3; n++) {
        const dx = (n - 1) * 0.14,
          dy = 0.13 + 0.18 * random()
        f(post, 0xffd48d, dx, dy / 2 + 0.03, 0.39, 0.052, dy, 0.052, 0, 'plaster')
        f(bead, 0xffcb59, dx, dy + 0.09, 0.39, 0.034, 0.081, 0.034, 0, 'glass')
      }
      radiance(root, 0xff9b36, 1.32, x, 0.32, 8.59 + 0.19 * sin(i * 5.8), 0.82)
    }
    // Light spilling through the gallery and the larger chapel windows.
    for (let i = -2; i <= 2; i++) {
      radiance(root, (s + i) % 3 ? 0x26ffba : 0xff993c, 2.83, s * 7.57 + i * 1.4, 1.16, -7.78, 0.44)
    }
    const lamp = new T.PointLight(0xff953d, 4.89, 4.36)
    lamp.position.set(s * 2.02, 1.19, -6.81)
    root.add(lamp)
    effects.tick.push((t) => (lamp.intensity = 4.48 + 0.62 * sin(5.4 * t + s) + 0.39 * cos(12.6 * t)))
  }
  // Stagger the courses on the approach. The last few flags have
  // subsided into the fog below the end of the chains.
  for (let i = 0; i < 10; i++) {
    const stair = facade(0, 8.47 + 0.343 * i)
    const y = 0.055 - 0.12 * Math.max(0, i - 4)
    const stagger = i % 2
    const extent = i < 7 ? 3.23 : 3.19 - 0.44 * (i - 6)
    stair(box, lead, 0, y - 0.32, 0, extent * 2 - 0.21, 0.33, 0.34, 0, 'masonry')
    const count = 9 - stagger
    let left = -extent
    for (let k = 0; k < count; k++) {
      const right =
        k === count - 1 ? extent : -extent + (2 * extent * (k + 1 + 0.27 * sin(i * 3.2 + k * 6.1))) / count
      const sink = i < 6 ? 0.012 * random() : 0.027 * (i - 5) * random()
      const shift = i < 6 ? 0 : 0.052 * (i - 5) * sin(i + 2 * k)
      stair(
        flagstone,
        random() > 0.5 ? ash : chalk,
        (left + right) / 2,
        y - 0.13 - sink,
        shift,
        right - left - 0.009,
        0.28,
        0.348,
        sink * 1.4,
        'masonry',
        shift,
      )
      left = right
    }
  }
  for (const s of [-1, 1]) {
    const stone = facade(s * 3.66, 9.26)
    stone(box, ash, 0, 0.17, 0, 0.69, 0.36, 1.3, 0, 'masonry')
    stone(shaft, chalk, 0, 0.34, 0, 0.31, 1.12, 0.31)
    stone(post, lead, 0, 1.47, 0, 0.36, 0.13, 0.36)
    stone(finial, gilt, 0, 1.52, 0, 0.17, 0.66, 0.17, 0, 'brass')
    for (let i = 0; i < 22; i++) {
      const t = i / 21
      part(
        hoop,
        'brass',
        s * (3.66 - 0.67 * t),
        1.23 - 1.8 * t * t,
        9.27 + t * 2.17,
        0.092,
        0.062,
        0.13,
        i % 2 ? PI / 2 : 0,
        -1.29,
        -Math.atan(1.62 * t),
        0x8c9b8a,
      )
    }
  }
  const poles = []
  function standard(x, y, z, yaw, w, h, royal) {
    const f = facade(x, z, yaw)
    f(post, gilt, 0, y, 0, 0.038, w + 0.19, 0.038, PI / 2, 'brass')
    for (const m of [-1, 1]) f(bead, gilt, m * (w * 0.5 + 0.14), y, 0, 0.104, 0.082, 0.082, 0, 'brass')
    poles.push([x, y, z, yaw, w, h, royal])
  }
  for (const s of [-1, 1]) {
    standard(3.17 * s, 3.34, -7.28, 0, 0.88, 2.32, 1)
    standard(s * 11.61, 3.51, -6.7, -s * 0.57, 0.85, 1.97, 0)
    for (const z of [-2.61, 2.61]) {
      standard(s * 12.8, 3.19 - z * 0.078, z, (-s * PI) / 2, 0.73, 1.55, 1)
    }
    // The round tower tops carry a small brass compass of the order.
    for (const [x, z, h, r] of [
      [s * 12.78, 7.89, s < 0 ? 1.28 : 1.67, 1.14],
      [s < 0 ? -13.49 : 12.37, s < 0 ? 0.54 : -7.95, s < 0 ? 2.57 : 4.04, s < 0 ? 0.91 : 1.36],
    ]) {
      const deck = facade(x, z)
      deck(post, iron, 0, h + 0.064, 0, r * 0.73, 0.08, r * 0.73)
      for (const scale of [0.62, 0.42])
        deck(hoop, gilt, 0, h + 0.114, 0, r * scale, r * scale, 0.32, 0, 'brass', PI / 2)
      for (let j = 0; j < 8; j++) {
        const a = (j * PI) / 4
        part(
          bead,
          'brass',
          x + sin(a) * 0.31 * r,
          h + 0.118,
          z + cos(a) * 0.31 * r,
          0.086,
          0.06,
          r * (j % 2 ? 0.22 : 0.36),
          0,
          a,
        )
      }
      deck(bead, aqua, 0, h + 0.16, 0, 0.17, 0.29, 0.17, 0, 'glass')
      radiance(root, 0x35ffda, 1.7, x, h + 0.36, z, 0.61)
    }
  }
  banners(root, clock, poles)
  garden(part, root, glass, random, shadows)
  churchMist(root, clock)
  finish()
  const glow = radiance(root, 0x55ffd9, 3.93, 0, 3.79, -7.44, 0.38)
  effects.tick.push((t) => (glow.material.opacity = 0.36 + 0.12 * sin(1.2 * t)))
  return shadows
}
