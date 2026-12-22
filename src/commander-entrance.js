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
  titleInMs: 1110,
  titleOutMs: 2160,
  exitStartMs: 2240,
  landMs: 2680,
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

// The built-in cards have the full illustration available in an atlas.
// Frame the subject directly instead of cropping a portrait card twice.
export function illustrationCrop(tile, width, height) {
  const ratio = width / height
  const sw = Math.min(tile.sw, ratio * tile.sh)
  const sh = Math.min(tile.sh, tile.sw / ratio)
  const focus = [0.32, 0.29, 0.27, 0.37, 0.34, 0.39, 0.41, 0.48][tile.index] ?? 0.42
  return {
    sx: tile.sx + (tile.sw - sw) / 2,
    sy: tile.sy + clamp(tile.sh * focus - sh / 2, 0, tile.sh - sh),
    sw,
    sh,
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

// Build the aperture and the pieces from the same vertices. Each radial
// fault meets the next at a different distance from the point of impact.
// The shared sides also drive the fracture animation and the lit cut edge.
export function buildFractureMesh(width, height, seed = 1) {
  const W = Math.max(1, width || 1280),
    H = Math.max(1, height || 720)
  const rng = mulberry32(typeof seed === 'number' ? seed : hashSeed(seed))
  const cx = W / 2,
    cy = H * 0.445
  // Protect the subject on narrow displays and leave room for the title.
  const rx = Math.min(0.43 * W, H * 0.472),
    ry = Math.min(H * 0.329, rx * 0.9)
  const unit = Math.min(W, H)
  const impact = { x: cx + (rng() - 0.5) * rx * 0.2, y: cy + (rng() - 0.5) * ry * 0.22 }
  const count = 17 + Math.floor(rng() * 4)
  const edges = new Map(),
    vertices = new Map(),
    chunks = [],
    outerRing = [],
    sectors = [],
    cracks = []
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  const point = (angle, r) => {
    const x = Math.cos(angle),
      y = Math.sin(angle)
    // A broken, broad opening with longer glancing cuts at the corners.
    const k = r / Math.pow(x ** 4 + y ** 4, 0.25)
    return { x: cx + x * rx * k, y: cy + y * ry * k }
  }
  const offset = rng() * 0.33
  for (let i = 0; i < count; i++) {
    const a = offset + ((i + (rng() - 0.5) * 0.56) * Math.PI * 2) / count
    const tip = point(a, 0.96 + rng() * 0.09)
    const middle = lerp(impact, tip, 0.25 + rng() * 0.46)
    const origin = lerp(impact, tip, 0.025 + rng() * 0.061)
    sectors.push({ a, tip, middle, origin })
  }
  function add(points) {
    const id = chunks.length
    const x = points.reduce((s, p) => s + p.x, 0) / points.length
    const y = points.reduce((s, p) => s + p.y, 0) / points.length
    const angle = Math.atan2(y - impact.y, x - impact.x)
    const radial = Math.hypot((x - impact.x) / rx, (y - impact.y) / ry)
    const speed = unit * (0.55 + rng() * 0.84)
    const sign = rng() < 0.5 ? 1 : -1
    const piece = {
      id,
      isCore: id === 0,
      points,
      cx: x,
      cy: y,
      detachDelayMs: id === 0 ? 0 : Math.round(radial * 108 + 4 + rng() * 62),
      refractX: (rng() - 0.5) * unit * 0.016,
      refractY: (rng() - 0.5) * unit * 0.016,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed * 0.85 - unit * (0.14 + 0.24 * rng()),
      gravity: unit * (2.6 + rng() * 1.5),
      rotSpeed: sign * (0.6 + rng() * 3),
      pitchSpeed: sign * (3.2 + rng() * 6),
      tintShift: (rng() - 0.5) * 0.16,
    }
    chunks.push(piece)
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length]
      for (const v of [a, b]) if (!vertices.has(v)) vertices.set(v, vertices.size)
      const key = [vertices.get(a), vertices.get(b)].sort((a, b) => a - b).join(':')
      if (!edges.has(key)) edges.set(key, { a, b, chunkIds: [] })
      edges.get(key).chunkIds.push(id)
    }
  }
  add(sectors.map((s) => s.origin))
  for (let i = 0; i < count; i++) {
    const s = sectors[i],
      n = sectors[(i + 1) % count]
    const end = n.a + (i === count - 1 ? Math.PI * 2 : 0)
    const notch = point(s.a + (end - s.a) * (0.28 + rng() * 0.46), 0.865 + 0.136 * rng())
    outerRing.push(s.tip, notch)
    add([s.origin, s.middle, n.middle, n.origin])
    if (rng() < 0.58) {
      add([s.middle, s.tip, notch])
      add([s.middle, notch, n.tip, n.middle])
    } else add([s.middle, s.tip, notch, n.tip, n.middle])
    cracks.push({
      kind: 'core',
      chunkIds: [0],
      points: [impact, s.origin],
      startT: 0,
      endT: 0.025 + rng() * 0.042,
      width: 1.4,
      taper: false,
    })
  }
  const distance = (p) => Math.hypot((p.x - impact.x) / rx, (p.y - impact.y) / ry)
  for (const { a, b, chunkIds } of edges.values()) {
    const rim = chunkIds.length === 1,
      inner = chunkIds.includes(0)
    const near = distance(a) < distance(b) ? a : b,
      far = near === a ? b : a
    const startT = distance(near) * 0.48 + 0.09 * rng()
    cracks.push({
      kind: rim ? 'rimSeam' : inner ? 'coreSeam' : 'spoke',
      chunkIds,
      points: [near, far],
      startT,
      endT: startT + 0.04 + 0.31 * Math.hypot((a.x - b.x) / rx, (a.y - b.y) / ry),
      width: 0.68 + rng() * 1.37,
      taper: false,
    })
  }
  const bounds = { x: 0, y: 0, w: W, h: H }
  // Let some rays run well beyond the break, with secondary forks. Stop
  // short of the screen edge so that their tips taper away naturally.
  for (const { tip, a } of sectors) {
    const dx = tip.x - impact.x,
      dy = tip.y - impact.y,
      len = Math.hypot(dx, dy)
    const ux = dx / len,
      uy = dy / len
    const reach = rayToRect(tip.x, tip.y, ux, uy, bounds).t * (0.48 + 0.49 * rng())
    const points = [tip],
      startT = 0.5 + 0.12 * rng()
    for (let j = 1; j <= 6; j++) {
      const d = (j * reach) / 6
      const bend = (rng() - 0.5) * Math.min(reach * 0.12, unit * 0.031)
      points.push({ x: clamp(tip.x + ux * d - uy * bend, 0, W), y: clamp(tip.y + uy * d + ux * bend, 0, H) })
    }
    cracks.push({
      kind: 'outer',
      points,
      startT,
      endT: startT + 0.3 + rng() * 0.08,
      width: 1.2 + rng(),
      taper: true,
    })
    for (const j of [1, 3]) {
      const p = points[j],
        angle = a + (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.72)
      const vx = Math.cos(angle),
        vy = Math.sin(angle)
      const span = Math.min(unit * (0.047 + rng() * 0.12), rayToRect(p.x, p.y, vx, vy, bounds).t * 0.82)
      const end = { x: p.x + vx * span, y: p.y + vy * span }
      const mid = lerp(p, end, 0.47)
      mid.y += span * (rng() - 0.5) * 0.24
      cracks.push({
        kind: 'branch',
        points: [p, mid, end],
        startT: startT + 0.053 * j,
        endT: startT + 0.36,
        width: 0.7 + rng() * 0.55,
        taper: true,
      })
    }
  }
  const xs = outerRing.map((p) => p.x),
    ys = outerRing.map((p) => p.y)
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y
  const apertureBounds = { x, y, w, h, cx: x + w / 2, cy: y + h / 2 }
  // Micro glass shards bursting from the breaking chunk seams.
  const particles = []
  const particleCount = 86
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
    const size = unit * (0.002 + rng() ** 2 * 0.017)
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
      vx: (outDx / outLen) * unit * (0.25 + rng() * 1.05) + (rng() - 0.5) * 85,
      vy: (outDy / outLen) * unit * (0.35 + rng() * 0.71) - unit * (0.18 + rng() * 0.42),
      gravity: unit * (1.9 + rng() * 1.1),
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
  // Brief anticipation, then an accelerating dive and 240 ms of follow-through.
  const anticipation = Math.sin(Math.PI * clamp((t - T.titleOutMs) / 220))
  const travel = clamp((t - T.exitStartMs) / (T.landMs - T.exitStartMs))
  const exitProgress = travel * travel * (2 - travel)
  const landing = (t - T.landMs) / (T.totalMs - T.landMs)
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
    anticipation,
    landing,
    backdropAlpha,
    done: t >= T.totalMs,
  }
}
