import * as T from 'three'
import { layoutAnnotation } from './annotation.js'
export async function image(file) {
  const img = new Image()
  img.src = file
  await img.decode()
  return img
}
export function surface(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')
}
export function texture(c) {
  const t = new T.CanvasTexture(c.canvas || c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}
const tau = 2 * Math.PI
function border(c, x, y, w, h, r, color, width = 2) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function star(c, x, y, r, color) {
  c.beginPath()
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16,
      rad = i % 2 === 1 ? r * 0.18 : i % 4 === 0 ? r : r * 0.56
    c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad)
  }
  c.closePath()
  c.fillStyle = color
  c.fill()
}
export function cardBack() {
  const c = surface(500, 700),
    g = c.createRadialGradient(250, 350, 2, 250, 350, 410)
  g.addColorStop(0, '#17616b')
  g.addColorStop(0.62, '#0d283d')
  g.addColorStop(1, '#050f1c')
  c.fillStyle = g
  c.fillRect(0, 0, 500, 700)
  const gold = '#ebc582'
  for (let i = 0; i < 4; i++)
    border(c, 10 + i * 8, 10 + i * 8, 480 - i * 16, 680 - i * 16, 22, gold, i === 1 ? 5 : 1.7)
  c.translate(250, 350)
  for (const r of [60, 92, 118, 128, 145, 151, 200, 264]) {
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.strokeStyle = r > 156 ? '#89694b' : gold
    c.lineWidth = 2.7
    c.stroke()
  }
  for (let i = 0; i < 24; i++) {
    c.rotate(tau / 24)
    c.beginPath()
    c.moveTo(0, 118)
    c.lineTo(0, 155)
    c.strokeStyle = gold
    c.stroke()
    star(c, 0, 174, i % 3 === 0 ? 19 : 7, gold)
  }
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      star(c, sx * 174, sy * 264, 43, gold)
      c.beginPath()
      c.ellipse(sx * 92, sy * 206, 72, 135, sx * sy * -0.59, 0, tau)
      c.stroke()
    }
  star(c, 0, 0, 134, '#fcdf9e')
  star(c, 0, 0, 92, '#193440')
  star(c, 0, 0, 58, '#7bf3eb')
  return c.canvas
}
export function illustrationTile(index, art, portraits) {
  const atlas = index < 8 ? art : portraits
  const sw = atlas.width / (index < 8 ? 4 : 2),
    sh = atlas.height / 2
  return { atlas, index, sw, sh, sx: (index < 8 ? index % 4 : index - 8) * sw, sy: index < 4 ? 0 : sh }
}
export function face(card, art, portraits) {
  const c = surface(500, 700)
  const { name = '', tint = '#e7bf77' } = card
  c.fillStyle = '#080d12'
  c.fillRect(0, 0, 500, 700)
  c.save()
  c.beginPath()
  c.roundRect(14, 14, 472, 672, 20)
  c.clip()
  const a = card.art
  if (a != null) {
    const { atlas: src, sx: x, sy: y, sw, sh } = illustrationTile(a, art, portraits)
    c.drawImage(src, x + sw * 0.5 - sh * 0.34, y + 4, sh * 0.68, sh - 8, 10, 10, 480, 680)
  } else {
    const g = c.createRadialGradient(250, 285, 16, 250, 300, 305)
    g.addColorStop(0, tint)
    g.addColorStop(1, '#151d2a')
    c.fillStyle = g
    c.fillRect(0, 0, 500, 700)
    star(c, 250, 274, 124, '#f2d29b')
    star(c, 250, 274, 97, '#0b2435')
    star(c, 250, 274, 46, tint)
  }
  const g = c.createLinearGradient(0, 0, 0, 700)
  g.addColorStop(0, '#06101ba0')
  g.addColorStop(0.18, '#06101b00')
  g.addColorStop(0.59, '#050a1100')
  g.addColorStop(0.91, '#070e16f5')
  c.fillStyle = g
  c.fillRect(0, 0, 500, 700)
  c.restore()
  border(c, 12, 12, 476, 676, 20, tint, 5)
  border(c, 22, 22, 456, 656, 15, '#edcf8799', 2)
  c.fillStyle = '#101419f2'
  c.beginPath()
  c.arc(56, 55, 32, 0, tau)
  c.fill()
  c.strokeStyle = tint
  c.lineWidth = 3
  c.stroke()
  star(c, 56, 55, 25, tint)
  c.textAlign = 'center'
  c.fillStyle = '#fff3d7'
  c.font = '600 43px Cinzel'
  c.fillText(name, 250, 577, 424)
  c.fillStyle = tint
  c.fillRect(61, 599, 378, 2)
  star(c, 250, 600, 10, tint)
  c.fillStyle = '#ffebc2'
  c.font = '600 25px DM'
  c.fillText((card.type || '').toUpperCase(), card.pt ? 185 : 250, 650, card.pt ? 270 : 399)
  if (card.pt) {
    c.fillStyle = '#121924'
    c.beginPath()
    c.roundRect(337, 611, 125, 59, 18)
    c.fill()
    c.strokeStyle = tint
    c.stroke()
    c.fillStyle = '#fff6da'
    c.font = 'bold 45px Georgia'
    c.fillText(card.pt, 399, 656, 110)
  }
  return c.canvas
}
export function label(text, accent, round = false) {
  const c = surface(round ? 180 : 400, 150)
  c.fillStyle = '#090e15f7'
  c.beginPath()
  c.roundRect(6, 6, c.canvas.width - 12, 138, round ? 69 : 38)
  c.fill()
  c.lineWidth = 8
  c.strokeStyle = accent
  c.stroke()
  c.fillStyle = '#fff7e2'
  c.font = 'bold 89px DM'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(text, c.canvas.width / 2, 78, c.canvas.width - 30)
  return texture(c)
}
let measureCtx
export function annotationLabel(text) {
  measureCtx ??= surface(16, 16)
  const layout = layoutAnnotation(text, (str, fontSize) => {
    measureCtx.font = `700 ${fontSize}px DM, sans-serif`
    return measureCtx.measureText(str).width
  })
  const c = surface(layout.canvasW, layout.canvasH)
  const inset = 3
  c.fillStyle = '#000000'
  c.beginPath()
  c.roundRect(inset, inset, layout.canvasW - inset * 2, layout.canvasH - inset * 2, 26)
  c.fill()
  c.lineWidth = 3
  c.strokeStyle = 'rgba(255, 255, 255, 0.28)'
  c.stroke()
  c.fillStyle = '#ffffff'
  c.font = `700 ${layout.fontSize}px DM, sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const maxTextW = layout.canvasW - layout.padX * 2
  const firstY = layout.padY + layout.lineHeight * 0.5
  layout.lines.forEach((line, i) => {
    if (line) c.fillText(line, layout.canvasW / 2, firstY + i * layout.lineHeight, maxTextW)
  })
  return { map: texture(c), width: layout.worldW, height: layout.worldH }
}
export function halo(hard = false) {
  const c = surface(128, 128),
    g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'white')
  g.addColorStop(hard ? 0.66 : 0.12, hard ? '#ffffffcf' : '#ffffff7a')
  g.addColorStop(0.5 + (hard ? 0.36 : 0), '#ffffff21')
  g.addColorStop(1, '#ffffff00')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  return texture(c)
}

let glow
export function sharedGlow() {
  return (glow ??= halo())
}
export function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
export function radiance(parent, color, scale, x = 0, y = 0, z = 0, opacity = 0.75) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: sharedGlow(),
      color,
      blending: T.AdditiveBlending,
      opacity,
      depthWrite: false,
      transparent: true,
    }),
  )
  s.scale.setScalar(scale)
  s.position.set(x, y, z)
  parent.add(s)
  return s
}
