// First-cast Commander entrance tracker, persisted setting, art-crop framing,
// timeline phases, and deterministic cracking-glass fracture geometry.
import { accents } from './layout.js'

export const COMMANDER_ENTRANCE_STORAGE_KEY = 'manticore:commanderEntrance'

export const ENTRANCE_TIMELINE = Object.freeze({
  impactEndMs: 180,
  crackStartMs: 60,
  crackEndMs: 840,
  loosenStartMs: 560,
  shatterMs: 840,
  chunkFallDurationMs: 960,
  titleInMs: 980,
  titleOutMs: 2160,
  exitStartMs: 2240,
  totalMs: 2920,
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

/**
 * Generates deterministic viewport-shattering glass fracture geometry directly
 * over the battlefield (no rectangular frame):
 * - `impact`: focal stress point near the center of the battlefield
 * - `aperture`: outer jagged 12-vertex shattered hole polygon
 * - `chunks`: 7 interlocking watertight polygons (1 core + 6 surrounding slabs)
 *   whose union equals `aperture`; each breaks loose in a staggered cascade
 * - `cracks`: organic spiderweb & outward cracks tapering out naturally across
 *   the battlefield without hitting an artificial rectangular border
 * - `particles`: tumbling glass & battlefield micro-shards bursting along seams
 */
export function buildFractureMesh(width, height, seed = 1) {
  const W = Math.max(320, Number(width) || 1280)
  const H = Math.max(240, Number(height) || 720)
  const rng = mulberry32(typeof seed === 'number' ? seed : hashSeed(seed))

  // Impact epicenter near the center of the battlefield, slightly above vertical center.
  const cx = W * (0.5 + (rng() - 0.5) * 0.04)
  const cy = H * (0.46 + (rng() - 0.5) * 0.035)
  const impact = { x: cx, y: cy }

  // Inner 6-gon (Chunk #0: core impact chunk that pops loose first).
  const coreCount = 6
  const coreRx = W * 0.115
  const coreRy = H * 0.125
  const angleOffset = (rng() - 0.5) * 0.25
  const innerAngles = []
  const innerRing = []

  for (let i = 0; i < coreCount; i++) {
    const a = angleOffset + (i / coreCount) * Math.PI * 2 + (rng() - 0.5) * 0.18
    innerAngles.push(a)
    const rScale = 0.82 + rng() * 0.34
    innerRing.push({
      x: clamp(cx + Math.cos(a) * coreRx * rScale, W * 0.12, W * 0.88),
      y: clamp(cy + Math.sin(a) * coreRy * rScale, H * 0.12, H * 0.82),
    })
  }

  // Outer 12-gon (jagged shattered aperture covering ~62% W x ~64% H of the battlefield).
  const outerRx = W * 0.32
  const outerRy = H * 0.325
  const outerRing = []
  for (let i = 0; i < coreCount; i++) {
    const a0 = innerAngles[i]
    const aNext = i + 1 < coreCount ? innerAngles[i + 1] : innerAngles[0] + Math.PI * 2
    const aMid = (a0 + aNext) * 0.5 + (rng() - 0.5) * 0.12

    const r0 = 0.88 + rng() * 0.26
    outerRing.push({
      x: clamp(cx + Math.cos(a0) * outerRx * r0, W * 0.08, W * 0.92),
      y: clamp(cy + Math.sin(a0) * outerRy * r0, H * 0.06, H * 0.84),
    })

    const rMid = 0.84 + rng() * 0.28
    outerRing.push({
      x: clamp(cx + Math.cos(aMid) * outerRx * rMid, W * 0.08, W * 0.92),
      y: clamp(cy + Math.sin(aMid) * outerRy * rMid, H * 0.06, H * 0.84),
    })
  }

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const v of outerRing) {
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

  function centroid(pts) {
    let x = 0
    let y = 0
    for (const p of pts) {
      x += p.x
      y += p.y
    }
    return { x: x / pts.length, y: y / pts.length }
  }

  // Build 7 interlocking watertight chunks (Chunk 0 = core, Chunks 1..6 = surrounding slabs).
  const chunks = []
  const coreCenter = centroid(innerRing)
  chunks.push({
    id: 0,
    isCore: true,
    points: innerRing,
    cx: coreCenter.x,
    cy: coreCenter.y,
    detachDelayMs: 0,
    refractX: (rng() - 0.5) * 4.2,
    refractY: (rng() - 0.5) * 4.2,
    vx: (rng() - 0.5) * 110,
    vy: -120 - rng() * 50,
    gravity: 1750 + rng() * 250,
    rotSpeed: (rng() < 0.5 ? -1 : 1) * (1.2 + rng() * 0.8),
    pitchSpeed: 1.9 + rng() * 0.7,
    tintShift: (rng() - 0.5) * 0.09,
  })

  // Randomize surrounding chunk fall order so the battlefield shatters organically, not clockwise.
  const order = [0, 1, 2, 3, 4, 5]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const rankBySlice = new Array(coreCount)
  order.forEach((sliceIdx, rank) => {
    rankBySlice[sliceIdx] = rank
  })

  for (let k = 0; k < coreCount; k++) {
    const nextK = (k + 1) % coreCount
    const pts = [
      innerRing[k],
      outerRing[k * 2],
      outerRing[k * 2 + 1],
      outerRing[(k * 2 + 2) % outerRing.length],
      innerRing[nextK],
    ]
    const c = centroid(pts)
    const ox = c.x - cx
    const oy = c.y - cy
    const ol = Math.hypot(ox, oy) || 1
    const rank = rankBySlice[k]
    chunks.push({
      id: k + 1,
      isCore: false,
      points: pts,
      cx: c.x,
      cy: c.y,
      detachDelayMs: 42 + rank * 38 + Math.round(rng() * 14),
      refractX: (ox / ol) * (1.8 + rng() * 2.4),
      refractY: (oy / ol) * (1.8 + rng() * 2.4),
      vx: (ox / ol) * (85 + rng() * 115) + (rng() - 0.5) * 45,
      vy: (oy / ol) * 45 - (75 + rng() * 85),
      gravity: 1580 + rng() * 440,
      rotSpeed: (ox >= 0 ? 1 : -1) * (0.75 + rng() * 0.85),
      pitchSpeed: 1.45 + rng() * 0.75,
      tintShift: (rng() - 0.5) * 0.08,
    })
  }

  // Progressive cracks forming directly on the battlefield (gradually spreading outward & tapering out).
  const cracks = []
  const screenRect = { x: 0, y: 0, w: W, h: H }

  // 1. Impact hairline spokes across the core chunk (earliest cracks: 0.0 -> 0.25).
  for (let i = 0; i < coreCount; i++) {
    const v = innerRing[i]
    const mid = {
      x: (impact.x + v.x) * 0.5 + (rng() - 0.5) * 14,
      y: (impact.y + v.y) * 0.5 + (rng() - 0.5) * 14,
    }
    cracks.push({
      kind: 'core',
      chunkIds: [0],
      points: [impact, mid, v],
      startT: (i % 3) * 0.025,
      endT: 0.22 + rng() * 0.1,
      width: 1.9,
      taper: false,
    })
    // Core perimeter cracks (separating core chunk from surrounding slabs).
    const nextV = innerRing[(i + 1) % coreCount]
    cracks.push({
      kind: 'coreSeam',
      chunkIds: [0, i + 1],
      points: [v, nextV],
      startT: 0.18 + (i / coreCount) * 0.16,
      endT: 0.36 + (i / coreCount) * 0.16,
      width: 2.1,
      taper: false,
    })
    // Inter-chunk spoke cracks from innerRing[i] -> outerRing[i*2].
    const ov = outerRing[i * 2]
    cracks.push({
      kind: 'spoke',
      chunkIds: [i + 1, ((i + coreCount - 1) % coreCount) + 1],
      points: [v, ov],
      startT: 0.24 + rng() * 0.14,
      endT: 0.52 + rng() * 0.14,
      width: 2.0,
      taper: false,
    })
  }

  // 2. Outer aperture perimeter cracks (freeing chunks 1..6 from the surrounding battlefield).
  for (let i = 0; i < outerRing.length; i++) {
    const a = outerRing[i]
    const b = outerRing[(i + 1) % outerRing.length]
    const ownerChunk = Math.floor(i / 2) + 1
    cracks.push({
      kind: 'rimSeam',
      chunkIds: [ownerChunk],
      points: [a, b],
      startT: 0.44 + (i / outerRing.length) * 0.22,
      endT: 0.68 + (i / outerRing.length) * 0.24,
      width: 2.15,
      taper: false,
    })
  }

  // 3. Organic radiating outer cracks extending into the surrounding battlefield
  //    and tapering naturally to hair-thin vanishing points (NO rectangle border!).
  const outerRays = []
  for (let i = 0; i < outerRing.length; i++) {
    const v = outerRing[i]
    const dx = v.x - cx
    const dy = v.y - cy
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const toEdge = rayToRect(v.x, v.y, ux, uy, screenRect)
    // Stop naturally 40%..78% of the way to the viewport edge so cracks vanish organically on the board.
    const reach = toEdge.t * (0.4 + rng() * 0.38)
    const segs = 4
    const pts = [v]
    const perpX = -uy
    const perpY = ux
    for (let s = 1; s <= segs; s++) {
      const f = s / segs
      const jitter = (rng() - 0.5) * Math.min(W, H) * 0.032 * (1 - f * 0.35)
      pts.push({
        x: clamp(v.x + ux * reach * f + perpX * jitter, 6, W - 6),
        y: clamp(v.y + uy * reach * f + perpY * jitter, 6, H - 6),
      })
    }
    outerRays.push({ vertex: v, points: pts, ux, uy })

    const startT = 0.46 + rng() * 0.18
    const endT = Math.min(0.96, startT + 0.28 + rng() * 0.14)
    cracks.push({
      kind: 'outer',
      points: pts,
      startT,
      endT,
      width: 1.85,
      taper: true,
    })

    // Organic fine branching hairline off each outer ray.
    const anchor = pts[1]
    const branchAngle = Math.atan2(uy, ux) + (rng() < 0.5 ? -1 : 1) * (0.34 + rng() * 0.44)
    const branchLen = Math.min(W, H) * (0.075 + rng() * 0.095)
    const bx = clamp(anchor.x + Math.cos(branchAngle) * branchLen, 8, W - 8)
    const by = clamp(anchor.y + Math.sin(branchAngle) * branchLen, 8, H - 8)
    cracks.push({
      kind: 'branch',
      points: [
        anchor,
        {
          x: (anchor.x + bx) * 0.5 + (rng() - 0.5) * 10,
          y: (anchor.y + by) * 0.5 + (rng() - 0.5) * 10,
        },
        { x: bx, y: by },
      ],
      startT: Math.min(0.76, startT + 0.14),
      endT: Math.min(0.99, endT + 0.08),
      width: 1.15,
      taper: true,
    })
  }

  // 4. Partial spiderweb cross-fractures near the shattered rim (only ~60% of pairs for natural asymmetry).
  for (let i = 0; i < outerRays.length; i++) {
    if (rng() < 0.38) continue
    const a = outerRays[i]
    const b = outerRays[(i + 1) % outerRays.length]
    const pa = a.points[1]
    const pb = b.points[1]
    const mid = {
      x: (pa.x + pb.x) * 0.5 + (rng() - 0.5) * 10,
      y: (pa.y + pb.y) * 0.5 + (rng() - 0.5) * 10,
    }
    cracks.push({
      kind: 'web',
      points: [pa, mid, pb],
      startT: 0.62 + rng() * 0.16,
      endT: Math.min(0.99, 0.82 + rng() * 0.16),
      width: 1.1,
      taper: false,
    })
  }

  // Micro glass shards bursting from the breaking chunk seams.
  const particles = []
  const particleCount = 46
  for (let i = 0; i < particleCount; i++) {
    const chunk = chunks[i % chunks.length]
    const edgeIdx = Math.floor(rng() * chunk.points.length)
    const v0 = chunk.points[edgeIdx]
    const v1 = chunk.points[(edgeIdx + 1) % chunk.points.length]
    const t = rng()
    const px = v0.x + (v1.x - v0.x) * t + (rng() - 0.5) * 10
    const py = v0.y + (v1.y - v0.y) * t + (rng() - 0.5) * 10
    const outDx = px - cx
    const outDy = py - cy
    const outLen = Math.hypot(outDx, outDy) || 1
    const size = 4 + rng() * 13
    const sides = rng() < 0.6 ? 3 : 4
    const shape = []
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + rng() * 0.55
      const r = size * (0.55 + rng() * 0.55)
      shape.push({ x: Math.cos(a) * r, y: Math.sin(a) * r })
    }
    particles.push({
      x: px,
      y: py,
      vx: (outDx / outLen) * (65 + rng() * 210) + (rng() - 0.5) * 85,
      vy: (outDy / outLen) * (35 + rng() * 130) - (85 + rng() * 175),
      gravity: 1300 + rng() * 880,
      rot: rng() * Math.PI * 2,
      rotSpeed: (rng() - 0.5) * 13,
      delayMs: chunk.detachDelayMs + rng() * 55,
      shape,
      glintPhase: rng() * Math.PI * 2,
      gold: rng() < 0.28,
    })
  }

  return {
    width: W,
    height: H,
    impact,
    aperture: outerRing,
    apertureBounds,
    chunks,
    cracks,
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
