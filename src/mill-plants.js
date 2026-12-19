import * as T from 'three'
import { bridgeZ, channel, meadowHeight } from './mill-stream.js'

const { sin, cos, PI, abs } = Math
const tau = PI * 2

// Build each species once. Rows run from root to tip, columns across the
// blade or petal. Creases, curled edges and veins are part of the mesh.
function plant() {
  const positions = [],
    colors = [],
    indices = []
  function patch(rows, columns, sample) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const [x, y, z, tint] = sample(j / rows, (2 * i) / columns - 1)
        const k = positions.length / 3
        positions.push(x, y, z)
        colors.push(tint.r, tint.g, tint.b)
        if (j && i) {
          const a = k - columns - 2
          indices.push(a, a + 1, k, k, k - 1, a)
        }
      }
    }
  }
  function finish() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
  }
  return { patch, finish }
}

function radial(a, r, y, w, tint) {
  return [r * cos(a) - w * sin(a), y, r * sin(a) + w * cos(a), tint]
}

function tuft(broad) {
  const { patch, finish } = plant()
  for (let i = 0; i < (broad ? 6 : 8); i++) {
    const a = i * 2.4
    const reach = 0.25 + 0.63 * (i / (broad ? 6 : 8))
    const h = 1.05 - 0.54 * reach + 0.12 * cos(i * 9)
    patch(broad ? 3 : 2, broad ? 2 : 1, (t, v) => {
      const r = reach * (broad ? 1.36 * t : 0.21 + t * t)
      const w = broad ? 0.25 * sin(PI * t) : 0.066 * (1 - t * t)
      const y = h * t + (broad ? 0.29 * sin(PI * t) - 0.045 * abs(v) : 0.42 * reach * sin(PI * t))
      const tint = new T.Color(broad ? 0x183c1a : 0x334417)
        .lerp(new T.Color(broad ? 0x98be45 : 0xeadd59), t * t)
        .multiplyScalar((0.89 + 0.2 * cos(7 * i)) * (broad && !v ? 1.23 : 1))
      return radial(a + 0.25 * t, r, y, w * v, tint)
    })
  }
  return finish()
}

function blossom(pink) {
  const { patch, finish } = plant()
  const petals = pink ? 8 : 10
  // A bent stem, opposing lanceolate leaves, and a tilted flower head.
  patch(3, 4, (t, v) => {
    const p = radial(PI * v, 0.021, t, 0, new T.Color(0x829133))
    p[0] += 0.13 * t * t
    return p
  })
  for (let i = 0; i < (pink ? 4 : 2); i++) {
    const start = 0.09 + 0.142 * i
    patch(3, 2, (t, v) => {
      const p = radial(
        i * 2.49,
        0.46 * t,
        start + t * 0.23 + 0.09 * sin(PI * t) - abs(v) * 0.026,
        0.095 * v * sin(PI * t),
        new T.Color(v ? 0x537927 : 0x91ae3b),
      )
      p[0] += 0.13 * start * start
      return p
    })
  }
  function head(a, r, h, w, tint) {
    const [x, y, z] = radial(a, r, h, w, tint)
    return [0.13 + x, 1 + y + 0.19 * x - 0.23 * z, z, tint]
  }
  for (let i = 0; i < petals; i++) {
    const a = (tau * i) / petals
    patch(pink ? 6 : 3, pink ? 6 : 2, (t, v) => {
      const width = (pink ? 0.155 : 0.105) * (0.16 + 0.84 * sin(t * 2.38))
      const end = 0.47 + 0.027 * cos(i * 16) - 0.061 * v * v - (pink && !v ? 0.033 : 0)
      const r = 0.058 + t * end
      const h = (0.12 + 0.052 * cos(i * 3.1)) * t + 0.048 * v * v * t - 0.054 * sin(PI * t)
      const tint = new T.Color(pink ? 0x911a46 : 0xffb830)
        .lerp(new T.Color(pink ? 0xff6995 : 0xfff9dc), Math.min(1, 1.8 * t))
        .lerp(new T.Color(pink ? 0xffc1ae : 0xffffff), t * t)
        .multiplyScalar((1 + 0.1 * sin(i * 23)) * (1 - 0.13 * cos(PI * v * 3)))
      return head(a, r, h, width * v, tint)
    })
  }
  patch(pink ? 4 : 3, pink ? 14 : 8, (t, v) =>
    head(
      PI * v,
      0.134 * sin(t * 1.8),
      0.11 * cos(t * 1.8),
      0,
      new T.Color(0xffdf48).lerp(new T.Color(0xcb5608), t * t),
    ),
  )
  if (pink)
    for (let i = 0; i < 22; i++) {
      const r = 0.11 * Math.sqrt(i / 22)
      patch(1, 4, (t, v) =>
        head(
          i * 2.4,
          r + 0.017 * t * cos(PI * v),
          0.128 - 3.6 * r * r - 0.024 * t,
          0.017 * t * sin(PI * v),
          new T.Color(0xffe574),
        ),
      )
    }
  return finish()
}

// Move both the lit surface and its shadow in the same wind field. Instances
// are upright with a random yaw, so project the breeze onto their local axes.
function sway(material, time, lit = false) {
  material.customProgramCacheKey = () => (lit ? 'mill-plant-lit' : 'mill-plant-depth')
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = time
    shader.vertexShader =
      'uniform float breeze;\n' +
      (lit ? 'varying float vPlantHeight;\n' : '') +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      ${lit ? 'vPlantHeight = clamp(position.y, 0.0, 1.2);' : ''}
      vec2 root = instanceMatrix[3].xz;
      float phase = dot(root, vec2(1.7, 0.57)) - breeze * 2.2;
      float gust = 0.084 * sin(phase) + 0.047 * sin(phase * 2.1 + root.y * 3.0);
      vec2 dir = vec2(instanceMatrix[0].x, instanceMatrix[2].x);
      transformed.xz += normalize(dir) * gust * position.y * position.y;
    `,
      )
    if (lit) {
      shader.fragmentShader =
        'varying float vPlantHeight;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        #if NUM_DIR_LIGHTS > 0
        {
          vec3 keyDir = directionalLights[0].direction;
          float tip = smoothstep(0.08, 0.95, vPlantHeight);
          float back = pow(saturate(dot(geometryViewDir, -keyDir)), 2.0);
          float wrap = saturate((dot(geometryNormal, keyDir) + 0.65) / 1.65);
          float fresnel = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 2.5);
          // Warm backlit translucency at sunlit grass tips and flower petals,
          // with grounded root darkening so tufts anchor naturally into the bank.
          outgoingLight *= 0.64 + 0.36 * smoothstep(0.0, 0.42, vPlantHeight);
          outgoingLight += diffuseColor.rgb * directionalLights[0].color * vec3(0.45, 0.48, 0.16) * tip * (0.14 * wrap + 0.32 * back);
          outgoingLight += normalize(directionalLights[0].color + vec3(0.001)) * fresnel * tip * 0.14;
        }
        #endif
        #include <opaque_fragment>
        `,
        )
    }
  }
  return material
}

export function millPlants(parent, random, time) {
  const blades = [],
    leaves = [],
    cosmos = [],
    daisies = []
  function sow(batch, x, z, size, color, height, yaw) {
    const y = meadowHeight(x, z)
    if (abs(z) < 6.99)
      size = Math.min(size, (abs(x) - 9.83) / (batch === blades || batch === leaves ? 1.25 : 0.88))
    if (size < 0.08) return
    const low = z < -6 && x > -9.6 && x < -1.6
    batch.push({
      x,
      y,
      z,
      size,
      height: low ? Math.min(size, 0.125) : (height ?? size),
      color,
      yaw: yaw ?? random() * tau,
    })
  }
  function turf(x, z) {
    if (abs(x) < 10.09 && abs(z) < 6.99) return
    const stream = channel(z)
    if (abs(x - stream.x) < stream.width + 0.065) return
    if (x < -9.9 && abs(z - bridgeZ) < 0.53) return
    if (x > 9.92 && z < -1.58 && z > -7.46 && x < 12.55) {
      if (z < -5.48 || (x > 10.68 && z < -1.85 && z > -4.62)) return
      sow(blades, x, z, 0.11 + random() * 0.09, 0xb3d573)
      return
    }
    if (Math.hypot(x - 11.14, z - 1.27) < 0.78) return
    const sun = 0.5 + 0.25 * sin(3 * x + z) + 0.25 * sin(z * 2.4 - 0.8 * x)
    const size = (0.2 + 0.24 * random()) * (0.84 + 0.36 * sun)
    const tint = new T.Color(0x83bb72).lerp(new T.Color(0xfff8a9), sun)
    sow(blades, x, z, size, tint)
    if (random() < 0.19) sow(leaves, x, z, size * 0.9, tint)
    if (random() < 0.042) sow(daisies, x, z, 0.15 + random() * 0.14, random() < 0.6 ? 0xffcf42 : 0xfff8e2)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 1280; i++) turf(side * (10.08 + random() * 2.94), random() * 15.52 - 7.76)
    for (let i = 0; i < 1150; i++) turf(random() * 24.6 - 12.3, side * (6.98 + random() * 1.18))
  }
  // Cluster tall cosmos and smaller daisies around the landmarks, with
  // broken runs of shorter flowers through the long edges.
  for (const [x, z, n, size, pink] of [
    [-12.12, 7.27, 6, 0.55, true],
    [-12.52, 6.32, 7, 0.33, false],
    [-10.68, -0.04, 6, 0.54, true],
    [-10.34, -4.43, 12, 0.34, false],
    [-12.45, -6.86, 11, 0.37, false],
    [-8.24, 7.65, 8, 0.38, false],
    [4.55, 7.66, 6, 0.44, true],
    [8.34, 7.45, 11, 0.34, false],
    [12.27, 5.14, 12, 0.39, false],
    [10.62, 3.38, 6, 0.55, true],
    [12.28, 0.53, 6, 0.44, true],
    [12.48, -4.94, 7, 0.32, false],
    [9.04, -7.63, 9, 0.32, false],
    [0.55, -7.53, 12, 0.33, false],
    [-0.77, 7.58, 8, 0.28, false],
  ]) {
    for (let i = 0; i < n; i++) {
      const r = pink ? (i === 0 ? 0 : 0.59 + 0.062 * sin(i * 9)) : 0.69 * Math.sqrt(i / n)
      const px = x + r * cos(i * 2.4),
        pz = z + r * sin(i * 2.4) * 0.85
      const s = size * (0.74 + random() * 0.43)
      sow(leaves, px, pz, s * 0.55, 0xffffff)
      sow(pink ? cosmos : daisies, px, pz, s, pink && i % 3 === 1 ? 0xffb9b6 : 0xffffff)
    }
  }
  // Short rushes trace the waterline between the larger outcrops. Leave
  // the crossing clear and keep the low fringe under the bridge rails.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 127; i++) {
      const z = -7.66 + 0.12 * i
      const bank = channel(z)
      const x = bank.x + side * (bank.width + 0.1 + 0.06 * cos(i * 17))
      if (x < -12.94 || abs(z - bridgeZ) < 0.56) continue
      sow(blades, x, z, 0.19, 0xdded8a, 0.22 + 0.097 * sin(i * 5), i)
    }
    for (let i = 0; i < 44; i++) {
      const x = -12.26 + 0.51 * cos(i * 2.4)
      const z = side * (7.44 + 0.51 * sin(i * 5.13))
      sow(blades, x, z, 0.26, 0xbfd47a, 0.2, i)
    }
  }
  for (const [name, shape, plants] of [
    ['Meadow grass', tuft(false), blades],
    ['Bank leaves', tuft(true), leaves],
    ['Pink cosmos', blossom(true), cosmos],
    ['Field daisies', blossom(false), daisies],
  ]) {
    const material = sway(
      new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.8 }),
      time,
      true,
    )
    const patch = new T.InstancedMesh(shape, material, plants.length)
    patch.name = name
    patch.customDepthMaterial = sway(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), time)
    patch.addEventListener('dispose', () => patch.customDepthMaterial.dispose())
    const stem = new T.Object3D()
    plants.forEach(({ x, y, z, yaw, size, height, color }, i) => {
      stem.position.set(x, y - 0.028, z)
      stem.rotation.y = yaw
      stem.scale.set(size, height, size)
      stem.updateMatrix()
      patch.setMatrixAt(i, stem.matrix)
      patch.setColorAt(i, new T.Color(color))
    })
    parent.add(patch)
  }
}
