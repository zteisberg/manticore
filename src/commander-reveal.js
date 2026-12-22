// Draw flares as transparent gradients so they also work over the live table.
export function glow(ctx, x, y, r, color, opacity, aspect = 1) {
  if (opacity <= 0.004) return
  ctx.save()
  ctx.globalAlpha *= Math.min(1, opacity)
  ctx.globalCompositeOperation = 'lighter'
  ctx.translate(x, y)
  ctx.scale(1, aspect)
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
  light.addColorStop(0, color)
  light.addColorStop(0.18, color + '9c')
  light.addColorStop(0.48, color + '38')
  light.addColorStop(1, color + '00')
  ctx.fillStyle = light
  ctx.fillRect(-r, -r, r * 2, r * 2)
  ctx.restore()
}

// Inner wall, silver bevel and a traveling glint. Calculate each facet's
// light from its edge direction instead of tracing a solid white outline.
export function cutEdge(ctx, mesh, accent, time) {
  const pts = mesh.aperture
  const unit = Math.min(mesh.width, mesh.height) / 860
  const a = ctx.globalAlpha
  const lightAngle = 0.76 + time * 1.7
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length]
    const dx = q.x - p.x,
      dy = q.y - p.y,
      len = Math.hypot(dx, dy) || 1
    const nx = dy / len,
      ny = -dx / len
    const light = 0.5 + 0.5 * (nx * Math.cos(lightAngle) + ny * Math.sin(lightAngle))
    const width = unit * (4.3 + 5.8 * Math.abs(ny))
    const h = width * (0.52 + 0.48 * Math.sin(i * 8.25) ** 2)
    const rim = ctx.createLinearGradient(p.x, p.y, q.x, q.y)
    rim.addColorStop(0, '#14202e')
    rim.addColorStop(0.34, ny < 0 ? '#526575' : '#192539')
    rim.addColorStop(0.8, light > 0.7 ? '#ddb788' : '#60808d')
    rim.addColorStop(1, '#19202d')
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(q.x, q.y)
    ctx.lineTo(q.x + nx * h, q.y + ny * h)
    ctx.lineTo(p.x + nx * width, p.y + ny * width)
    ctx.closePath()
    ctx.fillStyle = rim
    ctx.globalAlpha = a * 0.9
    ctx.fill()
    ctx.globalAlpha = a * (0.36 + 0.64 * light)
    ctx.strokeStyle = light > 0.63 ? '#fff5ca' : '#c4ebfc'
    ctx.lineWidth = Math.max(0.8, unit * (0.86 + light * 1.26))
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(q.x, q.y)
    ctx.stroke()
    ctx.globalAlpha = a
    const glint = light ** 9
    const x = p.x + dx * 0.72,
      y = p.y + dy * 0.72
    glow(ctx, x, y, 75 * unit, accent, glint * 0.84)
    glow(ctx, x, y, 48 * unit, '#fff3c4', glint, 0.07)
  }
  ctx.globalAlpha = a
}

export function drawNameplate(ctx, mesh, phase, item, reduced) {
  if (phase.titleAlpha <= 0.01) return
  const { width: w, height: h, apertureBounds: ab } = mesh
  const x = w / 2
  const unit = Math.min(w / 550, h / 700, 1.34)
  const size = Math.max(19, 40 * unit)
  const y = Math.min(h - size * 0.95, ab.y + ab.h + size * 1.35)
  const accent = item.accent || '#e5bd6c'
  const textWidth = Math.min(0.91 * w, 940 * unit)
  const slide = reduced ? 0 : (1 - phase.titleAlpha) * size * 0.22
  ctx.save()
  ctx.globalAlpha = phase.titleAlpha
  ctx.translate(x, y + slide)
  const shadow = ctx.createLinearGradient(0, -size * 2.4, 0, size * 1.6)
  shadow.addColorStop(0, '#03081200')
  shadow.addColorStop(0.44, '#030812c7')
  shadow.addColorStop(0.65, '#030812bc')
  shadow.addColorStop(1, '#03081200')
  ctx.fillStyle = shadow
  ctx.fillRect(-x, -size * 2.4, w, size * 4)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.shadowColor = '#000c'
  ctx.shadowBlur = 8 * unit
  const caption = Math.max(10, 13 * unit)
  const label = ((item.playerName || '') + '   ·   COMMANDER').toUpperCase()
  ctx.font = '600 ' + caption + 'px DM, sans-serif'
  ctx.letterSpacing = caption * 0.21 + 'px'
  ctx.fillStyle = '#ffe2ac'
  const half = Math.min(textWidth * 0.32, ctx.measureText(label).width / 2)
  const top = -size * 0.73
  ctx.fillText(label, 0, top, half * 2 + 1)
  ctx.shadowBlur = 0
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    ctx.translate(half + caption * 1.1, top)
    const length = Math.min(size * 3, w * 0.42 - half - caption * 1.2)
    const g = ctx.createLinearGradient(0, 0, length, 0)
    g.addColorStop(0, '#f9dea1')
    g.addColorStop(1, accent + '00')
    ctx.fillStyle = g
    ctx.fillRect(0, -0.6, length, 1.2)
    ctx.rotate(Math.PI / 4)
    const d = caption * 0.175
    ctx.fillRect(-d, -d, 2 * d, 2 * d)
    ctx.restore()
  }
  ctx.letterSpacing = size * 0.042 + 'px'
  ctx.font = '600 ' + size + 'px Cinzel, Georgia, serif'
  const gold = ctx.createLinearGradient(0, -size * 0.44, 0, size * 0.51)
  gold.addColorStop(0, '#ffe7b3')
  gold.addColorStop(0.44, '#fffdef')
  gold.addColorStop(1, '#e0b670')
  ctx.fillStyle = gold
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 8
  ctx.fillText(item.name || 'Commander', 0, size * 0.12, textWidth)
  ctx.restore()
}
