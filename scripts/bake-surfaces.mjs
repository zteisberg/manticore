// Optional offline bake. Run "node scripts/bake-surfaces.mjs" with ffmpeg on PATH.
// Keep samples inside each tile so a dark joint cannot cut a groove into its neighbor.
import { execFileSync } from 'node:child_process'
const side = 768
const tile = side / 4
const path = 'assets/playmats/'
const raw = ['-f', 'rawvideo', '-pix_fmt', 'rgb24']
const source = execFileSync(
  'ffmpeg',
  ['-v', 'error', '-i', path + 'surfaces.webp', '-vf', `scale=${side}:${side}:flags=area`, ...raw, '-'],
  { maxBuffer: side * side * 4 },
)
const normal = Buffer.alloc(source.length)
const finish = Buffer.alloc(source.length)
// Relief, base roughness and cavity response. Polished ice and jade keep
// shallow scratches, while mortar and porous rock get deeper recesses.
const profiles = [
  [3.8, 0.67, 1.4],
  [4.2, 0.55, 1.6],
  [1.7, 0.61, 0.8],
  [1.95, 0.22, 0.5],
  [4.5, 0.72, 2],
  [1.6, 0.87, 0.98],
  [3.2, 0.58, 1.45],
  [4.1, 0.69, 1.5],
  [2.5, 0.94, 1.2],
  [2.1, 0.83, 0.9],
  [1.4, 0.84, 0.65],
  [4, 0.88, 1.6],
  [2.8, 0.31, 0.94],
  [1.9, 0.9, 0.65],
  [4.2, 0.65, 1.65],
  [1.4, 0.19, 0.4],
]
const channel = (value) => Math.round(255 * Math.min(1, Math.max(0, value)))
for (const [i, [depth, rough, cavity]] of profiles.entries()) {
  const left = (i % 4) * tile,
    top = Math.floor(i / 4) * tile
  function height(x, y) {
    const offset =
      3 * ((top + Math.min(tile - 1, Math.max(0, y))) * side + left + Math.min(tile - 1, Math.max(0, x)))
    return (0.25 * source[offset] + 0.65 * source[offset + 1] + 0.1 * source[offset + 2]) / 255
  }
  for (let y = 0; y < tile; y++)
    for (let x = 0; x < tile; x++) {
      // Sobel in tangent space. Texture V runs up the source image.
      let dx = 0,
        dy = 0,
        local = 0
      for (const delta of [-1, 0, 1]) {
        const weight = delta === 0 ? 0.25 : 0.125
        dx += (height(x - 1, y + delta) - height(x + 1, y + delta)) * depth * weight
        dy += (height(x + delta, y + 1) - height(x + delta, y - 1)) * depth * weight
      }
      for (const r of [2, 5, 10]) {
        local += height(x + r, y) + height(x - r, y) + height(x, y + r) + height(x, y - r)
      }
      const groove = local / 12 - height(x, y)
      const length = Math.hypot(dx, dy, 1)
      const pos = 3 * ((top + y) * side + left + x)
      normal[pos] = channel(0.5 + (0.5 * dx) / length)
      normal[pos + 1] = channel(0.5 + (0.5 * dy) / length)
      normal[pos + 2] = channel(0.5 + 0.5 / length)
      finish[pos] = channel(1 - Math.min(0.52, Math.max(0, groove) * cavity))
      finish[pos + 1] = channel(Math.max(0.13, rough + groove * 0.63 + Math.min(0.08, (length - 1) * 0.3)))
      finish[pos + 2] = 0
    }
}
for (const [file, bytes] of [
  ['normal', normal],
  ['finish', finish],
]) {
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      ...raw,
      '-s',
      `${side}x${side}`,
      '-i',
      '-',
      '-frames:v',
      '1',
      '-c:v',
      'libwebp',
      '-quality',
      '88',
      path + file + '.webp',
    ],
    { input: bytes },
  )
}
