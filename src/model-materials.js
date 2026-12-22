import { bevelBox } from './bevel.js'
import { bakeLandscape } from './vertex-light.js'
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
  const files = ['surfaces', 'normal', 'finish']
  if (id !== 'caldera') files.push('foliage')
  if (id === 'tides') files.push('dial')
  const images = await Promise.all(files.map((name) => image('playmats/' + name + '.webp')))
  // The caller only uploads the images if this is still the current choice.
  return () => {
    const maps = Object.fromEntries(files.map((name, i) => [name, texture(images[i])]))
    maps.normal.colorSpace = maps.finish.colorSpace = T.NoColorSpace
    return maps
  }
}

// Three builds and caches the PMREM for a standard material's equirectangular
// map. Disposing the source on a mat switch also releases its filtered cube.
export function reflections({ key, rim, probe: [sky, ground, horizon] }) {
  const w = 256,
    h = 128
  const data = new Uint16Array(w * h * 4)
  const rgb = (hex) => new T.Vector3().setFromColor(new T.Color(hex))
  const upper = rgb(sky),
    lower = rgb(ground),
    band = rgb(horizon)
  const sun = rgb(key[0]),
    back = rgb(rim[0])
  const axis = new T.Vector3(...key[2]).normalize(),
    edge = new T.Vector3(...rim[2]).normalize()
  const ray = new T.Vector3(),
    light = new T.Vector3()
  for (let y = 0; y < h; y++) {
    const latitude = Math.PI * ((y + 0.5) / h - 0.5)
    const height = Math.sin(latitude),
      radius = Math.cos(latitude)
    const blend = T.MathUtils.smoothstep(height, -0.18, 0.68)
    const bounce = Math.exp(-32 * (height + 0.08) ** 2)
    for (let x = 0; x < w; x++) {
      const azimuth = 2 * Math.PI * ((x + 0.5) / w - 0.5)
      ray.set(radius * Math.cos(azimuth), height, radius * Math.sin(azimuth))
      light
        .copy(lower)
        .lerp(upper, blend)
        .addScaledVector(band, bounce)
        .addScaledVector(sun, 9 * key[1] * Math.exp(34 * (axis.dot(ray) - 1)))
        .addScaledVector(back, 14 * rim[1] * Math.exp(18 * (edge.dot(ray) - 1)))
      const i = 4 * (y * w + x)
      data[i] = T.DataUtils.toHalfFloat(light.x)
      data[i + 1] = T.DataUtils.toHalfFloat(light.y)
      data[i + 2] = T.DataUtils.toHalfFloat(light.z)
      data[i + 3] = 0x3c00 // 1.0
    }
  }
  const map = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType)
  map.mapping = T.EquirectangularReflectionMapping
  map.needsUpdate = true
  return map
}

function cell(name) {
  const leaf = foliage.indexOf(name)
  const n = leaf < 0 ? 4 : 2
  const index = leaf < 0 ? surfaces.indexOf(name) : leaf
  if (index < 0) throw new Error('Unknown surface ' + name)
  const inset = leaf < 0 ? 0.055 : 0.018
  return [((index % n) + inset) / n, 1 - (1 + Math.floor(index / n) - inset) / n, (1 - 2 * inset) / n]
}

// AgX rolls bright colors towards white. Keep some of the original hue in
// luminous surfaces and anchor the dark end of the illustrated playmats.
export const sceneryTone = `
  #ifdef TONE_MAPPING
  {
    vec3 sceneLight = max(gl_FragColor.rgb, vec3(0.0));
    float peak = max(max(sceneLight.r,sceneLight.g),sceneLight.b);
    vec3 film = pow(toneMapping(sceneLight), vec3(1.16));
    float level = max(max(film.r,film.g),film.b);
    vec3 hue = sceneLight * (level / max(peak,0.0001));
    gl_FragColor.rgb = mix(film, hue, 0.23 + 0.31 * smoothstep(0.6,3.0,peak));
  }
  #endif
`

export function finishMaterial(maps, name, options = {}) {
  const leaves = foliage.includes(name)
  const map = leaves ? maps.foliage : maps.surfaces
  const metal = name === 'brass'
  const material = new T.MeshStandardMaterial({
    map,
    envMap: maps.probe,
    envMapIntensity: metal ? 0.92 : leaves ? 0.28 : 0.34,
    roughness: leaves ? 0.74 : 1,
    metalness: metal ? 0.78 : 0,
    ...(leaves
      ? { alphaTest: 0.4, alphaToCoverage: true, side: T.DoubleSide }
      : { normalMap: maps.normal, roughnessMap: maps.finish, aoMap: maps.finish }),
    ...options,
  })
  // Silhouette Fresnel rim against the dark void, plus warm backlit
  // translucency on foliage canopies that automatically follows the active key light.
  material.customProgramCacheKey = () => (leaves ? 'scenery-foliage' : 'scenery-rim')
  material.onBeforeCompile = (shader) => {
    if (!leaves) {
      // Use the color UV for all three data channels. Projected cliff shaders
      // can redirect it to their dominant plane before Three builds the TBN.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec2 detailUv = vMapUv;
        #define vNormalMapUv detailUv
        #define vRoughnessMapUv detailUv
        #define vAoMapUv detailUv
        #include <map_fragment>`,
      )
      // A filtered normal shortens as its texels diverge. Widen the highlight
      // by that lost variance, in addition to Three's geometric specular AA.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        T.ShaderChunk.normal_fragment_maps.replace(
          'mapN.xy *= normalScale;',
          `
          float variance = saturate(1.0 - dot(mapN,mapN));
          roughnessFactor = sqrt(roughnessFactor*roughnessFactor + min(0.09, variance*0.32));
          mapN.xy *= normalScale;`,
        ),
      )
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <tonemapping_fragment>', sceneryTone)
      .replace(
        '#include <opaque_fragment>',
        `
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 keyDir = directionalLights[0].direction;
        vec3 keyNorm = normalize(directionalLights[0].color + vec3(0.001));
        float ndv = saturate(dot(geometryNormal, geometryViewDir));
        float fresnel = pow(1.0 - ndv, ${leaves ? '2.6' : '3.2'});
        float sunSide = smoothstep(-0.25, 0.7, dot(geometryNormal, keyDir));
        ${
          leaves
            ? `
        float back = pow(saturate(dot(geometryViewDir, -keyDir)), 2.2);
        float wrap = saturate((dot(geometryNormal, keyDir) + 0.72) / 1.72);
        vec3 translucency = diffuseColor.rgb * directionalLights[0].color * vec3(0.48, 0.56, 0.14);
        outgoingLight += translucency * (0.24 * wrap + 0.42 * back);
        vec3 leafRim = diffuseColor.rgb * mix(vec3(0.18, 0.3, 0.24), keyNorm * 1.45, sunSide);
        outgoingLight += leafRim * fresnel * (0.14 + 0.42 * sunSide);
        `
            : `
        vec3 baseTint = mix(vec3(0.32), diffuseColor.rgb, 0.55);
        vec3 rimTint = mix(vec3(0.32, 0.52, 0.78), keyNorm * 1.18, sunSide);
        outgoingLight += baseTint * rimTint * fresnel * (0.12 + 0.34 * sunSide);
        `
        }
      }
      #endif
      #include <opaque_fragment>
      `,
      )
  }
  material.userData.cell = cell(name)
  return material
}

// Blend windblown snow into the cliff face on one continuous surface.
// Vertex red stores snow depth, green gully shading, blue snow bounce.
export function alpineMaterial(maps) {
  const material = finishMaterial(maps, 'snow', {
    vertexColors: true,
    normalScale: new T.Vector2(0.65, 0.65),
  })
  const [u, v, span] = cell('granite')
  const [snowU, snowV] = cell('snow')
  const light = material.onBeforeCompile
  material.customProgramCacheKey = () => 'frost-shore'
  material.onBeforeCompile = (shader) => {
    light(shader)
    // Project rock and snow from three axes to keep the grain equally fine
    // on sheer walls, sloping spurs and the rounded corners.
    const varyings = 'varying vec3 ridgePosition, ridgeWeight;\n'
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       ridgePosition = position * 0.49 + vec3(0.38, 0.2, 0.13) * position.y;
       ridgeWeight = pow(abs(normal), vec3(4.0));`,
      )
    shader.fragmentShader =
      varyings +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `{
        vec3 p = abs(fract(ridgePosition*0.5)*2.0 - 1.0) * ${span};
        vec2 tile = vec2(${u},${v});
        vec3 weights = ridgeWeight / dot(ridgeWeight, vec3(1.0));
        vec3 rock = texture2D(map, tile + p.zy).rgb * weights.x
                  + texture2D(map, tile + p.xz).rgb * weights.y
                  + texture2D(map, tile + p.xy).rgb * weights.z;
        tile = vec2(${snowU},${snowV});
        vec3 snow = texture2D(map, tile + p.zy).rgb * weights.x
                  + texture2D(map, tile + p.xz).rgb * weights.y
                  + texture2D(map, tile + p.xy).rgb * weights.z;
        float depth = vColor.r + 0.27 * (snow.r - 0.5) + 0.32 * rock.r;
        vec2 plane = weights.x>max(weights.y,weights.z) ? p.zy : (weights.y>weights.z ? p.xz : p.xy);
        detailUv=(depth>0.515 ? tile : vec2(${u},${v}))+plane;
        rock *= vec3(0.5,0.66,0.94);
        diffuseColor.rgb = mix(rock, snow, smoothstep(0.39,0.64,depth)) * vColor.g * (1.0+vec3(0.04,0.26,0.47)*vColor.b);
      }`,
        )
        .replace('#include <color_fragment>', '')
  }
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
export function landscape(maps, theme) {
  const batches = new Map()
  const rotation = new T.Quaternion(),
    euler = new T.Euler(),
    v = new T.Vector3(),
    out = new T.Vector3(),
    tint = new T.Color()
  function part(
    shape,
    name,
    x,
    y,
    z,
    w,
    h,
    d,
    rx = 0,
    ry = 0,
    rz = 0,
    color = 0xffffff,
    normalOrigin = null,
  ) {
    const layer = foliage.includes(name)
      ? 'ivy'
      : name === 'lava' || name === 'brass' || name === 'ice'
        ? name
        : 'granite'
    if (!batches.has(layer)) batches.set(layer, { xyz: [], uv: [], normals: [], colors: [], indices: [] })
    const { xyz, uv, normals, colors, indices } = batches.get(layer)
    const start = xyz.length / 3
    shape = bevelBox(shape, w, h, d)
    const a = shape.attributes
    const [u0, v0, span] = cell(name)
    rotation.setFromEuler(euler.set(rx, ry, rz, 'YXZ'))
    tint.set(color)
    for (let i = 0; i < a.position.count; i++) {
      v.fromBufferAttribute(a.position, i)
      v.set(v.x * w, v.y * h, v.z * d).applyQuaternion(rotation)
      const wx = x + v.x,
        wy = y + v.y,
        wz = z + v.z
      xyz.push(wx, wy, wz)
      const shade =
        (0.84 + 0.28 * T.MathUtils.clamp((v.y / h) * 1.75, -1, 1)) *
        (0.42 + 0.58 * T.MathUtils.smoothstep(wy, 0, 0.48))
      colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
      v.fromBufferAttribute(a.normal, i)
      v.set(v.x / w, v.y / h, v.z / d)
        .normalize()
        .applyQuaternion(rotation)
      if (normalOrigin) {
        out.set(wx - normalOrigin[0], wy - normalOrigin[1], wz - normalOrigin[2])
        if (out.lengthSq() > 1e-5) v.lerp(out.normalize(), 0.72).normalize()
      }
      normals.push(v.x, v.y, v.z)
      uv.push(
        u0 + span * T.MathUtils.clamp(a.uv.getX(i), 0, 1),
        v0 + span * T.MathUtils.clamp(a.uv.getY(i), 0, 1),
      )
    }
    if (shape.index) for (const i of shape.index.array) indices.push(start + i)
    else for (let i = 0; i < a.position.count; i++) indices.push(start + i)
  }
  function finish(parent, finishStone) {
    if (theme) bakeLandscape(batches, theme)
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
      if (theme === 'tides' && layer === 'granite') {
        const light = material.onBeforeCompile
        material.customProgramCacheKey = () => 'chart-ink'
        material.normalScale.setScalar(0.74)
        material.onBeforeCompile = (shader) => {
          light(shader)
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              // Warm gouache washes over the textured sand, stone and stucco.
              vec2 tile = floor(vMapUv*4.0);
              if(tile == vec2(1,1)) diffuseColor.rgb = vec3(0.95,0.71,0.37) + 0.36*diffuseColor.rgb;
              if(tile == vec2(1,2)) diffuseColor.rgb += vec3(0.37,0.26,0.11);
              if(tile == vec2(0,3)) diffuseColor.rgb = vec3(0.11,0.091,0.083) + diffuseColor.rgb*0.97;
              if(tile == vec2(2,2)) diffuseColor.rgb += vec3(0.14,0.079,0.045);
            `,
            )
            .replace(
              '#include <opaque_fragment>',
              `
              float contour = smoothstep(0.06,0.29,abs(dot(geometryNormal,geometryViewDir)));
              outgoingLight = mix(vec3(0.036,0.014,0.016),outgoingLight + diffuseColor.rgb*0.18,0.12+contour*0.88);
              #include <opaque_fragment>`,
            )
        }
      }
      if (layer === 'granite') finishStone?.(material)
      delete material.userData.cell
      if (layer === 'lava') {
        material.emissive.setHex(0xffd3a8)
        material.emissiveMap = material.map
        material.emissiveIntensity = 1.6
      }
      const model = mesh(parent, geo, material)
      model.castShadow = model.receiveShadow = true
    }
  }
  return { part, finish }
}
