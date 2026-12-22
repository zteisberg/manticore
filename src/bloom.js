import { groundOcclusion } from './occlusion.js'
import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// Layer 0 stays on the antialiased canvas. Only light sources and the solid
// scenery that can hide them need to be drawn into the smaller HDR buffer.
const layer = 1
const sources = new WeakMap()
const blocker = new T.MeshBasicMaterial({ color: 0, side: T.DoubleSide })

// Procedural sources (e.g. lava) already emit linear HDR. For small lamps
// draw an unlit proxy with a specified radiance instead of relighting the prop.
export function emit(material, power, color = material.color) {
  let source = material
  if (power) {
    source = new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: material.side })
    material.addEventListener('dispose', () => source.dispose())
  }
  sources.set(material, source)
  return material
}

export function prepareBloom(root) {
  let active = false
  root.traverse((obj) => {
    if (!obj.isMesh) return
    const mat = obj.material
    if (sources.has(mat)) active = true
    if (sources.has(mat) || (!mat.transparent && !mat.alphaTest && mat.depthWrite)) obj.layers.enable(layer)
  })
  return active
}

// Mark only visible samples of the printed face (including backs) and badges.
// The final additive pass leaves those samples entirely alone.
export const cardStencil = { stencilWrite: true, stencilRef: 1, stencilZPass: T.ReplaceStencilOp }

const vertexShader = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`

function pass(input, body, options = {}) {
  return new T.ShaderMaterial({
    uniforms: { source: { value: input.texture } },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader,
    fragmentShader: `
      uniform sampler2D source;
      varying vec2 coord;
      ${body}`,
    ...options,
  })
}

export function createBloom(renderer) {
  if (
    !renderer.getContext().getContextAttributes()?.stencil ||
    !renderer.extensions.has('EXT_color_buffer_float')
  )
    return null
  const quad = new FullScreenQuad()
  const targets = Array.from(
    { length: 4 },
    (_, i) => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: i === 0 }),
  )
  const [hdr, near, mid, far] = targets
  hdr.depthTexture = new T.DepthTexture(1, 1)
  const extract = pass(
    hdr,
    `
    vec3 bright(vec2 uv) {
      vec3 c=texture2D(source,uv).rgb;
      float peak=max(c.r,max(c.g,c.b));
      return c * (clamp(peak-1.0,0.0,5.0)/max(peak,1.0));
    }
    void main(){
      vec2 d=0.5/vec2(textureSize(source,0));
      gl_FragColor=vec4(0.25*(bright(coord+d)+bright(coord-d)+bright(coord+vec2(d.x,-d.y))+bright(coord+vec2(-d.x,d.y))),1.0);
    }`,
  )
  const blur = `
    void main() {
      vec2 d=1.35/vec2(textureSize(source,0));
      vec2 e=vec2(d.x,-d.y);
      vec3 sum=texture2D(source,coord).rgb*4.0
        +texture2D(source,coord+d).rgb+texture2D(source,coord-d).rgb
        +texture2D(source,coord+e).rgb+texture2D(source,coord-e).rgb;
      gl_FragColor=vec4(sum*0.125,1.0);
    }`
  const soften = pass(near, blur)
  const spread = pass(mid, blur)
  const composite = pass(
    far,
    `
    uniform sampler2D inner;
    void main(){
      vec3 halo=texture2D(source,coord).rgb*0.72+texture2D(inner,coord).rgb*0.28;
      // The destination is already display encoded. Compress very hot cores.
      gl_FragColor=vec4(0.36*halo/(1.0+halo),1.0);
    }`,
    {
      transparent: true,
      blending: T.AdditiveBlending,
      stencilWrite: true,
      stencilFunc: T.EqualStencilFunc,
      stencilRef: 0,
    },
  )
  composite.uniforms.inner = { value: mid.texture }
  const size = new T.Vector2()
  const originals = new Map()
  function draw(material, target) {
    quad.material = material
    renderer.setRenderTarget(target)
    quad.render(renderer)
  }
  function prepare(scene, camera, setDepth, quality = 1) {
    renderer.getDrawingBufferSize(size)
    const scale = quality * Math.min(0.5, 1024 / Math.max(size.x, size.y))
    targets.forEach((target, i) =>
      target.setSize(
        Math.max(1, Math.round((size.x * scale) / 2 ** i)),
        Math.max(1, Math.round((size.y * scale) / 2 ** i)),
      ),
    )
    const mask = camera.layers.mask
    try {
      camera.layers.set(layer)
      scene.traverseVisible((obj) => {
        if (!obj.isMesh || !obj.layers.test(camera.layers)) return
        originals.set(obj, obj.material)
        obj.material = sources.get(obj.material) ?? blocker
      })
      renderer.setRenderTarget(hdr)
      renderer.render(scene, camera)
      setDepth?.(hdr.depthTexture, size, camera)
    } finally {
      renderer.setRenderTarget(null)
      camera.layers.mask = mask
      for (const [obj, material] of originals) obj.material = material
      originals.clear()
    }
  }
  let ao
  function compositeLight(camera, glow = true) {
    const clear = renderer.autoClear
    try {
      if (ao) {
        renderer.autoClear = false
        ao.render(draw, hdr, camera)
        renderer.autoClear = clear
      }
      if (!glow) return
      draw(extract, near)
      draw(soften, mid)
      draw(spread, far)
      renderer.autoClear = false
      draw(composite, null)
    } finally {
      renderer.autoClear = clear
      renderer.setRenderTarget(null)
    }
  }
  function dispose() {
    ao?.dispose()
    for (const item of [...targets, extract, soften, spread, composite, quad]) item.dispose()
  }
  return {
    prepare,
    composite: compositeLight,
    dispose,
    setOcclusion(enabled) {
      if (enabled) ao ??= groundOcclusion()
      else {
        ao?.dispose()
        ao = null
      }
    },
  }
}
