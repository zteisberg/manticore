import * as T from 'three'
import { mesh } from './paint.js'

const { sin, cos, PI } = Math

// A single continuous ribbon from the lip to the plunge pool, with a
// faster, narrower lower section as gravity draws the water down.
export function chartWater(parent, time) {
  const falls = [],
    surf = [],
    splashes = []
  function waterfall(x, y, z, width, yaw, reach, base = 0.04) {
    const g = new T.PlaneGeometry(1, 1, 16, 22)
    const { position: p, uv } = g.attributes
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i) - 0.5,
        v = 1 - uv.getY(i)
      const w = width * (1 - 0.27 * sin(PI * v))
      const run = reach * (v + 0.19 * sin(v * PI)) + 0.024 * cos(29 * u + v * 3)
      p.setXYZ(
        i,
        x + w * u * cos(yaw) + run * sin(yaw),
        y - (y - base + 0.05) * v * v + 0.012 * cos(u * 15),
        z + run * cos(yaw) - w * u * sin(yaw),
      )
    }
    falls.push(g)
    const cx = x + reach * sin(yaw),
      cz = z + reach * cos(yaw)
    foam(cx, cz, width * 0.74, width * 0.65, 0.13, base)
    spray(cx, cz, width)
  }
  function spray(x, z, r) {
    for (let i = 0; i < 66; i++) {
      const a = i * 2.4
      const w = r * (0.11 + (0.36 * (i % 13)) / 13)
      splashes.push(x + w * cos(a), 0.036, z + w * sin(a))
    }
  }

  // Match the sand outline, with two thin breaking waves in the shallows.
  function foam(x, z, w, d, seed, level = 0.015, quay = false) {
    const g = new T.PlaneGeometry(1, 1, 56, 4)
    const { position: p, uv } = g.attributes
    for (let i = 0; i < p.count; i++) {
      const a = uv.getX(i) * 2 * PI
      const r = coastline(a, seed) + (uv.getY(i) - 0.5) * 0.67
      const px = x + cos(a) * r * w
      // Confine even the transparent outside of the breaker to the coast.
      const shore = Math.abs(z) < 6.7 ? Math.sign(x) * Math.max(9.72, Math.abs(px)) : px
      const depth = sin(a) * r * d
      p.setXYZ(i, shore, level, z + (quay ? Math.min(depth, 0.9 + 0.35 * uv.getY(i)) : depth))
    }
    surf.push(g)
  }

  function batch(name, pieces, fragment) {
    const positions = [],
      uv = [],
      index = []
    for (const g of pieces) {
      const offset = positions.length / 3
      positions.push(...g.attributes.position.array)
      uv.push(...g.attributes.uv.array)
      for (const i of g.index.array) index.push(offset + i)
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.setIndex(index)
    const material = new T.ShaderMaterial({
      uniforms: { time },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vP;
        void main(){
          vUv=uv;
          vP=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vP;
        uniform float time;
        void main() {
          ${fragment}
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const m = mesh(parent, geometry, material)
    m.name = name
    m.renderOrder = 1
  }

  function finish() {
    const drops = new T.BufferGeometry()
    drops.setAttribute('position', new T.Float32BufferAttribute(splashes, 3))
    const sprayMaterial = new T.ShaderMaterial({
      uniforms: { time },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float time;
        varying float alpha;
        void main(){
          vec2 seed = fract(sin(mat2(16.31,73.7,64.1,22.8)*position.xz)*1849.2);
          float t = fract(time*(1.7+seed.x)+seed.y);
          vec3 p = position;
          p.y += (0.27+0.86*seed.x)*t*(1.0-t);
          p.xz += 0.21*t*vec2(cos(seed.y*71.0),sin(seed.y*71.0));
          gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0);
          gl_PointSize = (53.0 + 93.0*seed.y)*(1.0-0.77*t)/gl_Position.w;
          alpha = 0.93*(1.0-t*t);
        }`,
      fragmentShader: `
        varying float alpha;
        void main(){
          gl_FragColor = vec4(0.78,0.98,1.0,alpha*(1.0-smoothstep(0.1,0.51,length(gl_PointCoord-0.5))));
        }`,
    })
    const mist = new T.Points(drops, sprayMaterial)
    mist.renderOrder = 2
    parent.add(mist)
    batch(
      'Reef breakers',
      surf,
      `
      vec2 q = vP.xz;
      float ripple = sin(q.x*18.0 + q.y*21.0 + time*2.2) + cos(q.y*29.0 - q.x*15.0 - time*2.3);
      float v = vUv.y+0.042*ripple;
      float breaker = abs(v - 0.54 - 0.054*sin(time*2.6+q.x));
      float white = 1.0-smoothstep(0.015,0.115,min(breaker,abs(breaker-0.19)));
      float spray = smoothstep(-0.86,0.52,ripple+0.65*sin(q.x*58.0+time*2.0));
      vec3 color = mix(vec3(0.026,0.71,0.63),vec3(1.35,1.61,1.51),white*spray);
      float fade = smoothstep(0.0,0.29,vUv.y)*(1.0-smoothstep(0.56,1.0,vUv.y));
      gl_FragColor = vec4(color,(0.34+0.66*white*spray)*fade);
    `,
    )
    batch(
      'Island waterfalls',
      falls,
      `
      float v=1.0-vUv.y;
      float u=vUv.x+0.009*sin(13.0*v+time*4.0);
      float stream=sin(u*41.0+sin(u*18.0+time+v*5.0))+0.44*cos(112.0*u-v*5.0);
      float streak=sin(v*19.0-10.0*time+3.0*sin(u*17.0))+0.43*sin(v*43.0-time*20.0+sin(u*37.0));
      float foam=smoothstep(0.72,1.0,v)+0.21*(1.0-smoothstep(0.0,0.28,v));
      vec3 color=mix(vec3(0.012,0.32,0.44),vec3(1.42,1.85,1.75),clamp(0.27+0.24*stream+0.26*streak+foam,0.0,1.0));
      gl_FragColor=vec4(color,(0.81+0.115*stream)*smoothstep(0.0,0.1,min(u,1.0-u)));
    `,
    )
  }
  return { waterfall, foam, spray, finish }
}

export function coastline(a, seed) {
  return (
    1 +
    0.083 * sin(3 * a + seed) +
    0.058 * cos(5 * a - seed * 2) +
    0.032 * sin(9 * a + seed) +
    0.021 * cos(17 * a)
  )
}
