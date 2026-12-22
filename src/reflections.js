import * as T from 'three'

const reflectionLayer = 2
export function waterSurface(id, props) {
  if (id !== 'tides' && id !== 'hollow') return null
  props.traverse((obj) => {
    if (obj.isLight || (obj.isMesh && !obj.material.transparent)) obj.layers.enable(reflectionLayer)
  })
  return {
    reflected: { value: null },
    mirrorProjection: { value: new T.Matrix4() },
    reflectionStrength: { value: 0 },
  }
}

// The table plane is y=0. Mirror the eye and its basis, then use the water
// as the oblique near plane so submerged foundations cannot hide the shore.
export function mirrorView(view, eye) {
  const up = new T.Vector3(0, 1, 0)
  view.position.copy(eye.position).reflect(up)
  view.up.setFromMatrixColumn(eye.matrixWorld, 1).reflect(up)
  view.lookAt(new T.Vector3().setFromMatrixColumn(eye.matrixWorld, 2).reflect(up).negate().add(view.position))
  view.updateMatrixWorld()
  const plane = new T.Plane(up, 0).applyMatrix4(view.matrixWorldInverse)
  const clip = new T.Vector4(...plane.normal, plane.constant)
  const projection = view.projectionMatrix.copy(eye.projectionMatrix)
  const corner = new T.Vector4(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(
    eye.projectionMatrixInverse,
  )
  clip.multiplyScalar(2 / clip.dot(corner))
  const p = projection.elements
  p[2] = clip.x
  p[6] = clip.y
  p[10] = clip.z + 1
  p[14] = clip.w
  view.projectionMatrixInverse.copy(projection).invert()
}

export function waterReflections(renderer) {
  const eye = new T.PerspectiveCamera(),
    size = new T.Vector2(),
    clearColor = new T.Color()
  eye.layers.set(reflectionLayer)
  let target
  function render(scene, camera, water, enabled, quality = 1) {
    if (!water || !enabled) {
      if (water) {
        water.reflectionStrength.value = 0
        water.reflected.value = null
      }
      target?.dispose()
      target = null
      return
    }
    renderer.getDrawingBufferSize(size)
    const scale = quality * Math.min(0.5, 896 / Math.max(size.x, size.y))
    target ??= new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType })
    target.setSize(Math.max(1, Math.round(size.x * scale)), Math.max(1, Math.round(size.y * scale)))
    mirrorView(eye, camera)
    water.mirrorProjection.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    water.reflected.value = target.texture
    water.reflectionStrength.value = 1
    const bg = scene.background,
      shadows = renderer.shadowMap.enabled,
      alpha = renderer.getClearAlpha()
    renderer.getClearColor(clearColor)
    try {
      scene.background = null
      renderer.shadowMap.enabled = false
      renderer.setClearColor(0, 0)
      renderer.setRenderTarget(target)
      renderer.render(scene, eye)
    } finally {
      renderer.setRenderTarget(null)
      renderer.setClearColor(clearColor, alpha)
      renderer.shadowMap.enabled = shadows
      scene.background = bg
    }
  }
  return {
    render,
    dispose() {
      target?.dispose()
    },
  }
}
