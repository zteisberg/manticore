import { horizon } from './vertex-light.js'
import { softUniforms, softEdge } from './atmosphere.js'
import { emit } from './bloom.js'
import * as T from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { mesh, radiance } from './paint.js'
import { lavaBurst, pulse } from './playmat-effects.js'
import { lavaFlows } from './caldera-flows.js'
import { basalt, molten } from './caldera-materials.js'

const { abs, cos, sin, PI } = Math
const tau = 2 * PI
const { lerp, smoothstep } = T.MathUtils
const noise = new ImprovedNoise()

// A radial section descends into the mouth, rises to a broken lip, then
// follows the lava gullies out onto the apron. The notch faces the spillway.
function crater(side, summit, seed, drainsSide) {
  const columns = summit ? 160 : 96,
    rows = summit ? 54 : 28
  const g = new T.PlaneGeometry(1, 1, columns, rows)
  const { position: p, uv } = g.attributes
  const vents = []
  const level = summit ? (side > 0 ? 1.87 : 2.09) : 0.48
  for (let j = 0; j <= rows; j++) {
    const t = j / rows
    const slope = Math.max(0, (t - 0.23) / 0.77)
    const wall = Math.min(t / 0.23, 1)
    for (let i = 0; i <= columns; i++) {
      const a = (tau * i) / columns
      const angle = a + 0.062 * sin(a * 5 + seed + 4 * t) * slope
      const dx = sin(angle),
        dz = cos(angle)
      const u = noise.noise(dx * 3.2, dz * 3.2, t * 2 + seed)
      const fracture = noise.noise(dx * 9 + t, dz * 9, seed + t * 3)
      const ridge = 0.12 * sin(7 * a + seed) + 0.065 * sin(13 * a + seed) + 0.33 * u + 0.13 * fracture
      const seam = abs(sin(a * 4 + seed + u * 1.1 + 0.31 * fracture + 0.57 * t))
      const ravine = 1 - smoothstep(seam, 0.02, 0.39)
      const outlet = drainsSide ? smoothstep(dx * side, 0.87, 0.982) : 0
      const inlet = summit ? 0 : smoothstep(-dz, 0.85, 0.992)
      const spill = Math.max(smoothstep(dz, 0.87, 0.99), inlet, outlet)
      const crown =
        level +
        (summit ? 0.31 : 0.16) +
        ridge * (summit ? 0.48 : 0.36) +
        (summit ? 0.127 * sin(2 * a + seed) - 0.094 * dz : 0)
      const lip = lerp(crown, level - 0.105 - 0.054 * inlet, spill)
      const shape = 1 + 0.052 * sin(3 * a + seed) + 0.034 * cos(a * 5) + 0.053 * u
      const rim = summit ? 0.72 : 0.93
      const radius = lerp(summit ? 0.41 : 0.63, rim, wall) + slope * (summit ? 1.08 : 0.39)
      const spread = shape + 0.1 * ridge * slope
      const x = dx * radius * spread + (summit ? side * 0.16 * (1 - slope) : 0)
      const z = dz * radius * spread * (summit ? 1.16 : 1.02)
      const foot = -0.052
      const steepness = summit ? 1.59 : 0.73
      let y = t < 0.23 ? lerp(level - 0.38, lip, wall) : lerp(foot, lip, (1 - slope) ** steepness)
      const flank = sin(PI * slope)
      y += flank * (ridge * 0.52 - 0.095 * ravine + 0.06 * sin(35 * a + seed + t * 3))
      const k = j * (columns + 1) + i
      p.setXYZ(k, x, y, z)
      uv.setXY(k, T.MathUtils.pingpong(0.66 * x + 0.41 * z), T.MathUtils.pingpong(0.72 * y + 0.34 * z))
      const vein = (1 - smoothstep(seam, 0.038, 0.208)) * (1 - smoothstep(slope, 0.36, 0.99))
      const heat = Math.max(vein, 1 - smoothstep(t, 0.1, 0.23))
      vents.push(heat, t, 1.4 * (1 - smoothstep(t, 0.18, 0.48)) + ravine * 0.64 + spill * 0.8)
    }
  }
  g.computeVertexNormals()
  // Bake lava reflected up the inner walls and onto sheltered overhangs.
  const shade = horizon([p.array]),
    normal = g.attributes.normal
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      visibility = shade(p.getX(i), y, p.getZ(i), normal.getX(i), normal.getZ(i))
    vents[3 * i + 2] = vents[3 * i + 2] * visibility + (0.72 * (1 - normal.getY(i))) / (1 + Math.abs(y) * 1.3)
  }
  g.setAttribute('geology', new T.Float32BufferAttribute(vents, 3))
  return { g, level }
}

// Hot ejecta leave in a dense initial jet and then fan out, cooling as
// they fall. Position comes from elapsed time, including after a slow frame.
function fountain(parent, random) {
  const pieces = Array.from({ length: 126 }, (_, i) => {
    const a = tau * random()
    const speed = (0.74 + random() * 1.65) * (i % 4 ? 1 : 0.33)
    return {
      delay: random() ** 1.63 * 1.08,
      dx: cos(a) * speed * 0.78,
      dz: 0.94 + sin(a) * speed,
      vy: 4.6 + random() * 5.24,
      r: 0.016 + 0.069 * random(),
    }
  })
  const geo = new T.IcosahedronGeometry(1, 1)
  const colors = []
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const k = 0.5 + 0.5 * pos.getY(i)
    colors.push(0.34 + 0.83 * k, 0.046 + 1.04 * k * k, 0.86 * k ** 3)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const drops = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ vertexColors: true }), pieces.length)
  emit(drops.material)
  drops.name = 'Eruption'
  drops.frustumCulled = false
  drops.visible = false
  parent.add(drops)
  const particle = new T.Object3D(),
    hot = new T.Color(3.7, 1.79, 0.22),
    cool = new T.Color(0.66, 0.018, 0.001)
  const color = new T.Color()
  return (age) => {
    if (age >= 2.35) {
      drops.visible = false
      return
    }
    drops.count = 0
    for (const { delay, dx, dz, vy, r } of pieces) {
      const t = age - delay
      const life = (t * 9.8) / vy
      if (t <= 0 || life > 1) continue
      const size = r * (1 - life ** 3)
      particle.position.set(t * dx, t * (vy - 9.8 * t), t * dz)
      particle.scale.set(size, size * (1 + abs(1 - 2 * life) * 2.8), size)
      particle.rotation.z = -dx * 0.18 * (1 - 2 * life)
      particle.rotation.x = dz * 0.18 * (1 - 2 * life)
      particle.updateMatrix()
      drops.setMatrixAt(drops.count, particle.matrix)
      drops.setColorAt(drops.count++, color.lerpColors(hot, cool, life ** 0.63))
    }
    drops.visible = drops.count > 0
    if (!drops.visible) return
    drops.instanceMatrix.needsUpdate = drops.instanceColor.needsUpdate = true
  }
}

function plume(parent, clock, pressure, side) {
  const g = new T.BufferGeometry()
  const positions = []
  for (let i = 0; i < 38; i++) positions.push(i / 38, 0.5 + 0.5 * sin(17.03 * i + side), i * 2.4)
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const smoke = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: { ...softUniforms(), clock, pressure },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float clock,pressure;
      varying float life,angle,power;
      void main(){
        life=fract(clock*0.37+position.x);
        angle=position.z+life;
        power=pressure;
        float r=0.1+0.36*life;
        vec3 p=vec3(r*cos(angle)-0.59*life*life,life*(1.86+pressure*1.74),r*sin(angle)-life*0.39);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
        gl_PointSize=(0.5+position.y)*(480.0+life*1850.0)/gl_Position.w;
      }`,
      fragmentShader: `
     ${softEdge}
      varying float life,angle,power;
      void main(){
        vec2 q=gl_PointCoord*2.0-1.0;
        float r=length(q)+0.084*sin(8.0*q.x+angle)*sin(q.y*11.0-angle);
        float opacity=(1.0-smoothstep(0.03,0.97,r))*sin(life*3.14159);
        vec3 color=mix(vec3(1.0,0.35,0.049),vec3(0.21,0.15,0.18),smoothstep(0.06,0.55,life));
        gl_FragColor=vec4(color,intersectionFade(0.32)*opacity*(0.29+0.12*power));
      }`,
    }),
  )
  smoke.frustumCulled = false
  parent.add(smoke)
}

function vent(parent, maps, effects, clock, random, side, x, z, summit) {
  const root = new T.Group()
  root.name = summit ? (side === 1 ? 'East volcano' : 'West volcano') : 'Lava pit'
  root.position.set(x, 0, z)
  parent.add(root)
  const pressure = { value: 0 }
  const { g, level } = crater(side, summit, summit ? (side > 0 ? 1.7 : 4.62) : x + z, !summit && z < 5)
  const rock = mesh(root, g, basalt(maps, clock, pressure))
  rock.name = 'Crater wall'
  const cx = summit ? side * 0.16 : 0
  // The rounded shoulder stays buried in the wall when the lake surges.
  const surface = new T.SphereGeometry(1, 80, 18, 0, tau, 0, PI / 2)
  const { position, uv } = surface.attributes
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, position.getX(i) * 0.5 + 0.5, position.getZ(i) * 0.5 + 0.5)
  const pool = mesh(root, surface, molten(clock, pressure, x + z), cx, level, 0)
  pool.scale.set(summit ? 0.74 : 0.945, 0.38, summit ? 0.86 : 0.98)
  surface.translate(0, -1, 0)
  pool.name = 'Magma lake'
  const halo = radiance(root, 0xff4a06, 2.7, cx, level + 0.13, 0)
  const glow = radiance(root, 0xffbb12, 1.88, cx, level + 0.061, 0)
  if (!summit) {
    const age = lavaBurst(root, effects, 0, level, 0, 0.86)
    effects.tick.push((t) => {
      const surge = pulse(age(), 1)
      pressure.value = surge
      pool.position.y = level + 0.029 * sin(2.1 * t + z) + 0.088 * surge
      halo.material.opacity = 0.45 + 0.08 * sin(t * 2.4 + x) + 0.38 * surge
      glow.material.opacity = 0.14 + 0.28 * surge
    })
    return
  }
  const mouth = new T.Group()
  mouth.position.set(cx, level + 0.04, 0)
  root.add(mouth)
  const light = new T.PointLight(0xff510d, 5, 5.8)
  light.position.y = 0.63
  mouth.add(light)
  plume(mouth, clock, pressure, side)
  const erupt = fountain(mouth, random)
  let charge = 0,
    age = Infinity,
    flash = 0
  const tap = () => {
    if (age < 2.35) return
    flash = 1
    if (++charge === 3) {
      charge = 0
      age = 0
    }
  }
  effects.onTap(mouth, 1.04, 0, tap)
  effects.onTap(root, 1.43, 0.82, tap)
  effects.tick.push((t, dt, elapsed) => {
    age += elapsed
    flash = Math.max(0, flash - elapsed * 2.45)
    const burst = age < 2.35 ? 1 - smoothstep(age, 0.68, 2.35) : 0
    pressure.value = charge * 0.42 + 1.6 * burst
    const heat = pressure.value + 0.41 * flash
    pool.position.y = level + 0.021 * sin(3 * t + side) + 0.109 * heat
    glow.position.y = pool.position.y + 0.052
    glow.material.opacity = 0.14 + 0.26 * heat
    halo.material.opacity = 0.53 + 0.09 * sin(4 * t) + 0.17 * heat
    halo.scale.setScalar(2.68 + 1.24 * heat)
    light.intensity = 4.1 + 0.82 * sin(t * 4 + side) + 10 * heat + 18 * burst
    erupt(age)
  })
  return pressure
}

export function caldera(parent, maps, effects, random) {
  const clock = { value: 0 }
  effects.tick.push((t) => (clock.value = t))
  const west = vent(parent, maps, effects, clock, random, -1, -11.68, -5.56, true)
  const east = vent(parent, maps, effects, clock, random, 1, 11.68, -5.14, true)
  for (const side of [-1, 1])
    vent(parent, maps, effects, clock, random, side, side * 11.16, side * 2.46, false)
  vent(parent, maps, effects, clock, random, 1, 11.29, 6.41, false)
  lavaFlows(parent, maps, clock, west, east, effects)
}
