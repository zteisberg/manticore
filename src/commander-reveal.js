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

// Uneven light transmission along each cut. Keep the actual break on the
// edge of the solid, and feather secondary fractures into the intact glass.
export function drawFaults(ctx, mesh, phase, detachedIds, accent) {
  const { impact, cracks, width, height } = mesh
  const s = Math.max(0.58, Math.min(width, height) / 900)
  const stress = phase.loosenShake
  const power = Math.min(1, phase.impactFlash + stress)
  const fade = (1 - phase.artReveal * 0.77) * (1 - phase.exitProgress)
  if (fade <= 0.001 || !phase.crackProgress) return
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const crack of cracks) {
    if (crack.chunkIds?.some((id) => detachedIds.has(id))) continue
    const f = Math.min(1, (phase.crackProgress - crack.startT) / (crack.endT - crack.startT))
    if (f <= 0) continue
    const { points, width, taper } = crack
    const start = points[0]
    const weight = (0.55 + 0.45 * Math.cos(start.x * 0.54 + start.y * 0.31) ** 2) * fade
    const heat = taper ? 0 : stress * (0.5 + 0.5 * Math.sin(width * 29.7)) ** 2
    const steps = (points.length - 1) * f
    let x = start.x,
      y = start.y
    for (let i = 0; i < steps; i++) {
      const d = Math.min(1, steps - i)
      const next = points[i + 1]
      const ex = x + (next.x - x) * d,
        ey = y + (next.y - y) * d
      const fraction = i / (points.length - 1)
      const amount = weight * (taper ? 1 - fraction : 1)
      const w = Math.max(0.38, s * width * (taper ? 0.79 - fraction * 0.69 : 0.87))
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(ex, ey)
      ctx.globalAlpha = amount
      ctx.strokeStyle = '#020711'
      ctx.lineWidth = w + 2 * s
      ctx.stroke()
      if (heat > 0.06) {
        ctx.globalAlpha = 0.25 * amount * heat
        ctx.strokeStyle = accent
        ctx.lineWidth = w + 10 * s
        ctx.stroke()
      }
      ctx.globalAlpha = amount
      ctx.strokeStyle = heat > 0.28 ? '#ffe0a5' : '#cce8fb'
      ctx.lineWidth = w
      ctx.stroke()
      // A sliver of crushed glass alongside the longer shear lines.
      if (!taper && Math.hypot(ex - x, ey - y) > 36 * s) {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + (ex - x) * 0.36 + (ey - y) * 0.021, y + (ey - y) * 0.36 - (ex - x) * 0.021)
        ctx.lineTo(ex, ey)
        ctx.fillStyle = heat > 0.18 ? accent : '#a9defa'
        ctx.globalAlpha = amount * (0.18 + heat * 0.48)
        ctx.fill()
      }
      x = ex
      y = ey
    }
    ctx.globalAlpha = fade
    const front = f < 1 ? Math.sin(f * Math.PI) * weight : 0
    if (front > 0) {
      glow(ctx, x, y, s * (taper ? 12 : 31), accent, front * 0.68)
      glow(ctx, x, y, s * (taper ? 4 : 8), '#fff7cd', front)
    }
    if (heat > 0.1) glow(ctx, x, y, s * 37, accent, heat * 0.9)
  }
  ctx.globalAlpha = 1
  const { x, y } = impact
  glow(ctx, x, y, 310 * s, accent, 0.64 * power)
  glow(ctx, x, y, s * (63 + 44 * stress), '#fff0c6', power)
  glow(ctx, x, y, s * (185 + 155 * stress), '#fff7db', power, 0.033)
  ctx.restore()
}

// A second, finer layer of debris carries the flash out of the opening.
// Use the same seeded particles as the glass batch so replay is deterministic.
export function drawCinders(ctx, mesh, phase, age, accent) {
  const fade = (1 - phase.exitProgress) ** 2
  if (age <= 0 || age > 2 || fade < 0.01) return
  const { impact, particles, aperture } = mesh
  const s = Math.min(mesh.width, mesh.height) / 880
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const flash = Math.max(0, 1 - age / 0.27) ** 2
  glow(ctx, impact.x, impact.y, 420 * s, accent, flash)
  glow(ctx, impact.x, impact.y, 180 * s, '#fff8d9', flash)
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i]
    const t = age - p.delayMs * 0.00072
    if (t <= 0) continue
    const edge = aperture[(i * 13) % aperture.length]
    const nx = edge.x - impact.x,
      ny = edge.y - impact.y
    const lift = 1 - Math.exp(-t * (3.7 + 0.31 * p.glintPhase))
    const reach = 0.26 + 0.17 * Math.cos(p.glintPhase) + 0.23 * Math.sin(i * 1.29)
    const x = edge.x + nx * reach * lift + Math.sin(t * 2 + p.rot) * 17 * s
    const y = edge.y + ny * reach * lift - (24 + p.glintPhase * 11) * t * s
    const bright = 0.52 + 0.48 * Math.sin(7 * t + p.rot * 3)
    const opacity = Math.min(1, t * 18) * Math.max(0, 1 - t / 2.0) * fade
    const r = s * (1.0 + 1.9 * bright)
    ctx.globalAlpha = opacity * bright
    const color = p.gold ? '#ffd685' : accent
    if (i % 3 === 0) glow(ctx, x, y, r * 5, color, 0.75)
    ctx.fillStyle = p.gold ? '#ffefc6' : color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    const trail = Math.max(0, 1 - t * 2.7) ** 3
    if (trail > 0) {
      ctx.globalAlpha = trail * 0.74 * fade
      ctx.strokeStyle = color
      ctx.lineWidth = s * (1 + p.glintPhase * 0.18)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x - nx * trail * 0.37, y - ny * trail * 0.37)
      ctx.stroke()
    }
  }
  ctx.restore()
}

// Follow the table's projected axes so the last ripple lies flat on the mat
// even when the camera is orbiting. The impulse leaves the printed face clear.
export function landingLight(ctx, target, t, accent) {
  if (t < 0 || t >= 1) return
  const { axisX: x, axisZ: z } = target
  if (!x || !z) return
  const rise = 1 - (1 - t) ** 3
  const size = Math.hypot(x.x, x.y)
  const fade = (1 - t) ** 2
  ctx.save()
  ctx.translate(target.x, target.y)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0, size * 2.5, accent, 0.58 * fade, 0.72)
  glow(ctx, 0, 0, size * 2.8, '#ffefa4', 0.85 * fade, 0.068)
  ctx.save()
  ctx.transform(x.x, x.y, z.x, z.y, 0, 0)
  ctx.strokeStyle = accent
  ctx.globalAlpha = fade * 0.78
  ctx.lineWidth = 0.067 * (1 - t)
  ctx.beginPath()
  ctx.arc(0, 0, 0.82 + rise * 1.24, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
  for (let i = 0; i < 18; i++) {
    const theta = i * 2.4
    const r = 0.76 + rise * (1.08 + 0.42 * Math.sin(i * 68))
    const u = r * Math.cos(theta),
      v = r * Math.sin(theta)
    const lift = Math.sin(t * Math.PI) * (0.25 + 0.75 * Math.sin(i * 10.6) ** 2) * size
    const px = x.x * u + z.x * v,
      py = x.y * u + z.y * v - lift
    glow(ctx, px, py, Math.max(3, size * 0.14), i % 2 ? accent : '#ffe9af', fade * 1.5)
  }
  ctx.restore()
}
