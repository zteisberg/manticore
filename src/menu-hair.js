import * as T from 'three'
import { image } from './paint.js'

// Guides follow the unmirrored 1254px painting from root to tip. Each section is
// [x, y, half-width]. Keep the outer edges pinned so the original art shows
// through undisturbed between locks, around the ear, vines and pendant.
const size = 1254
// prettier-ignore
const locks = [
  [[366, 533, 10], [284, 519, 25], [195, 485, 44], [96, 447, 55], [34, 446, 53], [-10, 465, 63]],
  [[308, 558, 6], [247, 560, 14], [211, 558, 25], [156, 551, 32], [90, 578, 49], [35, 592, 46], [-10, 574, 42]],
  [[350, 660, 9], [265, 658, 13], [190, 650, 24], [149, 647, 32], [81, 661, 38], [-10, 720, 52]],
  [[355, 761, 10], [283, 798, 38], [181, 829, 55], [88, 817, 52], [-10, 838, 64]],
  [[330, 970, 20], [254, 1004, 65], [157, 1010, 71], [63, 995, 50], [-10, 980, 44]],
  [[1016, 369, 7], [1019, 446, 14], [1030, 516, 26], [1053, 603, 46], [1063, 683, 48], [1042, 744, 39], [1007, 783, 16]],
]

// Fine silver flyaways sit in front of the painted locks and catch more wind.
// prettier-ignore
const wisps = [
  [[356, 533], [268, 518], [165, 451], [74, 421], [-15, 433]],
  [[298, 522], [202, 470], [130, 455], [50, 406], [-15, 384]],
  [[216, 557], [138, 559], [56, 529], [-15, 563]],
  [[322, 660], [199, 643], [103, 633], [43, 659], [-15, 669]],
  [[337, 770], [216, 790], [153, 807], [84, 795], [-15, 755]],
  [[288, 971], [154, 987], [73, 947], [-15, 944]],
  [[1014, 399], [1060, 487], [1110, 587], [1090, 693], [1000, 753]],
  [[1018, 494], [1042, 579], [1095, 671], [1070, 760], [996, 806]],
]

function hairGeometry() {
  const positions = [],
    wind = [],
    indices = []
  function ribbon(points, phase, fine) {
    const curve = new T.CatmullRomCurve3(points.map(([x, y, r = 1]) => new T.Vector3(x, y, r)))
    const vertical = points[0][0] > size / 2
    const across = fine ? 2 : 16
    const steps = 64
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const { x, y, z: radius } = curve.getPointAt(u)
      const tangent = curve.getTangentAt(u)
      const dx = fine ? -tangent.y : vertical ? 1 : 0
      const dy = fine ? tangent.x : vertical ? 0 : 1
      // The short curl returns to the shoulder. Anchor both ends of it.
      const lift = vertical ? -8 * u * Math.sin(Math.PI * u) : 11 * u
      for (let j = 0; j <= across; j++) {
        const s = (2 * j) / across - 1
        const mask = 1 - T.MathUtils.smoothstep(Math.abs(s), 0.32, 1)
        const weight = lift * (fine ? 1.65 : mask)
        const alpha = fine ? 0.6 * mask * Math.sin(Math.PI * u) : 1 - Math.abs(s) ** 8
        const k = positions.length / 3
        positions.push(x + dx * s * radius, y + dy * s * radius, fine ? 1 : 0)
        wind.push(vertical ? weight : 0, vertical ? 0 : weight, u + phase, alpha)
        const above = k - (across + 1)
        if (i && j) indices.push(above - 1, k - 1, k, k, above, above - 1)
      }
    }
  }
  locks.forEach((points, i) => ribbon(points, i * 0.43, false))
  wisps.forEach((points, i) => ribbon(points, i * 0.37 + 0.2, true))
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('wind', new T.Float32BufferAttribute(wind, 4))
  return geometry
}

function hairLayer(portrait) {
  const renderer = new T.WebGLRenderer({ alpha: true, depth: false, powerPreference: 'low-power' })
  renderer.setSize(size, size, false)
  const map = new T.Texture(portrait)
  // One texture pixel per canvas pixel, scaled together with the CSS portrait.
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  map.needsUpdate = true
  const time = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { portrait: { value: map }, time },
    side: T.DoubleSide,
    transparent: true,
    forceSinglePass: true,
    vertexShader: `
      uniform float time;
      attribute vec4 wind;
      varying vec4 strand;
      void main() {
        // Wind reaches the free ends last. Shorter ripples travel along the
        // fine strands while the heavier locks settle between gusts.
        float t = time - wind.z;
        float gust = 0.68 + 0.32 * sin(0.59 * t);
        float breeze = 0.72 * sin(1.48 * t) + 0.28 * sin(2.32 * t + wind.z);
        float flutter = position.z * 0.15 * sin(4.25 * t - wind.z);
        vec2 p = position.xy - wind.xy * (gust * breeze + flutter);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, position.z, 1.0);
        strand = vec4(position.xy / ${size}.0, position.z, wind.w);
      }`,
    fragmentShader: `
      uniform sampler2D portrait;
      varying vec4 strand;
      void main() {
        vec3 art = texture2D(portrait, vec2(strand.x, 1.0 - strand.y)).rgb;
        gl_FragColor = vec4(mix(art, vec3(0.96, 0.99, 1.0), strand.z), strand.w);
      }`,
  })
  const scene = new T.Scene()
  scene.add(new T.Mesh(hairGeometry(), material))
  const camera = new T.OrthographicCamera(0, size, 0, size, 0, 10)
  camera.position.z = 5
  return {
    canvas: renderer.domElement,
    draw(seconds) {
      time.value = seconds
      renderer.render(scene, camera)
    },
  }
}

export function animateMenuHair(menu) {
  const portrait = menu.querySelector('.menu-portrait')
  const motion = matchMedia('(prefers-reduced-motion: no-preference)')
  let layer,
    frame,
    previous,
    seconds = 0,
    loading = false
  function draw(now) {
    if (previous != null) seconds += Math.min(now - previous, 67) / 1000
    previous = now
    layer.draw(seconds)
    frame = requestAnimationFrame(draw)
  }
  function sync() {
    cancelAnimationFrame(frame)
    previous = null
    if (!motion.matches || menu.hidden || document.hidden || document.querySelector('dialog[open]')) return
    if (layer) frame = requestAnimationFrame(draw)
    else if (!loading) {
      loading = true
      image('menu-portrait.webp')
        .then((img) => {
          layer = hairLayer(img)
          portrait.append(layer.canvas)
          sync()
        })
        .catch((err) => console.warn('Menu hair unavailable', err))
    }
  }
  // Mirror the CSS pause rules without polling the DOM during gameplay.
  const observer = new MutationObserver(sync)
  observer.observe(menu, { attributeFilter: ['hidden'] })
  observer.observe(document.body, { subtree: true, attributeFilter: ['open'] })
  motion.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  sync()
}
