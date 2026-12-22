import * as T from 'three'
import { GTAOShader, generateMagicSquareNoise } from 'three/addons/shaders/GTAOShader.js'

// Reconstruct normals from the existing depth prepass. No G-buffer or
// extra geometry draw. A single red channel stores visibility.
export function groundOcclusion() {
  const noise = generateMagicSquareNoise()
  const target = new T.WebGLRenderTarget(1, 1, { format: T.RedFormat, depthBuffer: false })
  const uniforms = T.UniformsUtils.clone(GTAOShader.uniforms)
  const evaluate = new T.ShaderMaterial({
    ...GTAOShader,
    uniforms,
    defines: { ...GTAOShader.defines, SAMPLES: 12, NORMAL_VECTOR_TYPE: 0 },
    fragmentShader: GTAOShader.fragmentShader.replaceAll('discard;', 'gl_FragColor=vec4(1.0);'),
    depthWrite: false,
    depthTest: false,
  })
  uniforms.tNoise.value = noise
  uniforms.radius.value = 0.56
  uniforms.thickness.value = 0.38
  const apply = new T.ShaderMaterial({
    uniforms: {
      visibility: { value: target.texture },
      depth: { value: null },
      clip: { value: new T.Vector2() },
    },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    stencilWrite: true,
    stencilFunc: T.EqualStencilFunc,
    stencilRef: 0,
    vertexShader: GTAOShader.vertexShader,
    fragmentShader: `
   varying vec2 vUv;
   uniform sampler2D visibility,depth;
   uniform vec2 clip;
   float distanceAt(vec2 p) {
     return clip.x*clip.y/(clip.y-texture2D(depth,p).r*(clip.y-clip.x));
   }
   void main(){
     float center=distanceAt(vUv);
     vec2 stepUv=1.0/vec2(textureSize(visibility,0));
     float weight=2.0, sum=2.0*texture2D(visibility,vUv).r;
     // Reject neighbours on the other side of silhouettes.
     for(int i=0;i<4;++i){
       vec2 p=vUv+vec2((i%2==0)?-1.0:1.0,(i<2)?-1.0:1.0)*stepUv*0.82;
       float w=1.0-smoothstep(0.05,0.32,abs(distanceAt(p)-center));
       sum+=texture2D(visibility,p).r*w;
       weight+=w;
     }
     // A soft falloff at the corners only. Reuse the stencil and the
     // existing composite, leaving the play area and printed cards alone.
     vec2 offset=vUv-0.5;
     float vignette=0.11*smoothstep(0.16,0.48,dot(offset,offset));
     float shadow=0.54*(1.0-sum/weight);
     gl_FragColor=vec4(0.0,0.0,0.0,shadow+vignette*(1.0-shadow));
   }`,
  })
  function render(draw, source, camera) {
    target.setSize(source.width, source.height)
    uniforms.resolution.value.set(source.width, source.height)
    uniforms.tDepth.value = apply.uniforms.depth.value = source.depthTexture
    uniforms.cameraProjectionMatrix.value.copy(camera.projectionMatrix)
    uniforms.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse)
    uniforms.cameraNear.value = camera.near
    uniforms.cameraFar.value = camera.far
    apply.uniforms.clip.value.set(camera.near, camera.far)
    draw(evaluate, target)
    draw(apply, null)
  }
  return {
    render,
    dispose() {
      for (const item of [target, noise, evaluate, apply]) item.dispose()
    },
  }
}
