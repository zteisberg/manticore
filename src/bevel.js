import * as T from 'three'

// Six inset faces, twelve narrow edge strips and eight clipped corners.
// Build the topology once. At batch time the inset is measured in scene
// units, so a long beam has the same bevel across its ends and sides.
function template() {
  const shape = new T.BoxGeometry(),
    { position, normal } = shape.attributes
  const corners = Array.from({ length: 8 }, () => [])
  for (let i = 0; i < 24; i++) {
    const key =
      Number(position.getX(i) > 0) + 2 * Number(position.getY(i) > 0) + 4 * Number(position.getZ(i) > 0)
    const axis = normal.getX(i) ? 0 : normal.getY(i) ? 1 : 2
    corners[key][axis] = i
  }
  const indices = [...shape.index.array]
  function triangle(a, b, c) {
    const va = new T.Vector3().fromBufferAttribute(normal, a)
    const vb = new T.Vector3().fromBufferAttribute(normal, b)
    const vc = new T.Vector3().fromBufferAttribute(normal, c)
    // Evaluate winding on a reference bevel.
    const point = (i, n) => new T.Vector3().fromBufferAttribute(position, i).addScaledVector(n, 0.1)
    const p = point(a, va)
    const outward = point(b, vb).sub(p).cross(point(c, vc).sub(p)).dot(va)
    if (outward > 0) indices.push(a, b, c)
    else indices.push(a, c, b)
  }
  corners.forEach((corner, key) => {
    triangle(...corner)
    for (let axis = 0; axis < 3; axis++) {
      const other = key ^ (1 << axis)
      if (other < key) continue
      const i = (axis + 1) % 3,
        j = (axis + 2) % 3
      triangle(corner[i], corner[j], corners[other][j])
      triangle(corner[i], corners[other][j], corners[other][i])
    }
  })
  shape.setIndex(indices)
  return shape
}
const box = template()
export function bevelBox(shape, w, h, d) {
  if (shape.type !== 'BoxGeometry' || shape.attributes.position.count !== 24) return shape
  const width = Math.min(w, h, d)
  if (width < 0.04 || Math.max(w, h, d) < 0.16) return shape
  const radius = Math.min(0.036, width * 0.16)
  const { position, normal } = box.attributes,
    p = shape.attributes.position,
    n = shape.attributes.normal
  for (let i = 0; i < 24; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const nx = n.getX(i),
      ny = n.getY(i),
      nz = n.getZ(i)
    position.setXYZ(
      i,
      nx ? x : x * (1 - (2 * radius) / w),
      ny ? y : y * (1 - (2 * radius) / h),
      nz ? z : z * (1 - (2 * radius) / d),
    )
    // Bias each vertex normal toward the large face. Precompensate for
    // the inverse scale applied by landscape() to all source normals.
    normal.setXYZ(i, (nx + x * 0.16) * w, (ny + y * 0.16) * h, (nz + z * 0.16) * d)
  }
  return box
}
