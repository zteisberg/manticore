export function parseHexColor(color) {
  if (typeof color === 'string') {
    const clean = color.trim().replace(/^#/, '')
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16)
      const g = parseInt(clean[1] + clean[1], 16)
      const b = parseInt(clean[2] + clean[2], 16)
      if (!Number.isNaN(r + g + b)) return { r, g, b }
    } else if (clean.length >= 6) {
      const r = parseInt(clean.slice(0, 2), 16)
      const g = parseInt(clean.slice(2, 4), 16)
      const b = parseInt(clean.slice(4, 6), 16)
      if (!Number.isNaN(r + g + b)) return { r, g, b }
    }
  }
  return { r: 235, g: 64, b: 64 }
}

export function playerArrowCurve(start, portrait, opts = {}) {
  const px = opts.px ?? 1
  const startPad = opts.startPad ?? 16 * px
  const tipPad = opts.tipPad ?? 6 * px
  const arrowLen = opts.arrowLen ?? 20 * px
  const minY = opts.minY ?? 14 * px

  const dx = portrait.cx - start.x
  const dy = portrait.cy - start.y
  const rawDist = Math.hypot(dx, dy)
  if (rawDist < 8) return null

  const rimRadius = Math.max(0, (portrait.r || 0) + tipPad)
  const midX = (start.x + portrait.cx) * 0.5
  const midY = (start.y + portrait.cy) * 0.5
  const lift = Math.min(115 * px, rawDist * 0.24)
  const inward = Math.min(38 * px, rawDist * 0.08)
  const mx = midX + (portrait.rightEdge ? -inward : inward)
  const my = Math.max(minY, midY - lift)

  let tx = portrait.cx - mx
  let ty = portrait.cy - my
  let tLen = Math.hypot(tx, ty)
  if (tLen < 1) {
    tx = dx
    ty = dy
    tLen = rawDist
  }
  const ux = tx / tLen
  const uy = ty / tLen

  const tipX = portrait.cx - ux * rimRadius
  const tipY = portrait.cy - uy * rimRadius

  const backDist = Math.min(arrowLen * 0.58, Math.max(0, tLen - rimRadius - 4))
  let bx = tipX - ux * backDist
  let by = tipY - uy * backDist

  const sx = mx - start.x
  const sy = my - start.y
  const sLen = Math.hypot(sx, sy) || 1
  const pad = Math.min(startPad, rawDist * 0.22)
  const ax = start.x + (sx / sLen) * pad
  const ay = start.y + (sy / sLen) * pad

  // Fallback for cards sitting directly against the portrait rim.
  if (Math.hypot(tipX - start.x, tipY - start.y) < 10) return null
  if (tLen <= rimRadius + 4) {
    const fux = dx / rawDist
    const fuy = dy / rawDist
    const fTipX = portrait.cx - fux * Math.min(rimRadius, rawDist * 0.5)
    const fTipY = portrait.cy - fuy * Math.min(rimRadius, rawDist * 0.5)
    bx = fTipX - fux * Math.min(arrowLen * 0.5, rawDist * 0.2)
    by = fTipY - fuy * Math.min(arrowLen * 0.5, rawDist * 0.2)
    return {
      ax: start.x,
      ay: start.y,
      mx: (start.x + bx) * 0.5,
      my: (start.y + by) * 0.5 - Math.min(24 * px, rawDist * 0.15),
      bx,
      by,
      tipX: fTipX,
      tipY: fTipY,
      angle: Math.atan2(fuy, fux),
    }
  }

  return {
    ax,
    ay,
    mx,
    my,
    bx,
    by,
    tipX,
    tipY,
    angle: Math.atan2(uy, ux),
  }
}

export function cursorArrowCurve(start, cursor, opts = {}) {
  if (!start || !cursor) return null
  const px = opts.px ?? 1
  const minDist = opts.minDist ?? 18 * px
  const startPad = opts.startPad ?? 12 * px
  const tipPad = opts.tipPad ?? 2 * px
  const arrowLen = opts.arrowLen ?? 20 * px
  const minY = opts.minY ?? 14 * px

  const dx = cursor.x - start.x
  const dy = cursor.y - start.y
  const rawDist = Math.hypot(dx, dy)
  if (!Number.isFinite(rawDist) || rawDist < minDist) return null

  const midX = (start.x + cursor.x) * 0.5
  const midY = (start.y + cursor.y) * 0.5
  const lift = Math.min(84 * px, rawDist * 0.22)
  const floorY = Math.min(minY, start.y, cursor.y)
  const mx = midX
  const my = Math.max(floorY, midY - lift)

  let tx = cursor.x - mx
  let ty = cursor.y - my
  let tLen = Math.hypot(tx, ty)
  if (tLen < 1) {
    tx = dx
    ty = dy
    tLen = rawDist
  }
  const ux = tx / tLen
  const uy = ty / tLen

  const tipInset = Math.min(tipPad, rawDist * 0.15)
  const tipX = cursor.x - ux * tipInset
  const tipY = cursor.y - uy * tipInset
  if (Math.hypot(tipX - start.x, tipY - start.y) < 8) return null

  const backDist = Math.min(arrowLen * 0.58, Math.max(0, rawDist - tipInset - 4))
  const bx = tipX - ux * backDist
  const by = tipY - uy * backDist

  const sx = mx - start.x
  const sy = my - start.y
  const sLen = Math.hypot(sx, sy) || 1
  const pad = Math.min(startPad, rawDist * 0.22)
  const ax = start.x + (sx / sLen) * pad
  const ay = start.y + (sy / sLen) * pad

  return {
    ax,
    ay,
    mx,
    my,
    bx,
    by,
    tipX,
    tipY,
    angle: Math.atan2(uy, ux),
  }
}

export function quadPoint(c, t) {
  const u = 1 - t
  return {
    x: u * u * c.ax + 2 * u * t * c.mx + t * t * c.bx,
    y: u * u * c.ay + 2 * u * t * c.my + t * t * c.by,
  }
}

function pointToSegmentDistSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq <= 1e-9) {
    const ex = px - ax
    const ey = py - ay
    return { distSq: ex * ex + ey * ey, t: 0 }
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
  const cx = ax + dx * t
  const cy = ay + dy * t
  const ex = px - cx
  const ey = py - cy
  return { distSq: ex * ex + ey * ey, t }
}

export function hitTestPolyline(point, pts, threshold = 13) {
  if (!point || !Array.isArray(pts) || pts.length < 2) return null
  const maxDistSq = threshold * threshold
  let bestDistSq = Infinity
  let bestZ = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const { distSq, t } = pointToSegmentDistSq(point.x, point.y, a.x, a.y, b.x, b.y)
    if (distSq < bestDistSq) {
      bestDistSq = distSq
      bestZ = a.z != null && b.z != null ? a.z + (b.z - a.z) * t : 0
    }
  }
  if (bestDistSq > maxDistSq) return null
  return { dist: Math.sqrt(bestDistSq), z: bestZ }
}

export function hitTestPlayerArrow(point, curve, opts = {}) {
  if (!point || !curve) return null
  const px = opts.px ?? 1
  const threshold = opts.threshold ?? 13 * px
  const steps = opts.steps ?? 24
  const pts = []
  for (let i = 0; i <= steps; i++) pts.push(quadPoint(curve, i / steps))
  pts.push({ x: curve.tipX, y: curve.tipY })
  const polyHit = hitTestPolyline(point, pts, threshold)
  let bestDist = polyHit ? polyHit.dist : null

  const arrowLen = opts.arrowLen ?? 22 * px
  const arrowHalfW = opts.arrowHalfW ?? 9.4 * px
  const pad = 4 * px
  const dx = point.x - curve.tipX
  const dy = point.y - curve.tipY
  const cos = Math.cos(curve.angle)
  const sin = Math.sin(curve.angle)
  const lx = dx * cos + dy * sin
  const ly = -dx * sin + dy * cos
  if (lx <= pad && lx >= -arrowLen - pad) {
    const along = Math.max(0, Math.min(arrowLen, -lx))
    const halfW = (along / arrowLen) * arrowHalfW + pad
    if (Math.abs(ly) <= halfW) {
      const headDist = Math.abs(ly) * 0.5
      bestDist = bestDist == null ? headDist : Math.min(bestDist, headDist)
    }
  }
  return bestDist
}

function drawGlow(ctx, x, y, radius, rgb, alpha) {
  if (radius <= 0.5 || alpha <= 0) return
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
  g.addColorStop(0, `rgba(255,244,224,${alpha})`)
  g.addColorStop(0.28, `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha * 0.86})`)
  g.addColorStop(0.62, `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha * 0.24})`)
  g.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

export function drawArrowOriginGlow(ctx, x, y, colorHex, px = 1) {
  const rgb = parseHexColor(colorHex)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  drawGlow(ctx, x, y, 28 * px, rgb, 0.72)
  ctx.restore()
}

export function drawPlayerArrow(ctx, curve, colorHex, now, px = 1, opts = {}) {
  const rgb = parseHexColor(colorHex)
  const hex = typeof colorHex === 'string' && colorHex ? colorHex : '#eb4040'
  const highlighted = Boolean(opts.highlighted)
  const arrowLen = (highlighted ? 25 : 22) * px
  const arrowHalfW = (highlighted ? 10.8 : 9.4) * px

  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.globalCompositeOperation = 'lighter'

  const trace = () => {
    ctx.beginPath()
    ctx.moveTo(curve.ax, curve.ay)
    ctx.quadraticCurveTo(curve.mx, curve.my, curve.bx, curve.by)
  }

  trace()
  ctx.lineWidth = (highlighted ? 21 : 17) * px
  ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${highlighted ? 0.36 : 0.22})`
  ctx.stroke()

  trace()
  ctx.lineWidth = (highlighted ? 10.2 : 8.4) * px
  ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${highlighted ? 0.78 : 0.58})`
  ctx.stroke()

  trace()
  ctx.lineWidth = (highlighted ? 3.8 : 2.8) * px
  ctx.strokeStyle = 'rgba(255,239,214,0.96)'
  ctx.stroke()

  drawGlow(ctx, curve.ax, curve.ay, 22 * px, rgb, 0.56)
  drawGlow(
    ctx,
    curve.tipX - Math.cos(curve.angle) * 5 * px,
    curve.tipY - Math.sin(curve.angle) * 5 * px,
    24 * px,
    rgb,
    0.64,
  )

  for (let i = 0; i < 7; i++) {
    const t = (((now * 0.74 + i / 7) % 1) + 1) % 1
    const pt = quadPoint(curve, t)
    drawGlow(ctx, pt.x, pt.y, 9.5 * px, rgb, 0.72)
  }

  ctx.save()
  ctx.translate(curve.tipX, curve.tipY)
  ctx.rotate(curve.angle)

  const headPath = () => {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(-arrowLen, -arrowHalfW)
    ctx.lineTo(-arrowLen * 0.74, 0)
    ctx.lineTo(-arrowLen, arrowHalfW)
    ctx.closePath()
  }

  ctx.globalCompositeOperation = 'source-over'
  ctx.shadowColor = `rgba(${rgb.r},${rgb.g},${rgb.b},0.85)`
  ctx.shadowBlur = 10 * px
  ctx.fillStyle = hex
  headPath()
  ctx.fill()

  ctx.shadowBlur = 0
  ctx.strokeStyle = 'rgba(4,12,20,0.45)'
  ctx.lineWidth = 1.2 * px
  ctx.stroke()

  ctx.globalCompositeOperation = 'lighter'
  ctx.strokeStyle = 'rgba(255,239,214,0.85)'
  ctx.lineWidth = 1.6 * px
  ctx.beginPath()
  ctx.moveTo(-arrowLen * 0.64, 0)
  ctx.lineTo(-arrowLen * 0.16, 0)
  ctx.stroke()

  ctx.restore()
  ctx.restore()
}
