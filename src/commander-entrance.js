// First-cast Commander entrance tracker, persisted setting, art-crop framing,
// timeline phases, and deterministic cracking-glass fracture geometry.
import { accents } from './layout.js'

export const COMMANDER_ENTRANCE_STORAGE_KEY = 'manticore:commanderEntrance'

export const ENTRANCE_TIMELINE = Object.freeze({
  impactEndMs: 220,
  crackStartMs: 140,
  crackEndMs: 780,
  loosenStartMs: 560,
  shatterMs: 780,
  chunkFallDurationMs: 880,
  titleInMs: 880,
  titleOutMs: 2040,
  exitStartMs: 2150,
  totalMs: 2850,
  reducedTotalMs: 1650,
  skipFadeMs: 160,
})

export function loadCommanderEntranceEnabled(
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
) {
  if (!storage) return true
  try {
    const raw = storage.getItem(COMMANDER_ENTRANCE_STORAGE_KEY)
    if (raw === '0' || raw === 'false') return false
    if (raw === '1' || raw === 'true') return true
    return true
  } catch {
    return true
  }
}

export function saveCommanderEntranceEnabled(
  enabled,
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
) {
  const on = Boolean(enabled)
  if (!storage) return on
  try {
    storage.setItem(COMMANDER_ENTRANCE_STORAGE_KEY, on ? '1' : '0')
  } catch {}
  return on
}

function normalizeName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
}

function playerKeyFor(game, card) {
  if (card?.ownerId != null) return `id:${card.ownerId}`
  const p = game?.players?.[card?.side]
  if (p?.id != null) return `id:${p.id}`
  if (p?.name) return `name:${normalizeName(p.name)}`
  return `side:${card?.side ?? 0}`
}

export function commanderIdentityKey(game, card) {
  const name = normalizeName(card?.name)
  if (!name) return ''
  return `${playerKeyFor(game, card)}|${name}`
}

function buildCastDescriptor(game, card, sourceCard = card) {
  const seatIndex = sourceCard?.side ?? card?.side ?? 0
  const player = game?.players?.[seatIndex] || game?.players?.[card?.side ?? 0] || null
  return {
    uid: card.uid,
    card,
    name: card.name,
    print: card.print || '',
    side: seatIndex,
    playerName: player?.name || `Seat ${seatIndex + 1}`,
    accent: accents[Math.max(0, seatIndex) % accents.length] || '#e5bd6c',
    identityKey: commanderIdentityKey(game, sourceCard || card),
  }
}

function isCastableCommanderFace(card) {
  return Boolean(
    card && card.zone === 'table' && !card.hidden && !card.faceDown && String(card.name || '').trim(),
  )
}

/**
 * Pure diff detecting cards that moved from the Command Zone (`stack`) onto
 * the Battlefield (`table`) between `prevGame` and `nextGame`.
 */
export function detectCommanderCasts(prevGame, nextGame) {
  if (!prevGame || !nextGame || !nextGame.commander) return []
  if (prevGame.key !== nextGame.key) return []
  if (nextGame.started === false) return []
  if (!prevGame.started && nextGame.started) return []
  if (prevGame.openingId && nextGame.openingId && prevGame.openingId !== nextGame.openingId) return []

  const prevByUid = new Map()
  const prevStackByIdentity = new Map()
  for (const c of prevGame.cards || []) {
    if (c?.uid != null) prevByUid.set(c.uid, c)
    if (c?.zone === 'stack' && !c.hidden && c.name) {
      const idKey = commanderIdentityKey(prevGame, c)
      if (idKey) {
        const bucket = prevStackByIdentity.get(idKey) || []
        bucket.push(c)
        prevStackByIdentity.set(idKey, bucket)
      }
    }
  }

  const nextStackCounts = new Map()
  for (const c of nextGame.cards || []) {
    if (c?.zone === 'stack' && !c.hidden && c.name) {
      const idKey = commanderIdentityKey(nextGame, c)
      if (idKey) nextStackCounts.set(idKey, (nextStackCounts.get(idKey) || 0) + 1)
    }
  }

  const casts = []
  const consumedIdentity = new Map()
  for (const c of nextGame.cards || []) {
    if (!isCastableCommanderFace(c)) continue
    const prev = prevByUid.get(c.uid)
    if (prev) {
      if (prev.zone === 'stack') {
        casts.push(buildCastDescriptor(nextGame, c, prev))
      }
      continue
    }
    // Fallback if a card uid changed while moving from stack -> table in the same update.
    const idKey = commanderIdentityKey(nextGame, c)
    if (!idKey) continue
    const prevList = prevStackByIdentity.get(idKey)
    if (!prevList?.length) continue
    const prevCount = prevList.length
    const nextCount = nextStackCounts.get(idKey) || 0
    const used = consumedIdentity.get(idKey) || 0
    if (used < prevCount - nextCount) {
      consumedIdentity.set(idKey, used + 1)
      casts.push(buildCastDescriptor(nextGame, c, prevList[used]))
    }
  }
  return casts
}

/**
 * Stateful per-game tracker ensuring each commander triggers its entrance
 * animation at most once per game (supporting partner commanders, mirror
 * matches, Practice redeals, and live game restarts).
 */
export function createCommanderTracker() {
  let sessionId = null
  const seenUids = new Set()
  const seenKeys = new Set()

  function reset(nextSessionId = null) {
    sessionId = nextSessionId
    seenUids.clear()
    seenKeys.clear()
  }

  function hasSeen(uid, identityKey) {
    if (uid != null && seenUids.has(uid)) return true
    if (identityKey && seenKeys.has(identityKey)) return true
    return false
  }

  function markSeen(uid, identityKey) {
    if (uid != null) seenUids.add(uid)
    if (identityKey) seenKeys.add(identityKey)
  }

  function observeTransition(prevGame, nextGame) {
    if (!nextGame) {
      reset(null)
      return []
    }
    const nextSession = `${nextGame.key ?? 'local'}#${nextGame.openingId ?? 0}`
    if (
      !prevGame ||
      prevGame.key !== nextGame.key ||
      nextGame.started === false ||
      (!prevGame.started && nextGame.started) ||
      (prevGame.openingId && nextGame.openingId && prevGame.openingId !== nextGame.openingId)
    ) {
      reset(nextSession)
      return []
    }
    if (sessionId !== nextSession) reset(nextSession)
    const detected = detectCommanderCasts(prevGame, nextGame)
    const fresh = []
    for (const cast of detected) {
      if (hasSeen(cast.uid, cast.identityKey)) continue
      markSeen(cast.uid, cast.identityKey)
      fresh.push(cast)
    }
    return fresh
  }

  function claimCast(game, card, fromZone = 'stack') {
    if (!game?.commander || fromZone !== 'stack') return null
    if (!isCastableCommanderFace(card)) return null
    const cast = buildCastDescriptor(game, card, card)
    if (hasSeen(cast.uid, cast.identityKey)) return null
    markSeen(cast.uid, cast.identityKey)
    return cast
  }

  return {
    reset,
    observeTransition,
    claimCast,
    seenCount: () => seenKeys.size,
  }
}

/**
 * Computes source image crop rectangle focusing on the MTG card illustration box
 * while cleanly fitting the destination reveal aperture (`cover` fit).
 */
export function computeArtCrop(imgWidth, imgHeight, destWidth, destHeight) {
  const w = Math.max(1, Number(imgWidth) || 1)
  const h = Math.max(1, Number(imgHeight) || 1)
  const dw = Math.max(1, Number(destWidth) || 1)
  const dh = Math.max(1, Number(destHeight) || 1)
  const imgAspect = w / h

  // Standard portrait MTG card (~0.71–0.74 aspect ratio): crop cleanly to the artwork window.
  let baseX = 0
  let baseY = 0
  let baseW = w
  let baseH = h
  if (imgAspect < 0.85) {
    baseX = w * 0.075
    baseY = h * 0.115
    baseW = w * 0.85
    baseH = h * 0.445
  }

  const targetAspect = dw / dh
  const baseAspect = baseW / baseH
  let sx = baseX
  let sy = baseY
  let sw = baseW
  let sh = baseH

  if (baseAspect > targetAspect) {
    sw = baseH * targetAspect
    sx = baseX + (baseW - sw) * 0.5
  } else {
    sh = baseW / targetAspect
    // Bias slightly upward so character heads/faces stay framed cleanly.
    sy = baseY + (baseH - sh) * 0.35
  }

  return {
    sx: Math.max(0, Math.min(w - 1, sx)),
    sy: Math.max(0, Math.min(h - 1, sy)),
    sw: Math.max(1, Math.min(w - sx, sw)),
    sh: Math.max(1, Math.min(h - sy, sh)),
  }
}

export function hashSeed(text) {
  let h = 2166136261 >>> 0
  const str = String(text || 'commander')
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h || 1
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function rayToRect(cx, cy, dx, dy, rect) {
  let bestT = Infinity
  if (dx > 1e-6) bestT = Math.min(bestT, (rect.x + rect.w - cx) / dx)
  else if (dx < -1e-6) bestT = Math.min(bestT, (rect.x - cx) / dx)
  if (dy > 1e-6) bestT = Math.min(bestT, (rect.y + rect.h - cy) / dy)
  else if (dy < -1e-6) bestT = Math.min(bestT, (rect.y - cy) / dy)
  return {
    x: cx + dx * bestT,
    y: cy + dy * bestT,
    t: bestT,
  }
}

function walkRectPerimeter(fromPt, toPt, rect) {
  const corners = [
    { x: rect.x + rect.w, y: rect.y }, // top-right
    { x: rect.x + rect.w, y: rect.y + rect.h }, // bottom-right
    { x: rect.x, y: rect.y + rect.h }, // bottom-left
    { x: rect.x, y: rect.y }, // top-left
  ]
  const perimeterPos = (p) => {
    const eps = 2
    if (Math.abs(p.y - rect.y) <= eps) return (p.x - rect.x) / rect.w // 0..1 top
    if (Math.abs(p.x - (rect.x + rect.w)) <= eps) return 1 + (p.y - rect.y) / rect.h // 1..2 right
    if (Math.abs(p.y - (rect.y + rect.h)) <= eps) return 2 + (rect.x + rect.w - p.x) / rect.w // 2..3 bottom
    return 3 + (rect.y + rect.h - p.y) / rect.h // 3..4 left
  }
  const start = perimeterPos(fromPt)
  const end = perimeterPos(toPt)
  const out = []
  const cornerPositions = [1, 2, 3, 4]
  let cur = start
  let target = end < start ? end + 4 : end
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 4; i++) {
      const cp = cornerPositions[i] + pass * 4
      if (cp > cur + 1e-4 && cp < target - 1e-4) {
        out.push(corners[i])
      }
    }
  }
  return out
}

/**
 * Generates deterministic cracking-glass fracture geometry for the given
 * viewport dimensions and seed:
 * - `pane`: glass sheet rectangle covering most of the screen (~88%)
 * - `impact`: focal impact coordinates
 * - `heroChunk`: central jagged polygon that detaches and falls to reveal the card art
 * - `splinters`: small edge wedges that break loose right alongside the hero chunk
 * - `cracks`: ordered polyline fracture segments with propagation windows `[startT, endT]`
 * - `outerWedges`: radial shards of the remaining glass sheet that drift outward on exit
 * - `particles`: tumbling crystalline micro-shards bursting along the break rim
 */
export function buildFractureMesh(width, height, seed = 1) {
  const W = Math.max(320, Number(width) || 1280)
  const H = Math.max(240, Number(height) || 720)
  const rng = mulberry32(typeof seed === 'number' ? seed : hashSeed(seed))

  // Glass pane covers ~88% of screen width & ~86% of screen height.
  const marginX = Math.max(20, Math.round(W * 0.055))
  const marginY = Math.max(18, Math.round(H * 0.065))
  const pane = {
    x: marginX,
    y: marginY,
    w: W - marginX * 2,
    h: H - marginY * 2,
  }

  // Hero reveal center sits slightly above exact vertical center so the nameplate
  // sits gracefully beneath the aperture.
  const cx = pane.x + pane.w * (0.5 + (rng() - 0.5) * 0.03)
  const cy = pane.y + pane.h * (0.46 + (rng() - 0.5) * 0.025)

  // Hero chunk polygon: dramatic jagged crystalline widescreen opening (~58% pane W x ~56% pane H).
  const vertexCount = 12
  const rx = pane.w * 0.305
  const ry = pane.h * 0.295
  const heroVertices = []
  const angles = []
  const angleOffset = (rng() - 0.5) * 0.14

  for (let i = 0; i < vertexCount; i++) {
    const baseAngle = angleOffset + (i / vertexCount) * Math.PI * 2
    const jitterAngle = baseAngle + (rng() - 0.5) * ((Math.PI * 2) / vertexCount) * 0.28
    // Emphasize organic crystalline facets with realistic jagged radius variation.
    const radScale = 0.87 + rng() * 0.24
    const x = clamp(cx + Math.cos(jitterAngle) * rx * radScale, pane.x + pane.w * 0.1, pane.x + pane.w * 0.9)
    const y = clamp(
      cy + Math.sin(jitterAngle) * ry * radScale,
      pane.y + pane.h * 0.08,
      pane.y + pane.h * 0.84,
    )
    heroVertices.push({ x, y, angle: jitterAngle })
    angles.push(jitterAngle)
  }

  // Sort strictly clockwise around (cx, cy) so polygon and outer wedges never self-intersect.
  heroVertices.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const v of heroVertices) {
    if (v.x < minX) minX = v.x
    if (v.x > maxX) maxX = v.x
    if (v.y < minY) minY = v.y
    if (v.y > maxY) maxY = v.y
  }
  const apertureBounds = {
    x: minX,
    y: minY,
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
  }

  // Primary radial cracks from each hero vertex out to the glass pane perimeter.
  const radialRays = []
  const cracks = []

  // First, internal stress fractures across the hero chunk face itself (from impact point to rim).
  const impact = {
    x: cx + (rng() - 0.5) * rx * 0.24,
    y: cy + (rng() - 0.5) * ry * 0.24,
  }

  for (let i = 0; i < heroVertices.length; i++) {
    const v = heroVertices[i]
    const midX = (impact.x + v.x) * 0.5 + (rng() - 0.5) * 26
    const midY = (impact.y + v.y) * 0.5 + (rng() - 0.5) * 22
    cracks.push({
      kind: 'inner',
      points: [impact, { x: midX, y: midY }, v],
      startT: 0.0 + (i % 3) * 0.03,
      endT: 0.24 + rng() * 0.12,
      width: 2.2,
    })

    // Perimeter crack around the hero chunk rim (shows the chunk fracturing free!).
    const nextV = heroVertices[(i + 1) % heroVertices.length]
    cracks.push({
      kind: 'seam',
      points: [v, nextV],
      startT: 0.24 + (i / heroVertices.length) * 0.28,
      endT: 0.42 + (i / heroVertices.length) * 0.32,
      width: 2.8,
    })

    // Primary outward fault line from hero vertex to pane border.
    const dx = v.x - cx
    const dy = v.y - cy
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const edgePt = rayToRect(v.x, v.y, ux, uy, pane)
    const segs = 3
    const pts = [v]
    const perpX = -uy
    const perpY = ux
    for (let s = 1; s < segs; s++) {
      const f = s / segs
      const jitter = (rng() - 0.5) * Math.min(pane.w, pane.h) * 0.036
      pts.push({
        x: clamp(v.x + (edgePt.x - v.x) * f + perpX * jitter, pane.x + 2, pane.x + pane.w - 2),
        y: clamp(v.y + (edgePt.y - v.y) * f + perpY * jitter, pane.y + 2, pane.y + pane.h - 2),
      })
    }
    pts.push({ x: edgePt.x, y: edgePt.y })
    radialRays.push({ vertex: v, edge: { x: edgePt.x, y: edgePt.y }, points: pts, ux, uy })

    const startT = 0.22 + rng() * 0.16
    const endT = Math.min(0.95, startT + 0.34 + rng() * 0.2)
    cracks.push({
      kind: 'primary',
      points: pts,
      startT,
      endT,
      width: 2.0,
    })

    // Add a sharp secondary fork branching off each primary crack.
    const branchAnchor = pts[1]
    const branchAngle = Math.atan2(uy, ux) + (rng() < 0.5 ? -1 : 1) * (0.35 + rng() * 0.42)
    const branchLen = Math.min(pane.w, pane.h) * (0.09 + rng() * 0.11)
    const bx = clamp(branchAnchor.x + Math.cos(branchAngle) * branchLen, pane.x + 4, pane.x + pane.w - 4)
    const by = clamp(branchAnchor.y + Math.sin(branchAngle) * branchLen, pane.y + 4, pane.y + pane.h - 4)
    cracks.push({
      kind: 'secondary',
      points: [
        branchAnchor,
        {
          x: (branchAnchor.x + bx) * 0.5 + (rng() - 0.5) * 14,
          y: (branchAnchor.y + by) * 0.5 + (rng() - 0.5) * 14,
        },
        { x: bx, y: by },
      ],
      startT: Math.min(0.75, startT + 0.18),
      endT: Math.min(0.98, endT + 0.12),
      width: 1.15,
    })
  }

  // Concentric spiderweb cross-fractures bridging neighboring primary rays.
  for (let i = 0; i < radialRays.length; i++) {
    const a = radialRays[i]
    const b = radialRays[(i + 1) % radialRays.length]
    for (const ring of [1, 2]) {
      if (ring === 2 && rng() < 0.32) continue
      const pa = a.points[ring]
      const pb = b.points[ring]
      const mid = {
        x: (pa.x + pb.x) * 0.5 + (rng() - 0.5) * 12,
        y: (pa.y + pb.y) * 0.5 + (rng() - 0.5) * 12,
      }
      cracks.push({
        kind: 'web',
        points: [pa, mid, pb],
        startT: 0.36 + ring * 0.14 + rng() * 0.1,
        endT: Math.min(0.99, 0.56 + ring * 0.15 + rng() * 0.12),
        width: ring === 1 ? 1.5 : 1.05,
      })
    }
  }

  // Outer radial wedges (partitioning the glass surrounding the hole so it parts cleanly on exit).
  const outerWedges = []
  for (let i = 0; i < radialRays.length; i++) {
    const a = radialRays[i]
    const b = radialRays[(i + 1) % radialRays.length]
    const cornerPts = walkRectPerimeter(a.edge, b.edge, pane)
    const poly = [...a.points, ...cornerPts, ...b.points.slice().reverse()]
    let wx = 0
    let wy = 0
    for (const p of poly) {
      wx += p.x
      wy += p.y
    }
    wx /= poly.length
    wy /= poly.length
    const ox = wx - cx
    const oy = wy - cy
    const ol = Math.hypot(ox, oy) || 1
    outerWedges.push({
      points: poly,
      cx: wx,
      cy: wy,
      dirX: ox / ol,
      dirY: oy / ol,
      spin: (rng() - 0.5) * 0.34,
      delay: rng() * 0.14,
      tintShift: (rng() - 0.5) * 0.06,
    })
  }

  // Companion edge splinters that peel off the hero rim just as the main chunk breaks free.
  const splinters = []
  const splinterCount = 4
  for (let s = 0; s < splinterCount; s++) {
    const idx = Math.floor((s * heroVertices.length) / splinterCount + rng() * 2) % heroVertices.length
    const v0 = heroVertices[idx]
    const v1 = heroVertices[(idx + 1) % heroVertices.length]
    const ray = radialRays[idx]
    const tip = ray.points[1]
    const outX = (v0.x + tip.x) * 0.5
    const outY = (v0.y + tip.y) * 0.5
    const pts = [v0, { x: v0.x + (v1.x - v0.x) * 0.58, y: v0.y + (v1.y - v0.y) * 0.58 }, { x: outX, y: outY }]
    const scx = (pts[0].x + pts[1].x + pts[2].x) / 3
    const scy = (pts[0].y + pts[1].y + pts[2].y) / 3
    splinters.push({
      points: pts,
      cx: scx,
      cy: scy,
      vx: (scx - cx) * (0.42 + rng() * 0.35),
      vy: -80 - rng() * 110,
      gravity: 1650 + rng() * 550,
      rotSpeed: (rng() < 0.5 ? -1 : 1) * (2.4 + rng() * 2.8),
      delayMs: rng() * 45,
    })
  }

  // Micro glass shard particles bursting around the hero seam on shatter.
  const particles = []
  const particleCount = 42
  for (let i = 0; i < particleCount; i++) {
    const edgeIdx = i % heroVertices.length
    const v0 = heroVertices[edgeIdx]
    const v1 = heroVertices[(edgeIdx + 1) % heroVertices.length]
    const t = rng()
    const px = v0.x + (v1.x - v0.x) * t + (rng() - 0.5) * 14
    const py = v0.y + (v1.y - v0.y) * t + (rng() - 0.5) * 14
    const outDx = px - cx
    const outDy = py - cy
    const outLen = Math.hypot(outDx, outDy) || 1
    const size = 4 + rng() * 14
    const sides = rng() < 0.55 ? 3 : 4
    const shape = []
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + rng() * 0.5
      const r = size * (0.55 + rng() * 0.55)
      shape.push({ x: Math.cos(a) * r, y: Math.sin(a) * r })
    }
    particles.push({
      x: px,
      y: py,
      vx: (outDx / outLen) * (70 + rng() * 220) + (rng() - 0.5) * 90,
      vy: (outDy / outLen) * (40 + rng() * 140) - (80 + rng() * 170),
      gravity: 1250 + rng() * 900,
      rot: rng() * Math.PI * 2,
      rotSpeed: (rng() - 0.5) * 12,
      delayMs: rng() * 75,
      shape,
      glintPhase: rng() * Math.PI * 2,
      gold: rng() < 0.32,
    })
  }

  return {
    width: W,
    height: H,
    pane,
    impact,
    heroChunk: {
      points: heroVertices,
      cx: apertureBounds.cx,
      cy: apertureBounds.cy,
      vx: (rng() - 0.5) * 90,
      vy: -88,
      gravity: 1540,
      rotSpeed: (rng() < 0.5 ? -1 : 1) * (0.68 + rng() * 0.36),
      tiltAxis: rng() < 0.5 ? 1 : -1,
    },
    apertureBounds,
    cracks,
    outerWedges,
    splinters,
    particles,
  }
}

/**
 * Pure timeline evaluator returning normalized phase weights for a given
 * elapsed duration in milliseconds.
 */
export function evaluateEntrancePhase(elapsedMs, { reducedMotion = false, skipElapsedMs = null } = {}) {
  const T = ENTRANCE_TIMELINE
  const t = Math.max(0, Number(elapsedMs) || 0)

  if (skipElapsedMs != null) {
    const sp = clamp(skipElapsedMs / T.skipFadeMs, 0, 1)
    return {
      paneIn: 1,
      impactFlash: 0,
      crackProgress: 1,
      loosenShake: 0,
      chunkDetached: true,
      chunkFall: 1,
      artReveal: 1,
      titleAlpha: 1 - sp,
      exitProgress: smoothstep(0, 1, sp),
      backdropAlpha: 1 - sp,
      done: sp >= 1,
    }
  }

  if (reducedMotion) {
    const enter = smoothstep(0, 260, t)
    const exit = smoothstep(T.reducedTotalMs - 420, T.reducedTotalMs, t)
    const titleAlpha =
      smoothstep(140, 340, t) * (1 - smoothstep(T.reducedTotalMs - 460, T.reducedTotalMs - 140, t))
    return {
      paneIn: enter,
      impactFlash: 0,
      crackProgress: 1,
      loosenShake: 0,
      chunkDetached: true,
      chunkFall: 1,
      artReveal: enter,
      titleAlpha,
      exitProgress: exit,
      backdropAlpha: enter * (1 - exit),
      done: t >= T.reducedTotalMs,
    }
  }

  const paneIn = smoothstep(0, T.impactEndMs, t)
  const impactFlash = t < 240 ? Math.sin(clamp(t / 240, 0, 1) * Math.PI) : 0
  const crackProgress = smoothstep(T.crackStartMs, T.crackEndMs, t)
  const loosenShake =
    t >= T.loosenStartMs && t < T.shatterMs ? smoothstep(T.loosenStartMs, T.shatterMs, t) : 0
  const chunkDetached = t >= T.shatterMs
  const chunkFall = chunkDetached ? clamp((t - T.shatterMs) / T.chunkFallDurationMs, 0, 1) : 0
  const artReveal = chunkDetached ? smoothstep(T.shatterMs, T.shatterMs + 220, t) : 0
  const titleAlpha =
    smoothstep(T.titleInMs, T.titleInMs + 260, t) * (1 - smoothstep(T.titleOutMs, T.exitStartMs + 180, t))
  const exitProgress = smoothstep(T.exitStartMs, T.totalMs, t)
  const backdropAlpha = paneIn * (1 - exitProgress)

  return {
    paneIn,
    impactFlash,
    crackProgress,
    loosenShake,
    chunkDetached,
    chunkFall,
    artReveal,
    titleAlpha,
    exitProgress,
    backdropAlpha,
    done: t >= T.totalMs,
  }
}
