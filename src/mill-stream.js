import * as T from 'three'
import { mesh } from './paint.js'
import { reflections } from './model-materials.js'

const { sin, cos, abs } = Math
const { smoothstep } = T.MathUtils
export const bridgeZ = 5.53

// All coordinates are local to the mat. The same channel drives the carved
// banks, pebble bed, planting clearances and the moving surface.
export function channel(z) {
  const x = -11.67 + 0.52 * sin(1.39 * z - 0.84) + 0.2 * sin(0.73 * z) + 0.96 * smoothstep(z, 4, 8)
  const width = 0.66 + 0.11 * cos(z * 2.4) + 0.07 * sin(z * 4)
  const falls = smoothstep(z, -3.65, -3.26) + smoothstep(z, 1.15, 1.46) + smoothstep(z, 3.38, 3.75)
  const level = 0.62 - 0.008 * (z + 8) - 0.13 * falls
  return { x, width, level }
}

export function meadowHeight(x, z) {
  const edge = Math.max(abs(x) - 9.85, abs(z) - 6.55)
  if (edge <= 0) return 0
  const cover = smoothstep(edge, 0, x < -9.85 ? 0.43 : 0.85)
  const hummock = 0.115 + 0.052 * sin(3 * x + z) + 0.036 * cos(x - 4 * z)
  // The second player's hand rests just above the far verge.
  if (z < 0 && x > -9.4 && x < -1.75) return cover * hummock * 0.2
  if (x > 0) {
    const slope = smoothstep(Math.hypot(x - 11.14, z - 1.27), 0.65, 1.35)
    return cover * hummock * slope
  }
  const river = channel(z)
  const shore = abs(x - river.x) - river.width
  const bank = river.level + hummock - 0.31 * (1 - smoothstep(shore, -0.42, 0.16))
  return cover * T.MathUtils.lerp(bank, hummock, smoothstep(shore, 0.22, 1.18))
}

export function millStream(parent, maps, time) {
  const across = 20,
    along = 240
  const geometry = new T.PlaneGeometry(1, 1, across, along)
  const { position, uv } = geometry.attributes
  for (let j = 0; j <= along; j++) {
    const z = -7.8 + (15.68 * j) / along
    const { x, width, level } = channel(z)
    for (let i = 0; i <= across; i++) {
      const k = j * (across + 1) + i
      const u = (2 * i) / across - 1
      position.setXYZ(k, x + u * width, level, z)
      uv.setXY(k, u, z)
    }
  }
  geometry.computeVertexNormals()
  const material = new T.MeshStandardMaterial({
    map: maps.surfaces,
    envMap: reflections(),
    envMapIntensity: 0.96,
    transparent: true,
    roughness: 0.16,
    metalness: 0.08,
    depthWrite: false,
  })
  material.customProgramCacheKey = () => 'mill-stream'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = time
    shader.vertexShader =
      'uniform float breeze;\n' +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `
      #include <beginnormal_vertex>
      float wave = dot(uv,vec2(4.0,12.0)) - breeze * 4.0;
      float chop = uv.y * 21.0 - uv.x * 6.0 - breeze * 6.0;
      float strength = 1.0 - uv.x * uv.x;
      objectNormal.xz -= strength * (vec2(0.11,0.216)*cos(wave) + vec2(-0.1,0.231)*cos(chop));
    `,
        )
        .replace(
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
      transformed.y += strength * (0.018 * sin(wave) + 0.011 * sin(chop));
    `,
        )
    shader.fragmentShader =
      'uniform float breeze;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      float u = vMapUv.x, z = vMapUv.y;
      float t = breeze;
      float fall = min(abs(z + 3.3), min(abs(z - 1.46), abs(z - 3.75)));
      float rapids = 1.0 - smoothstep(0.04, 0.44, fall);
      float bridgeShade = 1.0 - 0.72 * (1.0 - smoothstep(0.18, 0.72, abs(z - ${bridgeZ.toFixed(2)})));
      // Advect refracted light downstream. Fold the sample inside the
      // fracture tile of the existing atlas so its edges cannot bleed.
      vec2 p = vec2(u * 0.37, z * 0.51 - t * 0.22);
      p += 0.038 * sin(p.yx * 15.0 + t * 1.4) + 0.021 * cos(p * 23.0 - t);
      vec2 tile = abs(fract(p * 0.5) * 2.0 - 1.0);
      float lace = texture2D(map, vec2(0.766) + tile * 0.218).g;
      float ripple = sin(z * 25.0 - 9.0 * t + 4.0 * sin(7.0 * u + p.y * 13.0) + 9.0 * p.x);
      float sparkle = sin(z * 41.0 - 13.0 * t - 5.0 * u + 3.0 * cos(p.y * 19.0));
      float glint = (smoothstep(0.89, 1.0, ripple) + 0.85 * smoothstep(0.93, 1.0, sparkle)) * smoothstep(0.24, 0.9, lace) * bridgeShade;
      float foam = rapids * (0.15 + 0.85 * smoothstep(0.12,0.63,lace + ripple * 0.16));
      vec3 pool = mix(vec3(0.012,0.21,0.235), vec3(0.006,0.06,0.052), u*u) * (0.45 + 0.55 * bridgeShade);
      vec3 causticTint = vec3(0.58, 0.94, 0.88) * (lace * lace * 0.36 * bridgeShade + foam * (0.55 + 0.45 * bridgeShade));
      vec3 sunGlint = vec3(1.0, 0.92, 0.68) * glint * 1.85;
      diffuseColor = vec4(pool + causticTint + sunGlint,
        (0.64 + min(0.36, foam + glint * 0.7 + lace * 0.34)) * (1.0 - smoothstep(0.84,1.0,abs(u))));
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      {
        float fresnel = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.2);
        float underBridge = 1.0 - 0.78 * (1.0 - smoothstep(0.18, 0.72, abs(vMapUv.y - ${bridgeZ.toFixed(2)})));
        outgoingLight *= 0.46 + 0.54 * underBridge;
        outgoingLight += vec3(0.45, 0.72, 0.92) * fresnel * 0.38 * underBridge;
      }
      #include <opaque_fragment>
      `,
        )
  }
  const river = mesh(parent, geometry, material)
  river.name = 'Mill stream'
  river.receiveShadow = true
}
