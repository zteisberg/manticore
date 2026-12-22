import { commanderGlass } from './commander-glass.js'
// Live-viewport shattering-glass Commander first-cast animation renderer.
// Cracks form gradually directly over the battlefield, interlocking chunks of
// the captured battlefield break loose and tumble away to reveal the ballooned
// upper card art behind them, and the viewport seals seamlessly back into play.
import {
  ENTRANCE_TIMELINE,
  buildFractureMesh,
  computeArtCrop,
  evaluateEntrancePhase,
  hashSeed,
} from './commander-entrance.js'

function tracePolygon(ctx, points) {
  if (!points?.length) return
  ctx.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
  ctx.closePath()
}

function polylineLength(points) {
  let len = 0
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  }
  return len
}

function tracePartialPolyline(ctx, points, fraction) {
  if (!points?.length || fraction <= 0) return null
  if (fraction >= 1) {
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
    return points[points.length - 1]
  }
  const total = polylineLength(points)
  if (total <= 1e-4) return points[0]
  let target = total * fraction
  ctx.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) {
    const seg = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
    if (target <= seg) {
      const f = seg > 1e-4 ? target / seg : 0
      const tip = {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * f,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * f,
      }
      ctx.lineTo(tip.x, tip.y)
      return tip
    }
    ctx.lineTo(points[i].x, points[i].y)
    target -= seg
  }
  return points[points.length - 1]
}

function imageDimensions(img) {
  if (!img) return null
  const w = img.naturalWidth || img.videoWidth || img.width || 0
  const h = img.naturalHeight || img.videoHeight || img.height || 0
  if (!w || !h) return null
  return { w, h }
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  )
}

function drawTaperedCrack(ctx, points, progress, width, alpha, spark) {
  if (progress <= 0 || alpha <= 0.005 || points.length < 2) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const segCount = points.length - 1
  const totalLen = polylineLength(points)
  if (totalLen <= 1e-4) {
    ctx.restore()
    return
  }

  let drawn = 0
  let tip = null
  const targetLen = totalLen * Math.min(1, progress)

  for (let i = 0; i < segCount; i++) {
    const p0 = points[i]
    const p1 = points[i + 1]
    const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y)
    if (segLen <= 1e-4) continue
    if (drawn >= targetLen) break

    const frac = Math.min(1, (targetLen - drawn) / segLen)
    const ex = p0.x + (p1.x - p0.x) * frac
    const ey = p0.y + (p1.y - p0.y) * frac
    const midFrac = (drawn + segLen * frac * 0.5) / totalLen
    // Organic glass crack taper: crisp near the break, fading to razor-thin vanishing tips.
    const taperScale = Math.max(0.18, 1 - midFrac * 0.82)
    const segAlpha = alpha * Math.max(0.06, 1 - midFrac * 0.92)
    const w = width * taperScale

    // Dark refractive shadow along the shear edge
    ctx.save()
    ctx.globalAlpha = segAlpha * 0.85
    ctx.beginPath()
    ctx.moveTo(p0.x + 1.1, p0.y + 1.4)
    ctx.lineTo(ex + 1.1, ey + 1.4)
    ctx.strokeStyle = 'rgba(2, 5, 12, 0.9)'
    ctx.lineWidth = w + 1.1
    ctx.stroke()
    ctx.restore()

    // Cool crystalline refraction line
    ctx.save()
    ctx.globalAlpha = segAlpha * 0.9
    ctx.beginPath()
    ctx.moveTo(p0.x, p0.y)
    ctx.lineTo(ex, ey)
    ctx.strokeStyle = 'rgba(210, 236, 255, 0.92)'
    ctx.lineWidth = w
    ctx.stroke()
    ctx.restore()

    // Specular white highlight core
    ctx.save()
    ctx.globalAlpha = segAlpha
    ctx.beginPath()
    ctx.moveTo(p0.x, p0.y)
    ctx.lineTo(ex, ey)
    ctx.strokeStyle = 'rgba(255, 253, 246, 0.98)'
    ctx.lineWidth = Math.max(0.5, w * 0.44)
    ctx.stroke()
    ctx.restore()

    tip = { x: ex, y: ey }
    drawn += segLen
  }

  if (spark && tip && progress > 0.04 && progress < 0.95) {
    const r = 3.8 + width * 1.25
    ctx.save()
    ctx.globalAlpha = alpha * 0.92
    ctx.translate(tip.x, tip.y)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
    ctx.beginPath()
    ctx.moveTo(0, -r)
    ctx.lineTo(r * 0.22, -r * 0.22)
    ctx.lineTo(r, 0)
    ctx.lineTo(r * 0.22, r * 0.22)
    ctx.lineTo(0, r)
    ctx.lineTo(-r * 0.22, r * 0.22)
    ctx.lineTo(-r, 0)
    ctx.lineTo(-r * 0.22, -r * 0.22)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()
}

function drawUniformCrack(ctx, points, progress, width, alpha, spark) {
  if (progress <= 0 || alpha <= 0.005) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.save()
  ctx.translate(1.2, 1.4)
  ctx.beginPath()
  tracePartialPolyline(ctx, points, progress)
  ctx.strokeStyle = 'rgba(2, 5, 12, 0.85)'
  ctx.lineWidth = width + 1.1
  ctx.stroke()
  ctx.restore()

  ctx.beginPath()
  const tip = tracePartialPolyline(ctx, points, progress)
  ctx.strokeStyle = 'rgba(212, 236, 255, 0.88)'
  ctx.lineWidth = width
  ctx.stroke()

  ctx.beginPath()
  tracePartialPolyline(ctx, points, progress)
  ctx.strokeStyle = 'rgba(255, 252, 245, 0.96)'
  ctx.lineWidth = Math.max(0.6, width * 0.44)
  ctx.stroke()

  if (spark && tip && progress > 0.04 && progress < 0.96) {
    const r = 4.2 + width * 1.3
    ctx.save()
    ctx.translate(tip.x, tip.y)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)'
    ctx.beginPath()
    ctx.moveTo(0, -r)
    ctx.lineTo(r * 0.22, -r * 0.22)
    ctx.lineTo(r, 0)
    ctx.lineTo(r * 0.22, r * 0.22)
    ctx.lineTo(0, r)
    ctx.lineTo(-r * 0.22, r * 0.22)
    ctx.lineTo(-r, 0)
    ctx.lineTo(-r * 0.22, -r * 0.22)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()
}

function drawFallbackGlassFill(ctx, w, h, accent) {
  const base = ctx.createLinearGradient(0, 0, w, h)
  base.addColorStop(0, 'rgba(14, 23, 36, 0.92)')
  base.addColorStop(0.5, 'rgba(8, 13, 21, 0.89)')
  base.addColorStop(1, 'rgba(13, 20, 32, 0.93)')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.46, 20, w * 0.5, h * 0.46, Math.max(w, h) * 0.55)
  glow.addColorStop(0, `${accent}24`)
  glow.addColorStop(1, 'rgba(0, 0, 0, 0.28)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)
}

export function createCommanderOverlay({
  root,
  canvas,
  skipBtn,
  getPicture = () => null,
  getCardScreenPos = () => null,
  getLighting = () => null,
  captureBoard = () => null,
  isFullscreenMode = () => false,
  sfx = null,
  isEnabled = () => true,
  canPlayNow = () => true,
  onActiveChange = () => {},
  onLand = () => {},
} = {}) {
  const ctx = canvas?.getContext?.('2d') || null
  const queue = []
  const glass = commanderGlass()
  let active = null
  let rafId = 0
  let skipFallbackTimer = 0
  let dpr = 1
  let cssW = 0
  let cssH = 0
  let originX = 0
  let originY = 0

  function syncCanvasSize() {
    if (!canvas || !root) return
    const rect = root.getBoundingClientRect?.()
    const w = Math.max(320, Math.round(rect?.width || window.innerWidth || canvas.clientWidth || 1280))
    const h = Math.max(240, Math.round(rect?.height || window.innerHeight || canvas.clientHeight || 720))
    originX = rect?.left || 0
    originY = rect?.top || 0
    const nextDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
    if (w !== cssW || h !== cssH || nextDpr !== dpr) {
      cssW = w
      cssH = h
      dpr = nextDpr
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      if (active) {
        active.mesh = buildFractureMesh(w, h, active.seed)
      }
    }
  }

  function finishActive() {
    if (skipFallbackTimer) {
      clearTimeout(skipFallbackTimer)
      skipFallbackTimer = 0
    }
    if (!active) return
    active.audioHandle?.stop?.(60)
    glass.release()
    active = null
    if (queue.length && canPlayNow()) {
      startNext()
      return
    }
    queue.length = 0
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (root) {
      root.hidden = true
      root.classList.remove('active', 'full')
    }
    onActiveChange(false)
  }

  function skip() {
    if (!active) return false
    queue.length = 0
    if (active.skipStartMs != null) return true
    active.skipStartMs = performance.now()
    active.audioHandle?.stop?.(75)
    if (skipFallbackTimer) clearTimeout(skipFallbackTimer)
    skipFallbackTimer = setTimeout(() => {
      skipFallbackTimer = 0
      if (active?.skipStartMs != null) finishActive()
    }, ENTRANCE_TIMELINE.skipFadeMs + 40)
    return true
  }

  function clear() {
    if (skipFallbackTimer) {
      clearTimeout(skipFallbackTimer)
      skipFallbackTimer = 0
    }
    queue.length = 0
    if (active) {
      glass.release()
      active.audioHandle?.stop?.(40)
      active = null
    }
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (root) {
      root.hidden = true
      root.classList.remove('active', 'full')
    }
    onActiveChange(false)
  }

  function isChunkDetached(chunk, elapsedMs, phase) {
    if (active?.reducedMotion || active?.skipStartMs != null) return true
    if (!phase.chunkDetached) return false
    return elapsedMs >= ENTRANCE_TIMELINE.shatterMs + chunk.detachDelayMs
  }

  function drawRevealedArt(mesh, phase, detachedChunks, artImg, accent, elapsedMs, targetPos) {
    if (!detachedChunks.length) return
    const ab = mesh.apertureBounds
    const exit = phase.exitProgress
    const easeExit = exit * exit * (3 - 2 * exit)

    // Seamless return to the live 3D battlefield: glide & shrink cleanly into
    // the commander card's landing coordinates while cross-fading to the board.
    const destX = targetPos ? targetPos.x - originX : ab.cx
    const destY = targetPos ? targetPos.y - originY : ab.cy
    const scale = 1 - easeExit * (targetPos ? 0.72 : 0.1)
    const tx = (destX - ab.cx) * easeExit
    const ty = (destY - ab.cy) * easeExit
    const alpha = Math.max(0, Math.min(1, (active?.reducedMotion ? phase.artReveal : 1) * (1 - easeExit)))
    if (alpha <= 0.002) return

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(ab.cx + tx, ab.cy + ty)
    ctx.scale(scale, scale)
    ctx.translate(-ab.cx, -ab.cy)

    // Clip strictly to the exact shattered opening left by every chunk that has already fallen out!
    ctx.beginPath()
    if (detachedChunks.length === mesh.chunks.length) {
      tracePolygon(ctx, mesh.aperture)
    } else {
      for (const ch of detachedChunks) tracePolygon(ctx, ch.points)
    }
    ctx.clip()

    // Deep obsidian bed behind the ballooned artwork.
    ctx.fillStyle = '#070b12'
    ctx.fillRect(ab.x - 40, ab.y - 40, ab.w + 80, ab.h + 80)

    const dims = imageDimensions(artImg)
    if (dims) {
      // Ballooned upper card art with subtle dramatic push-in.
      const revealAge = Math.max(0, (elapsedMs - ENTRANCE_TIMELINE.shatterMs) / 1450)
      const zoom = 1.14 - Math.min(1, revealAge) * 0.1
      const drawW = ab.w * zoom
      const drawH = ab.h * zoom
      const drawX = ab.cx - drawW * 0.5
      const drawY = ab.cy - drawH * 0.5
      const crop = computeArtCrop(dims.w, dims.h, ab.w, ab.h)
      ctx.drawImage(artImg, crop.sx, crop.sy, crop.sw, crop.sh, drawX, drawY, drawW, drawH)
    } else {
      const g = ctx.createRadialGradient(ab.cx, ab.cy, 20, ab.cx, ab.cy, Math.max(ab.w, ab.h) * 0.65)
      g.addColorStop(0, accent)
      g.addColorStop(0.55, '#1b2434')
      g.addColorStop(1, '#080c13')
      ctx.fillStyle = g
      ctx.fillRect(ab.x - 40, ab.y - 40, ab.w + 80, ab.h + 80)
    }

    // Subtle recessed inner vignette so the artwork feels visibly behind the broken battlefield plane.
    const vig = ctx.createRadialGradient(
      ab.cx,
      ab.cy,
      Math.min(ab.w, ab.h) * 0.22,
      ab.cx,
      ab.cy,
      Math.max(ab.w, ab.h) * 0.68,
    )
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
    vig.addColorStop(0.72, 'rgba(4, 7, 13, 0.16)')
    vig.addColorStop(1, 'rgba(2, 5, 10, 0.64)')
    ctx.fillStyle = vig
    ctx.fillRect(ab.x - 40, ab.y - 40, ab.w + 80, ab.h + 80)

    // Brief warm reveal flash right as the first chunk breaks free.
    if (!active?.reducedMotion && phase.chunkFall > 0 && phase.chunkFall < 0.45) {
      const bloom = Math.sin((phase.chunkFall / 0.45) * Math.PI) * 0.3
      const bg = ctx.createRadialGradient(ab.cx, ab.cy, 0, ab.cx, ab.cy, Math.max(ab.w, ab.h) * 0.5)
      bg.addColorStop(0, `rgba(255, 245, 218, ${bloom.toFixed(3)})`)
      bg.addColorStop(1, 'rgba(255, 245, 218, 0)')
      ctx.fillStyle = bg
      ctx.fillRect(ab.x - 40, ab.y - 40, ab.w + 80, ab.h + 80)
    }

    // Floating golden light motes drifting across the revealed artwork.
    const moteTime = Math.max(0, (elapsedMs - ENTRANCE_TIMELINE.shatterMs) / 1000)
    ctx.fillStyle = 'rgba(255, 234, 184, 0.72)'
    for (let i = 0; i < 14; i++) {
      const fx = ((i * 73 + 19) % 100) / 100
      const fy = (((i * 41 + 31) % 100) / 100 - moteTime * (0.085 + (i % 4) * 0.025) + 2) % 1
      const mx = ab.x + fx * ab.w + Math.sin(moteTime * 2.4 + i) * 8
      const my = ab.y + fy * ab.h
      const r = 1.2 + (i % 3) * 0.85
      ctx.globalAlpha = alpha * (0.28 + 0.46 * Math.sin(moteTime * 3.5 + i * 1.3) ** 2)
      ctx.beginPath()
      ctx.arc(mx, my, r, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()

    // Crisp thick cut-glass bevel around the exposed jagged edge of the battlefield!
    if (alpha > 0.02) {
      ctx.save()
      ctx.globalAlpha = alpha * (1 - easeExit * 0.7)
      ctx.translate(ab.cx + tx, ab.cy + ty)
      ctx.scale(scale, scale)
      ctx.translate(-ab.cx, -ab.cy)
      ctx.beginPath()
      if (detachedChunks.length === mesh.chunks.length) {
        tracePolygon(ctx, mesh.aperture)
      } else {
        for (const ch of detachedChunks) tracePolygon(ctx, ch.points)
      }
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.76)'
      ctx.lineWidth = 6.5
      ctx.stroke()
      ctx.strokeStyle = 'rgba(220, 240, 255, 0.92)'
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.strokeStyle = `${accent}b0`
      ctx.lineWidth = 1.05
      ctx.stroke()
      ctx.restore()
    }
  }

  function drawAttachedChunkRefractions(mesh, phase, attachedChunks, boardSnap, accent) {
    if (!attachedChunks.length || phase.crackProgress <= 0.18 || phase.exitProgress > 0.4) return
    const refractStrength = Math.min(1, (phase.crackProgress - 0.18) / 0.6) * (1 - phase.exitProgress)
    if (refractStrength <= 0.01) return

    for (const ch of attachedChunks) {
      ctx.save()
      ctx.beginPath()
      tracePolygon(ctx, ch.points)
      ctx.clip()

      // Draw the captured battlefield displaced by 1-4px inside each fractured glass chunk!
      if (boardSnap) {
        const jx = ch.refractX * refractStrength
        const jy = ch.refractY * refractStrength
        ctx.drawImage(boardSnap, 0, 0, boardSnap.width, boardSnap.height, jx, jy, cssW, cssH)
      } else {
        drawFallbackGlassFill(ctx, cssW, cssH, accent)
      }

      // Subtle faceted specular tilt catch on each fractured piece of glass.
      const tiltAlpha = Math.abs(ch.tintShift) * 1.45 * refractStrength
      if (tiltAlpha > 0.004) {
        ctx.fillStyle =
          ch.tintShift > 0
            ? `rgba(225, 242, 255, ${tiltAlpha.toFixed(3)})`
            : `rgba(2, 6, 14, ${(tiltAlpha * 1.4).toFixed(3)})`
        ctx.fillRect(0, 0, cssW, cssH)
      }
      ctx.restore()
    }
  }

  function drawBattlefieldCracks(mesh, phase, detachedIds, accent) {
    const exitFade = 1 - phase.exitProgress
    if (exitFade <= 0.004 || phase.crackProgress <= 0.001) return

    ctx.save()
    // Subtle micro-shake right on initial crack impact & right before breakaway.
    const shakeAmp = phase.impactFlash * 4.5 + phase.loosenShake * 2.0
    if (shakeAmp > 0.05) {
      const sx = Math.sin(performance.now() * 0.095) * shakeAmp
      const sy = Math.cos(performance.now() * 0.125) * shakeAmp * 0.7
      ctx.translate(sx, sy)
    }

    for (const crack of mesh.cracks) {
      // Once all chunks on a crack seam have already fallen out, skip drawing that interior seam.
      if (crack.chunkIds && crack.chunkIds.every((id) => detachedIds.has(id))) continue
      const p = (phase.crackProgress - crack.startT) / Math.max(1e-4, crack.endT - crack.startT)
      if (p <= 0) continue
      const frac = Math.min(1, p)
      const isSparking = !phase.chunkDetached && frac > 0.04 && frac < 0.96
      if (crack.taper) {
        drawTaperedCrack(ctx, crack.points, frac, crack.width, exitFade, isSparking)
      } else {
        drawUniformCrack(ctx, crack.points, frac, crack.width, exitFade, isSparking)
      }
    }

    // Subtle gleaming seam right before the core chunk pops loose.
    if (!phase.chunkDetached && phase.loosenShake > 0.02) {
      ctx.save()
      ctx.beginPath()
      tracePolygon(ctx, mesh.chunks[0].points)
      ctx.shadowColor = accent
      ctx.shadowBlur = 14 * phase.loosenShake
      ctx.strokeStyle = `rgba(255, 246, 222, ${(0.35 + 0.55 * phase.loosenShake).toFixed(3)})`
      ctx.lineWidth = 2.0 + phase.loosenShake * 1.4
      ctx.stroke()
      ctx.restore()
    }

    // Crisp impact glint at the focal fracture epicenter when cracking begins.
    if (phase.impactFlash > 0.01) {
      const r = Math.min(cssW, cssH) * (0.09 + (1 - phase.impactFlash) * 0.14)
      const flash = ctx.createRadialGradient(mesh.impact.x, mesh.impact.y, 0, mesh.impact.x, mesh.impact.y, r)
      flash.addColorStop(0, `rgba(255, 253, 245, ${(0.82 * phase.impactFlash).toFixed(3)})`)
      flash.addColorStop(0.35, `rgba(210, 236, 255, ${(0.35 * phase.impactFlash).toFixed(3)})`)
      flash.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = flash
      ctx.beginPath()
      ctx.arc(mesh.impact.x, mesh.impact.y, r, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()
  }

  function drawFallingChunks(mesh, phase, detachedChunks, boardSnap, accent, elapsedMs) {
    if (
      active?.reducedMotion ||
      active?.skipStartMs != null ||
      !detachedChunks.length ||
      phase.exitProgress > 0.35
    )
      return

    for (const ch of detachedChunks) {
      const dtSec = (elapsedMs - (ENTRANCE_TIMELINE.shatterMs + ch.detachDelayMs)) / 1000
      if (dtSec <= 0 || dtSec > 1.35) continue

      const dx = ch.vx * dtSec
      const dy = ch.vy * dtSec + 0.5 * ch.gravity * dtSec * dtSec
      if (ch.cy + dy > cssH + 380) continue

      const rot = ch.rotSpeed * dtSec * dtSec * 0.85 + ch.rotSpeed * dtSec * 0.32
      const pitch = Math.min(1.22, dtSec * ch.pitchSpeed)
      const scaleY = Math.max(0.24, Math.cos(pitch))
      const scaleX = 1 + Math.sin(pitch) * 0.075
      const alpha = Math.max(
        0,
        Math.min(1, (1 - Math.max(0, (dtSec - 0.82) / 0.45)) * (1 - phase.exitProgress * 2.5)),
      )
      if (alpha <= 0.005) continue

      // 1. Cast soft depth shadow onto the newly revealed card art right behind the falling chunk.
      ctx.save()
      ctx.globalAlpha = alpha * Math.max(0, 0.52 * (1 - dtSec * 1.15))
      ctx.translate(ch.cx + dx + 12 + dtSec * 24, ch.cy + dy + 18 + dtSec * 36)
      ctx.rotate(rot)
      ctx.scale(scaleX, scaleY)
      ctx.translate(-ch.cx, -ch.cy)
      ctx.beginPath()
      tracePolygon(ctx, ch.points)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.86)'
      ctx.fill()
      ctx.restore()

      // 2. The falling chunk textured with the player's ACTUAL captured battlefield!
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(ch.cx + dx, ch.cy + dy)
      ctx.rotate(rot)
      ctx.scale(scaleX, scaleY)
      ctx.translate(-ch.cx, -ch.cy)

      ctx.beginPath()
      tracePolygon(ctx, ch.points)
      ctx.clip()

      if (boardSnap) {
        ctx.drawImage(boardSnap, 0, 0, boardSnap.width, boardSnap.height, 0, 0, cssW, cssH)
      } else {
        drawFallbackGlassFill(ctx, cssW, cssH, accent)
      }

      // Sweeping diagonal glass specular glint flashing across the tumbling battlefield slab.
      const glintX = ch.cx + (dtSec * 2.8 - 0.55) * 260
      const glint = ctx.createLinearGradient(glintX - 80, ch.cy - 180, glintX + 80, ch.cy + 180)
      glint.addColorStop(0, 'rgba(255, 255, 255, 0)')
      glint.addColorStop(0.5, 'rgba(235, 246, 255, 0.42)')
      glint.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = glint
      ctx.fillRect(0, 0, cssW, cssH)

      // Keep internal impact cracks on the falling core chunk.
      if (ch.isCore) {
        for (const cr of mesh.cracks) {
          if (cr.kind === 'core') drawUniformCrack(ctx, cr.points, 1, cr.width * 0.85, 0.9, false)
        }
      }

      // Thick bright cut-glass bevel around the falling chunk's edges.
      ctx.beginPath()
      tracePolygon(ctx, ch.points)
      ctx.strokeStyle = 'rgba(230, 244, 255, 0.94)'
      ctx.lineWidth = 3.0
      ctx.stroke()
      ctx.restore()
    }
  }

  function drawShardParticles(mesh, phase, elapsedMs) {
    if (active?.reducedMotion || !phase.chunkDetached || phase.exitProgress > 0.65) return
    const fade = 1 - phase.exitProgress * 1.4
    if (fade <= 0.01) return

    ctx.save()
    for (const p of mesh.particles) {
      const dt = (elapsedMs - ENTRANCE_TIMELINE.shatterMs - p.delayMs) / 1000
      if (dt <= 0 || dt > 1.35) continue
      const x = p.x + p.vx * dt
      const y = p.y + p.vy * dt + 0.5 * p.gravity * dt * dt
      if (y > cssH + 60) continue
      const alpha = Math.max(0, (1 - dt / 1.35) * fade)
      const glint = 0.45 + 0.55 * Math.abs(Math.sin(dt * 9 + p.glintPhase))

      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(x, y)
      ctx.rotate(p.rot + p.rotSpeed * dt)
      ctx.beginPath()
      tracePolygon(ctx, p.shape)
      ctx.fillStyle = p.gold
        ? `rgba(255, 226, 160, ${(0.55 + glint * 0.4).toFixed(2)})`
        : `rgba(218, 240, 255, ${(0.45 + glint * 0.48).toFixed(2)})`
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)'
      ctx.lineWidth = 0.8
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
  }

  function drawNameplate(mesh, phase, item) {
    if (phase.titleAlpha <= 0.01) return
    const ab = mesh.apertureBounds
    const baseY = Math.min(cssH - 46, ab.y + ab.h + 46)
    const centerX = cssW * 0.5
    const slideY = (1 - Math.min(1, phase.titleAlpha * 1.3)) * 12

    ctx.save()
    ctx.globalAlpha = phase.titleAlpha
    ctx.translate(0, slideY)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    const pillW = Math.min(cssW * 0.78, 560)
    const pillH = 74
    const bg = ctx.createRadialGradient(centerX, baseY, 10, centerX, baseY, pillW * 0.56)
    bg.addColorStop(0, 'rgba(5, 9, 16, 0.90)')
    bg.addColorStop(0.68, 'rgba(5, 9, 16, 0.64)')
    bg.addColorStop(1, 'rgba(5, 9, 16, 0)')
    ctx.fillStyle = bg
    ctx.fillRect(centerX - pillW * 0.6, baseY - pillH * 0.65, pillW * 1.2, pillH * 1.3)

    const eyebrow = `${item.playerName || 'Commander'} · Commander`.toUpperCase()
    ctx.font = `600 ${Math.max(11, Math.min(13, Math.round(cssW * 0.01)))}px DM, sans-serif`
    ctx.fillStyle = item.accent || '#e5bd6c'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)'
    ctx.shadowBlur = 10
    ctx.fillText(eyebrow, centerX, baseY - 21, pillW - 32)

    const titleSize = Math.max(22, Math.min(38, Math.round(cssW * 0.027)))
    ctx.font = `600 ${titleSize}px Cinzel, Georgia, serif`
    ctx.fillStyle = '#fff5dc'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.98)'
    ctx.shadowBlur = 18
    ctx.fillText(item.name || '', centerX, baseY + 10, pillW - 24)

    const ruleW = Math.min(260, pillW * 0.44)
    const rg = ctx.createLinearGradient(centerX - ruleW * 0.5, baseY + 34, centerX + ruleW * 0.5, baseY + 34)
    rg.addColorStop(0, 'rgba(235, 197, 130, 0)')
    rg.addColorStop(0.5, item.accent || '#ebc582')
    rg.addColorStop(1, 'rgba(235, 197, 130, 0)')
    ctx.fillStyle = rg
    ctx.shadowBlur = 0
    ctx.fillRect(centerX - ruleW * 0.5, baseY + 33, ruleW, 1.6)

    ctx.restore()
  }

  function renderFrame(now) {
    if (!active || !ctx) return
    syncCanvasSize()

    const elapsedMs = now - active.startedAt
    const skipElapsedMs = active.skipStartMs != null ? now - active.skipStartMs : null
    const phase = evaluateEntrancePhase(elapsedMs, {
      reducedMotion: active.reducedMotion,
      skipElapsedMs,
    })

    if (phase.done) {
      if (!active.item.preview && !active.reducedMotion && active.skipStartMs == null) onLand(active.item.uid)
      finishActive()
      return
    }

    const mesh = active.mesh
    const artImg = active.artImg || getPicture(active.item.card)
    const accent = active.item.accent || '#e5bd6c'
    const targetPos = active.item.uid ? getCardScreenPos(active.item.uid) : null

    const detachedChunks = []
    const attachedChunks = []
    const detachedIds = new Set()
    for (const ch of mesh.chunks) {
      if (isChunkDetached(ch, elapsedMs, phase)) {
        detachedChunks.push(ch)
        detachedIds.add(ch.id)
      } else {
        attachedChunks.push(ch)
      }
    }

    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cssW, cssH)

    // Keep a trace of the live board under the smoked glass.
    const shade = phase.backdropAlpha * (0.36 + 0.48 * phase.artReveal)
    ctx.fillStyle = `rgba(2,6,14,${shade})`
    ctx.fillRect(0, 0, cssW, cssH)
    drawRevealedArt(mesh, phase, detachedChunks, artImg, accent, elapsedMs, targetPos)

    if (!active.reducedMotion && active.skipStartMs == null) {
      const hasGlass =
        elapsedMs > ENTRANCE_TIMELINE.shatterMs + 1360 || glass.draw(ctx, active, phase, elapsedMs, dpr)
      if (!hasGlass) drawAttachedChunkRefractions(mesh, phase, attachedChunks, active.boardSnap, accent)
      drawBattlefieldCracks(mesh, phase, detachedIds, accent)
      if (!hasGlass) {
        drawFallingChunks(mesh, phase, detachedChunks, active.boardSnap, accent, elapsedMs)
        drawShardParticles(mesh, phase, elapsedMs)
      }
    }
    drawNameplate(mesh, phase, active.item)

    ctx.restore()
    rafId = requestAnimationFrame(renderFrame)
  }

  function startNext() {
    if (!queue.length || !root || !canvas || !ctx) return
    const item = queue.shift()
    const full = Boolean(isFullscreenMode())
    root.classList.toggle('full', full)
    root.hidden = false
    root.classList.add('active')
    syncCanvasSize()
    const reducedMotion = prefersReducedMotion()
    const seed = hashSeed(`${item.name}|${item.playerName}|${item.uid || ''}`)
    const boardSnap = !full && !reducedMotion ? captureBoard() || null : null
    active = {
      item,
      seed,
      mesh: buildFractureMesh(cssW, cssH, seed),
      artImg: item.artImg || getPicture(item.card) || null,
      boardSnap,
      probe: getLighting(),
      startedAt: performance.now(),
      skipStartMs: null,
      reducedMotion,
      audioHandle: sfx?.play?.({ reducedMotion, force: Boolean(item.preview) }) || null,
    }
    onActiveChange(true)
    if (!rafId) rafId = requestAnimationFrame(renderFrame)
  }

  function enqueue(item, { force = false } = {}) {
    if (!item || !root || !canvas || !ctx) return false
    if (!force && (!isEnabled() || !canPlayNow())) return false
    queue.push(item)
    if (!active) startNext()
    return true
  }

  function updateArt(card, img) {
    if (!card || !img) return
    const matches = (item) =>
      item?.card && item.card.name === card.name && (item.card.print || '') === (card.print || '')
    if (active && matches(active.item)) active.artImg = img
    for (const item of queue) {
      if (matches(item)) item.artImg = img
    }
  }

  if (root) {
    root.addEventListener('pointerdown', (e) => {
      if (!active) return
      e.preventDefault()
      e.stopPropagation()
      skip()
    })
  }
  if (skipBtn) {
    skipBtn.addEventListener('click', (e) => {
      if (!active) return
      e.preventDefault()
      e.stopPropagation()
      skip()
    })
  }
  if (typeof window !== 'undefined') {
    window.addEventListener(
      'keydown',
      (e) => {
        if (!active) return
        const k = e.key
        if (k === 'Escape' || k === ' ' || k === 'Enter') {
          e.preventDefault()
          e.stopPropagation()
          skip()
        }
      },
      { capture: true },
    )
    window.addEventListener('resize', () => {
      if (active) syncCanvasSize()
    })
  }

  return {
    enqueue,
    skip,
    clear,
    updateArt,
    isActive: () => Boolean(active),
  }
}
