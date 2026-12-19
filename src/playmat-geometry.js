import * as T from 'three'
import { meadowHeight } from './mill-stream.js'

// The playing plane is XY here, with +Z up. The tabletop rotates it into
// world space. Keep the original UV scale even where the corners turn.
const halfWidth = 13.8,
  halfHeight = 8.9
const tau = 2 * Math.PI

function outline(radius, extra = 0) {
  const w = halfWidth + extra - radius,
    h = halfHeight + extra - radius
  const path = []
  for (let i = 0; i < 4; i++) {
    const x = i === 0 || i === 3 ? w : -w
    const y = i < 2 ? h : -h
    for (let j = 0; j < 16; j++) {
      const a = ((i + j / 16) * tau) / 4
      path.push([x, y, Math.cos(a), Math.sin(a)])
    }
    const segments = i % 2 ? 54 : 92
    for (let j = 0; j < segments; j++) {
      const f = 1 - (2 * j) / segments
      path.push(i % 2 ? [x, y * f, Math.sign(x), 0] : [x * f, y, 0, Math.sign(y)])
    }
  }
  return path
}

function strip() {
  const position = [],
    color = [],
    uv = [],
    index = []
  return {
    vertex(x, y, z, tint) {
      position.push(x, y, z)
      color.push(tint.r, tint.g, tint.b)
      uv.push(x / (halfWidth * 2) + 0.5, y / (halfHeight * 2) + 0.5)
    },
    ring(count) {
      const start = position.length / 3 - count
      if (!start) return
      for (let i = 0; i < count; i++) {
        const a = start + i,
          b = start + ((i + 1) % count)
        if (start === 1) index.push(0, a, b)
        else index.push(a - count, a, b, b, b - count, a - count)
      }
    },
    finish() {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
      geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3))
      geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      geometry.setIndex(index)
      geometry.computeVertexNormals()
      return geometry
    },
  }
}

const edges = {
  classic: [0x543222, 0xd69b53],
  tides: [0x77472d, 0xf1ba66],
  hollow: [0x244043, 0x59a794],
  meadow: [0x63432c, 0x92a449],
  caldera: [0x432631, 0xff601c],
  frost: [0x2e548b, 0x9eeaff],
}

// Leave room behind each group of peaks for its downhill slopes. The
// extension tapers out around the corners and never moves the waterline.
function mountainFootprint(x, ny) {
  if (ny <= 0) return 0
  const lobe = (center, width) => 1 - T.MathUtils.smoothstep(Math.abs(x - center), 0, width)
  const depth =
    0.46 +
    1.94 * lobe(-10.7, 4.6) +
    1.88 * lobe(0.4, 4.7) +
    3.23 * lobe(5.32, 5.36) +
    2.28 * lobe(10.35, 3.87)
  return depth * ny ** 3
}

// The Frostfall shoreline follows the same outline as the edge of the lake.
export function playmatContour({ id, color }) {
  const tailored = Boolean(color) || id === 'classic'
  const chart = id === 'tides'
  const radius = tailored ? 1.26 : chart ? 1.55 : 2.12
  const path = outline(radius, chart ? 1 : 0)
  // Periodic detail meets cleanly at the seam and stays put on reload.
  const contour = path.map(([cx, cy, nx, ny], i) => {
    const a = (i * tau) / path.length
    const ripple = (k) => Math.sin(k * a)
    const swell = 0.55 * ripple(9) + 0.26 * ripple(17) + 0.19 * ripple(31)
    const chip = 0.5 * ripple(44) + 0.3 * ripple(83) + 0.2 * ripple(113)
    const inset = tailored ? 0.02 : chart ? 0.15 * (1 + swell + chip) : 0.42 * (1 + swell + chip * 0.38)
    const hand = ny > 0 && cx < 0 && cx > -10
    // Water must stay at lake level even under the lowest banks.
    const rise = chart
      ? ny * ny * Math.max(0, 0.21 + 0.18 * swell + 0.09 * chip)
      : (hand ? 0.1 : 0.32) * (1 - swell + chip * 0.5)
    const lift = id === 'frost' ? 0 : tailored ? 0.025 : rise
    // Leave a little width between rows even in the deepest notch.
    const extension = id === 'frost' ? mountainFootprint(cx, ny) : 0
    const r = radius - T.MathUtils.clamp(inset, 0, 0.84) + extension
    return { cx, cy, nx, ny, r, lift, chip, swell, extension }
  })
  return { contour, radius, rocky: !tailored && !chart }
}

export function playmatGeometry(theme) {
  const { id, color } = theme
  const { contour, radius, rocky } = playmatContour(theme)
  const [base, accent] = (edges[id] ?? [color, color]).map((c) => new T.Color(c))
  const depth = color ? 0.29 : rocky ? 1.04 : id === 'tides' ? 0.095 : 0.62
  const face = strip(),
    wall = strip()
  const white = new T.Color()
  face.vertex(0, 0, 0, white)
  // Flat center, gently rising shoulder, then a rounded lip.
  const meadow = id === 'meadow'
  if (meadow) {
    // Subdivide just the perimeter. Nested scaled copies keep all triangles
    // facing up through the bends of the stream and around the corners.
    for (let i = 0; i < 32; i++) {
      const scale = 0.74 + (0.26 * i) / 32
      for (const { cx, cy, nx, ny } of contour) {
        const x = (cx + nx * (radius - 0.96)) * scale
        const y = (cy + ny * (radius - 0.96)) * scale
        face.vertex(x, y, meadowHeight(x, -y), white)
      }
      face.ring(contour.length)
    }
  }
  for (const [inset, rise, shade] of [
    [1.22, 0, 1],
    [0.96, 0, 1],
    [0.54, 0.48, 0.94],
    [0.23, 1, 1],
    [0.095, 0.96, 1.09],
    [0.04, 0.76, 0.81],
  ]) {
    if (meadow && inset > 0.96) continue
    for (const { cx, cy, nx, ny, r, lift } of contour) {
      const d = radius - inset - (radius - r) * Math.max(0, (0.96 - inset) / 0.92)
      const x = cx + nx * d,
        y = cy + ny * d
      face.vertex(x, y, meadow ? meadowHeight(x, -y) : lift * rise, white.clone().multiplyScalar(shade))
    }
    face.ring(contour.length)
  }
  // Continue from the exact last row of the face. The lower rows narrow
  // toward the foot, leaving a dark undercut and a separate binding.
  for (const [out, level, light, trim] of [
    [-0.04, 0, 0.84, 0.6],
    [0.012, 0.065, 1, 1],
    [0.032, 0.14, 0.94, 0.45],
    [0.024, 0.22, 0.54, 0],
    [0.01, 0.46, 0.93, 0],
    [-0.03, 0.61, 0.6, 0],
    [-0.07, 0.68, 0.83, 0.6],
    [-0.08, 0.73, 0.68, 0.36],
    [-0.13, 0.85, 0.46, 0],
    [-0.23, 1, 0.12, 0],
  ]) {
    for (const { cx, cy, nx, ny, r, lift, chip, swell } of contour) {
      const rough = rocky ? chip * 0.15 * Math.sin(Math.PI * level) : 0
      const d = r + (id === 'tides' ? -0.04 + (out + 0.04) * 0.15 : out + rough)
      const top = meadow ? meadowHeight(cx + nx * (r - 0.04), -cy - ny * (r - 0.04)) : lift * 0.76
      const z = top * (id === 'tides' ? 1 : 1 - level) - depth * level
      const tint = base.clone().lerp(accent, trim * (rocky ? 0.65 + 0.35 * swell : 1))
      wall.vertex(cx + nx * d, cy + ny * d, z, tint.multiplyScalar(light * (rocky ? 1 + chip * 0.45 : 1)))
    }
    wall.ring(contour.length)
  }
  return { face: face.finish(), wall: wall.finish(), depth }
}
