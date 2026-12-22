import * as T from 'three'
import { isLandCard } from './land-zone.js'

export function arrival(card, from, priorCount, meta) {
  if (card.zone === 'grave' || card.zone === 'rfg') return card.count > priorCount ? card.zone : null
  if (card.zone !== 'table' || from === 'table' || card.hidden || card.faceDown) return null
  if (card.type === 'Token' || meta?.isToken) return 'token'
  return isLandCard(card, meta) ? 'land' : null
}

const colors = {
  land: [0x8aff72, 0xffdf62],
  grave: [0xff683d, 0xfda664],
  rfg: [0xc582ff, 0x91ddff],
  token: [0x52fff2, 0xffee9f],
}

// Up to four simultaneous bursts, all in one draw. Keep their origins
// outside the printed rectangle and use the depth buffer for nearby piles.
export function cardSparks(scene) {
  const count = 24,
    limit = 4
  const bursts = []
  const color = new T.Color()
  const geo = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(count * limit * 3), 3)
  const tint = new T.BufferAttribute(new Float32Array(count * limit * 4), 4)
  geo.setAttribute('position', position)
  geo.setAttribute('tint', tint)
  const height = { value: 1 }
  const points = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms: { height },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
      stencilWrite: true,
      stencilFunc: T.EqualStencilFunc,
      stencilRef: 0,
      vertexShader: `
      uniform float height;
      attribute vec4 tint;
      varying vec3 color;
      void main(){
        color=tint.rgb;
        vec4 p=modelViewMatrix*vec4(position,1.0);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(height*tint.a/max(0.5,-p.z),2.0,54.0);
      }`,
      fragmentShader: `
      varying vec3 color;
      void main(){
        vec2 d=abs(gl_PointCoord-0.5)*2.0;
        float star=pow(max(0.0,1.0-sqrt(d.x)-sqrt(d.y)),1.6);
        float glow=max(0.0,1.0-length(d));
        gl_FragColor=vec4(color, min(1.0,star*3.2+0.45*glow*glow));
      }`,
    }),
  )
  points.frustumCulled = false
  points.visible = false
  scene.add(points)
  function start(kind, origin, scale, yaw) {
    if (bursts.length === limit) bursts.shift()
    bursts.push({ kind, origin, scale, yaw, age: 0 })
  }
  function clear() {
    bursts.length = 0
    points.visible = false
  }
  function update(dt, pixels) {
    height.value = pixels
    let index = 0
    for (let j = bursts.length - 1; j >= 0; j--) {
      const b = bursts[j]
      b.age += dt
      const { kind, origin, scale, yaw, age } = b
      if (age >= 0.54) {
        bursts.splice(j, 1)
        continue
      }
      const fade = 1 - age / 0.54
      for (let i = 0; i < count; i++) {
        const speed = 0.6 + 0.4 * Math.sin(i * 31.94)
        const angle = (2 * Math.PI * i) / count + 0.08 * Math.sin(i * 7)
        const x = Math.cos(angle),
          z = Math.sin(angle)
        const radius = 1 / Math.max(Math.abs(x) / 0.81, Math.abs(z) / 1.13)
        const distance = radius + 0.07 + age * (1.25 + speed * 2.2)
        const turn = angle - yaw + (kind === 'rfg' ? age * 1.65 : 0)
        const lift = kind === 'grave' ? 0.12 + age * speed : age * (2.3 + speed * 1.9 - 3.7 * age)
        position.setXYZ(
          index,
          origin.x + scale * distance * Math.cos(turn),
          origin.y + scale * (0.09 + lift),
          origin.z + scale * distance * Math.sin(turn),
        )
        color.setHex(colors[kind][i % 2]).multiplyScalar(fade)
        tint.setXYZW(index++, color.r, color.g, color.b, scale * (0.2 + 0.23 * speed) * fade)
      }
    }
    points.visible = index > 0
    if (index) {
      geo.setDrawRange(0, index)
      position.needsUpdate = tint.needsUpdate = true
    }
  }
  return { start, update, clear }
}
