import { emit } from './bloom.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mesh, radiance } from './paint.js'
import { finishMaterial } from './model-materials.js'
import { pulse } from './playmat-effects.js'

const { sin, cos, PI } = Math
const tau = 2 * PI
const { smoothstep } = T.MathUtils

// A ring loft keeps the hood, the train and the sleeves three-dimensional.
// Each ring sets how freely the cloth moves in the draft.
function cloth(cols, rows, section) {
  const g = new T.PlaneGeometry(1, 1, cols, rows)
  const loose = []
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const [x, y, z, wind] = section((i * tau) / cols, j / rows)
      g.attributes.position.setXYZ(j * (cols + 1) + i, x, y, z)
      loose.push(wind)
    }
  g.setAttribute('loose', new T.Float32BufferAttribute(loose, 1))
  g.computeVertexNormals()
  return g
}
function silk(clock, hue, flash, phase) {
  return new T.ShaderMaterial({
    uniforms: { clock, hue: { value: new T.Color(hue) }, flash, phase: { value: phase } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
     attribute float loose;
     uniform float clock,phase;
     varying vec3 n,v;
     varying float veil,streak;
     void main(){
       float t=clock*2.35+phase;
       vec3 p=position;
       float wave=sin(4.35*p.y+2.9*p.z+t);
       p.x+=loose*(0.19*wave+0.061*sin(8.0*p.y+t*1.37));
       p.z+=loose*(0.125*cos(4.0*p.x+t)+0.086*wave);
       p.y+=loose*0.08*sin(7.0*p.x+t);
       vec4 mv=modelViewMatrix*vec4(p,1.0);
       n=normalMatrix*normal;
       v=-mv.xyz;
       veil=loose;
       streak=sin(uv.x*100.53+0.8*wave+3.0*uv.y);
       gl_Position=projectionMatrix*mv;
     }`,
    fragmentShader: `
     uniform vec3 hue;
     uniform float flash;
     varying vec3 n,v;
     varying float veil,streak;
     void main(){
       vec3 N=normalize(n);
       float edge=pow(max(0.0,1.0-abs(dot(normalize(v),N))),2.3);
       float sheen=0.36+0.34*N.y-0.18*N.x+0.12*streak;
       float density=1.0-smoothstep(0.47,1.13,veil+0.10*streak);
       vec3 color=hue*(0.09+sheen*0.64+1.15*edge+flash*1.35)+vec3(0.16,0.59,0.64)*edge;
       #ifndef TONE_MAPPING
         color*=3.2;
       #endif
       gl_FragColor=vec4(color,(0.37+0.45*edge+0.21*sheen)*density);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`,
  })
}

function shroud(material, parent) {
  const train = cloth(60, 30, (a, t) => {
    const fold = 0.065 * sin(9 * a + 3 * t) + 0.047 * sin(14 * a - 2 * t)
    const r = 0.18 + 0.19 * sin(PI * t) ** 0.6 + 0.17 * t + fold * t
    const tatters = (0.23 * sin(7 * a + 0.4) + 0.12 * sin(17 * a)) * t ** 5
    return [
      sin(a) * r,
      0.38 - 1.47 * t + tatters,
      cos(a) * r * 0.68 - 0.73 * t * t - 0.22 * t ** 4,
      t ** 1.45,
    ]
  })
  mesh(parent, train, material)
  // The opening rolls back into the cowl. Its pointed brow projects
  // beyond the empty mask and the cloth comes to rest on the shoulders.
  const head = new T.Group()
  head.position.set(0, 0.52, 0.056)
  parent.add(head)
  const hood = cloth(48, 22, (a, t) => {
    const r = (0.29 + 0.084 * sin(PI * t)) * (1 - smoothstep(t, 0.56, 1))
    const brow = Math.max(0, cos(a))
    return [
      r * sin(a) * (1 + 0.046 * cos(7 * a)),
      r * cos(a) * 1.19 + 0.13 * brow ** 7 * (1 - t) + 0.11 * t,
      0.25 - 0.76 * t + 0.174 * brow - 0.036 * sin(a * 4) * (1 - t),
      0.03,
    ]
  })
  mesh(head, hood, material)
  const mask = mesh(
    head,
    new T.SphereGeometry(1, 24, 16),
    new T.MeshBasicMaterial({ color: 0x071520 }),
    0,
    -0.014,
    0.015,
  )
  mask.scale.set(0.235, 0.292, 0.194)
  for (const s of [-1, 1]) {
    const eye = mesh(
      head,
      new T.SphereGeometry(1, 12, 6),
      new T.MeshBasicMaterial({ color: 0xeeffff, toneMapped: false }),
      s * 0.093,
      0.034,
      0.185,
    )
    eye.scale.set(0.049, 0.013, 0.021)
    eye.rotation.z = s * 0.29
    radiance(head, 0x55ffed, 0.35, s * 0.093, 0.034, 0.218, 0.96)
  }
  return head
}
function sleeve(body, s, material) {
  const arm = new T.Group()
  arm.position.set(s * 0.23, 0.19, 0)
  body.add(arm)
  const sleeveCloth = cloth(28, 18, (a, t) => {
    const r = 0.143 + 0.132 * t * t + 0.029 * sin(6 * a + 2 * t)
    const fall = (0.36 + 0.18 * sin(5 * a)) * t ** 3 * Math.max(0, -sin(a))
    return [
      s * (0.42 * t + cos(a) * r),
      sin(a) * r - 0.19 * sin(PI * t) - fall,
      0.52 * t * t + 0.17 * t - 0.12 * cos(a),
      0.17 * t + fall,
    ]
  })
  // Curl four fingers forward, with the thumb opposing them. Use one
  // draw call for the sleeve, palm and fingers on each arm.
  const palm = new T.SphereGeometry(1, 12, 8)
  palm.scale(0.092, 0.064, 0.143).translate(s * 0.41, 0, 0.72)
  palm.setAttribute('loose', new T.BufferAttribute(new Float32Array(palm.attributes.position.count), 1))
  const hand = [palm]
  for (let i = -2; i <= 2; i++) {
    hand.push(
      cloth(8, 9, (a, t) => {
        const thumb = i === -2
        const r = 0.027 * (1 - 0.48 * t) * (1 - smoothstep(t, 0.83, 1))
        const curl = t * (thumb ? 1.03 : 1.9 + 0.12 * i)
        const length = thumb ? 0.108 : 0.153 - 0.01 * i * i
        const x = thumb ? 0.366 - 0.083 * sin(1.8 * t) : 0.41 + (i - 0.5) * (0.042 + 0.021 * t)
        const y = (length - r * sin(a)) * cos(curl) - length
        const z = (length - r * sin(a)) * sin(curl) + (thumb ? 0.704 : 0.792)
        return [s * (x + r * cos(a)), y, z, 0]
      }),
    )
  }
  mesh(arm, mergeGeometries([sleeveCloth, ...hand]), material)
  return arm
}

// A little six-sided reliquary hangs from the Warden's raised hand.
function lantern(arm, silver) {
  const lamp = new T.Group()
  arm.add(lamp)
  lamp.position.set(-0.41, -0.012, 0.85)
  const cage = [new T.TorusGeometry(0.104, 0.014, 6, 20).translate(0, -0.111, 0)]
  for (const sign of [-1, 1]) {
    cage.push(new T.CylinderGeometry(0.164, 0.164, 0.042, 6).translate(0, -0.467 + 0.164 * sign, 0))
    const cap = new T.CylinderGeometry(0.035, 0.202, 0.113, 6)
    if (sign < 0) cap.rotateZ(PI)
    cage.push(cap.translate(0, -0.467 + 0.21 * sign, 0))
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3
    cage.push(new T.CylinderGeometry(0.014, 0.014, 0.34, 5).translate(0.142 * sin(a), -0.467, 0.142 * cos(a)))
  }
  mesh(lamp, mergeGeometries(cage), silver)
  mesh(
    lamp,
    new T.CylinderGeometry(0.131, 0.131, 0.31, 6),
    new T.MeshBasicMaterial({ color: 0xffcc67, toneMapped: false }),
    0,
    -0.467,
    0,
  )
  radiance(lamp, 0xff9330, 1.18, 0, -0.467, 0, 0.89)
  return lamp
}

// The Pilgrim wears the same sunburst as the chapel rose.
function halo(head, silver) {
  const rays = [new T.TorusGeometry(0.521, 0.018, 6, 48), new T.TorusGeometry(0.461, 0.009, 5, 48)]
  for (let i = 0; i < 16; i++) {
    const ray = new T.ConeGeometry(i % 2 ? 0.021 : 0.04, i % 2 ? 0.093 : 0.24, 5)
    rays.push(ray.translate(0, i % 2 ? 0.555 : 0.608, 0).rotateZ((i * tau) / 16))
  }
  mesh(head, mergeGeometries(rays), silver, 0, 0.042, -0.219)
  radiance(head, 0xe3a2ff, 1.98, 0, 0.04, -0.23, 0.49)
}

// Give each wandering mote a second resting place. When the ghost
// dissolves they briefly trace its crest, then scatter back into mist.
function constellation(regalia, i) {
  if (regalia === 'crown') {
    const a = (i * tau) / (i < 80 ? 80 : 40)
    const tip = i < 80 ? (1 - Math.abs((i % 10) / 5 - 1)) ** 2 : 0
    const r = 0.87 + tip * 0.28
    return [r * cos(a), (i < 80 ? -0.22 : -0.47) + tip, r * sin(a)]
  }
  if (regalia === 'lantern') {
    const u = (i % 40) / 39
    const a = tau * (u + Math.floor(i / 40) / 3)
    const r = 0.91 * Math.sin(PI * u ** 0.62)
    return [r * cos(a) + 0.23 * u * u, u * 2.5 - 1.25, r * sin(a)]
  }
  // Two fans of curved, feathered light.
  const side = i < 60 ? -1 : 1
  const feather = Math.floor((i % 60) / 12) / 4
  const t = (i % 12) / 11
  return [side * (0.14 + (1.26 - feather * 0.59) * t), 0.78 * t * t - feather, -0.45 * t + 0.45 * feather]
}

function fireflies(root, hue, clock, flash, regalia, gather) {
  const g = new T.BufferGeometry(),
    positions = [],
    targets = []
  for (let i = 0; i < 120; i++) {
    positions.push(i / 120, i * 2.4, 0.5 + 0.5 * sin(19 * i))
    targets.push(...constellation(regalia, i))
  }
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('crest', new T.Float32BufferAttribute(targets, 3))
  const light = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: {
        clock,
        flash,
        gather,
        hue: { value: new T.Color(hue) },
        tint: { value: new T.Color(regalia === 'lantern' ? 0xff8721 : hue) },
        spin: { value: regalia === 'halo' ? 0 : 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
     attribute vec3 crest;
     uniform float clock,flash,gather,spin;
     varying float strength;
     void main(){
       float age=fract(position.x+clock*0.38);
       float a=position.y+age*4.0+flash*1.35;
       float r=0.32+0.34*position.z+flash*(0.39+0.41*position.z);
       vec3 p=vec3(cos(a)*r,(age-0.5)*(2.51+1.6*flash),sin(a)*r-0.61*(1.0-age));
       float turn=clock*1.7*spin;
       vec3 mark=crest;
       mark.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*mark.xz;
       mark.z+=((1.0-spin)*0.47*sin(clock*9.0)-0.46)*mark.y;
       vec4 mv=modelViewMatrix*vec4(mix(p,mark,gather),1.0);
       strength=mix(sin(age*3.14159)*(0.32+0.56*flash),0.68+0.3*position.z,gather);
       gl_Position=projectionMatrix*mv;
       gl_PointSize=(78.0+84.0*position.z+190.0*flash)*strength/gl_Position.w;
     }`,
      fragmentShader: `
     uniform vec3 hue,tint;
     uniform float gather;
     varying float strength;
     void main(){
       float r=length(gl_PointCoord-0.5)*2.0;
       vec3 c=mix(hue+0.3,tint+0.15,gather);
       gl_FragColor=vec4(c,strength*(1.0-smoothstep(0.04,1.0,r)));
     }`,
    }),
  )
  light.frustumCulled = false
  root.add(light)
}

// Streamers make the path through the fog legible from overhead.
// As the robe fades they coil upward into a small vortex around the soul.
function wake(root, hue, clock, flash, phase) {
  const sheet = new T.PlaneGeometry(1, 1, 64, 1)
  const trail = mesh(
    root,
    sheet,
    new T.ShaderMaterial({
      uniforms: { hue: { value: new T.Color(hue) }, clock, flash, phase: { value: phase } },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      vertexShader: `
     uniform float clock,phase,flash;
     varying vec2 q;
     void main(){
       q=uv;
       float u=q.x;
       float t=clock*0.46+phase;
       float a=14.0*u+clock*3.25;
       vec3 tail=vec3(0.29*sin(8.0*u+t*3.0)*u,-0.47-0.49*u,-0.46-(1.25+1.36*cos(t))*u);
       vec3 coil=vec3(cos(a)*(0.55+0.39*u),-1.22+u*2.59,sin(a)*(0.55+0.39*u));
       vec3 p=mix(tail,coil,flash);
       p.xy+=vec2(cos(4.2*u+t),sin(4.2*u+t))*(uv.y-0.5)*(0.66+flash*0.21);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
     }`,
      fragmentShader: `
     uniform vec3 hue;
     uniform float clock,flash;
     varying vec2 q;
     void main(){
       float v=q.y-0.5;
       float a=sin(q.x*19.0-clock*2.8);
       float fine=exp(-abs(v-0.18*a)*54.0)+exp(-abs(v+0.12*a)*38.0);
       float veil=exp(-v*v*19.0)*0.36;
       gl_FragColor=vec4(hue,(veil+fine)*sin(q.x*3.14159)*(0.47+flash*0.41));
     }`,
    }),
  )
  trail.frustumCulled = false
  trail.renderOrder = 2
}

function spirit(root, effects, maps, clock, { name, side, z, range, phase, hue, scale, regalia }) {
  const soul = new T.Group()
  soul.name = name
  root.add(soul)
  const body = new T.Group()
  body.name = 'Apparition'
  soul.add(body)
  const flash = { value: 0 }
  const material = emit(silk(clock, hue, flash, phase))
  const head = shroud(material, body)
  const arms = [sleeve(body, -1, material), sleeve(body, 1, material)]
  const silver = finishMaterial(maps, 'brass', { color: 0x9ab7cc, emissive: 0x235b56, metalness: 0.59 })
  const chain = mesh(body, new T.TorusGeometry(0.285, 0.019, 6, 36), silver, 0, 0.211, 0.028)
  chain.rotation.x = 1.13
  const jewel = mesh(
    body,
    new T.OctahedronGeometry(0.075),
    new T.MeshBasicMaterial({ color: hue }),
    0,
    0.078,
    0.314,
  )
  jewel.scale.y = 1.58
  const lamp = regalia === 'lantern' ? lantern(arms[0], silver) : null
  if (regalia === 'halo') halo(head, silver)
  if (regalia === 'crown') {
    const circlet = mesh(head, new T.TorusGeometry(0.339, 0.031, 6, 36), silver, 0, 0.212, -0.036)
    circlet.rotation.x = PI / 2
    for (let j = 0; j < 9; j++) {
      const a = (j * tau) / 9
      mesh(
        head,
        new T.ConeGeometry(0.071, 0.18 + 0.13 * cos(3 * a), 5),
        silver,
        0.33 * sin(a),
        0.295,
        -0.036 + 0.33 * cos(a),
      )
    }
  }
  const gather = { value: 0 }
  fireflies(soul, hue, clock, flash, regalia, gather)
  wake(soul, hue, clock, flash, phase)
  const aura = radiance(soul, hue, 2.37, 0, 0, 0, 0.24)
  const light = new T.PointLight(hue, 2.5, 3.45)
  soul.add(light)
  // Keep the hit volume anchored to the moving patrol, even mid-dissolve.
  let elapsed = Infinity
  effects.onTap(soul, 0.97, 0.08, () => {
    elapsed = 0
  })
  effects.tick.push((t, dt, seconds) => {
    elapsed += seconds
    const drift = t * 0.46 + phase
    const surge = pulse(elapsed, 2.28)
    const dissolve = smoothstep(elapsed, 0.24, 0.74) * (1 - smoothstep(elapsed, 1.03, 1.93))
    flash.value = surge
    gather.value = dissolve
    soul.position.set(
      side * (11.46 + 0.34 * sin(drift * 1.41)),
      1.34 + 0.19 * cos(2 * drift) + surge * 0.55,
      z + range * sin(drift),
    )
    body.scale.setScalar(scale * (1 - dissolve * 0.985))
    body.visible = dissolve < 0.994
    body.rotation.y = -side * 0.37 + 0.56 * cos(drift) + side * tau * smoothstep(elapsed, 0, 1.95)
    body.rotation.z = 0.083 * sin(2 * drift)
    head.rotation.x = -0.61 + 0.13 * sin(3 * drift) - 0.34 * surge
    head.rotation.y = 0.33 * sin(drift * 1.9)
    for (const [i, arm] of arms.entries()) {
      arm.rotation.y = (i ? 1 : -1) * (0.23 + 0.15 * sin(3 * drift + i) + 0.55 * surge)
      arm.rotation.x = 0.09 + 0.29 * sin(drift * 3 + i * 2) - 0.92 * surge
    }
    if (lamp) {
      lamp.rotation.x = -arms[0].rotation.x + 0.19 * sin(5 * drift)
      lamp.rotation.z = 0.18 * cos(4 * drift) + 0.45 * surge
    }
    aura.material.opacity = 0.18 + 0.04 * cos(drift * 4) + surge * 0.59
    aura.scale.setScalar(2.41 + surge * 1.62)
    light.intensity = 2.3 + 0.42 * cos(5 * drift) + surge * 7
  })
}
export function spirits(root, effects, maps) {
  const clock = { value: 0 }
  effects.tick.push((t) => (clock.value = t))
  spirit(root, effects, maps, clock, {
    name: 'Veiled Queen',
    side: -1,
    z: -2.95,
    range: 2.19,
    phase: 0.94,
    hue: 0x5cffdd,
    scale: 1.06,
    regalia: 'crown',
  })
  spirit(root, effects, maps, clock, {
    name: 'Chapel Warden',
    side: 1,
    z: 2.11,
    range: 2.74,
    phase: 3.18,
    hue: 0x69cbff,
    scale: 1.04,
    regalia: 'lantern',
  })
  spirit(root, effects, maps, clock, {
    name: 'Lost Pilgrim',
    side: -1,
    z: 5.13,
    range: 0.7,
    phase: 1.73,
    hue: 0xb294ff,
    scale: 0.87,
    regalia: 'halo',
  })
}
