import { emit } from './bloom.js'
import * as T from 'three'
import { mesh, radiance, sharedGlow } from './paint.js'
import { finishMaterial, landscape, sceneryTone } from './model-materials.js'
import { pulse } from './playmat-effects.js'
import { frostfallProps } from './frostfall.js'
import { spirits } from './ghostlight-spirits.js'
import { kraken } from './kraken.js'

const { sin, cos, PI } = Math
const tau = 2 * PI
const luminous = (color) => new T.MeshBasicMaterial({ color })

// Modulate light on the painted surface in linear space. UVs stay fixed to
// the world and the standard material still receives the cards' shadows.
const lighting = {
  hollow: `
    vec2 p=(uv-0.5)*vec2(27.6,17.8);
    // Keep the paving in the center of the original painting and let the
    // last two courses of flagstones sink into shallow water at the walls.
    vec2 a=abs(p);
    vec2 stoneUV=0.5+p*vec2(0.017,0.033);
    float rim=smoothstep(9.1,11.1,a.x)+smoothstep(6.3,7.7,a.y);
    vec3 stone=texture2D(map,stoneUV).rgb;
    vec2 slab=p*vec2(1.06,1.25);
    slab.x+=mod(floor(slab.y),2.0)*0.5;
    vec2 grooves=abs(fract(slab)-0.5);
    float joint=smoothstep(0.466,0.5,max(grooves.x,grooves.y));
    vec2 q=p+0.17*sin(2.5*p.yx+0.44*t);
    float veil=0.5+0.5*sin(q.y*4.0+q.x*2.4+2.7*sin(q.x*1.2+t*0.45)-0.52*t);
    float light=pow(veil,11.0)*0.25+0.31+0.34*sin(p.x*1.3+p.y*1.9+0.21*t);
    diffuseColor.rgb=stone*(1.22-0.37*joint)+vec3(0.006,0.015,0.024);
    diffuseColor.rgb+=min(1.0,rim)*vec3(0.012,0.129,0.11)*light;
    // Reflected panes break up in shallow ripples. Keep the heraldic
    // inlay subdued beneath the zones and retain every card shadow.
    float pane=clamp(floor((a.x-7.57)/1.4+0.5),-2.0,2.0);
    vec2 ray=vec2((a.x-7.57-pane*1.4)+0.074*sin(p.y*37.0+t*1.9),p.y-7.85);
    float windows=exp(-dot(ray*vec2(2.55,0.98),ray*vec2(2.55,0.98)));
    vec3 glass=mod(pane+sign(p.x),3.0)<0.5?vec3(0.91,0.28,0.037):vec3(0.04,0.87,0.59);
    totalEmissiveRadiance+=glass*windows*(0.3+0.27*veil)*(1.0-0.72*reflectionStrength);
    reflectShore(diffuseColor.rgb,totalEmissiveRadiance,0.64*min(rim,1.0),
      vec2(0.0025*sin(p.y*38.0+t*1.9),0.006*sin(p.y*23.0+t+veil*3.0)));
    float circle=length(p);
    float angle=atan(p.y,p.x);
    float petals=abs(0.44*sin(8.0*angle));
    float rings=min(abs(circle-3.28),abs(circle-3.46));
    float seal=min(rings,min(abs(circle-2.48-petals),abs(circle-2.48+petals)));
    float etched=1.0-smoothstep(0.0,0.025+fwidth(circle),seal);
    diffuseColor.rgb+=vec3(0.07,0.148,0.115)*etched*(0.3+0.35*veil);
  `,
  tides: `
    // Fit the original engraved coasts to the widened paper. Keep the rose
    // circular, spreading only the open water on either side of it.
    vec2 p = (uv - 0.5) * vec2(27.6,17.8);
    vec2 a = abs(p);
    float extent = min(a.x,3.0)/27.6 + clamp(a.x-3.0,0.0,6.65)*0.022 + max(0.0,a.x-9.65)*0.062;
    vec2 chartUv = vec2(0.5+sign(p.x)*extent,0.5+p.y/17.78);
    // Register the west lighthouse and arch with the feet of the models.
    chartUv.y += 0.041*smoothstep(9.25,11.4,-p.x)*(1.0-smoothstep(3.4,6.2,a.y));
    vec3 painted = texture2D(map,chartUv).rgb;
    // Clear the painted tentacles under the moving kraken and retain the
    // original flowers, reef foam and coral between the modeled islands.
    float bay = smoothstep(0.697,0.74,chartUv.x)*smoothstep(0.675,0.718,chartUv.y);
    bay *= 1.0-smoothstep(0.937,0.964,chartUv.y);
    float passage = length((p-vec2(-11.89,-3.16))/vec2(1.56,1.49));
    bay = max(bay,1.0-smoothstep(0.78,1.09,passage));
    vec2 patchUv = abs(fract(p*vec2(0.041,0.052)+0.5)*2.0-1.0);
    vec3 ink = texture2D(map, vec2(0.592,0.226) + patchUv * vec2(0.115,0.246)).rgb;
    vec3 sea = mix(painted, ink, bay);
    float harbor = length((p-vec2(-11.78,-1.03))/vec2(1.17,0.75));
    sea = mix(sea,ink*vec3(1.0,2.45,1.91),1.0-smoothstep(0.78,1.16,harbor));
    // Continue the dotted course through the opening in the rock.
    float channel = 1.0-smoothstep(0.63,1.09,passage);
    float course = abs(p.x+11.98-0.26*sin(2.4*p.y+2.2));
    float dash = smoothstep(0.32,0.42,abs(fract(p.y*3.6)-0.5));
    sea = mix(sea+vec3(0.002,0.063,0.05)*channel,vec3(0.73,0.052,0.018),
      channel*(1.0-dash)*(1.0-smoothstep(0.018,0.037,course)));
    float coast = max(smoothstep(8.7,11.9,a.x),smoothstep(6.1,8.55,a.y));
    vec2 q = p + 0.22*sin(p.yx*2.4+t*0.46) + 0.06*cos(p*6.8-t);
    float swell = sin(q.y*6.7 + 2.8*sin(q.x*2.1+t) + 1.7*t);
    float wave = cos(q.x*4.3 - t + 2.0*cos(q.y*2.6));
    float sun = pow(max(0.0,0.5+0.25*(swell+wave)), 11.0);
    float water = smoothstep(0.0,0.065,sea.b-sea.r);
    sea += water*(vec3(0.12,0.32,0.28)*sun*(0.035+coast) + vec3(0.002,0.054,0.046)*coast);
    // Water-stained vellum, paired rules and alternating scale marks.
    float grain = clamp((ink.b-0.061)*6.0,-0.36,0.32);
    float d = min(13.59-a.x,8.79-a.y);
    float fiber = fract(sin(dot(floor(p*vec2(47.0,131.0)),vec2(33.17,73.19)))*13373.79);
    float stain = d + 0.25*grain + 0.05*sin(5.4*p.x+3.1*p.y) + 0.023*sin(21.0*p.y+17.0*p.x)+0.045*fiber;
    vec3 paper = mix(vec3(0.32,0.112,0.035),vec3(1.0,0.74,0.37),smoothstep(-1.01,-0.29,stain))*(0.77+grain+fiber*0.32);
    vec3 col = mix(paper,sea,smoothstep(-0.13,0.17,stain));
    float along = 13.59-a.x < 8.79-a.y ? p.y : p.x;
    float line = min(abs(d+0.19),abs(d+0.41));
    float tick = abs(fract(along*4.0+0.5)-0.5);
    float lengthMark = abs(fract(along+0.5)-0.5)<0.05 ? 0.22 : 0.084;
    if(d< -0.19 && d> -0.19-lengthMark) line = min(line,0.25*tick);
    float mark = abs(fract(along*0.5+0.5)-0.5);
    line = min(line,abs(abs(d+0.30)+mark-0.11));
    diffuseColor.rgb = mix(col,vec3(0.19,0.065,0.02),0.79*(1.0-smoothstep(0.007,0.027,line)));
    reflectShore(diffuseColor.rgb,totalEmissiveRadiance,water*0.48*smoothstep(-0.12,0.24,stain),
      vec2(0.0035*swell,0.006*sin(p.y*34.0+wave*2.1+1.8*t)));
  `,
  meadow: `
    // Continue the painted clearing under the modeled banks, fading out
    // before any of the original painted props would show through.
    vec2 ground = abs(uv - 0.5) * vec2(27.6,17.8);
    float margin = max(smoothstep(6.3,7.9,ground.x), smoothstep(4.6,5.84,ground.y));
    vec3 turf = texture2D(map, vec2(0.5) + (uv - 0.5) * 0.52).rgb;
    diffuseColor.rgb = mix(diffuseColor.rgb, turf * vec3(1.37,1.21,0.86), margin);
    float border = max(edge, smoothstep(5.9, 8.6, ground.y));
    float leaves = sin(36.0 * uv.x + 1.5 * sin(uv.y * 28.0 + t * 0.55));
    float canopy = sin(21.0 * uv.y + 3.0 * sin(uv.x * 14.0 - t * 0.38) + leaves);
    float cloud = sin(uv.x * 6.5 - uv.y * 5.2 - t * 0.16) * 0.5 + 0.5;
    float sunGrad = smoothstep(1.1, -0.1, uv.x * 0.7 + (1.0 - uv.y) * 0.55);
    float dapple = 0.85 + 0.22 * border * canopy + 0.1 * border * (cloud - 0.5);
    vec3 borderGrade = mix(vec3(0.84, 0.91, 0.98), vec3(1.13, 1.03, 0.87), sunGrad);
    diffuseColor.rgb *= mix(vec3(0.95), borderGrade * dapple, border);
  `,
  caldera: `
    float flow = sin(uv.y * 34.0 + 3.0 * sin(uv.x * 28.0 - t) + t * 2.2);
    float heat = smoothstep(0.13, 0.68, diffuseColor.r - diffuseColor.b);
    diffuseColor.rgb += vec3(0.52, 0.19, 0.018) * heat * (0.55 + 0.45 * flow);
  `,
  frost: `
    // Extend the lake under the modeled shelves. Light from the exposed
    // fissures travels along the banks, below the ice plates.
    vec2 p = (uv - 0.5) * vec2(27.6, -17.8);
    float border = max(smoothstep(6.45,7.62,abs(p.x)),smoothstep(5.35,6.51,abs(p.y)));
    vec3 lake = texture2D(map, vec2(0.5) + (uv-0.5)*0.51).rgb;
    diffuseColor.rgb = mix(diffuseColor.rgb, lake * vec3(0.55,0.79,1.26), border);
    // The pale fractures in the source painting catch passing light. Read
    // them before lighting so the ice stays registered to the board.
    float frost = smoothstep(0.022, 0.144, diffuseColor.r + 0.19 * diffuseColor.g);
    float gap = min(abs(abs(p.x)-11.69-0.34*sin(p.y*1.35+sign(p.x))),abs(abs(p.y)-7.59));
    float blue = (1.0-smoothstep(0.02,0.55,gap)) * (0.85+0.15*sin(p.y*5.0+p.x-t*1.6));
    diffuseColor.rgb += vec3(0.014,0.94,1.83)*blue;
    // A folded aurora reflected below the surface. Fine vertical rays
    // trail a turquoise leading edge, fading to violet at depth.
    float fold = 0.94 * sin(0.54*p.x + 0.5*t) + 0.38 * sin(1.17*p.x - 0.39*t);
    float arc = p.y + 0.31*p.x + fold + 0.28*sin(0.92*p.y + 0.35*t);
    float d = sin(0.46*arc + 0.36*sin(t*0.51) + 0.08);
    float strand = 9.5*p.x + 1.72*p.y + 4.0*fold - 1.7*t;
    float rays = 0.68 + 0.17*sin(strand) + 0.15*cos(2.47*strand + arc);
    float sweep = 0.5 + 0.5*sin(0.55*p.x - 0.42*p.y - 0.68*t + fold);
    float curtain = exp(-8.0*d*d) * (0.15 + 0.85*sweep) * rays;
    vec3 color = mix(vec3(0.078,0.046,0.24), vec3(0.006,0.21,0.23), smoothstep(-0.28,0.24,d));
    diffuseColor.rgb += color * curtain * (0.43 + 0.32*border);

    // Both the caustics and the air pockets ride the same winding current.
    // Only their coordinates move, leaving the ice, grid and shadows fixed.
    vec2 flow = p - vec2(0.47,0.085)*t;
    flow.y += 0.32*sin(0.79*p.x + 0.33*p.y - 0.21*t);
    flow.x += 0.43*sin(1.33*p.y + 0.42*t) + 0.19*cos(1.14*p.x - 0.68*t);
    vec2 q = flow * vec2(0.69,0.93);
    q += 0.18*sin(2.1*q.yx + 0.41*t) + 0.077*cos(4.6*q + 0.7*t + q.yx);
    vec3 wave = vec3(q.x + 0.31*q.y, q.y - 0.12*q.x, q.x - 0.82*q.y) * 2.77;
    wave += 0.57*sin(wave.yzx + 0.58*t) + 0.46*cos(wave.zxy - 0.53*t);
    vec3 cells = abs(sin(wave));
    vec3 lines = 1.0/(1.0 + 56.0*cells*cells);
    float ripple = dot(lines,vec3(0.82,1.0,0.58));
    float pool = 0.5 + 0.5*sin(1.36*q.x + 0.78*q.y + sin(2.3*q.y - 0.37*t));
    float water = (0.19 + 0.81*pool) * (0.44 + 0.56*border) * (1.0 - frost);
    diffuseColor.rgb += vec3(0.008,0.12,0.155) * water * (0.37 + ripple);

    // Small trains of bubbles with a bright lip and a pinprick reflection.
    vec2 cell = flow / vec2(3.86,2.77);
    vec2 seed = fract(sin(mat2(17.2,36.1,51.7,18.7)*floor(cell)) * 1723.53);
    vec2 b = (fract(cell) - 0.5 - (seed - 0.5)*0.6) * vec2(3.86,2.77);
    float radius = 0.046 + 0.083*seed.y;
    b += 0.035*sin(t*1.8 + seed*14.0);
    vec2 bubble = b / radius;
    vec2 small = (bubble + vec2(2.17,2.3*seed.x-1.15)) / (0.34+0.25*seed.x);
    if (length(small) < length(bubble)) bubble = small;
    // Soften subpixel rims as the camera pulls back.
    float width = clamp(fwidth(length(bubble)), 0.29, 0.95);
    float rim = (1.0 - smoothstep(0.0,width,abs(length(bubble)-0.91))) * 0.29/width;
    float spark = (1.0 - smoothstep(0.03,width+0.1,length(bubble+vec2(0.36,0.51)))) * 0.29/width;
    diffuseColor.rgb += vec3(0.26,0.67,0.89) * (0.17*rim + 0.58*spark) *
        (0.24 + 0.76*seed.x) * (1.0-frost);

    float glint = pow(sweep, 8.0) * (0.5 + 0.5*sin(1.5*p.x + p.y - t*1.75));
    diffuseColor.rgb += vec3(0.08,0.54,0.78) * frost * (0.08 + 0.86*glint + curtain);
  `,
}

export function surfaceLighting(material, id, time, water) {
  const effect = lighting[id]
  material.customProgramCacheKey = () => (effect ? 'playmat-' + id : '')
  material.onBeforeCompile = (shader) => {
    if (!effect) return
    if (water) {
      Object.assign(shader.uniforms, water)
      shader.vertexShader =
        'varying vec4 mirrorPoint; uniform mat4 mirrorProjection;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
      #include <project_vertex>
      mirrorPoint = mirrorProjection*modelMatrix*vec4(transformed,1.0);`,
        )
      shader.fragmentShader =
        `
        uniform sampler2D reflected;
        uniform float reflectionStrength;
        varying vec4 mirrorPoint;
        void reflectShore(inout vec3 base,inout vec3 emission,float coverage,vec2 ripples) {
          if(reflectionStrength==0.0 || coverage<=0.0)return;
          vec2 st=mirrorPoint.xy/mirrorPoint.w*0.5+0.5+ripples;
          float edgeFade=smoothstep(0.0,0.025,min(min(st.x,st.y),min(1.0-st.x,1.0-st.y)));
          vec4 sampleColor=texture2D(reflected,st);
          float weight=reflectionStrength*edgeFade*coverage;
          base*=1.0-weight*sampleColor.a;
          emission+=weight*min(sampleColor.rgb,vec3(2.5))*vec3(0.71,0.9,0.95);
        }
      ` + shader.fragmentShader
    }
    shader.uniforms.playmatTime = time
    shader.fragmentShader =
      'uniform float playmatTime;\n' +
      shader.fragmentShader.replace('#include <tonemapping_fragment>', sceneryTone).replace(
        '#include <map_fragment>',
        `#include <map_fragment>
      {
        vec2 uv = vMapUv;
        float t = playmatTime;
        float edge = smoothstep(0.15, 0.45, abs(uv.x - 0.5));
        ${effect}
      }`,
      )
  }
  material.needsUpdate = true
}

function group(parent, x, y, z) {
  const obj = new T.Group()
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}

function cylinder(parent, material, top, bottom, height, y, sides = 32) {
  return mesh(parent, new T.CylinderGeometry(top, bottom, height, sides), material, 0, y)
}

function turned(parent, material, profile, segments = 48) {
  return mesh(
    parent,
    new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      segments,
    ),
    material,
  )
}

function band(parent, material, y, r, width) {
  const ring = mesh(parent, new T.TorusGeometry(r, width, 8, 56), material, 0, y)
  ring.rotation.x = PI / 2
  return ring
}

function light(parent, color, intensity, height) {
  const bulb = new T.PointLight(color, intensity, 4.8)
  bulb.position.y = height
  parent.add(bulb)
  return bulb
}

// Each effect shares one draw call across both sides. Keep the travel lanes
// beyond the outermost zone so even drifting snow stays off the cards.
function drift(parent, color, size, speed, count = 110) {
  const geo = new T.BufferGeometry()
  const pos = new T.Float32BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('position', pos)
  const points = new T.Points(
    geo,
    new T.PointsMaterial({
      size,
      color,
      map: sharedGlow(),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  points.frustumCulled = false
  parent.add(points)
  const seeds = Array.from({ length: count }, () => [
    10.1 + Math.random() * 2.6,
    Math.random(),
    Math.random() * 13 - 6.5,
  ])
  return (t) => {
    for (let i = 0; i < count; i++) {
      const [x, phase, z] = seeds[i]
      const u = (phase + t * Math.abs(speed) * (0.7 + 0.25 * cos(i))) % 1
      pos.setXYZ(
        i,
        (i % 2 ? 1 : -1) * (x + 0.4 * sin(i + t)),
        3 * (speed < 0 ? 1 - u : u),
        z + 0.36 * sin(t * 0.8 + i),
      )
    }
    pos.needsUpdate = true
  }
}

// Broken stone spires cradle levitating soul lights. A trailing helix of
// emissive mist curls around each one.
function ghostlight(root, effects, maps) {
  const { tick, onTap } = effects
  spirits(root, effects, maps)
  const stone = finishMaterial(maps, 'tracery', { color: 0x77969a }),
    trim = finishMaterial(maps, 'brass', { color: 0xb4caba })
  const core = finishMaterial(maps, 'jade', { roughness: 0.74, envMapIntensity: 0.94, flatShading: true })
  core.emissive.setHex(0x1c976a)
  emit(core, 3.8, 0x2dffb6)
  for (const side of [-1, 1]) {
    const shrine = group(root, side * 10.96, 0, -side * 2.45)
    turned(
      shrine,
      stone,
      [
        [0.93, 0],
        [0.93, 0.08],
        [0.79, 0.17],
        [0.79, 0.24],
        [0.69, 0.28],
        [0.58, 0.39],
        [0.5, 0.48],
        [0.5, 0.59],
        [0.68, 0.68],
        [0.68, 0.74],
        [0.51, 0.78],
        [0, 0.75],
      ],
      16,
    )
    for (const [y, r] of [
      [0.1, 0.88],
      [0.22, 0.8],
      [0.53, 0.5],
      [0.7, 0.68],
    ])
      band(shrine, trim, y, r, 0.031)
    mesh(shrine, new T.TorusGeometry(0.42, 0.025, 6, 32), luminous(0x53ffba), 0, 0.79).rotation.x = PI / 2
    for (let i = 0; i < 5; i++) {
      const a = (tau * i) / 5
      const claw = group(shrine, 0, 0, 0)
      claw.rotation.y = a
      const h = 1.17 - 0.4 * cos(a)
      const spike = turned(
        claw,
        trim,
        [
          [0.19, 0],
          [0.11, 0.26 * h],
          [0.145, 0.45 * h],
          [0.072, 0.75 * h],
          [0, h],
        ],
        8,
      )
      spike.position.y = 0.52
      const vertices = spike.geometry.attributes.position
      for (let j = 0; j < vertices.count; j++)
        vertices.setZ(j, vertices.getZ(j) + 0.17 * sin((vertices.getY(j) * PI) / h))
      spike.geometry.computeVertexNormals()
      spike.position.z = 0.64
      spike.rotation.x = 0.12
    }
    const gem = turned(
      shrine,
      core,
      [
        [0, -0.52],
        [0.29, -0.06],
        [0.29, 0.06],
        [0, 0.52],
      ],
      7,
    )
    const glow = radiance(shrine, 0x18ffab, 2.7)
    const lamp = light(shrine, 0x00ffbf, 6, 1.3)
    const trail = new T.CatmullRomCurve3(
      Array.from({ length: 36 }, (_, i) => {
        const u = i / 35,
          a = u * 5.6
        return new T.Vector3(cos(a) * (1.22 - u * 0.63), 0.32 + u * 1.8, sin(a) * (1.22 - u * 0.63))
      }),
    )
    const wisp = group(shrine, 0, 0, 0)
    mesh(
      wisp,
      new T.TubeGeometry(trail, 48, 0.013, 5),
      new T.MeshBasicMaterial({
        color: 0x5effcc,
        transparent: true,
        opacity: 0.63,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    for (let i = 0; i < 10; i++) {
      const p = trail.getPoint(i / 9)
      radiance(wisp, 0x45ffbb, 0.9, p.x, p.y, p.z, 0.09 + i * 0.035)
    }
    const age = onTap(shrine, 1.23, 1.19)
    tick.push((t) => {
      const a = t * 1.5 + side
      const rise = pulse(age(), 1.65)
      const spin = tau * (1 - Math.min(1, age() / 1.65)) ** 3
      gem.position.y = glow.position.y = 1.73 + 0.19 * sin(a) + 0.87 * rise
      lamp.position.y = gem.position.y - 0.61
      gem.rotation.y = t - spin
      glow.scale.setScalar(2.7 + 1.7 * rise)
      glow.material.opacity = 0.78 + 0.18 * sin(a * 1.7)
      lamp.intensity = 6 + 1.6 * cos(a) + 10 * rise
      wisp.rotation.y = side + t * 0.68 - spin
      wisp.scale.y = 1 + 0.45 * rise
    })
  }
  tick.push(drift(root, 0x68ffce, 0.23, 0.12))
}

function voyage(root, effects, maps) {
  const { tick, onTap } = effects
  kraken(root, effects, maps.probe)
  const wood = finishMaterial(maps, 'oak', { color: 0xa67958 }),
    brass = finishMaterial(maps, 'brass')
  const sail = finishMaterial(maps, 'linen'),
    red = finishMaterial(maps, 'linen', { color: 0xc32729 })
  sail.side = red.side = T.DoubleSide
  const mooring = group(root, -8.82, 0, 5.72)
  const vessel = group(mooring, 0, 0.086, 0)
  vessel.scale.setScalar(0.8)
  const ship = group(vessel, 0, 0, 0)
  // Sweep the hull to a narrow prow and lift the deck at bow and stern.
  for (const [material, r, h, y] of [
    [wood, 0.54, 0.36, 0],
    [brass, 0.55, 0.05, 0.205],
    [wood, 0.49, 0.045, 0.25],
  ]) {
    const hull = cylinder(ship, material, r, r * (y === 0 ? 0.58 : 1), h, y, 48)
    const p = hull.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = p.getZ(i) / r
      p.setXYZ(i, p.getX(i) * (0.81 + 0.28 * u), p.getY(i) + 0.135 * u * u, u * 1.16)
    }
    hull.geometry.computeVertexNormals()
  }
  // Cap the bulwarks with a brass handrail and follow the deck camber.
  const fittings = landscape(maps)
  const post = new T.CylinderGeometry(1, 1, 1, 7)
  const beam = new T.BoxGeometry()
  const rail = []
  for (let i = 0; i < 32; i++) {
    const a = (tau * i) / 32,
      u = cos(a)
    const x = 0.48 * sin(a) * (0.81 + 0.28 * u),
      y = 0.27 + 0.135 * u * u,
      z = 1.14 * u
    fittings.part(post, 'oak', x, y + 0.06, z, 0.017, 0.15, 0.017)
    rail.push(new T.Vector3(x, y + 0.129, z))
  }
  fittings.part(
    new T.TubeGeometry(new T.CatmullRomCurve3(rail, true), 64, 0.018, 6, true),
    'brass',
    0,
    0,
    0,
    1,
    1,
    1,
  )
  fittings.part(beam, 'oak', 0, 0.415, 0.83, 0.51, 0.25, 0.36)
  fittings.part(beam, 'brass', 0, 0.545, 0.83, 0.59, 0.033, 0.43)
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++)
      fittings.part(
        beam,
        'linen',
        side * 0.26,
        0.465,
        0.72 + j * 0.113,
        0.015,
        0.082,
        0.08,
        0,
        0,
        0,
        0xffb447,
      )
  }
  fittings.finish(ship)
  mesh(ship, new T.BoxGeometry(0.05, 0.05, 1.03), wood, 0, 0.33, -1.06).rotation.x = 0.23
  for (const [z, scale] of [
    [-0.5, 0.73],
    [0.36, 1],
  ]) {
    const mast = group(ship, 0, 0.25, z)
    mast.scale.setScalar(scale)
    cylinder(mast, wood, 0.025, 0.044, 1.8, 0.9)
    for (const [height, width, h] of [
      [1.03, 1.42, 0.72],
      [1.57, 1.04, 0.48],
    ]) {
      mesh(mast, new T.BoxGeometry(width + 0.16, 0.045, 0.05), brass, 0, height, 0)
      // Billow the cloth toward the bow and taper the foot of each sail.
      const cloth = new T.PlaneGeometry(width, h, 8, 8)
      const pos = cloth.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / width,
          v = 0.5 - pos.getY(i) / h
        pos.setXYZ(
          i,
          u * width * (1 - 0.13 * v),
          -v * h,
          -h * (0.28 * sin(PI * v) + 0.4 * v) * (1 - 1.6 * u * u),
        )
      }
      cloth.computeVertexNormals()
      mesh(mast, cloth, height > 1.5 ? red : sail, 0, height, -0.025)
    }
    const pennant = mesh(mast, new T.PlaneGeometry(0.61, 0.22, 12, 1), red, 0, 1.74, 0.3)
    pennant.rotation.y = -PI / 2
    const p = pennant.geometry.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (0.5 - p.getX(i) / 0.61))
    tick.push((t) => {
      for (let i = 0; i < p.count; i++)
        p.setZ(i, 0.066 * sin(17 * p.getX(i) - t * 4) * (0.5 + p.getX(i) / 0.61))
      p.needsUpdate = true
      pennant.geometry.computeVertexNormals()
    })
    for (const side of [-1, 1]) {
      const path = new T.CatmullRomCurve3([
        new T.Vector3(0, 1.64, 0),
        new T.Vector3(0.24 * side, 0.74, 0.06),
        new T.Vector3(0.44 * side, 0, 0.18),
      ])
      mesh(mast, new T.TubeGeometry(path, 8, 0.012, 5), wood)
    }
  }
  const rockAge = onTap(vessel, 1.48, 0.82)
  for (const side of [-1, 1]) {
    const foam = new T.MeshBasicMaterial({ color: 0xc6fffa, transparent: true, depthWrite: false })
    const wake = mesh(vessel, new T.TorusGeometry(0.56, 0.02, 5, 32, 2.4), foam, 0, -0.075, 0)
    wake.rotation.x = PI / 2
    wake.rotation.z = side === 1 ? -1.3 : 2.05
    tick.push((t) => {
      const wave = 0.5 + 0.5 * cos(t * 2)
      const splash = pulse(rockAge(), 1.28)
      wake.scale.set(0.95 + wave * 0.34 + splash, 2.08 + splash, 1)
      foam.opacity = Math.min(1, 0.8 - wave * 0.55 + splash * 0.65)
    })
  }
  const compass = group(root, 10.81, 0, -2.13)
  turned(
    compass,
    brass,
    [
      [1.02, 0],
      [1.075, 0.06],
      [1.075, 0.14],
      [1.03, 0.23],
      [0.99, 0.235],
      [0.94, 0.19],
      [0, 0.19],
    ],
    72,
  )
  band(compass, brass, 0.22, 0.99, 0.035)
  band(compass, brass, 0.098, 1.075, 0.013)
  const dial = new T.MeshStandardMaterial({
    map: maps.dial,
    bumpMap: maps.dial,
    bumpScale: 0.64,
    roughness: 0.47,
    envMap: brass.envMap,
    envMapIntensity: 0.45,
  })
  mesh(compass, new T.CircleGeometry(0.968, 72), dial, 0, 0.2).rotation.x = -PI / 2
  const needle = group(compass, 0, 0.28, 0)
  for (const side of [-1, 1]) {
    mesh(needle, new T.ConeGeometry(0.114, 0.78, 4), side === 1 ? brass : red, 0, 0, side * 0.39).rotation.x =
      (side * PI) / 2
  }
  cylinder(compass, brass, 0.1, 0.12, 0.16, 0.32)
  let spin = 0
  onTap(compass, 1.11, 0.2, () => {
    spin -= tau
  })
  tick.push((t, dt) => {
    const roll = pulse(rockAge(), 1.8)
    const phase = Math.min(rockAge(), 1.8) * 10
    vessel.position.x = 0.32 * sin(t * 0.34)
    vessel.rotation.y = -1.96 + 0.12 * cos(t * 0.34)
    ship.rotation.z = 0.085 * sin(t * 1.7) + 0.39 * roll * sin(phase)
    ship.rotation.x = 0.06 * cos(t * 1.35) + 0.17 * roll * cos(phase)
    ship.position.y = 0.04 * sin(t * 2) + 0.21 * roll
    spin *= Math.exp(-dt * 3.6)
    needle.rotation.y = 0.41 + 0.43 * sin(t * 0.72) + 0.09 * cos(t * 2.2) + spin
  })
  return (clearCorner) => {
    // Keep the sails out of a custom left column even in Cinematic view.
    if (clearCorner) mooring.position.set(-10.36, 0, 6.65)
    else mooring.position.set(-8.82, 0, 5.72)
  }
}

function orchard(root, { tick, onTap }, maps) {
  const mill = group(root, 11.14, 0, 1.27)
  mill.scale.setScalar(0.91)
  mill.rotation.y = -0.45

  const oak = finishMaterial(maps, 'oak', { color: 0xb58868 }),
    roof = finishMaterial(maps, 'tile'),
    plaster = finishMaterial(maps, 'plaster')
  const brass = finishMaterial(maps, 'brass')
  cylinder(mill, plaster, 0.47, 0.69, 1.63, 0.82)
  cylinder(mill, finishMaterial(maps, 'masonry'), 0.7, 0.72, 0.21, 0.105)
  cylinder(mill, oak, 0.6, 0.59, 0.14, 1.58)
  turned(mill, roof, [
    [0.56, 1.58],
    [0.76, 1.61],
    [0.76, 1.665],
    [0.57, 1.82],
    [0.51, 1.94],
    [0.43, 2.14],
    [0.3, 2.3],
    [0.11, 2.46],
    [0, 2.55],
  ])
  band(mill, oak, 1.64, 0.749, 0.035)
  band(mill, oak, 0.78, 0.601, 0.035)
  cylinder(mill, brass, 0.022, 0.099, 0.25, 2.55)
  mesh(mill, new T.SphereGeometry(0.067), brass, 0, 2.68)
  const frame = landscape(maps),
    box = new T.BoxGeometry()
  frame.part(box, 'oak', 0, 0.3, 0.64, 0.32, 0.6, 0.12)
  const glass = emit(new T.MeshBasicMaterial({ color: 0xffd062, toneMapped: false }), 5)
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8
    const x = 0.55 * sin(a),
      z = 0.55 * cos(a)
    frame.part(box, 'oak', x, 1.1, z, 0.22, 0.37, 0.08, -0.13, a)
    const pane = mesh(mill, new T.BoxGeometry(0.155, 0.294, 0.022), glass, 1.08 * x, 1.1, 1.08 * z)
    pane.rotation.set(-0.13, a, 0, 'YXZ')
    frame.part(box, 'oak', 1.11 * x, 1.1, 1.11 * z, 0.018, 0.32, 0.024, -0.13, a)
    frame.part(box, 'oak', 1.11 * x, 1.1, 1.11 * z, 0.18, 0.022, 0.024, -0.13, a)
  }
  frame.finish(mill)
  const millLamp = new T.PointLight(0xff9e38, 4.4, 5.0, 1.65)
  millLamp.position.set(0, 1.02, 1.04)
  mill.add(millLamp)
  radiance(mill, 0xffb536, 1.18, 0, 1.12, 0.72, 0.54)
  tick.push((t) => (millLamp.intensity = 4.2 + 0.4 * sin(t * 4.8 + 1.3) + 0.25 * cos(t * 9.7)))
  mesh(mill, new T.BoxGeometry(0.11, 0.11, 0.72), oak, 0, 1.64, 0.73)
  const hub = group(mill, 0, 1.64, 1.07)
  hub.rotation.x = -0.51
  const blades = group(hub, 0, 0, 0)
  blades.name = 'Windmill sails'
  const rotor = landscape(maps)
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2
    function bar(name, x, y, z, w, h, d) {
      rotor.part(box, name, x * cos(a) - y * sin(a), x * sin(a) + y * cos(a), z, w, h, d, 0, 0, a)
    }
    bar('oak', 0, 0.69, 0, 0.065, 1.38, 0.069)
    bar('linen', 0.16, 0.89, 0, 0.265, 0.92, 0.019)
    bar('oak', 0.299, 0.89, 0, 0.023, 0.98, 0.027)
    for (let k = 0; k <= 7; k++) bar('oak', 0.15, 0.42 + k * 0.135, 0.017, 0.34, 0.024, 0.025)
  }
  rotor.finish(blades)
  mesh(blades, new T.TorusGeometry(0.144, 0.034, 8, 32), oak)
  mesh(blades, new T.SphereGeometry(0.132, 24, 12), brass)
  let boost = 0
  const gust = () => {
    boost = Math.min(10, boost + 5.8)
  }
  onTap(hub, 1.46, 0, gust)
  onTap(mill, 1.16, 1.48, gust)
  blades.rotation.z = 0.6
  tick.push((t, dt) => {
    // Integrate the decaying gust so taps never reset the blade angle.
    const next = boost * Math.exp(-dt)
    blades.rotation.z -= 0.55 * dt + boost - next
    boost = next
  })
  // Two lobes on each wing pivot together around the butterfly's body.
  for (let i = 0; i < 6; i++) {
    const x = (i % 2 ? -1 : 1) * (10.86 + 0.32 * cos(i))
    const z = i % 2 ? 1.65 * (i - 3) : -4.3 + i * 0.82
    const butterfly = group(root, x, 0, z)
    const color = finishMaterial(maps, 'linen', {
      color: [0xffb53b, 0xfff3d8, 0xff9482][i % 3],
      normalScale: new T.Vector2(0.42, 0.42),
    })
    mesh(butterfly, new T.SphereGeometry(0.025, 8, 5), oak).scale.z = 5
    const wings = [-1, 1].map((side) => {
      const wing = group(butterfly, 0, 0, 0)
      mesh(wing, new T.SphereGeometry(0.12, 10, 6), color, 0.14 * side, 0, -0.08).scale.set(1.25, 0.14, 0.92)
      mesh(wing, new T.SphereGeometry(0.09, 10, 6), color, 0.1 * side, 0, 0.07).scale.y = 0.17
      return wing
    })
    const age = onTap(butterfly, 0.39)
    tick.push((t) => {
      const a = t * 0.68 + i * 1.7
      const flutter = pulse(age(), 1.48)
      butterfly.position.set(x + 0.52 * sin(a), 0.65 + 0.26 * sin(3 * a) + flutter, z + 1.06 * cos(a))
      butterfly.rotation.y = a - PI / 2
      wings[0].rotation.z = -(wings[1].rotation.z = 0.4 + 0.76 * sin(19 * t + i + 6 * flutter))
    })
  }
  tick.push(drift(root, 0xffe78b, 0.17, 0.08))
}

function caldera(root, { tick }) {
  tick.push(drift(root, 0xff8624, 0.25, 0.32, 175))
}

function glacier(root, { tick, onTap }, maps) {
  frostfallProps(root, maps, { tick, onTap })
  const ice = finishMaterial(maps, 'ice', {
    emissive: 0x08254d,
    flatShading: true,
    roughness: 0.8,
    envMapIntensity: 0.85,
    transparent: true,
    opacity: 0.78,
    side: T.DoubleSide,
  })
  emit(ice, 1.65, 0x4bdcff)
  for (const side of [-1, 1]) {
    const floe = group(root, 10.9 * side, 0, side < 0 ? -1.92 : 1.4)
    const age = onTap(floe, 1.32, 1)
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 7,
        h = i === 7 ? 1.93 : 0.78 + 0.42 * cos(i * 7.8)
      const shard = group(floe, 0, 0, 0)
      shard.rotation.y = a
      const prism = group(shard, 0, 0, i === 7 ? 0 : 0.57)
      prism.rotation.x = i === 7 ? 0.14 : 0.48 + 0.18 * sin(i)
      const r = i === 7 ? 0.38 : 0.23
      const shardMesh = turned(
        prism,
        ice,
        [
          [r * 1.35, 0],
          [r * 1.23, h * 0.27],
          [r, h],
          [r * 0.81, h + 0.33 * r],
          [0, h + 1.83 * r],
        ],
        6,
      )
      const p = shardMesh.geometry.attributes.position
      for (let j = 0; j < p.count; j++) {
        const y = p.getY(j)
        p.setY(j, y + p.getX(j) * 0.65 * sin(i + 1) + p.getZ(j) * 0.42)
        p.setX(j, p.getX(j) + y * 0.12 * cos(i))
      }
      shardMesh.geometry.computeVertexNormals()
      const glint = radiance(prism, 0xafffff, 1.12, 0, h + 1.66 * r, 0)
      tick.push((t) => {
        const chime = pulse(age() - (i === 7 ? 0 : 0.1 + i * 0.075), 0.76)
        prism.scale.y = 1 + 0.36 * chime
        glint.scale.setScalar(1.12 + 1.2 * chime)
        glint.material.opacity = Math.max(
          chime,
          0.13 + 0.86 * Math.pow(Math.max(0, cos(1.8 * t + side + i * 2.3)), 8),
        )
      })
    }
    const fill = light(floe, 0x5ffaff, 6, 1.53)
    fill.position.z = 1.07
    tick.push((t) => {
      fill.position.x = sin(t * 0.86 + side)
      fill.intensity = 6 + 2.6 * cos(t * 1.43) + 11 * pulse(age(), 1.45)
    })
  }
  tick.push(drift(root, 0xe2faff, 0.2, -0.19, 220))
}

const scenes = { hollow: ghostlight, tides: voyage, meadow: orchard, caldera, frost: glacier }

export function scenery(parent, id, maps, effects) {
  const build = scenes[id]
  if (!build) return
  const align = build(parent, effects, maps)
  parent.traverse((obj) => {
    if (obj.isMesh && !obj.material.transparent) obj.castShadow = obj.receiveShadow = true
  })
  return align
}
