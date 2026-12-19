import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { mesh, radiance } from './paint.js'
import { landscape } from './model-materials.js'
import { bridgeZ, channel, meadowHeight, millStream } from './mill-stream.js'
import { millPlants } from './mill-plants.js'
import { snowPatch, overhang } from './frostfall.js'
import { lavaBurst } from './playmat-effects.js'

const tau = Math.PI * 2
const { sin, cos } = Math
const block = new T.BoxGeometry()
const stonework = new RoundedBoxGeometry(1, 1, 1, 1, 0.065)
const pillar = new T.CylinderGeometry(1, 1, 1, 16)
const tower = new T.CylinderGeometry(0.64, 1, 1, 20)
const spire = new T.ConeGeometry(1, 1, 16)
const branch = new T.CylinderGeometry(0.36, 1, 1, 7)
const petal = new T.SphereGeometry(1, 6, 4)
const berry = new T.SphereGeometry(1, 9, 7)
const arch = new T.TorusGeometry(1, 0.14, 10, 32, Math.PI)
const ring = new T.TorusGeometry(1, 0.09, 8, 24)

// The same displacement at both sides of each UV seam keeps the mesh closed.
function sculpt(geo, fn) {
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(p.getX(i), p.getY(i), p.getZ(i)))
  geo.computeVertexNormals()
  return geo
}

const rocks = Array.from({ length: 6 }, (_, i) =>
  sculpt(new T.SphereGeometry(1, 12, 8), (x, y, z) => {
    const f =
      0.87 + 0.075 * sin(x * 5 + y * 4 + i) + 0.07 * cos(z * 8 - x * 6 + i) + 0.055 * sin(y * 17 + z * 4 + i)
    return [x * f, y * f + 0.09 * sin(x * 4 + i), z * f]
  }),
)

// A folded, drooping spray of leaves. Overlap several around a branch
// at different inclinations to keep the canopy full in overhead views.
const spray = sculpt(new T.PlaneGeometry(1, 1, 4, 5), (x, y) => {
  const t = y + 0.5
  return [x, t, 0.56 * t * t + 0.32 * x * x]
})

function ruins(part, parent) {
  for (const side of [-1, 1]) {
    const x = side * 11.35,
      z = side === 1 ? -5.76 : -1.75
    for (const sign of [-1, 1]) {
      const px = x + sign * 0.84
      part(stonework, 'masonry', px, 0.24, z, 0.68, 0.48, 0.78)
      part(tower, 'tracery', px, 1.05, z, 0.29, 1.68, 0.29)
      for (let j = 0; j < 8; j++) {
        const a = (j * tau) / 8
        part(pillar, 'granite', px + 0.21 * cos(a), 1.05, z + 0.21 * sin(a), 0.057, 1.27, 0.057)
      }
      part(stonework, 'tracery', px, 1.8, z, 0.68, 0.32, 0.68)
      part(spire, 'jade', px, 2.34, z, 0.27, 0.86, 0.27)
      for (const y of [0.48, 1.64, 1.93]) part(pillar, 'brass', px, y, z, 0.34, 0.066, 0.34)
      for (let j = 0; j < 5; j++)
        part(spray, 'ivy', px, 1.97, z + 0.24, 0.5, 0.7 + j * 0.085, 0.56, 2.45, sign * (j - 2) * 0.64)
    }
    part(arch, 'masonry', x, 1.87, z, 0.86, 1.19, 1.64)
    part(arch, 'granite', x, 1.87, z + 0.18, 0.82, 1.12, 0.66)
    part(arch, 'brass', x, 1.87, z + 0.24, 0.75, 1.06, 0.16)
    part(ring, 'brass', x, 2.45, z + 0.19, 0.36, 0.36, 0.45)
    for (let i = 0; i < 6; i++) {
      const a = (tau * i) / 6
      part(ring, 'granite', x + 0.2 * sin(a), 2.45 + 0.2 * cos(a), z + 0.2, 0.13, 0.13, 0.28)
    }
    part(stonework, 'tracery', x, 2.97, z + 0.18, 0.32, 0.55, 0.26)
    radiance(parent, 0x14ffbc, 1.64, x, 2.47, z + 0.29, 0.94)
    for (let i = 0; i < 7; i++)
      part(
        stonework,
        'granite',
        x - 0.06 * side * i,
        0.31 - 0.05 * i,
        z + i * 0.26,
        1.58,
        0.16,
        0.29,
        0,
        side * i * 0.045,
      )
    for (let i = 0; i < 7; i++) {
      const px = side * (11.32 + 0.51 * sin(i * 8)),
        pz = side * 4.93 + i * 0.37
      const h = 0.56 + 0.24 * cos(i * 7)
      part(stonework, 'tracery', px, h / 2, pz, 0.48, h, 0.22, 0, i, 0.17 * sin(i))
      part(rocks[i % 6], 'granite', px, h, pz, 0.25, 0.15, 0.14, 0, i)
    }
  }
}

function palm(part, x, y, z, s) {
  part(tower, 'bark', x, y + s * 0.45, z, 0.066 * s, s, 0.066 * s, 0, 0, 0.14)
  for (let j = 0; j < 10; j++) {
    const a = (tau * j) / 10
    part(
      spray,
      'palm',
      x - 0.07 * s,
      y + s * 0.93,
      z,
      s * 0.38,
      s * 0.55,
      s * 0.55,
      j % 2 ? 1.47 : 0.89,
      a,
      0.12 * sin(j),
    )
  }
}

function islands(part, parent, random, effects) {
  for (const [x, z, s] of [
    [-11.46, -5.7, 1.14],
    [-11.5, 0, 0.88],
    [11.32, 3.37, 1.02],
    [8.4, 7.16, 0.72],
    [-11.91, 6.07, 0.57],
    [5.4, -7.62, 0.63],
  ]) {
    part(rocks[1], 'sand', x, 0.06, z, 1.43 * s, 0.22 * s, s)
    part(rocks[3], 'moss', x, 0.18, z, 1.18 * s, 0.33 * s, s * 0.86)
    for (let j = 0; j < 24; j++) {
      const a = (j * tau) / 24,
        r = 0.17 + 0.15 * random()
      part(
        rocks[j % 6],
        j % 4 ? 'granite' : 'moss',
        x + 1.07 * s * sin(a),
        0.1,
        z + 0.66 * s * cos(a),
        r * s,
        r * s * (0.4 + random()),
        r * s,
        0,
        a,
      )
    }
    palm(part, x + 0.71 * s, 0.32 * s, z + 0.28 * s, 0.78 * s)
    palm(part, x - 0.68 * s, 0.32 * s, z - 0.12 * s, 1.06 * s)
    if (z < -5 && x < 0) {
      part(volcano, 'basalt', x, 0.18, z, 0.95, 1.42, 0.93)
      part(pillar, 'lava', x, 1.46, z, 0.26, 0.04, 0.26)
      radiance(parent, 0xff6a21, 2.4, x, 1.66, z)
      lavaBurst(parent, effects, x, 1.46, z, 0.69)
    } else if (s > 0.8) {
      part(tower, 'plaster', x, 0.87, z, 0.28, 1.18, 0.28)
      part(pillar, 'masonry', x, 0.44, z, 0.32, 0.36, 0.32)
      part(pillar, 'brass', x, 1.44, z, 0.28, 0.11, 0.28)
      part(pillar, 'linen', x, 1.62, z, 0.17, 0.29, 0.17)
      for (let i = 0; i < 8; i++)
        part(
          pillar,
          'brass',
          x + 0.18 * cos((i * tau) / 8),
          1.61,
          z + 0.18 * sin((i * tau) / 8),
          0.018,
          0.3,
          0.018,
        )
      part(spire, 'tile', x, 1.9, z, 0.33, 0.36, 0.33)
      radiance(parent, 0xffbf42, 1.2, x, 1.62, z + 0.18)
      for (const sign of [-1, 1]) {
        part(block, 'plaster', x + sign * 0.42, 0.57, z + 0.34, 0.31, 0.36, 0.31)
        part(spire, 'tile', x + sign * 0.42, 0.87, z + 0.34, 0.3, 0.28, 0.3)
      }
    }
  }
}

function streamBanks(part, random) {
  const pebble = new T.SphereGeometry(1, 6, 4)
  for (let i = 0; i < 480; i++) {
    const z = -7.74 + random() * 15.55
    const { x, width, level } = channel(z)
    const u = random() * 2 - 1
    const r = 0.046 + random() * 0.139
    part(
      pebble,
      i % 3 ? 'sand' : 'granite',
      x + u * width,
      level - 0.17 + 0.055 * u * u,
      z,
      r * 1.26,
      r * 0.75,
      r,
      0,
      i,
    )
  }
  // Stagger the two banks, breaking up the low shingle with mossy outcrops.
  for (const side of [-1, 1]) {
    for (let z = -7.7; z < 7.8;) {
      const { x, width, level } = channel(z)
      const r = 0.12 + 0.45 * random() ** 2
      const px = x + side * (width + r * 0.34)
      const h = r * (0.52 + random() * 0.39)
      if (px + r < -9.9 && Math.abs(z - bridgeZ) > 0.53) {
        const outcrop = rocks[Math.floor(random() * 6)]
        // Leave the flower bed below the bridge clear of tall boulders.
        if (side < 0 && z > 6.66) {
          part(outcrop, 'moss', px, level - 0.08, z, r, 0.19, r, 0, z)
        } else {
          part(outcrop, 'granite', px, level + 0.024, z, r, h, r * 1.14, 0, z, 0, 0xffeac2)
          if (r > 0.33) {
            part(
              rocks[1],
              'moss',
              px + side * r * 0.31,
              level + 0.48 * h,
              z,
              r * 0.72,
              h * 0.49,
              r * 0.89,
              0,
              z,
            )
            part(spray, 'ivy', px + side * r * 0.47, level + h * 0.54, z, r, r, r, 1.38, z)
          }
        }
      }
      z += r * 1.54 + random() * 0.32
    }
  }
  for (let i = 0; i < 9; i++) {
    const z = bridgeZ + 0.46 + i * 0.21
    const { x, width, level } = channel(z)
    const r = 0.145 + 0.052 * cos(i * 3.9)
    part(
      rocks[i % 6],
      i % 3 ? 'granite' : 'moss',
      x + width,
      level,
      z,
      r,
      r * 0.94,
      r * 1.4,
      0,
      i,
      0,
      0xffe7b7,
    )
    part(spray, 'ivy', x + width + 0.045, level + 0.06, z, 0.36, 0.26, 0.27, 1.18, i)
  }
  for (const end of [-7.78, 7.85]) {
    const { x, level } = channel(end)
    for (let i = -2; i <= 2; i++)
      part(
        rocks[i + 2],
        i % 2 ? 'moss' : 'granite',
        x + i * 0.33,
        level,
        end + 0.09 * sin(i),
        0.39,
        0.27 + 0.17 * cos(i),
        0.37,
        0,
        i,
      )
  }
  // A cambered footbridge at the old fence crossing.
  const z = bridgeZ
  const center = channel(z).x
  for (let i = -6; i <= 6; i++) {
    const x = center + i * 0.198
    const y = 0.42 - 0.005 * i * i
    part(block, 'oak', x, y, z, 0.189, 0.089, 0.8 + 0.027 * sin(i * 12), 0, 0.012 * sin(i), -0.05 * i)
    for (const side of [-1, 1]) {
      part(berry, 'brass', x, y + 0.043, z + side * 0.29, 0.018, 0.012, 0.018)
      if (i % 3) continue
      part(block, 'oak', x, y + 0.05, z + side * 0.36, 0.084, 0.84, 0.084)
      if (i < 6)
        part(
          block,
          'oak',
          x + 0.297,
          y + 0.408 - 0.015 * (i + 1.5),
          z + side * 0.36,
          0.62,
          0.068,
          0.092,
          0,
          0,
          -0.05 * (i + 1.5),
        )
    }
  }
}

function kitchenGarden(part) {
  // Water barrel with separate staves, hoops and a recessed water surface.
  const x = 10.24,
    z = -4.88
  for (let i = 0; i < 14; i++) {
    const a = (i * tau) / 14
    part(block, 'oak', x + 0.266 * sin(a), 0.39, z + 0.266 * cos(a), 0.117, 0.72, 0.054, 0, a)
  }
  for (const y of [0.21, 0.59, 0.71]) part(ring, 'brass', x, y, z, 0.302, 0.302, 0.31, Math.PI / 2)
  part(pillar, 'jade', x, 0.59, z, 0.249, 0.025, 0.249)
  for (const side of [-1, 1]) {
    const px = 10.99 + 0.67 * side
    part(block, 'oak', px, 0.39, -5.57, 0.72, 0.19, 0.3)
    for (let i = -2; i <= 2; i++) {
      part(spray, 'ivy', px + 0.12 * i, 0.49, -5.54, 0.33, 0.28, 0.32, 0.85, i)
      for (let k = 0; k < 5; k++) {
        const a = (tau * k) / 5
        part(
          petal,
          'linen',
          px + 0.12 * i + 0.039 * sin(a),
          0.59 + 0.04 * sin(i * 3.9) + 0.034 * cos(a),
          -5.43,
          0.033,
          0.048,
          0.018,
          -0.34,
          0,
          -a,
          i % 2 ? 0xff719a : 0xfff5d9,
        )
      }
      part(
        berry,
        'linen',
        px + 0.12 * i,
        0.59 + 0.04 * sin(i * 3.9),
        -5.41,
        0.023,
        0.023,
        0.021,
        0,
        0,
        0,
        0xffbd28,
      )
    }
  }
  // The path curves from the cottage door around the vegetable plot.
  for (let i = 0; i < 11; i++) {
    const x = 10.24 + 0.85 * cos(i * 0.61)
    const z = -5.19 + i * 0.48
    const px = Math.max(10.21 + 0.048 * sin(i * 8), x)
    part(rocks[i % 6], 'granite', px, meadowHeight(px, z) + 0.045, z, 0.355, 0.115, 0.29, 0, i, 0, 0xffe1a9)
  }
  for (let i = 0; i < 2; i++) {
    const x = 11.22 + i * 0.9
    part(block, 'bark', x, 0.16, -3.21, 0.85, 0.15, 2.47)
    for (const side of [-1, 1]) part(block, 'oak', x + side * 0.43, 0.19, -3.21, 0.058, 0.21, 2.52)
  }
  for (let i = 0; i <= 6; i++) {
    const z = -4.54 + i * 0.455
    part(block, 'oak', 12.74, 0.49, z, 0.085, 0.93, 0.085, 0.056 * sin(i))
    if (i < 6) for (const h of [0.45, 0.78]) part(block, 'oak', 12.72, h, z + 0.23, 0.071, 0.092, 0.5)
    if (i === 6) continue
    // Staked tomato plants with trusses of varying ripeness.
    part(branch, 'bark', 12.1, 0.72, z + 0.19, 0.044, 1.13, 0.044)
    for (let k = 0; k < 6; k++) {
      const a = k * 2.4 + i
      part(spray, 'ivy', 12.1, 0.39 + 0.13 * k, z + 0.19, 0.53, 0.42, 0.45, 1.38, a)
      part(
        berry,
        'linen',
        12.1 + 0.18 * sin(a),
        0.37 + 0.12 * k,
        z + 0.19 + 0.18 * cos(a),
        0.103,
        0.098,
        0.103,
        0,
        a,
        0,
        k === 5 ? 0xff962c : 0xf53416,
      )
    }
  }
  for (let i = 0; i < 4; i++) {
    const z = -4.14 + i * 0.63
    for (let k = 0; k < 14; k++) {
      const a = k * 2.4,
        r = 0.23 - k * 0.014
      part(
        petal,
        'linen',
        11.24 + sin(a) * r,
        0.33 + k * 0.012,
        z + cos(a) * r,
        0.135,
        0.06,
        0.19,
        -0.31 - k * 0.06,
        a,
        0,
        k < 6 ? 0x60994d : 0xbddc64,
      )
    }
  }
}

function verge(part, random) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 42; i++) {
      const x = -9.02 + random() * 18.72,
        z = side * (7.56 + random() * 0.43)
      const low = side < 0 && x < -1.55
      const r = 0.12 + random() ** 2 * 0.39
      part(
        rocks[i % 6],
        i % 4 ? 'granite' : 'moss',
        x,
        meadowHeight(x, z),
        z,
        r * 1.35,
        low ? 0.084 : r * 0.68,
        r,
        0,
        i,
        0,
        0xffedcb,
      )
      if (!low) part(spray, 'ivy', x, 0.15, z, r * 1.7, r, r, 1.3, i)
    }
  }
  for (let i = 0; i < 32; i++) {
    const x = 11.02 + random() * 1.71
    const z = 2.22 + random() * 5.36
    const r = 0.18 + 0.46 * random()
    part(rocks[i % 6], i % 3 ? 'granite' : 'moss', x, 0.13, z, r, r * 0.65, r * 0.78, 0, i, 0, 0xffebc4)
    part(spray, 'ivy', x, 0.21, z, r * 1.3, r, r, 1.32, i)
  }
}

// Ground 3D perimeter props into the meadow with a single batched contact AO
// decal mesh. All footprints sit strictly outside the battlefield and columns.
function contactShadows(parent, spots) {
  const positions = [],
    uvs = [],
    strengths = [],
    indices = []
  for (const [cx, cz, rx, rz, alpha] of spots) {
    const start = positions.length / 3
    for (const [du, dv] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const px = cx + du * rx,
        pz = cz + dv * rz
      positions.push(px, meadowHeight(px, pz) + 0.02, pz)
      uvs.push(du, dv)
      strengths.push(alpha)
    }
    indices.push(start, start + 3, start + 2, start, start + 2, start + 1)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setAttribute('aStrength', new T.Float32BufferAttribute(strengths, 1))
  geo.setIndex(indices)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    vertexShader: `
      attribute float aStrength;
      varying vec2 vQuad;
      varying float vStrength;
      void main() {
        vQuad = uv;
        vStrength = aStrength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vQuad;
      varying float vStrength;
      void main() {
        float d = dot(vQuad, vQuad);
        if (d > 1.0) discard;
        float falloff = pow(1.0 - d, 1.85);
        gl_FragColor = vec4(0.02, 0.045, 0.055, falloff * vStrength);
      }
    `,
  })
  const decals = mesh(parent, geo, mat)
  decals.name = 'Contact shadows'
}

// Soft diagonal golden-hour shafts confined to the outer scenery corners.
// Fades automatically as the camera pitches toward Overhead view.
function sunbeams(parent, time) {
  const positions = [],
    uvs = [],
    seeds = [],
    indices = []
  const shafts = [
    // [x, y, z, width, length, yaw, tilt, seed]
    [-12.05, 1.75, -6.25, 2.35, 3.6, 0.52, -0.58, 0.7],
    [-11.85, 1.45, 4.75, 2.05, 3.05, 0.48, -0.56, 2.4],
    [11.35, 1.75, -5.55, 2.25, 3.35, 0.54, -0.58, 4.1],
  ]
  const q = new T.Quaternion(),
    e = new T.Euler(),
    v = new T.Vector3()
  for (const [cx, cy, cz, w, h, yaw, tilt, seed] of shafts) {
    q.setFromEuler(e.set(0, yaw, tilt, 'YXZ'))
    const start = positions.length / 3
    for (const [u, s] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      v.set((u - 0.5) * w, (s - 0.5) * h, 0).applyQuaternion(q)
      positions.push(cx + v.x, cy + v.y, cz + v.z)
      uvs.push(u, s)
      seeds.push(seed)
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setAttribute('aSeed', new T.Float32BufferAttribute(seeds, 1))
  geo.setIndex(indices)
  const mat = new T.ShaderMaterial({
    uniforms: { uTime: time },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    toneMapped: false,
    vertexShader: `
      attribute float aSeed;
      varying vec2 vUv;
      varying float vSeed;
      varying float vPitch;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec3 toCam = normalize(cameraPosition - worldPos.xyz);
        vPitch = smoothstep(0.14, 0.52, length(toCam.xz));
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vSeed;
      varying float vPitch;
      void main() {
        float across = sin(vUv.x * 3.14159265);
        float along = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
        float streaks = 0.62 + 0.38 * sin(vUv.x * 16.0 + vSeed + uTime * 0.35) * cos(vUv.x * 9.0 - vSeed * 1.7 - uTime * 0.22);
        float alpha = pow(across, 2.0) * along * streaks * vPitch * 0.185;
        vec3 col = mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.94, 0.72), vUv.y);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  })
  const beams = mesh(parent, geo, mat)
  beams.name = 'Corner sunbeams'
}

function orchard(part, parent, random, { tick }, maps) {
  const time = { value: 0 }
  tick.push((t) => (time.value = t))
  millStream(parent, maps, time)
  millPlants(parent, random, time)
  streamBanks(part, random)
  kitchenGarden(part)
  verge(part, random)
  const x = 10.99,
    z = -6.51
  part(block, 'plaster', x, 0.62, z, 2.14, 1.23, 1.55)
  part(stonework, 'masonry', x, 0.17, z, 2.25, 0.39, 1.68)
  const windowGlass = new T.MeshBasicMaterial({ color: 0xffd268, toneMapped: false })
  for (const side of [-1, 1]) {
    part(block, 'tile', x, 1.44, z + side * 0.48, 2.56, 0.15, 1.25, side * 0.62)
    part(block, 'oak', x, 1.09, z + side * 0.92, 2.57, 0.12, 0.1)
    part(block, 'oak', x + side * 1.04, 0.6, z, 0.105, 1.19, 1.68)
    part(block, 'oak', x + 0.67 * side, 0.71, z + 0.78, 0.46, 0.53, 0.06)
    mesh(parent, new T.BoxGeometry(0.34, 0.42, 0.05), windowGlass, x + 0.67 * side, 0.71, z + 0.82)
    part(block, 'oak', x + 0.67 * side, 0.71, z + 0.86, 0.045, 0.46, 0.06)
    part(block, 'oak', x + 0.67 * side, 0.71, z + 0.86, 0.36, 0.036, 0.06)
    radiance(parent, 0xffb536, 1.18, x + 0.67 * side, 0.72, z + 0.94, 0.94)
    for (let i = 0; i < 5; i++)
      part(block, 'oak', x + side * 1.074, 1.24 + 0.1 * i, z, 0.08, 0.11, 1.52 - i * 0.28)
  }
  const hearth = new T.PointLight(0xff9b32, 6.0, 6.0, 1.65)
  hearth.position.set(x, 0.9, z + 1.32)
  parent.add(hearth)
  tick.push((t) => (hearth.intensity = 5.6 + 0.55 * sin(t * 5.4) + 0.35 * cos(t * 11.2)))
  part(block, 'oak', x, 0.47, z + 0.78, 0.43, 0.94, 0.11)
  part(berry, 'brass', x + 0.14, 0.46, z + 0.86, 0.042, 0.042, 0.042)
  part(block, 'masonry', x + 0.68, 1.98, z, 0.28, 0.92, 0.32)
  part(stonework, 'granite', x + 0.68, 2.44, z, 0.37, 0.13, 0.41)
  const trees = [
    [-12.28, -6.89, 1.1],
    [-12.63, -2.97, 0.63],
    [-12.32, 4.98, 0.69],
    [8.26, -7.56, 0.84],
    [11.67, 6.69, 0.71],
  ]
  for (const [px, pz, s] of trees) {
    const crown = [px, 1.08 * s, pz]
    part(tower, 'bark', px, 0.74 * s, pz, 0.19 * s, 1.52 * s, 0.19 * s)
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4
      part(
        branch,
        'bark',
        px + 0.27 * s * sin(a),
        1.14 * s,
        pz + 0.27 * s * cos(a),
        0.09 * s,
        0.94 * s,
        0.09 * s,
        0.71,
        a,
      )
      for (let j = 0; j < 6; j++) {
        const b = a + 0.48 * (j - 2.5)
        part(
          spray,
          'apple',
          px + 0.43 * s * sin(a),
          s * (1.27 + random() * 0.38),
          pz + 0.43 * s * cos(a),
          s * 0.83,
          s * (0.74 + 0.22 * random()),
          s * 0.62,
          random() * 1.42,
          b,
          random() * 0.38,
          0xffffff,
          crown,
        )
      }
    }
    for (let j = 0; j < 9; j++)
      part(spray, 'apple', px, 1.68 * s, pz, 0.93 * s, s, 0.88 * s, 0.58, j * 2.4, 0, 0xffffff, crown)
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4
      const x = px + 0.84 * s * sin(a),
        z = pz + 0.84 * s * cos(a)
      const y = s * (1.41 + 0.18 * sin(i * 11))
      part(branch, 'bark', x, y + 0.14 * s, z, 0.018 * s, 0.27 * s, 0.018 * s)
      part(berry, 'linen', x, y, z, 0.146 * s, 0.15 * s, 0.146 * s, 0, a, 0, i % 3 ? 0xff5130 : 0xffbf42)
    }
  }
  contactShadows(parent, [
    [x, z, 1.24, 0.96, 0.62],
    [10.24, -4.88, 0.44, 0.44, 0.5],
    [11.14, 1.27, 1.02, 1.02, 0.58],
    ...trees.map(([px, pz, s]) => [px, pz, 0.72 * s, 0.72 * s, 0.52]),
  ])
  sunbeams(parent, time)
}

// Wind-scoured ridges and strata. Build snow from the very same vertices
// as the crags, letting exposed rock break through the steeper slopes.
const noise = new ImprovedNoise()
function peak(seed, crater = false) {
  const rock = sculpt(new T.CylinderGeometry(1, 1, 1, 60, 28, true), (x, y, z) => {
    const t = y + 0.5,
      a = Math.atan2(x, z)
    const ridge =
      0.12 * sin(a * 7 + seed + t) + 0.08 * sin(a * 17 - t * 3) + 0.06 * sin(29 * a + t * 9 + seed)
    const r = (crater ? 0.32 + 0.68 * (1 - t) ** 1.52 : (1 - t) ** 0.91) * (1 + ridge)
    const px = r * x + 0.25 * t * sin(seed * 4),
      pz = r * z + 0.19 * t * cos(seed)
    const fractures =
      0.24 * noise.noise(px * 4, pz * 4, t * 3 + seed) + 0.08 * noise.noise(px * 13, t * 14, pz * 13 + seed)
    const elevation = t + fractures * Math.min(1, 5 * t) * (crater ? 0.43 : 1)
    return [px, elevation, pz]
  })
  if (crater) return rock
  const snow = rock.clone()
  const { position, normal } = snow.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const frost = 0.29 * (y - 0.66) + 0.19 * (normal.getY(i) - 0.53) + 0.07 * noise.noise(x * 9, z * 9, y * 6)
    position.setY(i, y + T.MathUtils.clamp(frost, -0.08, 0.027))
  }
  snow.computeVertexNormals()
  return [rock, snow]
}
const volcano = peak(3, true)
const mountains = []

function caldera(part, parent, random, effects) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const x = side * (10.48 + 0.61 * (i % 4) + 0.11 * sin(i))
      const z = side * (-4.82 + 0.55 * Math.floor(i / 4))
      const h = 0.37 + 1.78 * random()
      part(column, 'basalt', x, h / 2, z, 0.38, h, 0.38, 0, i, 0.08 * sin(i))
      part(rocks[i % 6], 'lava', x, 0.17, z, 0.49, 0.31, 0.52)
    }
    const x = side * 11.29,
      z = side * 6.57
    part(volcano, 'basalt', x, 0, z, 1.36, 1.62, 1.36)
    part(pillar, 'lava', x, 1.49, z - 0.16, 0.46, 0.12, 0.46)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4
      part(
        rocks[i % 6],
        'basalt',
        x + 1.06 * cos(a),
        0.16,
        z + 1.06 * sin(a),
        0.37,
        random() * 0.5 + 0.1,
        0.37,
      )
    }
    radiance(parent, 0xff530a, 3.2, x, 1.78, z, 1)
    radiance(parent, 0xffdf44, 1.4, x, 1.65, z, 1)
    lavaBurst(parent, effects, x, 1.49, z - 0.16, 0.89)
  }
}
const column = sculpt(new T.CylinderGeometry(0.86, 1, 1, 7, 4), (x, y, z) => [
  x,
  y + 0.048 * sin(5 * x + z) + 0.09 * z,
  z,
])

// Chisel a windward bevel and an uneven crown into each broken floe.
// A fitted snow cap follows the same footprint with a softer, overhanging lip.
function floeShapes(seed) {
  const sides = 5 + (seed % 4)
  const plate = sculpt(new T.CylinderGeometry(1, 1, 1, sides, 3), (x, y, z) => {
    const taper = y > 0.45 ? 0.91 : y < -0.45 ? 0.86 : 1
    const r = taper * (1 + 0.135 * cos(4 * x + seed + 6 * z))
    const height = y > 0.45 ? 1 : y > 0 ? 0.89 : y < -0.45 ? 0 : 0.25
    return [
      x * r * (1 + 0.39 * z * z),
      height * (1 + 0.096 * x * sin(seed) + 0.117 * z * cos(seed)),
      z * r * (1 + 0.44 * x * x),
    ]
  })
  const cap = sculpt(new T.SphereGeometry(1, 16, 8), (x, y, z) => {
    const r = 1 + 0.104 * cos(4 * x + seed + 6 * z)
    return [x * r, y * 0.84 + 0.15 * cos(4 * z + seed) + 0.09 * sin(7 * x + z), z * r]
  })
  // Planar mapping on the snow avoids a pinched pole on every drift.
  // Give each floe a different slice of the fracture texture.
  for (const geo of [plate, cap]) {
    const { uv, position: p } = geo.attributes
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i)
      const u = x * cos(seed) - z * sin(seed),
        v = x * sin(seed) + z * cos(seed)
      if (geo === plate && i < 4 * (sides + 1)) {
        // Unwrap the walls separately so tall columns have vertical grain.
        uv.setXY(i, (i % (sides + 1)) % 2 ? 0.96 : 0.04, 0.04 + 0.8 * p.getY(i))
      } else uv.setXY(i, 0.5 + 0.31 * u + 0.09 * sin(seed), 0.42 + 0.28 * v + 0.18 * p.getY(i))
    }
  }
  return { plate, cap }
}

// Angular granite buttresses under the snow. The ridges run from crown to
// foot, with short horizontal breaks where the rock has sheared away.
function bluffShape(seed) {
  return sculpt(new T.CylinderGeometry(0.84, 1, 1, 26, 10), (x, y, z) => {
    const ridge = noise.noise(x * 4, z * 4 + seed, y * 0.74)
    const seam = noise.noise(x * 2, z * 2, y * 6 + seed)
    const r = 1 + 0.27 * ridge + 0.11 * seam - (y < -0.28 ? 0.08 : 0)
    return [x * r, (y + 0.5) * (1 + 0.11 * ridge + 0.05 * z), z * r]
  })
}

function glacier(part, parent, random) {
  const shapes = Array.from({ length: 7 }, (_, i) => floeShapes(i))
  const spear = new T.CylinderGeometry(0.47, 1, 1, 6)
  const tip = new T.ConeGeometry(1, 1, 6)
  const drop = new T.ConeGeometry(1, 1, 7).rotateX(Math.PI)
  const branchSnow = sculpt(new T.SphereGeometry(1, 8, 4), (x, y, z) => [x, y * 0.85 + 0.15 * cos(5 * z), z])
  function shelf(x, z, w, d, h, snow, angle = 0) {
    const { plate, cap } = shapes[Math.floor(random() * shapes.length)]
    part(plate, 'ice', x, -0.038, z, w, h + 0.038, d, 0, angle, 0, 0x9cecff)
    if (snow) part(cap, 'snow', x, h - 0.015, z, w * 1.16, snow, d * 1.16, 0, angle, 0, 0xdfdcff)
  }
  function outcrop(x, z, y, scale) {
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4,
        h = scale * (i === 0 ? 1.29 : 0.34 + random() * 0.51)
      const lean = i === 0 ? 0.06 : 0.27 + random() * 0.53
      const r = 0.18 * h
      const px = x + 0.17 * scale * sin(a),
        pz = z + 0.17 * scale * cos(a)
      function crystal(shape, size, length, offset, tint) {
        const offsetZ = sin(lean) * offset * h
        part(
          shape,
          'ice',
          px + offsetZ * sin(a),
          y + cos(lean) * offset * h,
          pz + offsetZ * cos(a),
          size,
          h * length,
          size,
          lean,
          a,
          0,
          tint,
        )
      }
      crystal(spear, r, 0.72, 0.36, 0x73dfff)
      crystal(tip, r * 0.47, 0.28, 0.86, 0xd3ffff)
    }
  }
  function fir(x, z, y, h) {
    part(branch, 'bark', x, y + 0.42 * h, z, 0.056 * h, 0.94 * h, 0.056 * h)
    for (let k = 0; k < 6; k++) {
      const size = h * (0.32 - 0.037 * k)
      const base = y + h * (0.24 + 0.124 * k)
      for (let j = 0; j < 5; j++) {
        const a = (j * tau) / 5 + k * 1.63
        part(
          spray,
          'spruce',
          x,
          base,
          z,
          size * 1.25,
          size,
          size * 0.84,
          1.29 + random() * 0.33 - k * 0.1,
          a,
          0,
          0x70abd4,
        )
        const r = size * 0.48
        part(
          branchSnow,
          'snow',
          x + r * sin(a),
          base + size * 0.025,
          z + r * cos(a),
          size * 0.235,
          size * 0.17,
          size * 0.52,
          0.45 - k * 0.069,
          a,
        )
      }
    }
    part(tip, 'snow', x, y + h * 0.969, z, h * 0.046, h * 0.144, h * 0.046)
  }

  for (const side of [-1, 1]) {
    // Interrupted shelves leave a meandering blue channel between them.
    for (let i = 0; i < 23; i++) {
      const z = -7.48 + i * 0.68
      const crack = 11.69 + 0.34 * sin(z * 1.35 + side)
      const edge = 13.05 + 0.15 * cos(i * 7.8)
      const high = 0.43 + 0.36 * random() + 0.22 * cos(i * 0.7)
      const inner = 10.05 + 0.36 * random()
      const nearPatch = side === 1 && Math.abs(z - snowPatch.z) < 1.31
      const nearDrop = side === -1 && Math.abs(z - overhang.z - 0.81) < 1.37
      if (!nearPatch && !nearDrop) {
        const h = 0.15 + 0.28 * random()
        shelf(
          (side * (inner + crack - 0.18)) / 2,
          z,
          (crack - inner - 0.18) * 0.5,
          0.49,
          h,
          i % 4 ? 0 : 0.106,
          0.34 * sin(i),
        )
        if (i % 2 === 0) shelf(side * (inner + 0.19), z + 0.24, 0.26, 0.32, 0.09 + random() * 0.07, 0, i)
      }
      const outer = nearPatch ? 12.27 : nearDrop ? 12.16 : crack + 0.16
      shelf(
        (side * (outer + edge)) / 2,
        z,
        (edge - outer) * 0.58,
        0.74,
        high,
        0.26 + 0.26 * random(),
        0.18 * sin(4 * i),
      )
      for (let j = 0; j < 4; j++) {
        const h = (0.22 + 0.58 * random()) * high
        const px = outer + 0.12 - 0.13 * random()
        part(drop, 'ice', side * px, high - h / 2, z + 0.17 * (j - 1.5), 0.064, h, 0.064, 0, i, 0.11 * side)
      }
    }
    // Low plates under the far hand leave the backs of the cards clear.
    for (let x = -10.53; x < 11;) {
      const hand = side < 0 && x > -10 && x < -1.15
      const w = 0.42 + random() * 0.71
      const h = hand ? 0.074 : 0.16 + random() * 0.32
      const z = side * (7.92 + 0.14 * sin(x * 2))
      const bank = 0.5 + 0.21 * cos(x * 2.1)
      shelf(x, z, w, bank, h, hand ? 0.048 : 0.19 + 0.18 * random(), 0.22 * cos(x))
      for (let j = 0; j < 5; j++) {
        const r = 0.082 + 0.23 * random()
        shelf(
          x + w * (random() - 0.5) * 2,
          side * (7.16 + 0.36 * random()),
          r * 1.4,
          r,
          h * random() * 0.62 + 0.026,
          0,
          random() * tau,
        )
      }
      if (side > 0 && Math.abs(x) < 7) {
        if (random() < 0.38) outcrop(x, z, h + 0.06, 0.46 + 0.25 * random())
        if (Math.abs(x) > 5.6) fir(x, z, h + 0.085, 0.78 + 0.44 * random())
      }
      x += 1.24 * w
    }
    for (let i = 0; i < 5; i++) {
      const x = side * (11.14 + 0.37 * i),
        z = -side * (5.85 + sin(i * 2))
      const h = 1.46 + random() * 1.98
      const [rock, snow] = (mountains[i] ??= peak(i))
      part(rock, 'granite', x, 0, z, 1, h, 0.94, 0, i, 0, 0x91b9ef)
      part(snow, 'snow', x, 0, z, 1, h, 0.94, 0, i)
    }
    for (const [x, z, h] of [
      [10.54, 4.85, 1.27],
      [11.24, 5.49, 1.88],
      [10.7, 6.29, 1.04],
      [12.29, 6.46, 1.49],
      [11.14, 7.22, 0.69],
    ]) {
      const base = x > 12 ? 1.19 : 0.49
      shelf(x * side, z * side, 0.58, 0.55, base, 0.19)
      fir(x * side, z * side, base, h)
    }
    for (const [x, z, size] of [
      [12.43, 0.16, 0.72],
      [11.44, 3.89, 0.65],
      [10.51, -4.2, 0.66],
      [11.94, 7.4, 0.48],
      [12.22, -7.19, 0.85],
    ])
      outcrop(side * x, side * z, 0.32, size)
  }
  shelf(snowPatch.x, snowPatch.z, 1.08, 1.31, 0.298, 0.116)
  for (let i = 0; i < 18; i++) {
    const a = (i * tau) / 18,
      r = 0.13 + 0.12 * random()
    shelf(
      snowPatch.x + 0.96 * sin(a),
      snowPatch.z + 1.09 * cos(a),
      r,
      r * 1.37,
      0.15 + 0.1 * random(),
      0.13,
      a,
    )
  }
  // Cantilever a shelf over a dark pool, with smaller pendant icicles
  // framing the large one without obscuring its swing or landing.
  const { x, z } = overhang
  shelf(x - 1.02, z - 0.35, 0.66, 0.86, 1.95, 0.25)
  shelf(x - 0.5, z - 0.32, 0.48, 0.54, 2.19, 0.13)
  for (let i = 0; i < 15; i++) {
    const r = 0.14 + 0.19 * random()
    shelf(x - 0.57 + random() * 1.41, z + 2.01 + random() * 0.48, r, r * 1.38, random() * 0.17 + 0.09, 0, i)
  }
  outcrop(x - 0.53, z + 1.34, 0, 0.63)
  outcrop(x - 0.91, z + 0.94, 0, 0.94)
  const { plate, cap } = shapes[2]
  part(plate, 'ice', x - 0.22, 2.01, z - 0.15, 1.14, 0.38, 0.56, 0, 0.11)
  part(cap, 'snow', x - 0.21, 2.39, z - 0.14, 1.21, 0.27, 0.61)
  for (const dx of [-0.99, -0.76, -0.58, 0.42, 0.59]) {
    const h = 0.47 + 0.29 * cos(dx * 14)
    part(drop, 'ice', x + dx, 2.07 - h * 0.5, z + 0.14, 0.103, h, 0.103, -0.25, 0, 0.18)
  }
  outcrop(x - 0.56, z - 0.17, 2.46, 0.4)

  // Place the high, broken skyline behind the lake and along the flanks.
  // The gap at the back left is for the opponent's hand. On the near shore
  // only the corners rise, so the silhouette stays below the cards.
  const crags = [bluffShape(1), bluffShape(4), bluffShape(7)]
  function cliff(x, z, width, depth, height, yaw, tree = 0) {
    const index = Math.floor(random() * shapes.length)
    const { plate, cap } = shapes[index]
    const lip = Math.min(0.32, height * 0.21)
    const roof = Math.min(0.34, width * 0.33)
    part(crags[index % 3], 'granite', x, -0.04, z, width, height - lip * 0.52, depth, 0, yaw, 0, 0x8eaddc)
    part(plate, 'ice', x, height - lip, z, width, lip, depth, 0, yaw, 0, 0xa1ddff)
    part(cap, 'snow', x, height, z, width * 1.12, roof, depth * 1.14, 0, yaw, 0, 0xe1e5ff)
    if (tree) fir(x, z, height + roof * 0.56, tree)
    // Torn ribbons of ice on the lake-facing side of each ledge.
    for (let i = 0; i < 7; i++) {
      const along = (i - 3) * 0.19 * width
      const forward = depth * (0.97 - 0.027 * (i - 3) ** 2)
      const px = x + along * cos(yaw) + forward * sin(yaw)
      const pz = z - along * sin(yaw) + forward * cos(yaw)
      const h = height * (0.22 + 0.63 * random())
      const r = 0.045 + 0.098 * random()
      part(drop, 'ice', px, height - h / 2, pz, r, h, r, 0.09, yaw, 0.055 * sin(i))
    }
  }
  for (const [x, width, height, tree] of [
    [-10.81, 0.76, 1.39, 0.99],
    [-9.98, 0.49, 0.64],
    [-0.48, 0.76, 0.85],
    [0.52, 0.83, 1.43, 0.86],
    [1.63, 0.86, 1.04],
    [3.36, 1.06, 1.18],
    [4.25, 0.75, 1.86],
    [5.31, 1.03, 2.33, 1.08],
    [6.35, 0.63, 2.01, 0.76],
    [7.26, 0.96, 1.43],
    [8.64, 0.78, 0.91],
    [9.83, 1.06, 1.62, 0.83],
  ]) {
    cliff(x, -7.94 + 0.14 * sin(x * 3), width, 0.68, height, 0.18 * sin(x), tree)
  }
  // Lower steps break up the waterline beneath the longest stretch of rock.
  for (const [x, h] of [
    [0.93, 0.49],
    [3.81, 0.73],
    [4.48, 0.48],
    [6.92, 0.62],
    [9.34, 0.46],
  ]) {
    shelf(x, -7.25, 0.58, 0.4, h, 0.16, x)
    outcrop(x + 0.17, -7.21, h + 0.04, 0.49)
  }
  for (const side of [-1, 1]) {
    const yaw = -side * Math.PI * 0.5
    cliff(side * 12.52, side * 5.51, 1.13, 0.78, 1.73, yaw, 1.1)
    cliff(side * 12.53, side * 4.29, 0.56, 0.62, 2.12, yaw + 0.22)
    cliff(side * 12.61, side * 3.42, 0.63, 0.56, 1.64, yaw - 0.17, 0.98)
    cliff(side * 12.55, -side * 3.87, 0.86, 0.68, 1.67, yaw, 1.02)
    cliff(side * 12.46, -side * 4.84, 0.72, 0.64, 2.19, yaw - 0.26)
    cliff(side * 10.29, 7.81, 0.93, 0.67, 1.47, Math.PI + side * 0.21, 0.79)
    cliff(side * 8.95, 7.93, 0.82, 0.56, 1.13, Math.PI - side * 0.15)
    cliff(side * 7.81, 8.06, 0.78, 0.53, 0.84, Math.PI)
  }
}

function ivy(part) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      for (let j = 0; j < 13; j++) {
        const x = sx * (12.41 + 0.24 * sin(j * 3)),
          z = sz * (5.1 + j * 0.22)
        part(spray, 'ivy', x, 0.07, z, 0.97, 0.91, 0.58, 1.22, j * 2.2)
        part(berry, 'brass', x + 0.17, 0.11, z, 0.08, 0.08, 0.08)
      }
    }
}

const regions = {
  classic: [ivy],
  hollow: [ruins, 'granite', 'moss'],
  meadow: [orchard],
  tides: [islands],
  caldera: [caldera, 'basalt', 'lava'],
  frost: [glacier],
}

export function terrain(parent, id, maps, effects) {
  const [build, low, high] = regions[id]
  const { part, finish } = landscape(maps)
  let seed = 911
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  if (low) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 100; i++) {
        const x = side * (11.36 + random() * 1.45),
          z = -7.18 + 14.36 * random()
        const size = 0.11 + 0.52 * random()
        const height = size * (0.37 + random())
        part(rocks[i % 6], i % 4 ? low : high, x, 0.045, z, size, height * 0.85, size, 0, i)
        if (id === 'hollow') part(spray, 'ivy', x, 0.19, z, size * 1.45, size * 1.2, size, 1.04, i)
      }
    }
  }
  build(part, parent, random, effects, maps)
  finish(parent)
}
