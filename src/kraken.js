import * as T from 'three'
import { mesh } from './paint.js'
import { reflections } from './model-materials.js'

const { PI, sin, cos } = Math
const tau = 2 * PI

// The arms surface at different distances from the mantle. Author the bends
// in three dimensions so the returning tips can curl over the thicker roots.
const arms = [
  [
    [-0.39, -0.25, -0.33],
    [-0.98, 0.28, -0.64],
    [-1.57, 0.78, -1.05],
    [-2.05, 0.87, -0.92],
    [-2.18, 0.69, -0.49],
    [-1.94, 0.51, -0.31],
    [-1.71, 0.52, -0.5],
    [-1.86, 0.61, -0.65],
  ],
  [
    [-0.39, -0.29, 0.1],
    [-1.03, 0.15, 0.28],
    [-1.72, 0.36, 0.37],
    [-2.04, 0.69, 0.74],
    [-1.99, 0.91, 1.2],
    [-1.64, 0.92, 1.45],
    [-1.37, 0.76, 1.27],
    [-1.44, 0.64, 1.08],
    [-1.63, 0.68, 1.1],
  ],
  [
    [-0.15, -0.32, 0.45],
    [-0.58, 0.17, 0.81],
    [-0.83, 0.72, 1.32],
    [-0.69, 0.85, 1.83],
    [-0.36, 0.59, 2.02],
    [0.01, 0.32, 1.94],
    [-0.06, 0.03, 1.75],
    [-0.23, -0.15, 1.79],
  ],
  [
    [0.33, -0.31, 0.32],
    [0.44, 0.18, 0.99],
    [0.55, 0.57, 1.52],
    [0.97, 0.84, 1.67],
    [1.25, 1.02, 1.38],
    [1.11, 1.22, 1.08],
    [0.91, 1.15, 1.2],
  ],
  [
    [0.44, -0.28, -0.02],
    [0.92, 0.13, 0.14],
    [1.28, 0.47, 0.52],
    [1.59, 0.76, 0.37],
    [1.61, 1.21, -0.04],
    [1.4, 1.34, -0.18],
    [1.24, 1.23, -0.08],
  ],
  [
    [0.42, -0.31, -0.22],
    [0.87, 0.17, -0.69],
    [1.43, 0.51, -1.01],
    [1.61, 0.53, -1.43],
    [1.43, 0.25, -1.9],
    [1.12, 0.08, -1.94],
    [0.96, -0.14, -1.78],
  ],
  [
    [0.11, -0.23, -0.38],
    [0.32, 0.21, -1.11],
    [0.6, 0.77, -1.72],
    [0.47, 1.26, -2.03],
    [0.11, 1.54, -2.01],
    [-0.05, 1.37, -1.87],
    [0.09, 1.18, -1.83],
  ],
  [
    [-0.24, -0.28, -0.31],
    [-0.57, 0.24, -1.08],
    [-0.77, 0.62, -1.77],
    [-1.3, 0.59, -2.15],
    [-1.67, 0.31, -2.19],
    [-1.87, -0.23, -2.01],
  ],
]

function skin() {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.49,
    envMap: reflections(),
    envMapIntensity: 0.52,
  })
  // Fine chromatophores stay registered to the skin as the arms bend.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec3 rest; varying vec3 pigment;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npigment=rest;')
    shader.fragmentShader =
      'varying vec3 pigment;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
      vec3 p = pigment * 67.0 + 1.85*sin(pigment.zxy*16.0);
      float spots = sin(p.x+cos(p.z)) * cos(p.y+sin(p.z)) * cos(p.z+sin(p.x));
      diffuseColor.rgb *= 0.88 + 0.21*spots;
      diffuseColor.rgb += vec3(0.29,0.079,0.013) * smoothstep(0.64,0.94,spots);
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      float facing = abs(dot(geometryNormal,geometryViewDir));
      float stroke = dot(pigment,vec3(62.0,136.0,47.0))+1.2*sin(18.0*pigment.x+6.0*pigment.z);
      float hatch = smoothstep(0.57,0.91,sin(stroke))*(1.0-smoothstep(1.6,3.2,fwidth(stroke)));
      outgoingLight *= 1.0-0.4*hatch*(1.0-facing);
      outgoingLight = mix(vec3(0.023,0.006,0.017),outgoingLight,smoothstep(0.02,0.31,facing));
      #include <opaque_fragment>`,
        )
  }
  return material
}

function tentacles(root, onTap, strike) {
  const xyz = [],
    colors = [],
    index = [],
    rings = []
  const axis = new T.Vector3(),
    up = new T.Vector3(),
    side = new T.Vector3(),
    v = new T.Vector3()
  const purple = new T.Color(0x3b103c),
    coral = new T.Color(0xc53338),
    pink = new T.Color(0xea7756)
  const lip = new T.Color(0xffdf9d),
    bowl = new T.Color(0x7d2031),
    c = new T.Color()
  function vertex(p, color) {
    xyz.push(p.x, p.y, p.z)
    colors.push(color.r, color.g, color.b)
  }
  function connect(n, first, prev) {
    for (let j = 0; j < n; j++) {
      const next = (j + 1) % n
      index.push(prev + j, prev + next, first + j, first + j, prev + next, first + next)
    }
  }
  for (const [k, points] of arms.entries()) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    const slices = 60,
      sides = 16
    const centers = path.getSpacedPoints(slices)
    for (let i = 0; i <= slices; i++) {
      const t = i / slices,
        p = centers[i],
        r = 0.012 + 0.263 * (1 - t) ** 0.72
      const start = xyz.length / 3
      axis.subVectors(centers[Math.min(i + 1, slices)], centers[Math.max(i - 1, 0)]).normalize()
      // Transport a local frame along the arm, avoiding flips at each loop.
      if (!i) up.set(-0.27, 1, 0.52)
      side.crossVectors(axis, up).normalize()
      up.crossVectors(side, axis).normalize()
      const turn = 0.54 * sin(t * 5 + k * 2) + 0.68 * cos(k * 4)
      const vec = new T.Vector3().copy(up).applyAxisAngle(axis, turn)
      const binormal = new T.Vector3().crossVectors(axis, vec)
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides
        const size = r * (1 + 0.043 * cos(5 * a + 1.3 * t) + 0.043 * sin(86 * t))
        v.copy(p)
          .addScaledVector(vec, cos(a) * size)
          .addScaledVector(binormal, sin(a) * size)
        c.copy(purple).lerp(coral, 0.39 + 0.29 * cos(a) + 0.17 * sin(5 * a + 7 * t))
        if (cos(a) > 0.77) c.lerp(pink, 0.67)
        vertex(v, c)
      }
      // Rings can have suckers interleaved in the vertex buffer.
      if (i) connect(sides, start, rings.at(-1).start)
      // Raised rims and recessed centers on the underside.
      if (i % 3 === 0 && t > 0.16 && t < 0.93) {
        for (const sign of [-1, 1]) {
          const out = vec.clone().applyAxisAngle(axis, sign * 0.43)
          const tangent = new T.Vector3().crossVectors(out, axis)
          let previous
          for (const [radius, height, color] of [
            [0.35, 0.89, coral],
            [0.37, 1.14, lip],
            [0.21, 1.18, lip],
            [0, 1.04, bowl],
          ]) {
            const first = xyz.length / 3
            for (let m = 0; m < 10; m++) {
              const a = (tau * m) / 10
              v.copy(p)
                .addScaledVector(out, height * r)
                .addScaledVector(axis, r * radius * cos(a))
                .addScaledVector(tangent, r * radius * sin(a))
              vertex(v, color)
            }
            if (previous !== undefined) connect(10, first, previous)
            previous = first
          }
        }
      }
      let target
      if (i > 6 && i % 7 === 0) {
        target = new T.Object3D()
        root.add(target)
        onTap(target, r + 0.18, 0, strike)
      }
      rings.push({ start, end: xyz.length / 3, p, t, k, target, center: p.clone(), tangent: axis.clone() })
    }
  }
  const g = new T.BufferGeometry()
  const pos = new T.Float32BufferAttribute(xyz, 3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position', pos)
  const rest = pos.clone()
  g.setAttribute('rest', rest)
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(index)
  const armsMesh = mesh(root, g, skin())
  armsMesh.name = 'Kraken tentacles'
  armsMesh.frustumCulled = false
  const rotation = new T.Quaternion()
  return (time, power, phase) => {
    for (const { p, t, k, target, center } of rings) {
      const wave = phase - 3.4 * t + k * 1.3
      const scale = t * t * (3 - 2 * t)
      const swing = scale * (0.048 * sin(time * 1.7 + k - t * 3) + 0.44 * power * sin(wave))
      const dx = swing * cos(k * 0.77),
        dz = swing * sin(k * 0.77)
      const dy = scale * (0.058 * cos(time * 1.32 + k * 2 - t * 4) + 0.52 * power * (0.73 + cos(wave)))
      center.set(p.x + dx, p.y + dy, p.z + dz)
      if (target) target.position.copy(center)
    }
    // Rotate the cross sections with the traveling bend so the suction
    // cups keep their shape and follow the local surface normal.
    for (const [j, { start, end, p, t, center, tangent }] of rings.entries()) {
      axis
        .subVectors(t === 1 ? center : rings[j + 1].center, t === 0 ? center : rings[j - 1].center)
        .normalize()
      rotation.setFromUnitVectors(tangent, axis)
      for (let i = start; i < end; i++) {
        v.fromBufferAttribute(rest, i).sub(p).applyQuaternion(rotation).add(center)
        pos.setXYZ(i, v.x, v.y, v.z)
      }
    }
    pos.needsUpdate = true
    g.computeVertexNormals()
  }
}

// Sculpt the pointed mantle, flared fins, eye sockets and brow ridges
// from one surface. Pigment follows the longitudinal folds into the face.
function mantle() {
  const g = new T.SphereGeometry(1, 128, 84)
  const p = g.attributes.position
  const colors = []
  const garnet = new T.Color(0xc53338),
    ink = new T.Color(0x340e3d),
    c = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = p.getY(i),
      f = p.getZ(i)
    const front = T.MathUtils.smoothstep(f, 0.1, 0.62)
    const crest = T.MathUtils.smoothstep(v, 0.07, 1)
    const x = u * (0.83 - 0.33 * crest - 0.12 * v)
    const y = 0.077 + v * 1.06
    const cheek = Math.abs(x)
    const line = y - 0.49 * (cheek - 0.41)
    const brow = Math.exp(-((line - 0.034) ** 2 * 63 + (cheek - 0.4) ** 2 * 12))
    const socket = Math.exp(-((y + 0.132) ** 2 * 34 + (cheek - 0.4) ** 2 * 23))
    const fold = cos(29 * x + 2.5 * sin(3 * y) + 4 * f)
    const crease = cos(49 * line - 3 * cos(8 * cheek))
    const fin = Math.exp(-((v - 0.5) ** 2 * 13 + f * f * 7))
    const bill = Math.exp(-((y + 0.42) ** 2 * 14 + x * x * 17))
    const z =
      f * (0.839 - 0.092 * v) +
      0.019 * fold -
      0.51 * crest +
      front * (0.197 * brow - 0.13 * socket + 0.17 * bill + 0.01 * crease)
    p.setXYZ(i, x * (1 + fin * 0.385 + 0.018 * fold), y + 0.055 * fin, z)
    const light = 0.41 + 0.17 * f + 0.156 * fold + 0.14 * crease * front + 0.27 * brow - 0.41 * socket
    c.copy(ink).lerp(garnet, T.MathUtils.clamp(light, 0, 1))
    colors.push(c.r, c.g, c.b)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setAttribute('rest', p)
  g.computeVertexNormals()
  return g
}

export function kraken(parent, { tick, onTap }) {
  const root = new T.Group(),
    head = new T.Group()
  root.name = 'Kraken'
  root.position.set(12.09, 0, -5.68)
  parent.add(root)
  root.add(head)
  mesh(head, mantle(), skin()).name = 'Kraken mantle'
  const dark = new T.MeshStandardMaterial({ color: 0x290b2c, roughness: 0.49 })
  const gold = new T.MeshStandardMaterial({
    color: 0xffbd2b,
    emissive: 0xc24703,
    emissiveIntensity: 0.68,
    roughness: 0.21,
  })
  const gleam = new T.MeshBasicMaterial({ color: 0xfff5cc })
  function eye(material, x, y, z, w, h, d, angle = 0) {
    const m = mesh(head, new T.SphereGeometry(1, 26, 16), material, x, y, z)
    m.scale.set(w, h, d)
    m.rotation.z = angle
  }
  for (const s of [-1, 1]) {
    eye(dark, s * 0.405, -0.127, 0.671, 0.241, 0.185, 0.148, s * 0.29)
    eye(gold, s * 0.406, -0.132, 0.735, 0.185, 0.142, 0.119, s * 0.31)
    eye(dark, s * 0.388, -0.137, 0.838, 0.046, 0.119, 0.03, s * 0.12)
    eye(gleam, s * 0.388 - 0.031, -0.103, 0.865, 0.025, 0.032, 0.016)
  }
  let age = Infinity,
    phase = 0
  // A second tap sustains the swing without snapping the arms back to rest.
  const strike = () => {
    age = Math.min(age, Math.max(0, 2.35 - age))
  }
  onTap(head, 1.03, 0, strike)
  const wave = tentacles(root, onTap, strike)
  tick.push((time, dt, elapsed) => {
    age += elapsed
    const u = Math.min(1, age / 2.35)
    const power = sin(PI * u) ** 2
    phase += elapsed * tau * 0.98
    head.position.y = 0.44 + 0.044 * sin(time * 1.61) + power * 0.24
    head.rotation.set(
      -0.72 + 0.048 * sin(time * 1.5) + 0.13 * power * cos(phase),
      -0.39,
      0.08 + 0.11 * power * sin(phase),
      'YXZ',
    )
    wave(time, power, phase)
  })
}
