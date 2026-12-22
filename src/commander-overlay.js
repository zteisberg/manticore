import { landingLight, glow, cutEdge, drawNameplate, drawFaults, drawCinders } from './commander-reveal.js'
import { commanderGlass } from './commander-glass.js'
import {
  ENTRANCE_TIMELINE,
  buildFractureMesh,
  illustrationCrop,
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
    const w = Math.max(1, Math.round(rect?.width || window.innerWidth || canvas.clientWidth || 1280))
    const h = Math.max(1, Math.round(rect?.height || window.innerHeight || canvas.clientHeight || 720))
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
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
    active.audioHandle?.stop?.(60)
    glass.release()
    active = null
    if (queue.length && canPlayNow()) {
      startNext()
      return
    }
    queue.length = 0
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
    if (active?.reducedMotion) return true
    if (!phase.chunkDetached) return false
    return elapsedMs >= ENTRANCE_TIMELINE.shatterMs + chunk.detachDelayMs
  }

  function drawRevealedArt(mesh, phase, detachedChunks, artImg, accent, elapsedMs, targetPos) {
    if (!detachedChunks.length) return
    const ab = mesh.apertureBounds
    const exit = phase.exitProgress
    const still = active.reducedMotion
    const age = still ? 1 : Math.max(0, (elapsedMs - ENTRANCE_TIMELINE.shatterMs) * 0.001)
    const alpha = still ? phase.artReveal * (1 - exit) : 1 - exit ** (targetPos ? 5 : 1)
    if (alpha < 0.002) return
    const radius = targetPos?.axisX ? Math.hypot(targetPos.axisX.x, targetPos.axisX.y) : ab.w * 0.11
    const endScale = targetPos ? Math.min(0.48, (radius * 1.45) / ab.w) : 0.91
    const scale = still ? 1 : 1 + (phase.anticipation ?? 0) * 0.036 - exit * (1 - endScale)
    const x = ab.cx + (!still && targetPos ? (targetPos.x - ab.cx) * exit : 0)
    const arc = still || !targetPos ? 0 : Math.sin(exit * Math.PI) * cssH * 0.06
    const y = ab.cy + (!still && targetPos ? (targetPos.y - ab.cy) * exit : 0) - arc
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    ctx.translate(-ab.cx, -ab.cy)
    const open = detachedChunks.length === mesh.chunks.length
    ctx.save()
    ctx.beginPath()
    if (open) tracePolygon(ctx, mesh.aperture)
    else for (const ch of detachedChunks) tracePolygon(ctx, ch.points)
    ctx.clip()
    ctx.fillStyle = '#080c16'
    ctx.fillRect(ab.x, ab.y, ab.w, ab.h)
    const img = artImg?.atlas || artImg
    const dims = imageDimensions(img)
    if (dims) {
      const zoom = still ? 1 : 1 + 0.081 * Math.exp(-age * 3.9)
      const crop = artImg.atlas
        ? illustrationCrop(artImg, ab.w, ab.h)
        : computeArtCrop(dims.w, dims.h, ab.w, ab.h)
      const w = ab.w * zoom,
        h = ab.h * zoom
      ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, ab.cx - w / 2, ab.cy - h / 2, w, h)
    } else {
      glow(ctx, ab.cx, ab.cy, ab.w * 0.65, accent, 0.61)
    }
    // Recess the illustration behind the broken plane without washing out
    // the middle of the image or casting a straight edge across it.
    ctx.save()
    ctx.translate(ab.cx, ab.cy)
    ctx.scale(ab.w, ab.h)
    const shade = ctx.createRadialGradient(0, 0, 0.26, 0, 0, 0.69)
    shade.addColorStop(0, '#05091400')
    shade.addColorStop(0.56, '#0509142f')
    shade.addColorStop(1, '#020412ec')
    ctx.fillStyle = shade
    ctx.fillRect(-0.5, -0.5, 1, 1)
    ctx.restore()
    ctx.restore()
    if (open) {
      cutEdge(ctx, mesh, accent, age)
    }
    ctx.restore()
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

  function renderFrame(now) {
    rafId = 0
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

    // Fade what was actually on screen. Rebuilding a skipped frame as a
    // completed reveal briefly exposed the art even during the first crack.
    if (skipElapsedMs != null) {
      canvas.style.opacity = String(phase.backdropAlpha)
      rafId = requestAnimationFrame(renderFrame)
      return
    }
    const mesh = active.mesh
    const artImg = active.artImg || getPicture(active.item.card)
    const accent = active.item.accent || '#e5bd6c'
    const pos =
      active.item.uid != null && phase.exitProgress > 0 && !active.reducedMotion
        ? getCardScreenPos(active.item.uid)
        : null
    const targetPos = pos && { ...pos, x: pos.x - originX, y: pos.y - originY }
    if (phase.landing >= 0 && !active.landed) {
      active.landed = true
      if (targetPos && !active.item.preview) onLand(active.item.uid)
    }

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

    if (!active.reducedMotion) {
      const hasGlass =
        elapsedMs > ENTRANCE_TIMELINE.shatterMs + 1360 || glass.draw(ctx, active, phase, elapsedMs, dpr)
      if (!hasGlass) drawAttachedChunkRefractions(mesh, phase, attachedChunks, active.boardSnap, accent)
      drawFaults(ctx, mesh, phase, detachedIds, accent)
      drawCinders(ctx, mesh, phase, (elapsedMs - ENTRANCE_TIMELINE.shatterMs) * 0.001, accent)
      if (targetPos) landingLight(ctx, targetPos, phase.landing, accent)
      if (!hasGlass) {
        drawFallingChunks(mesh, phase, detachedChunks, active.boardSnap, accent, elapsedMs)
        drawShardParticles(mesh, phase, elapsedMs)
      }
    }
    drawNameplate(ctx, mesh, phase, active.item, active.reducedMotion)

    ctx.restore()
    rafId = requestAnimationFrame(renderFrame)
  }

  function startNext() {
    if (!queue.length || !root || !canvas || !ctx) return
    const item = queue.shift()
    const full = Boolean(isFullscreenMode())
    root.classList.toggle('full', full)
    canvas.style.opacity = ''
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
      skipStartMs: null,
      reducedMotion,
    }
    // Prepare the context, geometry, shader and board texture before starting
    // either clock. Slow first use must not swallow the first few cracks.
    if (!reducedMotion) glass.prime(active, dpr)
    active.startedAt = performance.now()
    active.audioHandle = sfx?.play?.({
      reducedMotion,
      force: Boolean(item.preview),
      hasTarget: item.uid != null,
    })
    onActiveChange(true)
    rafId = requestAnimationFrame(renderFrame)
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
