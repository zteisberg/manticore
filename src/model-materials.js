import * as T from 'three'
import { image, mesh, texture } from './paint.js'

// Shared 4 x 4 surface atlas. Foliage occupies its own alpha-tested 2 x 2
// atlas, so the opaque terrain can still render and shadow in one batch.
const surfaces = [
  'granite',
  'basalt',
  'lava',
  'ice',
  'masonry',
  'plaster',
  'tile',
  'oak',
  'moss',
  'sand',
  'snow',
  'bark',
  'brass',
  'linen',
  'tracery',
  'jade',
]
const foliage = ['apple', 'spruce', 'palm', 'ivy']

export async function loadDetails(id) {
  const files = ['surfaces']
  if (id !== 'caldera') files.push('foliage')
  if (id === 'tides') files.push('dial')
  const images = await Promise.all(files.map((name) => image('playmats/' + name + '.webp')))
  // The caller only uploads the images if this is still the current choice.
  return () => Object.fromEntries(files.map((name, i) => [name, texture(images[i])]))
}

// A small HDR reflection probe for the scenery only. Soft sky, dark ground,
// a warm window and cool strip of rim light in the polished metal and ice.
let probe
function reflections() {
  if (probe) return probe
  const w = 256,
    h = 128,
    data = new Uint16Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h
      const sky = T.MathUtils.smoothstep(v, 0.43, 0.73)
      const key = 8 * Math.exp(-((u - 0.32) ** 2 * 480 + (v - 0.7) ** 2 * 70))
      const rim = 6 * Math.exp(-((u - 0.87) ** 2 * 2200 + (v - 0.58) ** 2 * 32))
      const values = [
        0.07 + sky * 0.55 + key + rim * 0.55,
        0.05 + sky * 0.68 + key * 0.85 + rim * 0.8,
        0.04 + sky * 0.88 + key * 0.62 + rim,
        1,
      ]
      data.set(values.map(T.DataUtils.toHalfFloat), (y * w + x) * 4)
    }
  probe = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType)
  probe.mapping = T.EquirectangularReflectionMapping
  probe.needsUpdate = true
  return probe
}

function cell(name) {
  const leaf = foliage.indexOf(name)
  const n = leaf < 0 ? 4 : 2
  const index = leaf < 0 ? surfaces.indexOf(name) : leaf
  if (index < 0) throw new Error('Unknown surface ' + name)
  const inset = leaf < 0 ? 0.055 : 0.018
  return [((index % n) + inset) / n, 1 - (1 + Math.floor(index / n) - inset) / n, (1 - 2 * inset) / n]
}

export function finishMaterial(maps, name, options = {}) {
  const leaves = foliage.includes(name)
  const map = leaves ? maps.foliage : maps.surfaces
  const metal = name === 'brass'
  const material = new T.MeshStandardMaterial({
    map,
    envMap: reflections(),
    envMapIntensity: metal ? 0.87 : 0.31,
    roughness: metal ? 0.32 : 0.83,
    metalness: metal ? 0.78 : 0,
    ...(leaves
      ? { alphaTest: 0.4, alphaToCoverage: true, side: T.DoubleSide }
      : { bumpMap: map, bumpScale: metal ? 0.3 : 0.84 }),
    ...options,
  })
  material.userData.cell = cell(name)
  return material
}

// Moving pieces have their own local UVs. Remap each once, without making
// a private copy of the atlas per prop.
export function dressProps(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return
    const range = obj.material.userData.cell
    if (!range) return
    const [x, y, size] = range
    const uv = obj.geometry.attributes.uv
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        x + size * T.MathUtils.clamp(uv.getX(i), 0, 1),
        y + size * T.MathUtils.clamp(uv.getY(i), 0, 1),
      )
    obj.receiveShadow = true
  })
}

// Batch fixed pieces by material, retaining authored normals, UVs and
// ambient shading. The source shapes are never uploaded individually.
export function landscape(maps) {
  const batches = new Map()
  const rotation = new T.Quaternion(),
    euler = new T.Euler(),
    v = new T.Vector3(),
    tint = new T.Color()
  function part(shape, name, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, color = 0xffffff) {
    const layer = foliage.includes(name)
      ? 'ivy'
      : name === 'lava' || name === 'brass' || name === 'ice'
        ? name
        : 'granite'
    if (!batches.has(layer)) batches.set(layer, { xyz: [], uv: [], normals: [], colors: [], indices: [] })
    const { xyz, uv, normals, colors, indices } = batches.get(layer)
    const start = xyz.length / 3
    const a = shape.attributes
    const [u0, v0, span] = cell(name)
    rotation.setFromEuler(euler.set(rx, ry, rz, 'YXZ'))
    tint.set(color)
    for (let i = 0; i < a.position.count; i++) {
      v.fromBufferAttribute(a.position, i)
      v.set(v.x * w, v.y * h, v.z * d).applyQuaternion(rotation)
      xyz.push(x + v.x, y + v.y, z + v.z)
      const shade =
        (0.86 + 0.26 * T.MathUtils.clamp((v.y / h) * 1.75, -1, 1)) *
        (0.58 + 0.42 * T.MathUtils.smoothstep(y + v.y, 0, 0.42))
      colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
      v.fromBufferAttribute(a.normal, i)
      v.set(v.x / w, v.y / h, v.z / d)
        .normalize()
        .applyQuaternion(rotation)
      normals.push(v.x, v.y, v.z)
      uv.push(
        u0 + span * T.MathUtils.clamp(a.uv.getX(i), 0, 1),
        v0 + span * T.MathUtils.clamp(a.uv.getY(i), 0, 1),
      )
    }
    if (shape.index) for (const i of shape.index.array) indices.push(start + i)
    else for (let i = 0; i < a.position.count; i++) indices.push(start + i)
  }
  function finish(parent) {
    for (const [layer, b] of batches) {
      const geo = new T.BufferGeometry()
      for (const [name, array, size] of [
        ['position', b.xyz, 3],
        ['normal', b.normals, 3],
        ['color', b.colors, 3],
        ['uv', b.uv, 2],
      ])
        geo.setAttribute(name, new T.Float32BufferAttribute(array, size))
      geo.setIndex(b.indices)
      const material = finishMaterial(maps, layer, { vertexColors: true })
      delete material.userData.cell
      if (layer === 'lava') {
        material.emissive.setHex(0xffd3a8)
        material.emissiveMap = material.map
        material.emissiveIntensity = 1.6
      }
      if (layer === 'ice') material.roughness = 0.29
      const model = mesh(parent, geo, material)
      model.castShadow = model.receiveShadow = true
    }
  }
  return { part, finish }
}
