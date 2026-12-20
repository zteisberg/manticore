// Full-viewport cracking-glass Commander first-cast animation renderer and
// playback queue controller. Works identically on Electron and Web builds.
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

function drawGlassSurfaceFill(ctx, rect, accent, artImg, ghostAlpha = 0.14) {
  // Deep smoked obsidian glass base with subtle directional sheen.
  const base = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h)
  base.addColorStop(0, 'rgba(13, 21, 34, 0.90)')
  base.addColorStop(0.45, 'rgba(7, 11, 18, 0.87)')
  base.addColorStop(1, 'rgba(12, 18, 29, 0.92)')
  ctx.fillStyle = base
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)

  // Subtle frosted ghost reflection of the commander art across the outer glass.
  const dims = imageDimensions(artImg)
  if (dims && ghostAlpha > 0) {
    const crop = computeArtCrop(dims.w, dims.h, rect.w, rect.h)
    ctx.save()
    ctx.globalAlpha = ghostAlpha
    ctx.drawImage(artImg, crop.sx, crop.sy, crop.sw, crop.sh, rect.x, rect.y, rect.w, rect.h)
    ctx.restore()
  }

  // Diagonal crystalline reflection bands.
  const sheen = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w * 0.85, rect.y + rect.h * 0.9)
  sheen.addColorStop(0, 'rgba(225, 240, 255, 0.11)')
  sheen.addColorStop(0.24, 'rgba(255, 255, 255, 0.02)')
  sheen.addColorStop(0.48, 'rgba(235, 244, 255, 0.085)')
  sheen.addColorStop(0.56, 'rgba(255, 255, 255, 0.01)')
  sheen.addColorStop(0.84, 'rgba(232, 198, 130, 0.055)')
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0.09)')
  ctx.fillStyle = sheen
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)

  // Subtle seat-accent inner tint glow near the center.
  const glow = ctx.createRadialGradient(
    rect.x + rect.w * 0.5,
    rect.y + rect.h * 0.46,
    rect.w * 0.04,
    rect.x + rect.w * 0.5,
    rect.y + rect.h * 0.46,
    Math.max(rect.w, rect.h) * 0.58,
  )
  glow.addColorStop(0, `${accent}26`)
  glow.addColorStop(0.55, `${accent}0a`)
  glow.addColorStop(1, 'rgba(0, 0, 0, 0.25)')
  ctx.fillStyle = glow
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
}

function drawGlassRim(ctx, rect, accent) {
  ctx.save()
  ctx.strokeStyle = 'rgba(220, 236, 255, 0.34)'
  ctx.lineWidth = 2
  ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2)
  ctx.strokeStyle = `${accent}66`
  ctx.lineWidth = 1
  ctx.strokeRect(rect.x + 6, rect.y + 6, rect.w - 12, rect.h - 12)
  ctx.restore()
}

function drawCrackLine(ctx, points, progress, width, accent, spark = true) {
  if (progress <= 0) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // 1. Dark refractive shadow offset.
  ctx.save()
  ctx.translate(1.2, 1.5)
  ctx.beginPath()
  tracePartialPolyline(ctx, points, progress)
  ctx.strokeStyle = 'rgba(2, 5, 12, 0.82)'
  ctx.lineWidth = width + 1.1
  ctx.stroke()
  ctx.restore()

  // 2. Refractive ice/gold body edge.
  ctx.beginPath()
  const tip = tracePartialPolyline(ctx, points, progress)
  ctx.strokeStyle = 'rgba(205, 232, 255, 0.84)'
  ctx.lineWidth = width
  ctx.stroke()

  // 3. Razor specular highlight core.
  ctx.beginPath()
  tracePartialPolyline(ctx, points, progress)
  ctx.strokeStyle = 'rgba(255, 252, 245, 0.96)'
  ctx.lineWidth = Math.max(0.65, width * 0.42)
  ctx.stroke()

  // 4. Crisp crystalline micro-glint at the propagating fracture tip.
  if (spark && tip && progress > 0.04 && progress < 0.96) {
    const r = 4.5 + width * 1.4
    ctx.save()
    ctx.translate(tip.x, tip.y)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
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

export function createCommanderOverlay({
  root,
  canvas,
  skipBtn,
  getPicture = () => null,
  getCardScreenPos = () => null,
  sfx = null,
  isEnabled = () => true,
  canPlayNow = () => true,
  onActiveChange = () => {},
} = {}) {
  const ctx = canvas?.getContext?.('2d') || null
  const queue = []
  let active = null
  let rafId = 0
  let skipFallbackTimer = 0
  let dpr = 1
  let cssW = 0
  let cssH = 0

  function syncCanvasSize() {
    if (!canvas) return
    const w = Math.max(320, Math.round(window.innerWidth || canvas.clientWidth || 1280))
    const h = Math.max(240, Math.round(window.innerHeight || canvas.clientHeight || 720))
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
      root.classList.remove('active')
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
      root.classList.remove('active')
    }
    onActiveChange(false)
  }

  function drawRevealedArt(mesh, phase, artImg, accent, elapsedMs, targetPos) {
    const ab = mesh.apertureBounds
    const exit = phase.exitProgress
    const easeExit = exit * exit * (3 - 2 * exit)

    // Seamless transition back into the 3D tabletop: glide & scale toward the
    // commander's landing spot on the battlefield while dissolving smoothly.
    const destX = targetPos ? targetPos.x : ab.cx
    const destY = targetPos ? targetPos.y : ab.cy
    const scale = 1 - easeExit * (targetPos ? 0.68 : 0.08)
    const tx = (destX - ab.cx) * easeExit
    const ty = (destY - ab.cy) * easeExit
    const alpha = Math.max(0, Math.min(1, phase.artReveal * (1 - easeExit)))
    if (alpha <= 0.002) return

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(ab.cx + tx, ab.cy + ty)
    ctx.scale(scale, scale)
    ctx.translate(-ab.cx, -ab.cy)

    // Clip cleanly to the jagged fracture opening left by the fallen chunk.
    ctx.beginPath()
    tracePolygon(ctx, mesh.heroChunk.points)
    ctx.clip()

    // Background obsidian bed behind art.
    ctx.fillStyle = '#070b12'
    ctx.fillRect(ab.x - 40, ab.y - 40, ab.w + 80, ab.h + 80)

    const dims = imageDimensions(artImg)
    if (dims) {
      // Gentle living Ken Burns push-in as the art is revealed.
      const revealAge = Math.max(0, (elapsedMs - ENTRANCE_TIMELINE.shatterMs) / 1400)
      const zoom = 1.09 - Math.min(1, revealAge) * 0.085
      const drawW = ab.w * zoom
      const drawH = ab.h * zoom
      const drawX = ab.cx - drawW * 0.5
      const drawY = ab.cy - drawH * 0.5
      const crop = computeArtCrop(dims.w, dims.h, ab.w, ab.h)
      ctx.drawImage(artImg, crop.sx, crop.sy, crop.sw, crop.sh, drawX, drawY, drawW, drawH)
    } else {
      // Fallback radiant obsidian-gold crest if no image is ready yet.
      const g = ctx.createRadialGradient(ab.cx, ab.cy, 20, ab.cx, ab.cy, Math.max(ab.w, ab.h) * 0.65)
      g.addColorStop(0, accent)
      g.addColorStop(0.55, '#1b2434')
      g.addColorStop(1, '#080c13')
      ctx.fillStyle = g
      ctx.fillRect(ab.x - 40, ab.y - 40, ab.w + 80, ab.h + 80)
    }

    // Subtle dramatic vignette + inner shadow cast by the thick glass edge above the art.
    const vig = ctx.createRadialGradient(
      ab.cx,
      ab.cy,
      Math.min(ab.w, ab.h) * 0.24,
      ab.cx,
      ab.cy,
      Math.max(ab.w, ab.h) * 0.68,
    )
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
    vig.addColorStop(0.75, 'rgba(4, 7, 13, 0.14)')
    vig.addColorStop(1, 'rgba(4, 7, 13, 0.58)')
    ctx.fillStyle = vig
    ctx.fillRect(ab.x - 40, ab.y - 40, ab.w + 80, ab.h + 80)

    // Brief warm golden reveal bloom right as the chunk breaks free.
    if (phase.chunkFall > 0 && phase.chunkFall < 0.55) {
      const bloom = Math.sin((phase.chunkFall / 0.55) * Math.PI) * 0.34
      const bg = ctx.createRadialGradient(ab.cx, ab.cy, 0, ab.cx, ab.cy, Math.max(ab.w, ab.h) * 0.55)
      bg.addColorStop(0, `rgba(255, 245, 215, ${bloom.toFixed(3)})`)
      bg.addColorStop(
        0.5,
        `${accent}${Math.round(bloom * 120)
          .toString(16)
          .padStart(2, '0')}`,
      )
      bg.addColorStop(1, 'rgba(255, 245, 215, 0)')
      ctx.fillStyle = bg
      ctx.fillRect(ab.x - 40, ab.y - 40, ab.w + 80, ab.h + 80)
    }

    // Subtle rising golden motes drifting over the revealed artwork.
    const moteTime = Math.max(0, (elapsedMs - ENTRANCE_TIMELINE.shatterMs) / 1000)
    ctx.fillStyle = 'rgba(255, 232, 178, 0.72)'
    for (let i = 0; i < 14; i++) {
      const fx = ((i * 73 + 19) % 100) / 100
      const fy = (((i * 41 + 31) % 100) / 100 - moteTime * (0.09 + (i % 4) * 0.025) + 2) % 1
      const mx = ab.x + fx * ab.w + Math.sin(moteTime * 2.4 + i) * 8
      const my = ab.y + fy * ab.h
      const r = 1.2 + (i % 3) * 0.85
      ctx.globalAlpha = alpha * (0.28 + 0.45 * Math.sin(moteTime * 3.5 + i * 1.3) ** 2)
      ctx.beginPath()
      ctx.arc(mx, my, r, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()
  }

  function drawCrackedGlassPane(mesh, phase, artImg, accent) {
    const pane = mesh.pane
    const exit = phase.exitProgress
    const paneAlpha = phase.paneIn * (1 - exit)
    if (paneAlpha <= 0.002) return

    ctx.save()

    // Subtle impact entrance scale punch on arrival.
    const enterScale = 1 + (1 - phase.paneIn) * 0.045
    const shakeAmp = phase.impactFlash * 5 + phase.loosenShake * 2.2
    const sx = shakeAmp ? Math.sin(performance.now() * 0.095) * shakeAmp : 0
    const sy = shakeAmp ? Math.cos(performance.now() * 0.125) * shakeAmp * 0.7 : 0
    ctx.translate(mesh.width * 0.5 + sx, mesh.height * 0.5 + sy)
    ctx.scale(enterScale, enterScale)
    ctx.translate(-mesh.width * 0.5, -mesh.height * 0.5)

    if (exit > 0.005) {
      // Phase 4: Outer cracked glass wedges part outward and dissolve smoothly into the table!
      for (const wedge of mesh.outerWedges) {
        const localExit = Math.max(
          0,
          Math.min(1, (exit - wedge.delay * 0.45) / Math.max(0.2, 1 - wedge.delay * 0.45)),
        )
        const ease = localExit * localExit * (3 - 2 * localExit)
        const dist = ease * Math.min(mesh.width, mesh.height) * 0.13
        const wAlpha = Math.max(0, 1 - ease) * phase.paneIn
        if (wAlpha <= 0.004) continue

        ctx.save()
        ctx.globalAlpha = wAlpha
        ctx.translate(wedge.cx + wedge.dirX * dist, wedge.cy + wedge.dirY * dist)
        ctx.rotate(wedge.spin * ease)
        ctx.translate(-wedge.cx, -wedge.cy)

        ctx.beginPath()
        tracePolygon(ctx, wedge.points)
        ctx.clip()
        drawGlassSurfaceFill(ctx, pane, accent, artImg, 0.11)

        // Crisp shattered edge bevel on each departing glass wedge.
        ctx.beginPath()
        tracePolygon(ctx, wedge.points)
        ctx.strokeStyle = 'rgba(225, 240, 255, 0.55)'
        ctx.lineWidth = 1.6
        ctx.stroke()
        ctx.restore()
      }
      ctx.restore()
      return
    }

    // Phases 0–3: Solid glass sheet covering most of the screen, with a clean even-odd
    // jagged cutout punched out once the hero chunk detaches!
    ctx.save()
    ctx.globalAlpha = paneAlpha
    ctx.beginPath()
    ctx.rect(pane.x, pane.y, pane.w, pane.h)
    if (phase.chunkDetached) {
      tracePolygon(ctx, mesh.heroChunk.points)
      ctx.clip('evenodd')
    } else {
      ctx.clip()
    }
    drawGlassSurfaceFill(ctx, pane, accent, artImg, 0.14)

    // Subtle faceted specular tilt shading per outer glass wedge once cracks have formed.
    if (phase.crackProgress > 0.35) {
      const facetStrength = Math.min(1, (phase.crackProgress - 0.35) / 0.5)
      for (const wedge of mesh.outerWedges) {
        if (Math.abs(wedge.tintShift) < 0.008) continue
        ctx.save()
        ctx.beginPath()
        tracePolygon(ctx, wedge.points)
        ctx.fillStyle =
          wedge.tintShift > 0
            ? `rgba(225, 240, 255, ${(wedge.tintShift * 1.15 * facetStrength).toFixed(3)})`
            : `rgba(0, 4, 12, ${(-wedge.tintShift * 1.75 * facetStrength).toFixed(3)})`
        ctx.fill()
        ctx.restore()
      }
    }

    drawGlassRim(ctx, pane, accent)

    // Draw all spiderweb & primary cracks propagating across the remaining glass pane.
    for (const crack of mesh.cracks) {
      if (phase.chunkDetached && (crack.kind === 'inner' || crack.kind === 'seam')) continue
      const p = (phase.crackProgress - crack.startT) / Math.max(1e-4, crack.endT - crack.startT)
      if (p <= 0) continue
      drawCrackLine(ctx, crack.points, Math.min(1, p), crack.width, accent, !phase.chunkDetached)
    }
    ctx.restore()

    // Inner glowing fracture seam right before breakaway (telegraphs the hero chunk!).
    if (!phase.chunkDetached && phase.loosenShake > 0.01) {
      ctx.save()
      ctx.beginPath()
      tracePolygon(ctx, mesh.heroChunk.points)
      ctx.shadowColor = accent
      ctx.shadowBlur = 18 * phase.loosenShake
      ctx.strokeStyle = `rgba(255, 242, 205, ${(0.45 + 0.5 * phase.loosenShake).toFixed(3)})`
      ctx.lineWidth = 2.4 + phase.loosenShake * 1.6
      ctx.stroke()
      ctx.restore()
    }

    // Once detached, draw thick refractive crystalline cut bevel around the open hole!
    if (phase.chunkDetached) {
      ctx.save()
      ctx.globalAlpha = paneAlpha
      // Inner shadow edge onto art
      ctx.beginPath()
      tracePolygon(ctx, mesh.heroChunk.points)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)'
      ctx.lineWidth = 6
      ctx.stroke()
      // Bright glass thickness bevel
      ctx.beginPath()
      tracePolygon(ctx, mesh.heroChunk.points)
      ctx.strokeStyle = 'rgba(222, 238, 255, 0.88)'
      ctx.lineWidth = 2.4
      ctx.stroke()
      // Warm accent inner glint
      ctx.beginPath()
      tracePolygon(ctx, mesh.heroChunk.points)
      ctx.strokeStyle = `${accent}b0`
      ctx.lineWidth = 1.15
      ctx.stroke()
      ctx.restore()
    }

    // Impact epicenter flash on initial pane strike.
    if (phase.impactFlash > 0.01) {
      const r = Math.min(pane.w, pane.h) * (0.16 + (1 - phase.impactFlash) * 0.22)
      const flash = ctx.createRadialGradient(mesh.impact.x, mesh.impact.y, 0, mesh.impact.x, mesh.impact.y, r)
      flash.addColorStop(0, `rgba(255, 252, 240, ${(0.88 * phase.impactFlash).toFixed(3)})`)
      flash.addColorStop(
        0.32,
        `${accent}${Math.round(phase.impactFlash * 150)
          .toString(16)
          .padStart(2, '0')}`,
      )
      flash.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = flash
      ctx.beginPath()
      ctx.arc(mesh.impact.x, mesh.impact.y, r, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()
  }

  function drawFallingChunk(mesh, phase, artImg, accent, elapsedMs) {
    if (!phase.chunkDetached || phase.chunkFall >= 1 || phase.exitProgress > 0.2) return
    const dtSec = Math.max(0, (elapsedMs - ENTRANCE_TIMELINE.shatterMs) / 1000)
    const chunk = mesh.heroChunk

    // Physics for the hero slab falling out of the glass pane.
    const dx = chunk.vx * dtSec
    const dy = chunk.vy * dtSec + 0.5 * chunk.gravity * dtSec * dtSec
    const rot = chunk.rotSpeed * dtSec * dtSec * 1.15 + chunk.rotSpeed * dtSec * 0.25
    // Pseudo-3D pitch tumble foreshortening as the slab tilts forward/backward while dropping.
    const pitch = Math.min(1.18, dtSec * 1.65)
    const scaleY = Math.max(0.28, Math.cos(pitch))
    const scaleX = 1 + Math.sin(pitch) * 0.05
    const chunkAlpha = Math.max(0, 1 - Math.max(0, (phase.chunkFall - 0.72) / 0.28))
    if (chunkAlpha <= 0.005) return

    // 1. Cast drop shadow onto the newly revealed art behind the falling slab.
    ctx.save()
    ctx.globalAlpha = chunkAlpha * Math.max(0, 0.52 * (1 - phase.chunkFall * 1.2))
    ctx.translate(chunk.cx + dx + 14 + dtSec * 28, chunk.cy + dy + 22 + dtSec * 40)
    ctx.rotate(rot)
    ctx.scale(scaleX, scaleY)
    ctx.translate(-chunk.cx, -chunk.cy)
    ctx.beginPath()
    tracePolygon(ctx, chunk.points)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.fill()
    ctx.restore()

    // 2. The falling cracked-glass hero slab itself.
    ctx.save()
    ctx.globalAlpha = chunkAlpha
    ctx.translate(chunk.cx + dx, chunk.cy + dy)
    ctx.rotate(rot)
    ctx.scale(scaleX, scaleY)
    ctx.translate(-chunk.cx, -chunk.cy)

    ctx.beginPath()
    tracePolygon(ctx, chunk.points)
    ctx.clip()

    drawGlassSurfaceFill(ctx, mesh.pane, accent, artImg, 0.16)

    // Sweeping specular flash across the tumbling glass face as it catches the light.
    const glintPos = (dtSec * 2.2 - 0.3) * mesh.apertureBounds.w
    const gx = mesh.apertureBounds.x + glintPos
    const glint = ctx.createLinearGradient(
      gx - 90,
      mesh.apertureBounds.y,
      gx + 90,
      mesh.apertureBounds.y + mesh.apertureBounds.h,
    )
    glint.addColorStop(0, 'rgba(255, 255, 255, 0)')
    glint.addColorStop(0.5, 'rgba(255, 252, 240, 0.44)')
    glint.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = glint
    ctx.fillRect(
      mesh.apertureBounds.x - 40,
      mesh.apertureBounds.y - 40,
      mesh.apertureBounds.w + 80,
      mesh.apertureBounds.h + 80,
    )

    // Internal fracture cracks carried right on the falling slab!
    for (const crack of mesh.cracks) {
      if (crack.kind !== 'inner') continue
      drawCrackLine(ctx, crack.points, 1, crack.width * 0.9, accent, false)
    }

    // Thick crystalline bevel border on the detached slab.
    ctx.beginPath()
    tracePolygon(ctx, chunk.points)
    ctx.strokeStyle = 'rgba(232, 244, 255, 0.92)'
    ctx.lineWidth = 3.2
    ctx.stroke()
    ctx.restore()

    // 3. Companion small rim splinters peeling off alongside the hero slab.
    for (const sp of mesh.splinters) {
      const sDt = Math.max(0, (elapsedMs - ENTRANCE_TIMELINE.shatterMs - sp.delayMs) / 1000)
      if (sDt <= 0) continue
      const sdx = sp.vx * sDt
      const sdy = sp.vy * sDt + 0.5 * sp.gravity * sDt * sDt
      const sAlpha = Math.max(0, 1 - sDt / 0.85)
      if (sAlpha <= 0.01) continue
      ctx.save()
      ctx.globalAlpha = sAlpha
      ctx.translate(sp.cx + sdx, sp.cy + sdy)
      ctx.rotate(sp.rotSpeed * sDt)
      ctx.translate(-sp.cx, -sp.cy)
      ctx.beginPath()
      tracePolygon(ctx, sp.points)
      ctx.fillStyle = 'rgba(20, 30, 46, 0.88)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(230, 244, 255, 0.85)'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.restore()
    }
  }

  function drawShardParticles(mesh, phase, accent, elapsedMs) {
    if (!phase.chunkDetached || phase.exitProgress > 0.65) return
    const fade = 1 - phase.exitProgress * 1.4
    if (fade <= 0.01) return

    ctx.save()
    for (const p of mesh.particles) {
      const dt = (elapsedMs - ENTRANCE_TIMELINE.shatterMs - p.delayMs) / 1000
      if (dt <= 0 || dt > 1.35) continue
      const x = p.x + p.vx * dt
      const y = p.y + p.vy * dt + 0.5 * p.gravity * dt * dt
      if (y > mesh.height + 60) continue
      const alpha = Math.max(0, (1 - dt / 1.35) * fade)
      const glint = 0.45 + 0.55 * Math.abs(Math.sin(dt * 9 + p.glintPhase))

      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(x, y)
      ctx.rotate(p.rot + p.rotSpeed * dt)
      ctx.beginPath()
      tracePolygon(ctx, p.shape)
      ctx.fillStyle = p.gold
        ? `rgba(255, 224, 152, ${(0.55 + glint * 0.4).toFixed(2)})`
        : `rgba(216, 238, 255, ${(0.45 + glint * 0.48).toFixed(2)})`
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.lineWidth = 0.8
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
  }

  function drawNameplate(mesh, phase, item) {
    if (phase.titleAlpha <= 0.01) return
    const ab = mesh.apertureBounds
    const pane = mesh.pane
    const baseY = Math.min(pane.y + pane.h - 42, ab.y + ab.h + 52)
    const centerX = mesh.width * 0.5
    const slideY = (1 - Math.min(1, phase.titleAlpha * 1.3)) * 12

    ctx.save()
    ctx.globalAlpha = phase.titleAlpha
    ctx.translate(0, slideY)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // Soft dark obsidian backdrop pill behind typography for effortless legibility on any card/mat.
    const pillW = Math.min(mesh.width * 0.78, 560)
    const pillH = 74
    const bg = ctx.createRadialGradient(centerX, baseY, 10, centerX, baseY, pillW * 0.56)
    bg.addColorStop(0, 'rgba(6, 10, 17, 0.88)')
    bg.addColorStop(0.7, 'rgba(6, 10, 17, 0.62)')
    bg.addColorStop(1, 'rgba(6, 10, 17, 0)')
    ctx.fillStyle = bg
    ctx.fillRect(centerX - pillW * 0.6, baseY - pillH * 0.65, pillW * 1.2, pillH * 1.3)

    // Eyebrow: "<Player> · Commander"
    const eyebrow = `${item.playerName || 'Commander'} · Commander`.toUpperCase()
    ctx.font = `600 ${Math.max(11, Math.min(13, Math.round(mesh.width * 0.01)))}px DM, sans-serif`
    ctx.fillStyle = item.accent || '#e5bd6c'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'
    ctx.shadowBlur = 10
    ctx.fillText(eyebrow, centerX, baseY - 21, pillW - 32)

    // Commander card name in Cinzel.
    const titleSize = Math.max(22, Math.min(38, Math.round(mesh.width * 0.027)))
    ctx.font = `600 ${titleSize}px Cinzel, Georgia, serif`
    ctx.fillStyle = '#fff5dc'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)'
    ctx.shadowBlur = 18
    ctx.fillText(item.name || '', centerX, baseY + 10, pillW - 24)

    // Fine burnished gold ornament rule below title.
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
      finishActive()
      return
    }

    const mesh = active.mesh
    const artImg = active.artImg || getPicture(active.item.card)
    const accent = active.item.accent || '#e5bd6c'
    const targetPos = active.item.uid ? getCardScreenPos(active.item.uid) : null

    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cssW, cssH)

    // Layer 1: Subtle dark atmospheric veil framing the glass pane over the live 3D table.
    if (phase.backdropAlpha > 0.004) {
      const veil = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.46,
        Math.min(cssW, cssH) * 0.2,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72,
      )
      veil.addColorStop(0, `rgba(4, 7, 12, ${(0.34 * phase.backdropAlpha).toFixed(3)})`)
      veil.addColorStop(1, `rgba(3, 5, 10, ${(0.68 * phase.backdropAlpha).toFixed(3)})`)
      ctx.fillStyle = veil
      ctx.fillRect(0, 0, cssW, cssH)
    }

    // Layer 2: Revealed commander card art behind the jagged fracture cutout.
    drawRevealedArt(mesh, phase, artImg, accent, elapsedMs, targetPos)

    // Layer 3: Cracked smoked-glass sheet covering most of the screen (punched out on breakaway).
    drawCrackedGlassPane(mesh, phase, artImg, accent)

    // Layer 4: Detached falling hero chunk & companion splinters.
    drawFallingChunk(mesh, phase, artImg, accent, elapsedMs)

    // Layer 5: Glittering micro-shards tumbling from the break rim.
    drawShardParticles(mesh, phase, accent, elapsedMs)

    // Layer 6: Commander nameplate.
    drawNameplate(mesh, phase, active.item)

    ctx.restore()
    rafId = requestAnimationFrame(renderFrame)
  }

  function startNext() {
    if (!queue.length || !root || !canvas || !ctx) return
    const item = queue.shift()
    syncCanvasSize()
    const reducedMotion = prefersReducedMotion()
    const seed = hashSeed(`${item.name}|${item.playerName}|${item.uid || ''}`)
    active = {
      item,
      seed,
      mesh: buildFractureMesh(cssW, cssH, seed),
      artImg: item.artImg || getPicture(item.card) || null,
      startedAt: performance.now(),
      skipStartMs: null,
      reducedMotion,
      audioHandle: sfx?.play?.({ reducedMotion, force: Boolean(item.preview) }) || null,
    }
    root.hidden = false
    root.classList.add('active')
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
