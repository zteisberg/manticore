import * as T from 'three'
import { mesh } from './paint.js'

// Stitch the upper edge to its bar. The lower edge is split into tails
// and the two faces have the same embroidered eclipse and star.
export function banners(parent, clock, poles) {
  const positions = [],
    uv = [],
    parameters = [],
    indices = []
  const cols = 32,
    rows = 24
  for (const [x, y, z, yaw, width, length, royal] of poles) {
    const first = positions.length / 3
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows
        const tail =
          1 -
          0.22 * Math.abs(2 * u - 1) +
          0.031 * Math.sin(i * 3.4 + z) -
          0.15 * (i === 6 || i === 25 ? 1 : 0)
        positions.push(
          x + (u - 0.5) * width * Math.cos(yaw),
          y - length * v * (1 - v ** 4 * (1 - tail)),
          z - (u - 0.5) * width * Math.sin(yaw),
        )
        uv.push(u, v)
        parameters.push(Math.sin(yaw), Math.cos(yaw), royal)
        if (i && j) {
          const k = first + j * (cols + 1) + i
          indices.push(k - cols - 2, k - 1, k, k, k - cols - 1, k - cols - 2)
        }
      }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('flag', new T.Float32BufferAttribute(parameters, 3))
  geo.setIndex(indices)
  const banner = mesh(
    parent,
    geo,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { clock },
      vertexShader: `
     uniform float clock;
     attribute vec3 flag;
     varying vec2 v;
     varying float light,royal;
     void main(){
       v=uv;
       royal=flag.z;
       float phase=clock*1.8+position.x+position.z*0.5;
       float fold=uv.x*18.0+0.76*sin(phase+uv.y*4.3);
       vec3 p=position;
       p.xz+=flag.xy*uv.y*(0.17+0.09*sin(fold)+0.117*sin(5.0*uv.y-phase+uv.x*2.0));
       p.x+=0.092*uv.y*uv.y*sin(phase);
       light=0.59+0.22*cos(fold)+0.17*sin(uv.y*6.0-phase);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
     }`,
      fragmentShader: `
     varying vec2 v;
     varying float light,royal;
     void main(){
       vec2 q=(v-vec2(0.5,0.36))*vec2(1.0,1.93);
       float r=length(q);
       float edge=min(min(v.x,1.0-v.x),1.0-v.y);
       float moon=max(abs(r-0.228)-0.038,0.209-length(q-vec2(0.062,0.047)));
       float star=abs(q.x)+0.53*abs(q.y)-0.076;
       float ring=abs(r-0.319)-0.008;
       float line=min(abs(edge-0.057)-0.013,abs(edge-0.019)-0.005);
       float embroidery=1.0-smoothstep(-0.002,0.011,min(min(moon,star),min(ring,line)));
       vec3 fabric=mix(vec3(0.025,0.062,0.155),vec3(0.246,0.014,0.045),royal);
       vec3 color=mix(fabric,vec3(1.06,0.64,0.22),embroidery)*light;
       gl_FragColor=vec4(color,1.0);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`,
    }),
  )
  banner.name = 'Eclipse standards'
}
