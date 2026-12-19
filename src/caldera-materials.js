import * as T from 'three'
import { finishMaterial } from './model-materials.js'

// Project the atlas onto the three faces of the rock, preserving the grain
// on vertical cuts as well as the shallow slopes around the pits.
export function basalt(maps, clock, pressure) {
  const mat = finishMaterial(maps, 'basalt', { roughness: 0.59, bumpScale: 0.26 })
  const [u, v, span] = mat.userData.cell
  const lighting = mat.onBeforeCompile
  mat.customProgramCacheKey = () => 'caldera-basalt'
  mat.onBeforeCompile = (shader) => {
    lighting(shader)
    shader.uniforms.moltenTime = clock
    shader.uniforms.pressure = pressure
    const varying = 'varying vec3 crag, slope, vents;\n'
    shader.vertexShader =
      varying +
      'attribute vec3 geology;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      crag=position;
      slope=normal;
      vents=geology;
    `,
      )
    shader.fragmentShader =
      varying +
      'uniform float moltenTime, pressure;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec3 w=pow(abs(slope),vec3(4.0));
      w/=max(0.0001,w.x+w.y+w.z);
      vec3 p=abs(fract(crag*0.43+0.09*crag.y)*2.0-1.0)*${span};
      vec2 base=vec2(${u},${v});
      vec3 stone=texture2D(map,base+p.zy).rgb*w.x+texture2D(map,base+p.xz).rgb*w.y+texture2D(map,base+p.xy).rgb*w.z;
      float ash = smoothstep(0.2,0.96,slope.y)*0.46;
      diffuseColor.rgb = vec3(0.009,0.002,0.004)+stone*vec3(0.64,0.31,0.32)*(0.6+ash);
      float pulse = 0.5+0.5*sin(vents.y*25.0-moltenTime*3.6+stone.r*9.0);
      float heat = clamp(vents.x*(0.85+0.38*pulse+0.36*pressure),0.0,1.0);
      float reflection = vents.z*(0.77+0.16*pulse+0.39*pressure);
      totalEmissiveRadiance += vec3(1.0,0.102,0.008)*(0.11+stone.r*1.4)*reflection;
      totalEmissiveRadiance += vec3(1.65,0.055,0.004)*heat*heat+vec3(2.6,0.91,0.023)*pow(heat,6.0);
    `,
      )
  }
  return mat
}

// Shared molten color ramp. Flow coordinates are measured along the actual
// stream bed. In a crater, shear the flow around the center of the pool.
export function molten(clock, pressure, seed, stream = false) {
  return new T.ShaderMaterial({
    uniforms: { clock, pressure, seed: { value: seed } },
    defines: stream ? { STREAM: 1 } : {},
    side: T.DoubleSide,
    transparent: stream,
    forceSinglePass: true,
    depthWrite: !stream,
    vertexShader: `
      varying vec2 coord;
      varying float elevation;
      void main(){
        coord=uv;
        elevation=position.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }`,
    fragmentShader: `
      uniform float clock,pressure,seed;
      varying vec2 coord;
      varying float elevation;
      float hash(vec2 p){
        vec3 h=fract(p.xyx*vec3(0.1031,0.103,0.0973));
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float rockNoise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
      }
      void main(){
        float t=clock+seed;
        float alpha=1.0;
        #ifdef STREAM
          float r=abs(coord.x);
          float falling=1.0-smoothstep(-0.8,0.16,elevation);
          vec2 q=vec2(coord.x*2.9,(coord.y-1.24*t)*1.63);
          q.x+=0.18*sin(3.7*coord.y+t*0.23);
          q.y+=0.31*r*r+0.16*sin(coord.x*4.2+t);
          float edge=1.0-smoothstep(0.48,1.12,r);
          float core=0.117+0.087*edge+0.15*pressure;
          float fingers=rockNoise(vec2(coord.x*9.0+seed,clock*0.82));
          float beads=rockNoise(vec2(coord.x*8.1,coord.y*5.1-clock*10.1));
          float breakup=smoothstep(0.28,0.58,0.64*fingers+0.54*beads+elevation*0.16);
          alpha=(1.0-smoothstep(0.87,1.0,r))*smoothstep(-1.96,-0.58,elevation)*mix(1.0,breakup,falling);
        #else
          vec2 p=coord*2.0-1.0;
          float r=length(p);
          float a=0.15*t+0.44*r+0.12*sin(r*8.0+t);
          vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p*3.51;
          float edge=1.0-smoothstep(0.63,1.03,r);
          float core=0.16+0.24*(1.0-smoothstep(0.0,0.59,r))+0.2*pressure;
        #endif
        q+=0.34*sin(2.1*q.yx+0.65*t)+0.072*sin(q*7.4+1.2*t);
        float crust=rockNoise(q)+0.39*rockNoise(q*2.71+0.29*t)+0.18*rockNoise(q*6.6-0.42*t);
        #ifdef STREAM
          crust+=0.3*(rockNoise(vec2(coord.x*14.0,coord.y*2.6-t*3.25))-0.5);
        #endif
        #ifndef STREAM
          // Small domes open into hot rings, then sink back into the crust.
          vec2 cells=p*3.4+0.135*sin(p.yx*12.0+t);
          float phase=hash(floor(cells)+seed);
          float age=fract(0.56*t+phase);
          float d=length(fract(cells)-0.5+0.11*sin(phase*vec2(65.0,17.0)));
          float ripple=1.0-smoothstep(0.018,0.115,abs(d-0.38*age));
          float bubble=(ripple-0.67*(1.0-smoothstep(0.05,0.27,d)))*sin(age*3.14159);
          crust+=0.53*bubble*smoothstep(0.63,0.95,phase);
        #endif
        float split=1.0-smoothstep(0.014,0.106,abs(crust-0.72));
        float temp=clamp((core+0.64*crust+split*0.32-0.30)*(0.34+edge*0.71),0.0,1.0);
        vec3 color=mix(vec3(0.044,0.004,0.012),vec3(1.06,0.027,0.001),smoothstep(0.09,0.44,temp));
        color+=vec3(2.57,0.33,0.003)*smoothstep(0.38,0.69,temp);
        color+=vec3(4.3,2.61,0.23)*smoothstep(0.66,1.0,temp);
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
