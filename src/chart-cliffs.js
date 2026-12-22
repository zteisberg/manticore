import * as T from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { finishMaterial } from './model-materials.js'
import { mesh } from './paint.js'

const { sin, cos, abs, sign, PI } = Math
const tau = 2 * PI
const strata = new ImprovedNoise()
const noise = (x, y, z) => strata.noise(x, y, z)

// A closed section at each station. Share vertices around the entire
// perimeter, including the return along the ceiling of a sea arch.
function carve(rows, sides, sample) {
  const positions = [],
    indices = [],
    uv = []
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col < sides; col++) {
      const [x, y, z] = sample(row / rows, (tau * col) / sides)
      positions.push(x, y, z)
      uv.push(T.MathUtils.pingpong(0.54 * x + 0.43 * z), T.MathUtils.pingpong(y * 0.62 + z * 0.25))
      if (row) {
        const a = (row - 1) * sides + col
        const b = (row - 1) * sides + ((col + 1) % sides)
        indices.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function relief(x, y, z) {
  // Deep vertical joints, softer diagonal bedding, and fine pitting.
  const fracture = abs(noise(3.8 * x + 0.68 * y, 0.64 * y, 3.5 * z))
  const bed = noise(1.44 * x, 5.14 * y + x, 1.56 * z)
  return 0.098 * bed + 0.035 * noise(13 * x, 9 * y, 11 * z) - 0.092 * Math.exp(-16 * fracture)
}

// Each landmark has its own surveyed profile. At each section specify
// the outside x/y, the opening x/y, the center depth and the half thickness.
const bridge = [
  [-1.61, -0.13, -0.79, -0.13, 0.05, 0.69],
  [-1.44, 0.43, -0.68, 0.27, 0, 0.54],
  [-1.25, 1.13, -0.65, 0.62, -0.09, 0.55],
  [-1.06, 1.38, -0.51, 0.94, -0.11, 0.44],
  [-0.77, 1.74, -0.18, 1.12, -0.08, 0.52],
  [-0.25, 1.79, 0.12, 1.19, 0, 0.45],
  [0.23, 1.63, 0.38, 1.04, 0.055, 0.4],
  [0.66, 1.48, 0.59, 0.86, 0.12, 0.48],
  [1.16, 1.03, 0.76, 0.55, 0.17, 0.37],
  [1.33, 0.51, 0.73, 0.23, 0.15, 0.47],
  [1.62, -0.13, 0.86, -0.13, 0.09, 0.58],
]
const cave = [
  [-1.14, 0.06, -0.66, 0.06, 0.12, 0.62],
  [-1.19, 0.82, -0.69, 0.62, 0.04, 0.56],
  [-0.96, 1.51, -0.55, 0.96, 0, 0.49],
  [-0.51, 1.81, -0.3, 1.19, -0.08, 0.54],
  [-0.19, 1.74, 0.05, 1.31, -0.16, 0.57],
  [0.27, 1.89, 0.28, 1.14, -0.18, 0.58],
  [0.94, 1.63, 0.52, 0.95, 0.06, 0.53],
  [1.13, 1.17, 0.64, 0.61, 0.13, 0.64],
  [1.11, 0.08, 0.73, 0.08, 0.23, 0.59],
]

function arch(profile) {
  const outside = new T.CatmullRomCurve3(profile.map(([x, y, , , z]) => new T.Vector3(x, y, z)))
  const inside = new T.CatmullRomCurve3(profile.map(([, , x, y, , depth]) => new T.Vector3(x, y, depth)))
  const square = (v) => sign(v) * abs(v) ** 0.64
  return carve(94, 52, (t, a) => {
    const outer = outside.getPoint(t),
      inner = inside.getPoint(t)
    const span = square(cos(a)),
      face = square(sin(a))
    const z = outer.z + inner.z * face
    const x = T.MathUtils.lerp(inner.x, outer.x, 0.5 + 0.5 * span)
    const y = T.MathUtils.lerp(inner.y, outer.y, 0.5 + 0.5 * span)
    const cut = relief(x, y, z)
    const bank = 0.089 * sin(5.6 * x + 1.3 * y) + 0.059 * sin(11 * x - 1.8 * y + z)
    return [
      x + (outer.x - inner.x) * span * cut,
      y + (outer.y - inner.y) * span * cut + 0.09 * noise(x * 3, z * 3, y),
      z + face * (cut + bank),
    ]
  })
}

// Rise from a wave-cut toe to a broken rim, then turn inward over the
// summit. Narrow ridges erode into points while the waterfall shelves
// retain a broad shoulder and a shallow channel at the top.
function headland(seed, needle) {
  return carve(needle ? 26 : 42, needle ? 38 : 72, (t, a) => {
    const u = cos(a),
      v = -sin(a)
    const slope = needle ? (1 - t) ** 0.77 : 1 - 0.22 * t - 0.78 * t ** 9
    const fold = 0.14 * sin(5 * a + seed + 0.59 * t) + 0.082 * cos(9 * a - seed + t) + 0.065 * sin(13 * a + t)
    const r = slope * (1 + fold + 0.14 * cos(8 * t))
    const x = u * r + t * 0.14 * sin(seed),
      z = v * r + 0.12 * t * cos(seed)
    const y = -0.17 + (needle ? 1.54 * t : 1.28 * (1 - (1 - t) ** 1.72))
    const cut = relief(x + seed, y, z)
    const crown = 0.28 * noise(1.55 * x + seed, 1.57 * z, seed) + 0.095 * noise(4 * x, 2 * z, seed)
    const shoulder = T.MathUtils.smoothstep(t, 0.38, 0.87)
    return [x + u * slope * cut, y + shoulder * (crown + cut * 0.38), z + v * slope * cut]
  })
}

function limestone(maps) {
  const mat = finishMaterial(maps, 'granite', { normalScale: new T.Vector2(0.66, 0.66) })
  const [u, v, size] = mat.userData.cell
  const light = mat.onBeforeCompile
  mat.customProgramCacheKey = () => 'chart-limestone'
  mat.onBeforeCompile = (shader) => {
    light(shader)
    const varying = 'varying vec3 crag, slope;\n'
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      crag=position;
      crag.y=(modelMatrix*vec4(position,1.0)).y;
      slope=normal;
    `,
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec3 w=pow(abs(normalize(slope)),vec3(4.0));
      w/=max(0.0001,w.x+w.y+w.z);
      vec3 p=abs(fract(0.47*crag+0.14*crag.y)*2.0-1.0)*${size};
      vec2 base=vec2(${u},${v});
      detailUv=base+(w.x>max(w.y,w.z) ? p.zy : (w.y>w.z ? p.xz : p.xy));
      vec3 rock = texture2D(map,base+p.xy).rgb*w.z + texture2D(map,base+p.xz).rgb*w.y + texture2D(map,base+p.zy).rgb*w.x;
      vec3 green = texture2D(map,base-vec2(0.0,0.5)+p.xz).rgb;
      float vein = 0.5+0.5*sin(crag.y*56.0+crag.x*14.0+rock.r*6.0+3.0*sin(crag.z*6.0));
      vec3 stone=mix(vec3(0.115,0.073,0.076),vec3(0.96,0.64,0.31),clamp(rock.r*1.54+0.16*vein+0.12,0.0,1.0));
      float cap=smoothstep(0.49,0.74,slope.y+0.28*(green.g-0.36)+0.09*vein)*smoothstep(0.22,0.75,crag.y);
      float lightness=0.51+0.49*smoothstep(-0.32,0.54,slope.y);
      float wet=1.0-smoothstep(0.01,0.25,crag.y+0.046*vein);
      diffuseColor.rgb=mix(stone,green*vec3(1.65,1.45,0.65),cap)*lightness*(1.0-0.44*wet);
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor*=1.0-0.68*wet;',
        )
        .replace(
          '#include <opaque_fragment>',
          `
      float edge=smoothstep(0.045,0.27,abs(dot(geometryNormal,geometryViewDir)));
      outgoingLight=mix(vec3(0.045,0.022,0.025),outgoingLight+0.21*diffuseColor.rgb,edge);
      #include <opaque_fragment>`,
        )
  }
  return mat
}

export function chartCliffs(parent, maps) {
  const material = limestone(maps)
  function place(name, g, x, z, w = 1, d = 1, h = 1) {
    const rock = mesh(parent, g, material, x, 0, z)
    rock.name = name
    rock.scale.set(w, h, d)
    rock.updateMatrixWorld()
    return rock
  }
  const outcrops = [
    place('Sea arch', arch(bridge), -11.91, 3.29),
    place('Treasure grotto', arch(cave), 12.34, 0.63),
  ]
  function cliffs(x, z, w, d, h, needle = false) {
    outcrops.push(place(needle ? 'Sea stack' : 'Headland', headland(x + z, needle), x, z, w, d, h))
  }
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0))
  function ground(x, z) {
    ray.ray.origin.set(x, 5, z)
    return ray.intersectObjects(outcrops, false)[0]?.point.y ?? 0.26
  }
  return { cliffs, ground }
}
