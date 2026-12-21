import * as T from 'three'
import { mesh } from './paint.js'

const { sin, cos } = Math

// Apply wet stone to the masonry batch only. Project the stone in castle
// space so the texture scale holds across thin ribs and wide wall faces.
export function weatheredStone(material) {
  const base = material.onBeforeCompile
  material.customProgramCacheKey = () => 'ghostlight-stone'
  material.bumpScale = 0.14
  material.roughness = 0.65
  material.onBeforeCompile = (shader) => {
    base(shader)
    const vars = 'varying vec3 castlePoint, castleNormal;\n'
    shader.vertexShader =
      vars +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
     #include <begin_vertex>
     castlePoint=position;
     castleNormal=normal;
   `,
      )
    shader.fragmentShader =
      vars +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
     #include <map_fragment>
     vec2 tile=floor(vMapUv*4.0);
     if(tile.x==0.0 && tile.y>1.5){
       vec3 p=castlePoint;
       vec3 w=pow(abs(castleNormal),vec3(6.0));
       w/=max(0.0001,dot(w,vec3(1.0)));
       vec3 grain=0.014+abs(fract(p*vec3(0.221,0.285,0.221))*2.0-1.0)*0.221;
       vec2 base=tile*0.25;
       vec3 stone=texture2D(map,base+grain.zy).rgb*w.x+texture2D(map,base+grain.xz).rgb*w.y+texture2D(map,base+grain.xy).rgb*w.z;
       float lichen=smoothstep(0.35,1.32,0.41*sin(p.x*3.1+p.y)+0.38*cos(4.0*p.z+p.y*1.35)+0.62*castleNormal.y+0.7*stone.g);
       vec3 moss=texture2D(map,vec2(0.0,0.25)+grain.xz).rgb;
       diffuseColor.rgb=vColor.rgb*mix(stone+0.046,moss*vec3(0.61,0.81,0.59),0.79*lichen);
       float damp=(1.0-smoothstep(0.04,1.1,p.y));
       diffuseColor.rgb*=1.0-damp*0.42;
       totalEmissiveRadiance+=vec3(0.008,0.041,0.032)*damp*(0.24+1.21*stone.g);
     }
   `,
      )
  }
}

// Layers of view-facing fog hug the galleries. Animate noise in world
// space, leaving the banks in place when the camera orbits the courtyard.
export function churchMist(parent, clock) {
  const positions = [],
    uv = [],
    indices = [],
    dims = []
  for (const side of [-1, 1]) {
    for (let i = 0; i < 22; i++) {
      const start = positions.length / 3
      const steps = i >= 19,
        rear = i >= 11
      const x =
        side * (steps ? 0.52 + 1.31 * (i - 19) : rear ? 0.86 + (i - 11) * 1.44 : 11.86 + 0.76 * sin(i * 3.89))
      const z = steps ? 11.52 + 0.29 * cos(i * 2) : rear ? -7.31 + 0.27 * cos(i) : -6.61 + 1.39 * i
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        positions.push(x, steps ? -0.44 : 0.42 + 0.25 * sin(7.4 * i), z)
        dims.push(2.16 + 0.47 * cos(i * 2.1), 0.65 + 0.22 * sin(i * 1.8))
        uv.push(u, v)
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('extent', new T.Float32BufferAttribute(dims, 2))
  g.setIndex(indices)
  const mist = mesh(
    parent,
    g,
    new T.ShaderMaterial({
      uniforms: { clock },
      transparent: true,
      depthWrite: false,
      vertexShader: `
     attribute vec2 extent;
     varying vec2 q;
     varying vec3 p;
     void main(){
       q=uv;
       vec3 delta=vec3(uv*extent,0.0)*mat3(viewMatrix);
       p=position+delta;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
     }`,
      fragmentShader: `
     varying vec2 q;
     varying vec3 p;
     uniform float clock;
     float hash(vec2 p){
       vec3 a=fract(vec3(p.xyx)*vec3(0.1031,0.1013,0.1077));
       a+=dot(a,a.yzx+33.33);
       return fract((a.x+a.y)*a.z);
     }
     float noiseAt(vec2 p){
       vec2 i=floor(p),f=fract(p);
       f=f*f*(3.0-2.0*f);
       return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
     }
     void main(){
       vec2 a=p.xz*vec2(1.15,1.78)+vec2(0.36*clock,p.y*3.25+0.16*clock);
       float f=0.58*noiseAt(a)+0.31*noiseAt(a*2.8-0.18*clock)+0.11*noiseAt(a*6.2);
       float edge=smoothstep(9.6,11.25,abs(p.x))+smoothstep(6.3,7.3,abs(p.z));
       float drift=smoothstep(9.95,11.39,p.z);
       float density=smoothstep(0.06,0.91,f)*(1.0-smoothstep(0.08,1.0,dot(q,q)))*smoothstep(0.0,0.24,p.y+drift);
       gl_FragColor=vec4(0.28,0.76,0.71,density*min(1.0,edge)*(0.27+drift*0.12));
     }`,
    }),
  )
  mist.name = 'Cloister mist'
  mist.renderOrder = 1
}
