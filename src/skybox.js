import * as T from 'three'
import { texture } from './paint.js'

// Frame each skyline around the far hand in the Table and Cinematic presets.
const center = { classic: 0.51, hollow: 0.338, tides: 0.33, meadow: 0.432, caldera: 0.303, frost: 0.464 }
// Three seamless 120-degree sectors around the cylinder.
const sectorsPerRadian = 3 / (2 * Math.PI)

// Project the panorama at infinity. Use the camera's right vector for heading
// even overhead. Compress pitch so the horizon stays visible above a down-facing
// table, without moving the view when the player pans or zooms.
const vertexShader = `
  uniform float center;
  varying vec2 ray;
  varying vec2 bearing;
  void main() {
    ray = position.xy / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    float heading = atan(viewMatrix[2][0], viewMatrix[0][0]);
    float tilt = acos(clamp(viewMatrix[1][2], -1.0, 1.0));
    bearing = vec2(center + heading * ${sectorsPerRadian}, 0.513 + tilt * 0.059);
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`

// Light and weather move independently of the painted silhouettes.
const weather = {
  classic: `
    float stars = lights(uv, vec2(74., 26.), 0.0);
    float dust = lights(uv + vec2(-0.0012, -0.0018) * t, vec2(38., 14.), 0.35);
    color += vec3(0.72, 0.86, 1.) * stars + vec3(1., 0.63, 0.24) * dust;
  `,
  hollow: `
    float fog = noiseAt(uv, vec2(9., 17.), vec2(0.09, -0.05));
    fog *= noiseAt(uv, vec2(21., 32.), vec2(0.14, 0.02));
    color += vec3(0.013, 0.17, 0.107) * fog * (1.0 - smoothstep(0.45, 0.75, uv.y));
    color += vec3(0.21, 1., 0.63) * lights(uv, vec2(27., 10.), 0.75);
  `,
  tides: `
    float water = (1. - smoothstep(0.49, 0.61, uv.y)) * smoothstep(0.01, 0.10, color.b - color.r);
    float glint = noiseAt(uv, vec2(170., 330.), vec2(-0.65, 0.85));
    float swell = noiseAt(uv, vec2(36., 70.), vec2(0.34, 0.43));
    color += vec3(0.26, 0.36, 0.42) * water * smoothstep(1.43, 1.91, glint + swell);
  `,
  meadow: `
    vec2 path = vec2(uv.x + 0.29 * uv.y, uv.y);
    float shafts = noiseAt(path, vec2(18., 1.), vec2(-0.17, 0.03));
    shafts *= noiseAt(path, vec2(61., 2.), vec2(-0.13, 0.02));
    color *= 0.87 + 0.32 * noiseAt(uv, vec2(7., 3.), vec2(-0.08, 0.02));
    color += vec3(0.22, 0.13, 0.04) * shafts * smoothstep(0.17, 0.88, uv.y);
  `,
  caldera: `
    float fire = smoothstep(0.1, 0.65, color.r - color.b);
    float heat = noiseAt(uv, vec2(31., 14.), vec2(-0.18, -0.38));
    color += vec3(0.52, 0.14, 0.015) * heat * fire;
    color += vec3(1., 0.29, 0.033) * lights(uv + vec2(-0.003, -0.021) * t, vec2(49., 16.), 0.5);
  `,
  frost: `
    float aurora = smoothstep(0.035, 0.4, color.g - color.r) * smoothstep(0.63, 0.81, uv.y);
    float curtain = noiseAt(uv, vec2(22., 1.), vec2(0.36, 0.11));
    float rays = noiseAt(uv, vec2(130., 2.), vec2(-0.32, 0.07));
    color += vec3(0.04, 0.69, 0.48) * aurora * (curtain + 0.36 * rays - 0.55);
    color += vec3(0.53, 0.78, 1.) * lights(uv + vec2(-0.003, 0.012) * t, vec2(37., 13.), 0.4);
  `,
}

const fragmentShader = (id) => `
  uniform sampler2D panorama;
  uniform float t;
  varying vec2 ray;
  varying vec2 bearing;

  // Wrapping cell indices keeps the weather continuous across each seam.
  float seed(vec2 cell, float width) {
    vec3 p = fract(vec3(mod(cell.x, width), cell.y, cell.y) * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noiseAt(vec2 uv, vec2 grid, vec2 wind) {
    vec2 p = uv * grid + wind * t;
    vec2 cell = floor(p);
    vec2 f = smoothstep(0., 1., fract(p));
    return mix(
      mix(seed(cell, grid.x), seed(cell + vec2(1,0), grid.x), f.x),
      mix(seed(cell + vec2(0,1), grid.x), seed(cell + vec2(1), grid.x), f.x), f.y);
  }
  float lights(vec2 uv, vec2 grid, float drift) {
    vec2 p = uv * grid;
    float r = seed(floor(p), grid.x);
    float phase = r * 75. + t * (0.65 + r);
    vec2 offset = 0.52 * (fract(r * vec2(41., 59.)) - 0.5);
    offset += drift * 0.19 * vec2(sin(phase * 0.62), cos(phase * 0.37));
    vec2 d = (fract(p) - 0.5 - offset) * vec2(2048., 724.) / grid;
    float r2 = dot(d,d);
    return (exp(-r2 * 0.55) + 0.1 * exp(-r2 * 0.05)) * (0.52 + 0.48 * sin(phase)) * r;
  }
  void main() {
    // Ease the projection near wide screen edges to keep the moon in frame.
    float azimuth = atan(ray.x * 0.65) / 0.65;
    float elevation = ray.y / length(vec2(0.5 * ray.x, 1.));
    vec2 uv = bearing + vec2(azimuth * ${sectorsPerRadian}, elevation * 1.45);
    vec3 color = texture2D(panorama, uv).rgb;
    ${weather[id]}
    gl_FragColor = vec4(color * mix(0.32, 0.85, smoothstep(0.0, 0.70, uv.y)), 1.);
    #include <colorspace_fragment>
  }
`

export function skybox(id, art, time) {
  const map = texture(art)
  map.wrapS = T.RepeatWrapping
  const material = new T.ShaderMaterial({
    uniforms: { panorama: { value: map }, t: time, center: { value: center[id] } },
    vertexShader,
    fragmentShader: fragmentShader(id),
    depthWrite: false,
    toneMapped: false,
  })
  material.addEventListener('dispose', () => map.dispose())
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  sky.name = 'Playmat sky'
  sky.frustumCulled = false
  // Draw after opaque objects so depth testing skips the covered pixels.
  sky.renderOrder = 1000
  return sky
}
