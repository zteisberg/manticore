import * as T from 'three'

export const softUniforms = () => ({
  opaqueDepth: { value: null },
  frameInfo: { value: new T.Vector4(0, 0, 0, 0) },
})

// The half-size depth buffer uses the same projection as the native canvas.
// Its absence (touch devices or no float render targets) keeps the original alpha.
export const softEdge = `
  uniform sampler2D opaqueDepth;
  uniform vec4 frameInfo;
  float intersectionFade(float width) {
    float n=frameInfo.z, f=frameInfo.w;
    if(n==0.0) return 1.0;
    float z=texture2D(opaqueDepth,gl_FragCoord.xy/frameInfo.xy).x;
    float sceneZ=n*f/(f-z*(f-n));
    return smoothstep(0.0,width,sceneZ-1.0/gl_FragCoord.w);
  }`

const haze = {
  hollow: 0x508d97,
  caldera: 0xb34e38,
  meadow: 0xffc981,
  tides: 0x86cedb,
  classic: 0x75669b,
  frost: 0xb8e9ff,
}

// Only scenery participates. Recover world height from view space so instanced,
// batched and animated props share the same bank of fog. Fade out overhead.
export function atmosphere(root, id) {
  const particles = new Set(),
    seen = new Set()
  const color = { value: new T.Color(haze[id]) }
  root.traverse(({ material }) => {
    if (!material || seen.has(material)) return
    seen.add(material)
    if (material.uniforms?.opaqueDepth) particles.add(material.uniforms)
    if (!material.isMeshStandardMaterial || material.transparent) return
    const compile = material.onBeforeCompile,
      key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => key + '-mist'
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer)
      shader.uniforms.fogTint = color
      shader.fragmentShader =
        'uniform vec3 fogTint;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        float aboveWater = cameraPosition.y-dot(viewMatrix[1].xyz,vViewPosition);
        float horizontal = 1.0-smoothstep(0.35,0.93,abs(viewMatrix[1].z));
        float path = max(0.0,vViewPosition.z-15.0)*horizontal;
        float fogWeight = 1.0-exp(-0.013*path*exp(-0.32*max(0.0,aboveWater)));
        outgoingLight = mix(outgoingLight,fogTint,min(0.29,fogWeight));
        #include <opaque_fragment>`,
        )
    }
  })
  return (depth, size, camera) => {
    for (const { opaqueDepth, frameInfo } of particles) {
      opaqueDepth.value = depth
      frameInfo.value.set(size.x, size.y, camera.near, camera.far)
    }
  }
}
