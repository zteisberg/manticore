// A temporary height field in playmat space. Each 1/6-unit cell stores the
// highest solid vertex. Sample the local horizon on the outward-facing side
// of each surface once when building the mat. Keep foliage out of the field.
const side = 256,
  directions = [-1, 1, -side, side]
function index(x, z) {
  return Math.round(x * 6) + 128 + (Math.round(z * 6) + 128) * side
}
export function horizon(solids) {
  const tops = new Float32Array(side * side)
  for (const positions of solids) {
    for (let i = 0; i < positions.length; i += 3) {
      const k = index(positions[i], positions[i + 2])
      tops[k] = Math.max(tops[k], positions[i + 1])
    }
  }
  return (x, y, z, nx, nz) => {
    const k = index(x + nx * 0.21, z + nz * 0.21)
    // Ignore shallow changes in grade and saturate at a 45 degree horizon.
    const above = y + 0.065
    let blocked = 0
    for (const step of directions) {
      const rise = Math.max((tops[k + step] - above) * 6, (tops[k + 3 * step] - above) * 2)
      blocked += Math.min(1, Math.max(0, rise))
    }
    return 1 - 0.0875 * blocked
  }
}

// Linear RGB gains for skylight reflected off the local ground. A second,
// weaker tint remains in crevices where direct sky visibility is limited.
const ground = {
  classic: [0.29, 0.13, 0.09],
  meadow: [0.14, 0.33, 0.06],
  tides: [0.035, 0.24, 0.27],
  hollow: [0.02, 0.32, 0.22],
  frost: [0.08, 0.34, 0.48],
}
export function bakeLandscape(batches, id) {
  const shade = horizon([...batches].filter(([name]) => name !== 'ivy').map(([, b]) => b.xyz))
  const bounce = ground[id]
  for (const { xyz, normals, colors } of batches.values()) {
    for (let i = 0; i < xyz.length; i += 3) {
      const y = xyz[i + 1]
      const ao = shade(xyz[i], y, xyz[i + 2], normals[i], normals[i + 2])
      const gain = ((1 - normals[i + 1]) * 0.65 + (1 - ao) * 0.65) / (1 + Math.max(0, y) * 0.4)
      for (let c = 0; c < 3; c++) colors[i + c] *= ao * (1 + bounce[c] * gain)
    }
  }
}
