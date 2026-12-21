import * as T from 'three'
import { mesh, radiance } from './paint.js'
import { ash, chalk, lead, gilt, hoop, bead, turned, rail } from './ghostlight-stonework.js'

const { cos, sin, PI, sqrt } = Math
const tau = PI * 2

// Closed cross-sections for the stone drapery and each flight feather.
// The fold and taper are part of the silhouette at every camera angle.
function carve(cols, rows, point) {
  const g = new T.PlaneGeometry(1, 1, cols, rows)
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      g.attributes.position.setXYZ(j * (cols + 1) + i, ...point((i * tau) / cols, j / rows))
    }
  g.computeVertexNormals()
  return g
}

function wing(f, s) {
  // Three overlapping rows grow from the shoulder. Long primaries
  // sweep up at the ends, short coverts curl over their roots.
  for (let layer = 0; layer < 3; layer++) {
    const count = 12 - layer
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1)
      const high = (1 - u) ** 1.64
      const startX = 0.13 + 0.52 * (1 - u),
        startY = 1.72 + 0.66 * (1 - u)
      const span = (1 - layer * 0.254) * (1.15 - 0.53 * u + 0.16 * sin(u * PI))
      const rise = (1 - layer * 0.36) * (0.94 * high - 0.97 * u + 0.16)
      const curl = 0.15 + 0.16 * high
      const feather = carve(10, 12, (a, t) => {
        const w = (0.124 + layer * 0.016) * sin(PI * t) ** 0.68 * (1.26 - 0.64 * t)
        const dy = rise + curl * (2 * t - 1)
        const n = (w * sin(a)) / sqrt(span * span + dy * dy)
        const x = startX + t * span + 0.055 * layer
        const y = startY + rise * t - curl * t * (1 - t)
        const z = -0.21 - 0.32 * t + 0.17 * sin(PI * t) + layer * 0.103 - 0.068 * u - 0.59 * rise * t
        return [s * x - n * dy, y + s * n * span, z + w * (0.53 * cos(a) + 0.21 * cos(a * 3))]
      })
      f(feather, layer === 0 ? 0xb4c5dd : layer === 1 ? 0xded9c9 : 0xfff6dc, 0, 0, 0, 1, 1, 1, 0, 'plaster')
    }
  }
  const ridge = rail(
    [
      [0.16, 1.91, 0],
      [0.39, 2.24, 0.01],
      [0.67, 2.5, -0.07],
      [1.04, 2.64, -0.31],
      [1.42, 2.99, -0.726],
    ].map(([x, y, z]) => [s * x, y, z]),
    0.036,
  )
  f(ridge, gilt, 0, 0, 0, 1, 1, 1, 0, 'brass')
}

function mourner(f) {
  for (const s of [-1, 1]) wing(f, s)
  const robe = carve(60, 24, (a, t) => {
    const skirt = (1 - t) ** 3
    const fold = 0.047 * sin(13 * a + 4 * t) + 0.031 * sin(7 * a - 1.7 * t)
    const r = 0.22 + 0.42 * skirt + 0.136 * t ** 5 + fold * (1.15 - 0.57 * t)
    return [-sin(a) * r, 0.64 + t * 1.47, cos(a) * r * 0.85 + 0.093 * sin(4 * t)]
  })
  f(robe, 0xfff6ea, 0, 0, 0, 1, 1, 1, 0, 'plaster')
  // A pointed cowl curls around the shadowed face and down to the collar.
  const cowl = carve(44, 23, (a, t) => {
    const radius = (0.335 + 0.072 * sin(PI * t)) * (1 - T.MathUtils.smoothstep(t, 0.55, 1))
    const brow = Math.max(0, cos(a))
    const c = radius * cos(a) + 0.165 * brow ** 6 * (1 - t)
    return [radius * sin(a), 2.383 + c * 1.12 + 0.085 * t, 0.321 - 0.79 * t - 0.48 * c + 0.04 * sin(3 * a)]
  })
  f(cowl, 0xf9f2d6, 0, 0, 0, 1, 1, 1, 0, 'plaster')
  const collar = turned([
    [0.23, 1.93],
    [0.345, 2.054],
    [0.341, 2.136],
    [0.185, 2.281],
    [0.17, 2.37],
    [0, 2.4],
  ])
  f(collar, 0xd8d5bb, 0, 0, 0, 1, 1, 1, 0, 'plaster')
  f(hoop, gilt, 0, 2.102, 0.018, 0.333, 0.344, 0.234, 0, 'brass', 1.31)
  const face = turned([
    [0, -0.22],
    [0.072, -0.195],
    [0.16, -0.09],
    [0.191, 0.03],
    [0.17, 0.168],
    [0, 0.22],
  ])
  f(face, 0x42435d, 0, 2.38, 0.129, 1.33, 1.31, 1.05, 0, 'basalt', -0.49)
  for (const s of [-1, 1]) {
    f(bead, 0xffce71, s * 0.082, 2.441, 0.313, 0.052, 0.013, 0.018, 0.19 * s, 'glass')
    const sleeve = carve(32, 17, (a, t) => {
      const r = (0.14 + 0.066 * t * t) * T.MathUtils.smoothstep(t, -0.01, 0.19) * (1 + 0.15 * cos(6 * a))
      return [
        s * (0.196 + 0.224 * sin(PI * t) + 0.02 * t) + r * cos(a),
        2.014 - 0.36 * sin(PI * t * 0.75) + r * sin(a) - 0.24 * t * Math.max(0, -sin(a)),
        0.06 + t * 0.56 - 0.18 * r * sin(a),
      ]
    })
    f(sleeve, 0xdddcd9, 0, 0, 0, 1, 1, 1, 0, 'plaster')
    f(new T.SphereGeometry(1, 12, 8), chalk, s * 0.231, 1.766, 0.815, 0.091, 0.093, 0.19, 0, 'plaster')
  }
  f(hoop, gilt, 0, 2.434, -0.242, 0.517, 0.517, 0.64, 0, 'brass', -0.44)
  f(hoop, gilt, 0, 2.434, -0.242, 0.595, 0.595, 0.26, 0, 'brass', -0.44)
  for (let i = -5; i <= 5; i++) {
    const a = (i * PI) / 7
    f(
      bead,
      gilt,
      0.61 * sin(a),
      2.434 + 0.55 * cos(a),
      -0.242 - 0.26 * cos(a),
      0.042,
      i % 2 ? 0.085 : 0.159,
      0.037,
      -a,
      'brass',
    )
  }
  // A tilted offering bowl spilling into the lower pool.
  const cup = turned([
    [0, -0.17],
    [0.16, -0.105],
    [0.29, 0.02],
    [0.309, 0.105],
    [0.36, 0.14],
    [0.342, 0.17],
    [0.27, 0.11],
    [0, 0.06],
  ])
  f(cup, gilt, 0, 1.821, 0.819, 1, 1, 1, 0, 'brass', 0.46)
  f(
    turned([
      [0, 0],
      [0.298, 0.081],
      [0.293, 0.122],
      [0, 0.126],
    ]),
    0x1afacb,
    0,
    1.85,
    0.81,
    1,
    1,
    1,
    0,
    'glass',
    0.46,
  )
  f(bead, 0xaaffee, 0, 2.124, 0.842, 0.102, 0.158, 0.102, 0, 'glass')
}

// Use the same impact point for the three streams and the ripples.
// The flow follows the arc length of the spouts all the way to the water.
function spring(root, clock, x, z, yaw) {
  const flow = new T.Group()
  flow.position.set(x, 0, z)
  flow.rotation.y = yaw
  root.add(flow)
  const pool = mesh(
    flow,
    new T.CircleGeometry(1.482, 72),
    new T.ShaderMaterial({
      uniforms: { clock },
      vertexShader: `
     varying vec2 p;
     void main(){
       p=vec2(position.x,-position.y);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
     }`,
      fragmentShader: `
     varying vec2 p;
     uniform float clock;
     void main(){
       float d=length(p-vec2(0.0,0.866));
       float edge=length(p);
       float w=sin(d*33.0-clock*5.1+0.31*sin(p.x*31.0+clock));
       float ripples=pow(0.5+0.5*w,7.0)*exp(-2.5*d);
       float splash=exp(-d*11.0)*(0.74+0.26*sin(7.0*clock));
       float glints=sin(13.0*p.x+2.0*sin(9.0*p.y+clock)+clock)*cos(15.0*p.y-clock);
       vec3 c=mix(vec3(0.019,0.34,0.38),vec3(0.016,0.098,0.192),edge/1.6);
       c+=vec3(0.18,0.85,0.69)*(splash+0.46*ripples+0.097*glints+0.3*exp(-24.0*abs(edge-1.438)));
       gl_FragColor=vec4(c+splash,1.0);
     }`,
    }),
    0,
    0.465,
    0.48,
  )
  pool.rotation.x = -PI / 2
  pool.name = 'Mourner pool'
  const water = new T.ShaderMaterial({
    uniforms: { clock },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
     varying vec2 q;
     void main(){
       q=uv;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
     }`,
    fragmentShader: `
     uniform float clock;
     varying vec2 q;
     void main(){
       float vein=sin(q.x*22.0-9.0*clock+2.0*cos(q.y*18.85+clock*1.4));
       float white=0.27+0.17*vein+0.4*pow(q.x,6.0);
       gl_FragColor=vec4(vec3(0.13,0.81,0.92)+white,0.35+white);
     }`,
  })
  for (const s of [-1, 0, 1]) {
    const stream = rail(
      [
        [0.083 * s, 1.9, 0.93],
        [0.11 * s, 1.816, 1.19],
        [0.128 * s, 1.413, 1.295],
        [0.071 * s, 0.441, 1.346],
      ],
      s ? 0.036 : 0.078,
      22,
    )
    mesh(flow, stream, water)
  }
  radiance(flow, 0x1dfff1, 1.28, 0, 0.51, 1.346, 0.73)
  radiance(flow, 0x45ffe1, 1.59, 0, 2.04, 0.846, 0.79)
}

export function fountain({ facade, root, shadows, clock }) {
  const x = 11.17,
    z = 7.57,
    yaw = -0.26
  const f = facade(x, z, yaw)
  const basin = turned(
    [
      [0, -1.29],
      [1.27, -1.29],
      [1.48, -0.91],
      [1.52, -0.26],
      [1.75, -0.19],
      [1.75, 0.147],
      [1.58, 0.19],
      [1.64, 0.34],
      [1.676, 0.452],
      [1.673, 0.563],
      [1.483, 0.563],
      [1.46, 0.295],
      [0, 0.29],
    ],
    16,
  )
  f(basin, ash, 0, 0, 0.48, 1, 1, 1, 0, 'masonry')
  const curb = turned(
    [
      [1.67, 0.468],
      [1.72, 0.49],
      [1.73, 0.567],
      [1.68, 0.625],
      [1.462, 0.625],
      [1.42, 0.576],
      [1.44, 0.495],
    ],
    16,
  )
  f(curb, chalk, 0, 0, 0.48, 1, 1, 1)
  f(hoop, gilt, 0, 0.62, 0.48, 1.568, 1.568, 0.39, 0, 'brass', PI / 2)
  const base = turned(
    [
      [0, 0.302],
      [0.69, 0.42],
      [0.681, 0.56],
      [0.563, 0.634],
      [0.634, 0.718],
      [0, 0.725],
    ],
    12,
  )
  f(base, lead, 0, 0, 0, 1, 1, 1)
  shadows.push([x, 8, 1.96, 1.96, 0.96])
  mourner(f)
  spring(root, clock, x, z, yaw)
}
