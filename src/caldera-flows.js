import * as T from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { mesh, radiance } from './paint.js'
import { basalt, molten } from './caldera-materials.js'

const { smoothstep, lerp, pingpong } = T.MathUtils
const { abs, sin } = Math
const noise = new ImprovedNoise()

// Survey sections are [x, elevation, z, half width]. Closely spaced sections
// describe the lip and plunge of a fall. A common section keeps both banks
// attached to the current, even on the nearly vertical parts of the gorge.
function channel(parent, stone, clock, pressure, sections, outlet = false) {
  const rows = (sections.length - 1) * 9,
    cols = 32
  const curve = new T.CatmullRomCurve3(sections.map(([x, y, z]) => new T.Vector3(x, y, z)))
  const origin = sections[0]
  const seed = origin[0] + origin[2]
  const side = Math.sign(origin[0])
  const flow = new T.PlaneGeometry(1, 1, cols, rows)
  // End the rock at the brink. Only the current continues below the board.
  const points = curve.getPoints(rows)
  const brink = (p) => (outlet ? abs(p.x) - 13.53 : p.z - 8.38)
  const bankRows = points.findIndex((p) => brink(p) >= 0)
  const bank = new T.PlaneGeometry(1, 1, cols * 2, bankRows < 0 ? rows : bankRows)
  const geology = []
  let distance = 0
  for (let j = 0; j <= rows; j++) {
    const t = j / rows
    const p = points[j]
    if (j) distance += points[j - 1].distanceTo(p)
    const k = Math.min(Math.floor(j / 9), sections.length - 2)
    const width =
      lerp(sections[k][3], sections[k + 1][3], smoothstep(j / 9 - k, 0, 1)) *
      (0.92 + 0.23 * noise.noise(distance * 2.1, seed, 2.2))
    const edge = brink(p)
    const fall = smoothstep(edge, -0.4, 0)
    const start = smoothstep(distance, 0.21, origin[1] > 1 ? 1.32 : 0.61)
    const end = smoothstep((1 - t) * sections.length, 0, 1.14)
    const cross = outlet ? -side : 1
    const crossPoint = (offset) => (outlet ? [p.x, p.z + offset * cross] : [p.x + offset, p.z])
    for (let i = 0; i <= cols; i++) {
      const u = (i * 2) / cols - 1
      const [x, z] = crossPoint(u * width)
      const lip = (0.019 * sin(13 * u + seed + distance) + 0.014 * sin(21 * u + distance * 4)) * (0.5 + fall)
      const y = p.y + lip - 0.079 * u * u
      const n = j * (cols + 1) + i
      flow.attributes.position.setXYZ(n, x, y, z)
      flow.attributes.uv.setXY(n, u, distance)
    }

    if (bankRows >= 0 && j > bankRows) continue
    const spur = noise.noise(p.z * 1.34, 0.57, seed)
    const outer = 12.78 + 0.19 * spur - 0.99 * smoothstep(p.z, 6.85, 8.38)
    const inner = 10.12 + 0.34 * spur - 0.37 * smoothstep(p.z, 6.5, 7.94)
    // Cut one continuous V-shaped bed. Outcrops are folds of the same surface,
    // with short, sharp cross faults and longer ridges along the current.
    for (let i = 0; i <= 2 * cols; i++) {
      const u = i / cols - 1,
        f = abs(u),
        sign = Math.sign(u)
      const limit = outlet
        ? 1.07
        : Math.max(width + 0.22, sign * side > 0 ? outer - abs(p.x) : abs(p.x) - inner)
      const offset = sign * (f < 0.24 ? (width * f) / 0.24 : lerp(width, limit, (f - 0.24) / 0.76))
      const [x, z] = crossPoint(offset)
      const n = noise.noise(x * 2.5, z * 1.65, seed)
      const grain = noise.noise(7 * x, 6 * z, seed + 0.53)
      const fault = abs(sin(x * 6.18 + z * 2.61 + n * 2.87 + grain * 0.38))
      const rib = 1 - abs(noise.noise(x * 2.76 + 0.8 * n, z * 1.27, seed + 4)) * 1.65
      const height = noise.noise(x * 0.73, z * 0.58, 2.23)
      const peak =
        (0.21 + 0.33 * rib + 0.31 * n + 0.18 * grain + 0.21 * fault) * (outlet ? 0.64 : 0.74 + 1.02 * height)
      const ramp = smoothstep(f, 0.16, 0.43)
      const shoulder = 1 - smoothstep(f, 0.36 + n * 0.28, 0.93 + grain * 0.11)
      const bed = p.y - 0.098 + Math.max(0.13, peak) * ramp + 0.066 * grain
      const lipSupport =
        smoothstep(distance, 0.16, origin[1] > 1 ? 0.72 : 0.51) * (1 - smoothstep(f, 0.23, 0.53))
      const y = lerp(-0.065, bed, Math.max(lipSupport, start) * end * shoulder * (1 - fall))
      const index = j * (2 * cols + 1) + i
      bank.attributes.position.setXYZ(index, x, y, z)
      bank.attributes.uv.setXY(index, pingpong(0.7 * x + z * 0.36), pingpong(y * 0.7 + z * 0.41))
      const crack = (1 - smoothstep(fault, 0.03, 0.22)) * (0.63 + 0.43 * grain) * shoulder
      geology.push(crack, distance * 0.21, 1.1 * (1 - ramp) + crack * 0.53)
    }
  }
  bank.setAttribute('geology', new T.Float32BufferAttribute(geology, 3))
  bank.computeVertexNormals()
  mesh(parent, bank, stone).name = 'Basalt gorge'
  const current = mesh(parent, flow, molten(clock, pressure, seed, true))
  current.name = outlet ? 'Side spill' : sections.at(-1)[1] < 0 ? 'Front spill' : 'Lava fall'
  current.renderOrder = 1
}

// Flickers rising from the plunge pools and heavy beads below the four
// lips share one draw call. Falling beads start in the sheet and accelerate
// past its ragged ends, shrinking and cooling before they disappear.
function spray(parent, clock, sources) {
  const positions = [],
    motion = []
  for (const [x, y, z, dx, dz] of sources) {
    for (let i = 0; i < 24; i++) {
      const phase = i * 2.4 + x
      positions.push(x + 0.19 * sin(phase), y, z + 0.19 * sin(phase * 3.71))
      motion.push(dx, dz, i / 24, 0.5 + 0.5 * sin(phase * 2.13))
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('motion', new T.Float32BufferAttribute(motion, 4))
  const sparks = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: { clock },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float clock;
      attribute vec4 motion;
      varying float life,fall;
      void main(){
        fall=step(0.1,length(motion.xy));
        float speed=0.88+0.63*motion.w;
        life=fract(speed*clock+motion.z);
        vec3 p=position;
        vec2 drift=vec2(sin(motion.z*73.0),cos(motion.z*95.0));
        p.xz+=life*(motion.xy*(0.53+motion.w*0.22)+drift*0.21);
        float arc=(1.0-life)*life*(0.44+motion.w*1.34);
        p.y+=mix(arc,-life*(1.1+life*1.54),fall);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
        gl_PointSize=(24.0+108.0*motion.w)*sin(life*3.14159)/gl_Position.w;
      }`,
      fragmentShader: `
      varying float life,fall;
      void main(){
        vec2 q=gl_PointCoord*2.0-1.0;
        q.x*=1.0+fall*1.11;
        float r=length(q);
        float alpha=(1.0-smoothstep(0.52,1.0,r))*sin(3.14159*life);
        gl_FragColor=vec4(1.0,0.13+0.81*(1.0-life)*(1.0-r),0.051,alpha);
      }`,
    }),
  )
  sparks.frustumCulled = false
  sparks.renderOrder = 2
  parent.add(sparks)
}

export function lavaFlows(parent, maps, clock, west, east) {
  spray(parent, clock, [
    [-13.96, -0.51, -2.46, -1, 0],
    [13.96, -0.51, 2.46, 1, 0],
    [-10.98, -0.51, 8.99, 0, 1],
    [10.36, -0.51, 8.99, 0, 1],
    [-11.29, 0.47, -3, 0, 0],
    [11.82, 0.76, -2.19, 0, 0],
    [11.22, 0.42, 1.94, 0, 0],
    [11.3, 0.43, 5.97, 0, 0],
  ])
  const idle = { value: 0 }
  const stone = basalt(maps, clock, idle)
  const run = (sections, pressure = idle, outlet = false) =>
    channel(parent, stone, clock, pressure, sections, outlet)

  // A short cataract in the west, and a longer, terraced run in the east.
  run(
    [
      [-11.84, 2.03, -5.42, 0.11],
      [-11.84, 2.08, -4.91, 0.2],
      [-11.81, 2.05, -4.66, 0.22],
      [-11.76, 1.88, -4.48, 0.24],
      [-11.7, 1.38, -4.29, 0.27],
      [-11.63, 1.19, -4.12, 0.32],
      [-11.47, 1.13, -3.85, 0.41],
      [-11.36, 1.04, -3.62, 0.33],
      [-11.31, 0.91, -3.46, 0.28],
      [-11.26, 0.52, -3.33, 0.32],
      [-11.23, 0.461, -3.1, 0.38],
      [-11.16, 0.37, -2.72, 0.19],
    ],
    west,
  )
  run(
    [
      [11.84, 1.81, -4.98, 0.12],
      [11.84, 1.86, -4.52, 0.19],
      [11.82, 1.83, -4.22, 0.23],
      [11.75, 1.68, -4.07, 0.24],
      [11.71, 1.36, -3.89, 0.26],
      [11.7, 1.28, -3.61, 0.33],
      [11.9, 1.22, -3.21, 0.46],
      [12.08, 1.17, -2.77, 0.29],
      [11.93, 1.1, -2.54, 0.22],
      [11.88, 0.84, -2.39, 0.26],
      [11.83, 0.78, -2.17, 0.31],
      [11.39, 0.73, -1.75, 0.53],
      [11.25, 0.71, -1.28, 0.49],
      [11.59, 0.68, -0.83, 0.37],
      [12.18, 0.65, -0.43, 0.34],
      [12.24, 0.63, 0.13, 0.39],
      [11.88, 0.58, 0.55, 0.52],
      [11.38, 0.55, 1.12, 0.38],
      [11.23, 0.52, 1.57, 0.28],
      [11.16, 0.38, 2.21, 0.19],
    ],
    east,
  )
  run([
    [11.16, 0.41, 2.66, 0.16],
    [11.19, 0.48, 3.34, 0.31],
    [11.48, 0.457, 3.8, 0.42],
    [11.93, 0.43, 4.19, 0.31],
    [11.86, 0.42, 4.67, 0.4],
    [11.57, 0.41, 5.05, 0.46],
    [11.31, 0.45, 5.47, 0.31],
    [11.26, 0.37, 6.18, 0.17],
  ])
  run([
    [-11.16, 0.4, -2.31, 0.16],
    [-11.18, 0.48, -1.62, 0.29],
    [-11.39, 0.45, -1.19, 0.42],
    [-11.89, 0.41, -0.78, 0.43],
    [-12.12, 0.39, -0.24, 0.29],
    [-12.07, 0.38, 0.13, 0.3],
    [-11.53, 0.36, 0.58, 0.54],
    [-11.04, 0.34, 1.11, 0.41],
    [-10.89, 0.33, 1.54, 0.33],
    [-11.22, 0.31, 2.06, 0.4],
    [-11.94, 0.28, 2.75, 0.56],
    [-12.08, 0.26, 3.37, 0.39],
    [-11.86, 0.25, 3.87, 0.29],
    [-11.47, 0.24, 4.31, 0.31],
    [-11.59, 0.23, 4.91, 0.54],
    [-11.98, 0.22, 5.5, 0.46],
    [-11.73, 0.21, 6.03, 0.49],
    [-11.11, 0.2, 6.76, 0.31],
    [-10.79, 0.19, 7.42, 0.53],
    [-10.94, 0.17, 8.06, 0.42],
    [-10.98, 0.188, 8.55, 0.31],
    [-10.98, 0.107, 8.78, 0.29],
    [-10.98, -0.31, 8.97, 0.26],
    [-10.96, -1.03, 9.09, 0.21],
    [-10.95, -2.12, 9.31, 0.17],
  ])
  run([
    [11.29, 0.39, 6.5, 0.11],
    [11.25, 0.48, 7.31, 0.29],
    [10.99, 0.37, 7.75, 0.31],
    [10.49, 0.22, 8.18, 0.4],
    [10.39, 0.18, 8.53, 0.33],
    [10.37, 0.107, 8.78, 0.31],
    [10.36, -0.4, 8.98, 0.27],
    [10.36, -1.26, 9.19, 0.24],
    [10.37, -2.09, 9.4, 0.19],
  ])
  for (const s of [-1, 1]) {
    const z = s * 2.46
    run(
      [
        [11.27 * s, 0.39, z, 0.13],
        [12.03 * s, 0.49, z, 0.28],
        [12.46 * s, 0.41, z + 0.13, 0.38],
        [12.8 * s, 0.34, z + 0.16, 0.42],
        [13.29 * s, 0.25, z, 0.33],
        [13.56 * s, 0.18, z, 0.34],
        [13.76 * s, 0.106, z, 0.32],
        [13.89 * s, -0.37, z, 0.28],
        [14.16 * s, -1.08, z, 0.26],
        [14.46 * s, -2.13, z, 0.19],
      ],
      idle,
      true,
    )
    radiance(parent, 0xff3909, 2.2, 13.7 * s, 0.09, z, 0.71)
  }
  for (const [x, y, z] of [
    [-11.36, 1.25, -3.92],
    [11.7, 1.35, -3.57],
    [11.84, 0.92, -2.17],
    [-10.97, 0.16, 8.6],
    [10.4, 0.18, 8.6],
  ]) {
    radiance(parent, 0xff5208, 2.05, x, y, z, 0.59)
  }
}
