import { frameBudget } from './frame-budget.js'
import { waterReflections } from './reflections.js'
import { arrival, cardSparks } from './card-sparks.js'
import { tableImpact, travel, turnCard, lean } from './card-motion.js'
import { cardSurface } from './card-surface.js'
import { createBloom, cardStencil } from './bloom.js'
import * as T from 'three'
import {
  layout,
  needsHandScreen,
  accents,
  seatAt,
  seatFrame,
  seatPileSpots,
  handDropZ,
  boardCenterZ,
  battlefieldFrame,
  battlefieldExpandTarget,
  fieldGridWidth,
  boardFootprint,
  summaryFocus,
  dropTargetAt,
} from './layout.js'
import { LAND_ROW, shouldAutoPlaceLand } from './land-zone.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  illustrationTile,
  cardBack,
  face,
  image,
  label,
  annotationLabel,
  texture,
  halo,
  surface,
  mesh,
  radiance,
} from './paint.js'
import { cardAnnotation } from './annotation.js'
import { sceneSetting, targeting, discard } from './setting.js'
import { playmats, loadPlaymat } from './playmats.js'
import { shouldUseCustomSleeve, loadSleeveScope, normalizeSleeveScope } from './sleeves.js'
import {
  playerArrowCurve,
  cursorArrowCurve,
  drawPlayerArrow,
  drawArrowOriginGlow,
  hitTestPolyline,
  hitTestPlayerArrow,
} from './arrows.js'
import { bindTableInput } from './table-input.js'
import { tableCardBadgePt } from './card-stats.js'
import { canDragTableCard } from './card-moves.js'

const W = 1.62,
  H = 2.265,
  pi = Math.PI
const body = new RoundedBoxGeometry(W, 0.055, H, 2, 0.026)
const quad = new T.Shape()
quad.moveTo(-W / 2 + 0.093, -H / 2)
for (let i = 0; i < 4; i++) {
  // Quarter arcs, starting at the lower right and walking counterclockwise.
  const cx = [1, 1, -1, -1][i] * (W / 2 - 0.09),
    cy = [-1, 1, 1, -1][i] * (H / 2 - 0.09)
  quad.absarc(cx, cy, 0.09, ((i - 1) * pi) / 2, (i * pi) / 2, false)
}
const faceGeo = new T.ShapeGeometry(quad, 5),
  pos = faceGeo.getAttribute('position')
for (let i = 0; i < pos.count; i++)
  faceGeo.attributes.uv.setXY(i, pos.getX(i) / W + 0.5, pos.getY(i) / H + 0.5)
const shadowMap = halo(true)
// Match the sleeve outline. Bake the penumbra once and share it among
// settled cards, keeping the broad drop shadow for cards in flight.
function sleeveShadow() {
  const ctx = surface(192, 256)
  ctx.fillStyle = 'white'
  ctx.filter = 'blur(6px)'
  ctx.beginPath()
  ctx.roundRect(15, 15, 162, 226, 10)
  ctx.fill()
  return texture(ctx)
}
const contactMap = sleeveShadow()
const tablePlane = new T.Plane(new T.Vector3(0, 1, 0), 0)
const origin = new T.Vector3()
const cameraModes = [
  ['Table', 0.48, 0],
  ['Overhead', 0.023, 0],
  ['Cinematic', 0.83, -0.21],
]
const ease = (a, b, s) => a + (b - a) * s
const clamp = T.MathUtils.clamp
export async function tabletop(canvas, events) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    stencil: !matchMedia('(pointer: coarse)').matches,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.AgXToneMapping
  renderer.toneMappingExposure = 1.08
  const bloom = createBloom(renderer),
    water = waterReflections(renderer)
  const budget = frameBudget(renderer.getContext(), !!bloom)
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) {
      budget.dispose()
      bloom?.dispose()
      water.dispose()
    }
  })
  let detailed = false
  function renderTable() {
    water.render(scene, camera, room.water, detailed, budget.postScale)
    const glow = bloom && (room.hasBloom || arcs.size || previewArc)
    const useDepth = glow || (detailed && room.hasScenery)
    if (useDepth) bloom.prepare(scene, camera, room.setDepth, budget.postScale)
    renderer.render(scene, camera)
    if (useDepth) bloom.composite(camera, !!glow)
  }
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.5, 140)
  scene.background = new T.Color(0x091117)
  const impact = tableImpact()
  const sparks = cardSparks(scene)
  let pileCounts = new Map()
  const room = sceneSetting(scene, boardCenterZ(2))
  let playmat = loadPlaymat()
  const [art, portraits] = await Promise.all([
    image('atlas.webp'),
    image('portraits.webp'),
    image('seats.webp'),
    room.select(playmat).catch(() => {
      playmat = playmats[0]
      return room.select(playmat)
    }),
  ])
  const tiles = []
  let seats = []
  let footprint = []
  let summarySeat = null
  const projected = new T.Vector3()
  const projectSeat = ({ x, z }) => projected.set(x, 0, z).project(camera)
  // Tint shared masks on the mesh so passing the turn never repaints a canvas.
  function tileMap(active, wide = false) {
    const w = wide ? 1600 : 1000
    const h = wide ? 500 : 650
    const ctx = surface(w, h)
    ctx.fillStyle = '#ffffff09'
    ctx.beginPath()
    ctx.roundRect(10, 10, w - 20, h - 20, 43)
    ctx.fill()
    if (active) {
      // A dark keyline keeps the luminous rim distinct on pale playmats.
      ctx.strokeStyle = '#091117b0'
      ctx.lineWidth = 13
      ctx.stroke()
      ctx.shadowColor = 'white'
      ctx.shadowBlur = 24
      ctx.lineWidth = 8
      ctx.strokeStyle = 'white'
      ctx.stroke()
      ctx.shadowBlur = 10
    }
    ctx.lineWidth = active ? 6 : 2
    ctx.strokeStyle = active ? 'white' : '#ffffff82'
    ctx.stroke()
    ctx.lineWidth = active ? 5 : 4
    ctx.strokeStyle = 'white'
    const inset = active ? 25 : 10
    for (const x of [1, -1])
      for (const y of [1, -1]) {
        ctx.save()
        ctx.translate(x > 0 ? 0 : w, y > 0 ? 0 : h)
        ctx.scale(x, y)
        ctx.beginPath()
        ctx.moveTo(134, inset)
        ctx.arcTo(inset, inset, inset, 108, 53 - inset)
        ctx.lineTo(inset, 108)
        ctx.stroke()
        ctx.restore()
      }
    return texture(ctx)
  }
  const idleTile = tileMap(false)
  const turnTile = tileMap(true)
  const wideTurnTile = tileMap(true, true)
  function tile(i) {
    const m = mesh(
      scene,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        color: accents[i % accents.length],
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    m.rotation.x = -pi / 2
    tiles[i] = m
    return m
  }
  const cards = new Map(),
    maps = new Map(),
    arcs = new Map(),
    selectedUids = new Set(),
    ray = new T.Raycaster()
  const selectionBoxEl = document.getElementById('selectionBox')
  const dropBadgeEl = document.getElementById('dropBadge')
  const playersEl = document.getElementById('players')
  const arrowOverlay = document.getElementById('arrowOverlay')
  const arrowCtx = arrowOverlay?.getContext('2d') || null
  const arrowProj = new T.Vector3()
  const arrowHitProj = new T.Vector3()
  let playerArrows = []
  let previewPlayerArrow = null
  let attachSourceUid = null
  let attachCursor = null
  let lastClientPointer = null
  let hoveredArrow = null
  let arrowHoverSide = null
  let arrowHoverColor = ''
  let dropHoverSide = null
  let overlayHasContent = false
  const dropHighlight = (() => {
    const ctx = surface(512, 320)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.roundRect(10, 10, 492, 300, 26)
    ctx.fill()
    ctx.stroke()
    const m = mesh(
      scene,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: texture(ctx),
        color: 0xffd27e,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        toneMapped: false,
      }),
      0,
      0.022,
      0,
    )
    m.rotation.x = -pi / 2
    m.visible = false
    return m
  })()
  const expandEdgeGlow = (() => {
    const w = 256
    const h = 512
    const ex = w * 0.72
    const ctx = surface(w, h)
    // Soft luminous wash fading inward across the edge and slightly outward.
    const wash = ctx.createLinearGradient(0, 0, w, 0)
    wash.addColorStop(0, 'rgba(255, 255, 255, 0)')
    wash.addColorStop(0.4, 'rgba(255, 255, 255, 0.18)')
    wash.addColorStop(0.72, 'rgba(255, 255, 255, 0.68)')
    wash.addColorStop(0.88, 'rgba(255, 255, 255, 0.28)')
    wash.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = wash
    ctx.fillRect(0, 18, w, h - 36)
    // Feather top and bottom ends so the edge glow blends smoothly into the frame corners.
    ctx.save()
    ctx.globalCompositeOperation = 'destination-in'
    const mask = ctx.createLinearGradient(0, 0, 0, h)
    mask.addColorStop(0, 'rgba(255, 255, 255, 0)')
    mask.addColorStop(0.08, 'rgba(255, 255, 255, 1)')
    mask.addColorStop(0.92, 'rgba(255, 255, 255, 1)')
    mask.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = mask
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
    // Dark keyline behind the luminous border keeps it readable on bright playmats.
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const drawEdge = () => {
      ctx.beginPath()
      ctx.moveTo(ex - 26, 30)
      ctx.quadraticCurveTo(ex, 30, ex, 56)
      ctx.lineTo(ex, h - 56)
      ctx.quadraticCurveTo(ex, h - 30, ex - 26, h - 30)
    }
    ctx.strokeStyle = 'rgba(9, 17, 23, 0.52)'
    ctx.lineWidth = 14
    drawEdge()
    ctx.stroke()
    ctx.save()
    ctx.shadowColor = 'white'
    ctx.shadowBlur = 24
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)'
    ctx.lineWidth = 7
    drawEdge()
    ctx.stroke()
    ctx.shadowBlur = 10
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 4
    drawEdge()
    ctx.stroke()
    ctx.restore()
    const m = mesh(
      scene,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: texture(ctx),
        color: 0xffe08e,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        toneMapped: false,
      }),
      0,
      0.028,
      0,
    )
    m.rotation.x = -pi / 2
    m.visible = false
    return m
  })()
  const expandRowCue = (() => {
    const s = 256
    const c = s / 2
    const ctx = surface(s, s)
    const bloom = ctx.createRadialGradient(c, c, 6, c, c, 114)
    bloom.addColorStop(0, 'rgba(255, 255, 255, 0.72)')
    bloom.addColorStop(0.42, 'rgba(255, 255, 255, 0.28)')
    bloom.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = bloom
    ctx.fillRect(0, 0, s, s)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const drawChevrons = () => {
      ctx.beginPath()
      for (const ox of [-14, 16]) {
        ctx.moveTo(c + ox - 16, c - 26)
        ctx.lineTo(c + ox + 12, c)
        ctx.lineTo(c + ox - 16, c + 26)
      }
    }
    ctx.strokeStyle = 'rgba(9, 17, 23, 0.65)'
    ctx.lineWidth = 15
    drawChevrons()
    ctx.stroke()
    ctx.save()
    ctx.shadowColor = 'white'
    ctx.shadowBlur = 14
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 7
    drawChevrons()
    ctx.stroke()
    ctx.restore()
    const m = mesh(
      scene,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: texture(ctx),
        color: 0xffe08e,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        toneMapped: false,
      }),
      0,
      0.031,
      0,
    )
    m.rotation.x = -pi / 2
    m.visible = false
    return m
  })()
  const selectable = (card) =>
    Boolean(
      events.editable() &&
      card.side === 0 &&
      (card.zone === 'table' || card.zone === 'hand' || card.zone === 'stack'),
    )
  function selectedCards() {
    const out = []
    for (const uid of selectedUids) {
      const n = cards.get(uid)
      if (n && selectable(n.card)) out.push(n.card)
    }
    return out
  }
  function clearSelection() {
    if (!selectedUids.size) return
    selectedUids.clear()
    events.select?.([])
  }
  function hideSelectionBox() {
    if (selectionBoxEl) selectionBoxEl.hidden = true
  }
  function updateSelectionBox(x1, y1, x2, y2, additive, baseSet) {
    const left = Math.min(x1, x2)
    const right = Math.max(x1, x2)
    const top = Math.min(y1, y2)
    const bottom = Math.max(y1, y2)
    if (selectionBoxEl) {
      selectionBoxEl.hidden = false
      selectionBoxEl.style.left = left + 'px'
      selectionBoxEl.style.top = top + 'px'
      selectionBoxEl.style.width = right - left + 'px'
      selectionBoxEl.style.height = bottom - top + 'px'
    }
    selectedUids.clear()
    if (additive && baseSet) {
      for (const uid of baseSet) selectedUids.add(uid)
    }
    const rect = canvas.getBoundingClientRect()
    const proj = new T.Vector3()
    for (const [uid, n] of cards) {
      if (!n.group.visible || !selectable(n.card)) continue
      proj.copy(n.group.position).project(camera)
      if (proj.z < -1 || proj.z > 1) continue
      const sx = rect.left + (proj.x * 0.5 + 0.5) * rect.width
      const sy = rect.top + (-proj.y * 0.5 + 0.5) * rect.height
      if (sx >= left && sx <= right && sy >= top && sy <= bottom) {
        selectedUids.add(uid)
      }
    }
    events.select?.(selectedCards())
  }
  const back = texture(cardBack())
  let customSleeve = null
  let sleeveScope = loadSleeveScope()
  const reducedMotion =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false }
  function backMapFor(card) {
    return customSleeve && shouldUseCustomSleeve(card, game, sleeveScope) ? customSleeve.texture : back
  }
  function refreshCardBacks() {
    for (const n of cards.values()) {
      if (!n.card) continue
      const nextMap = getMap(n.card)
      if (n.front.material.map !== nextMap) {
        n.front.material.map = nextMap
        n.front.material.needsUpdate = true
      }
    }
    if (!deckDrag.active) {
      deckDrag.front.material.map = backMapFor({ side: 0, zone: 'deck', hidden: true })
      deckDrag.front.material.needsUpdate = true
    }
  }
  const deckDrag = (() => {
    const group = new T.Group()
    group.visible = false
    scene.add(group)
    const shell = mesh(
      group,
      body,
      new T.MeshStandardMaterial({ color: 0x211c22, metalness: 0.25, roughness: 0.46 }),
    )
    shell.castShadow = true
    const front = mesh(
      group,
      faceGeo,
      new T.MeshBasicMaterial({ map: back, ...cardStencil, toneMapped: false }),
      0,
      0.031,
    )
    front.rotation.x = -pi / 2
    const aura = mesh(group, faceGeo, new T.MeshBasicMaterial({ color: 0xffdda0, toneMapped: false }))
    aura.rotation.x = -pi / 2
    aura.scale.set(1.047, 1.034, 1)
    const shadow = mesh(
      scene,
      new T.PlaneGeometry(2.8, 3.55),
      new T.MeshBasicMaterial({
        map: shadowMap,
        color: 0x000000,
        transparent: true,
        opacity: 0.91,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    shadow.rotation.x = -pi / 2
    shadow.visible = false
    return { group, front, shadow, active: false }
  })()
  function clearDeckDrag() {
    deckDrag.group.visible = false
    deckDrag.shadow.visible = false
    deckDrag.active = false
  }
  const cameraState = { pitch: 0.48, yaw: 0, zoom: 1, x: 0, z: 0 },
    goal = { ...cameraState }
  let mode = 0,
    hover,
    drag,
    lastDeckDrop = null,
    previewArc = null,
    playmatEnabled = events.playmatGrid !== false,
    playmatMesh = null,
    playmatKey = '',
    lastClick = null,
    hasScene = false,
    game,
    frameTime = performance.now(),
    now = 0
  function setArrowHoverPlayer(side, colorHex = '') {
    if (arrowHoverSide === side && arrowHoverColor === colorHex) {
      if (side != null && playersEl) {
        const box = playersEl.querySelector(`.player[data-side="${side}"]`)
        if (box && !box.classList.contains('arrow-target')) {
          box.classList.add('arrow-target')
          box.style.setProperty('--arrow-color', colorHex || '#eb4040')
        }
      }
      return
    }
    if (playersEl) {
      for (const box of playersEl.querySelectorAll('.player.arrow-target')) {
        box.classList.remove('arrow-target')
        box.style.removeProperty('--arrow-color')
      }
      if (side != null) {
        const box = playersEl.querySelector(`.player[data-side="${side}"]`)
        if (box) {
          box.classList.add('arrow-target')
          box.style.setProperty('--arrow-color', colorHex || '#eb4040')
        }
      }
    }
    arrowHoverSide = side
    arrowHoverColor = colorHex
  }
  function clearPreviewArc() {
    if (previewArc) {
      discard(previewArc)
      previewArc = null
    }
    previewPlayerArrow = null
    setArrowHoverPlayer(null)
  }
  const isValidAttachTarget = (card) =>
    Boolean(attachSourceUid != null && card && card.zone === 'table' && card.uid !== attachSourceUid)
  function setAttachSource(uid, point = null) {
    attachSourceUid = uid ?? null
    if (attachSourceUid == null) {
      attachCursor = null
    } else if (point) {
      attachCursor = point.pointerType === 'touch' ? null : { x: point.x, y: point.y }
    } else if (lastClientPointer) {
      attachCursor = { ...lastClientPointer }
    } else {
      attachCursor = null
    }
    if (attachSourceUid != null) {
      hoveredArrow = null
      canvas.style.cursor = 'crosshair'
    } else {
      if (!drag) canvas.style.cursor = hover || hoveredArrow ? 'pointer' : 'grab'
      drawPlayerArrows()
    }
  }
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    lastClientPointer = { x: e.clientX, y: e.clientY }
    if (attachSourceUid != null) attachCursor = { x: e.clientX, y: e.clientY }
  })
  function setDropFeedback(target, clientX = 0, clientY = 0, dragged = [], point = null) {
    const count = dragged.length || 1
    const sourceSide = dragged[0]?.side ?? 0
    const show = target?.zone === 'table' && target.side !== sourceSide
    const nextSide = show ? target.side : null
    if (dropHoverSide !== nextSide) {
      if (playersEl) {
        for (const box of playersEl.querySelectorAll('.player.drop-target')) {
          box.classList.remove('drop-target')
        }
        if (nextSide != null) {
          playersEl.querySelector(`.player[data-side="${nextSide}"]`)?.classList.add('drop-target')
        }
      }
      dropHoverSide = nextSide
    }
    const board = events.boardLayout()
    const excludeUids = dragged.length
      ? new Set(dragged.map((c) => c.uid).filter((uid) => uid != null))
      : null
    const rawExpand =
      events.live() && target?.zone === 'table' && point && dragged.length
        ? battlefieldExpandTarget(game, target.side, point, board, excludeUids)
        : null
    const expand =
      rawExpand &&
      dragged.some(
        (card) =>
          rawExpand.gy === LAND_ROW || !shouldAutoPlaceLand(card, 'table', { meta: events.cardMeta?.(card) }),
      )
        ? rawExpand
        : null
    if (expand) {
      const edgeTint = show ? accents[target.side % accents.length] : '#ffe08e'
      const glowW = 1.4 * expand.scale
      const glowH = expand.frame.halfH * 2 + 0.24 * expand.scale
      expandEdgeGlow.material.color.set(edgeTint)
      expandEdgeGlow.position.set(expand.edgeX - 0.22 * glowW, 0.028, expand.frame.z)
      expandEdgeGlow.scale.set(glowW, glowH, 1)
      expandEdgeGlow.visible = true
      expandRowCue.material.color.set(edgeTint)
      expandRowCue.userData.baseX = expand.edgeX + 0.26 * expand.scale
      expandRowCue.userData.scale = expand.scale
      expandRowCue.position.set(expandRowCue.userData.baseX, 0.031, expand.rowZ)
      expandRowCue.scale.set(0.95 * expand.scale, 1.2 * expand.scale, 1)
      expandRowCue.visible = true
    } else {
      expandEdgeGlow.visible = false
      expandRowCue.visible = false
    }
    if (!show) {
      dropHighlight.visible = false
      if (dropBadgeEl) dropBadgeEl.hidden = true
      return
    }
    const tint = accents[target.side % accents.length]
    const total = Math.max(2, game.players.length)
    const seat = seatAt(target.side, total)
    dropHighlight.material.color.set(tint)
    const frame = battlefieldFrame(seat, target.side, total, board)
    dropHighlight.position.set(frame.x, 0.022, frame.z)
    dropHighlight.scale.set(frame.halfW * 2, frame.halfH * 2, 1)
    dropHighlight.visible = true
    if (dropBadgeEl) {
      const playerName = game.players[target.side]?.name || `Seat ${target.side + 1}`
      const prefix = count > 1 ? `${count} cards → ` : '→ '
      dropBadgeEl.textContent = `${prefix}${playerName}’s battlefield`
      dropBadgeEl.style.setProperty('--drop-tint', tint)
      dropBadgeEl.hidden = false
      const pad = 12
      const rect = dropBadgeEl.getBoundingClientRect()
      const left = clamp(clientX + 16, pad, Math.max(pad, window.innerWidth - rect.width - pad))
      const top = clamp(
        clientY - rect.height - 16,
        pad,
        Math.max(pad, window.innerHeight - rect.height - pad),
      )
      dropBadgeEl.style.left = left + 'px'
      dropBadgeEl.style.top = top + 'px'
    }
  }
  function arrowColorFor(e) {
    if (e.ctrlKey || e.metaKey) return { r: 245, g: 205, b: 54, hex: '#f5cd36' }
    if (e.altKey) return { r: 64, g: 165, b: 255, hex: '#40a5ff' }
    if (e.shiftKey) return { r: 64, g: 215, b: 105, hex: '#40d769' }
    return { r: 235, g: 64, b: 64, hex: '#eb4040' }
  }
  function inRect(rect, x, y, pad = 0) {
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      x >= rect.left - pad &&
      x <= rect.right + pad &&
      y >= rect.top - pad &&
      y <= rect.bottom + pad
    )
  }
  function playerSideAt(x, y) {
    if (playersEl) {
      // Compact rows are contiguous. Use the exact hit below for those so
      // padding cannot steal a target from the next row or a scrolled list.
      for (const box of playersEl.querySelectorAll(':scope > .player')) {
        const portrait = box.querySelector('.portrait')
        if (portrait && inRect(portrait.getBoundingClientRect(), x, y, 10)) return Number(box.dataset.side)
        const name = box.querySelector('.name')
        if (name && inRect(name.getBoundingClientRect(), x, y, 4)) return Number(box.dataset.side)
        const nums = box.querySelector('.numbers')
        if (nums && inRect(nums.getBoundingClientRect(), x, y, 4)) return Number(box.dataset.side)
      }
    }
    for (const el of document.elementsFromPoint(x, y)) {
      const box = el.closest?.('.player[data-side]')
      if (box) return Number(box.dataset.side)
    }
    return null
  }
  function syncOverlaySize() {
    if (!arrowOverlay || !arrowCtx) return null
    const width = arrowOverlay.clientWidth
    const height = arrowOverlay.clientHeight
    if (!width || !height) return null
    const scale = Math.min(2, window.devicePixelRatio * 1.24)
    const targetW = Math.max(1, Math.round(width * scale))
    const targetH = Math.max(1, Math.round(height * scale))
    if (arrowOverlay.width !== targetW || arrowOverlay.height !== targetH) {
      arrowOverlay.width = targetW
      arrowOverlay.height = targetH
    }
    arrowCtx.setTransform(scale, 0, 0, scale, 0, 0)
    return { width, height }
  }
  function resolvePlayerArrowGeometry() {
    if (!arrowOverlay) return null
    const overlayRect = arrowOverlay.getBoundingClientRect()
    const canvasRect = canvas.getBoundingClientRect()
    if (!overlayRect.width || !overlayRect.height || !canvasRect.width || !canvasRect.height) return null
    const px = clamp(overlayRect.height / 860, 0.68, 1.32)
    const portraitCache = new Map()
    const getPortrait = (side) => {
      if (portraitCache.has(side)) return portraitCache.get(side)
      const box = playersEl?.querySelector(`.player[data-side="${side}"]`)
      const el = box?.querySelector('.portrait')
      if (!box || !el) {
        portraitCache.set(side, null)
        return null
      }
      const r = el.getBoundingClientRect()
      const summary = box.closest('.seat-summary')?.getBoundingClientRect()
      if (!r.width || !r.height || (summary && (r.bottom <= summary.top || r.top >= summary.bottom))) {
        portraitCache.set(side, null)
        return null
      }
      const info = {
        cx: r.left - overlayRect.left + r.width * 0.5,
        cy: r.top - overlayRect.top + r.height * 0.5,
        r: Math.max(r.width, r.height) * 0.5,
        rightEdge: r.left + r.width / 2 > overlayRect.left + overlayRect.width / 2,
      }
      portraitCache.set(side, info)
      return info
    }
    const projectNode = (node) => {
      if (!node) return null
      arrowProj.copy(node.group.position)
      arrowProj.y += 0.22
      arrowProj.project(camera)
      if (arrowProj.z < -1 || arrowProj.z > 1) return null
      return {
        x: canvasRect.left - overlayRect.left + (arrowProj.x * 0.5 + 0.5) * canvasRect.width,
        y: canvasRect.top - overlayRect.top + (-arrowProj.y * 0.5 + 0.5) * canvasRect.height,
      }
    }
    return { overlayRect, px, getPortrait, projectNode }
  }
  const canDeleteArrow = (a) =>
    Boolean(a && events.editable() && (events.canDeleteArrow ? events.canDeleteArrow(a) : true))
  function hitTestPlayerArrows(clientX, clientY) {
    if (!playerArrows.length || !events.editable()) return null
    const geom = resolvePlayerArrowGeometry()
    if (!geom) return null
    const pt = { x: clientX - geom.overlayRect.left, y: clientY - geom.overlayRect.top }
    let best = null
    for (const a of playerArrows) {
      if (!canDeleteArrow(a.arrow)) continue
      const start = geom.projectNode(cards.get(a.from))
      const portrait = geom.getPortrait(a.side)
      if (!start || !portrait) continue
      const curve = playerArrowCurve(start, portrait, { px: geom.px })
      if (!curve) continue
      const dist = hitTestPlayerArrow(pt, curve, { px: geom.px })
      if (dist != null && (!best || dist < best.dist)) best = { arrow: a.arrow, kind: 'player', dist }
    }
    return best
  }
  function hitTest3dArrows(clientX, clientY, cardHit = null) {
    if (!arcs.size || !events.editable()) return null
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const pt = { x: clientX - rect.left, y: clientY - rect.top }
    const px = clamp(rect.height / 860, 0.72, 1.32)
    const threshold = 13 * px
    let cardNdcZ = Infinity
    if (cardHit?.node?.docked && cardHit.point) {
      arrowHitProj.copy(cardHit.point).project(camera)
      cardNdcZ = arrowHitProj.z
    }
    let best = null
    for (const arc of arcs.values()) {
      const arrow = (arc.userData.arrows || []).find(canDeleteArrow)
      if (!arrow || !arc.userData.curve) continue
      const pts = []
      const steps = 20
      for (let i = 0; i <= steps; i++) {
        arrowHitProj.copy(arc.userData.curve.getPoint(i / steps)).project(camera)
        if (arrowHitProj.z < -1 || arrowHitProj.z > 1) continue
        pts.push({
          x: (arrowHitProj.x * 0.5 + 0.5) * rect.width,
          y: (-arrowHitProj.y * 0.5 + 0.5) * rect.height,
          z: arrowHitProj.z,
        })
      }
      if (arc.userData.tip) {
        arrowHitProj.copy(arc.userData.tip).project(camera)
        if (arrowHitProj.z >= -1 && arrowHitProj.z <= 1) {
          pts.push({
            x: (arrowHitProj.x * 0.5 + 0.5) * rect.width,
            y: (-arrowHitProj.y * 0.5 + 0.5) * rect.height,
            z: arrowHitProj.z,
          })
        }
      }
      const hit = hitTestPolyline(pt, pts, threshold)
      if (!hit) continue
      if (cardHit?.node?.docked && hit.z > cardNdcZ) continue
      if (!best || hit.dist < best.dist - 1 || (Math.abs(hit.dist - best.dist) <= 1 && hit.z < best.z)) {
        best = { arrow, arc, kind: '3d', dist: hit.dist, z: hit.z }
      }
    }
    return best
  }
  function hitArrow(e, cardHit = null) {
    return hitTestPlayerArrows(e.clientX, e.clientY) || hitTest3dArrows(e.clientX, e.clientY, cardHit)
  }
  function drawPlayerArrows() {
    if (!arrowOverlay || !arrowCtx) return
    const attachNode = attachSourceUid != null ? cards.get(attachSourceUid) : null
    const hasAttachArrow = Boolean(
      attachNode && attachNode.group.visible && attachNode.card?.zone === 'table' && attachCursor,
    )
    const hasArrows = playerArrows.length > 0 || Boolean(previewPlayerArrow) || hasAttachArrow
    if (!hasArrows) {
      if (overlayHasContent) {
        arrowCtx.setTransform(1, 0, 0, 1, 0, 0)
        arrowCtx.clearRect(0, 0, arrowOverlay.width, arrowOverlay.height)
        overlayHasContent = false
      }
      return
    }
    const size = syncOverlaySize()
    if (!size) return
    arrowCtx.clearRect(0, 0, size.width, size.height)
    const geom = resolvePlayerArrowGeometry()
    if (!geom) return
    let drew = false
    for (const a of playerArrows) {
      const start = geom.projectNode(cards.get(a.from))
      const portrait = geom.getPortrait(a.side)
      if (!start || !portrait) continue
      const curve = playerArrowCurve(start, portrait, { px: geom.px })
      if (!curve) continue
      drawPlayerArrow(arrowCtx, curve, a.color, now, geom.px, {
        highlighted: hoveredArrow != null && a.arrow === hoveredArrow,
      })
      drew = true
    }
    if (previewPlayerArrow) {
      setArrowHoverPlayer(previewPlayerArrow.side, previewPlayerArrow.color)
      const start = geom.projectNode(previewPlayerArrow.node)
      const portrait = geom.getPortrait(previewPlayerArrow.side)
      if (start && portrait) {
        const curve = playerArrowCurve(start, portrait, { px: geom.px })
        if (curve) {
          drawPlayerArrow(arrowCtx, curve, previewPlayerArrow.color, now, geom.px)
          drew = true
        }
      }
    }
    if (hasAttachArrow) {
      const start = geom.projectNode(attachNode)
      if (start) {
        const cursorPt = {
          x: attachCursor.x - geom.overlayRect.left,
          y: attachCursor.y - geom.overlayRect.top,
        }
        const onValidTarget = isValidAttachTarget(hover?.card)
        const color = onValidTarget ? '#67e5ca' : '#f5cd56'
        const curve = cursorArrowCurve(start, cursorPt, { px: geom.px })
        if (curve) {
          drawPlayerArrow(arrowCtx, curve, color, reducedMotion.matches ? 0 : now, geom.px, {
            highlighted: onValidTarget,
          })
          drew = true
        } else {
          drawArrowOriginGlow(arrowCtx, start.x, start.y, color, geom.px)
          drew = true
        }
      }
    }
    overlayHasContent = drew
  }
  const setHover = (node) => {
    if (hover === node) return
    hover = node
    events.hover?.(node?.card || null)
  }
  const mouse = new T.Vector2()
  const renderScale = () => budget.scale(window.devicePixelRatio)
  const sortBar = document.getElementById('handSortBar')
  let handInset = 0,
    compactHand = false,
    handCount = 0
  function fitHand() {
    if (events.publicDisplay) return
    compactHand = needsHandScreen(canvas.clientWidth, canvas.clientHeight, handCount)
    document.getElementById('hud').classList.toggle('compact-hand', compactHand)
  }
  let podDistance = 0
  // Header, footer and preview can resize the canvas without a window resize.
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas
    if (!width || !height) return
    camera.aspect = width / height
    fitHand()
    const bar = sortBar?.getBoundingClientRect()
    handInset =
      bar?.width && bar.left < width / 2 + 0.42 * height
        ? Math.max(0, canvas.getBoundingClientRect().bottom - bar.top) / height
        : 0
    // The two outside command zones span about 20 table units. Keep them
    // inside the portrait controls even with the preview drawer open.
    const gutter = parseFloat(getComputedStyle(canvas).getPropertyValue('--seat-gutter')) || 0
    podDistance =
      gutter && width > 2 * gutter
        ? (10 * height) / ((width - 2 * gutter) * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))
        : 0
    renderer.setDrawingBufferSize(width, height, renderScale())
    camera.updateProjectionMatrix()
    syncOverlaySize()
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  if (sortBar) observer.observe(sortBar)
  function reset(preset = 0) {
    mode = preset % cameraModes.length
    const [name, pitch, yaw] = cameraModes[mode]
    Object.assign(goal, { pitch, yaw, zoom: 1, x: 0, z: 0 })
    events.camera(name)
  }
  const unresolved = new Map()
  function schedulePictureRetry(id, card, map, attempt) {
    const entry = unresolved.get(id)
    if (!entry || entry.map !== map || maps.get(id) !== map || attempt >= 2) return
    clearTimeout(entry.retryTimer)
    entry.retryTimer = setTimeout(
      () => {
        const cur = unresolved.get(id)
        if (!cur || cur.map !== map || maps.get(id) !== map) return
        unresolved.delete(id)
        requestPicture(id, card, map, attempt + 1)
      },
      16000 * (attempt + 1),
    )
  }
  function requestPicture(id, card, map, attempt = 0) {
    if (unresolved.has(id)) return
    unresolved.set(id, { card, map, retryTimer: null })
    window.trice
      .picture(card.name, card.print || '')
      .then(async (url) => {
        if (maps.get(id) !== map) {
          const cur = unresolved.get(id)
          if (cur) clearTimeout(cur.retryTimer)
          unresolved.delete(id)
          return
        }
        if (!url) {
          schedulePictureRetry(id, card, map, attempt)
          return
        }
        const img = await image(url)
        if (maps.get(id) !== map) return
        const cur = unresolved.get(id)
        if (cur) clearTimeout(cur.retryTimer)
        map.dispose()
        map.image = img
        map.needsUpdate = true
        unresolved.delete(id)
        events.art?.(card, img)
      })
      .catch(() => {
        schedulePictureRetry(id, card, map, attempt)
      })
  }
  window.trice.onRefresh(() => {
    for (const [id, entry] of [...unresolved]) {
      clearTimeout(entry.retryTimer)
      unresolved.delete(id)
      if (maps.has(id)) requestPicture(id, entry.card, entry.map)
    }
  })
  function getMap(card, revealPeeked = false) {
    if (card.hidden && !(revealPeeked && card.peeked && card.name)) return backMapFor(card)
    const id = JSON.stringify([card.art, card.name, card.print, card.pt, card.type, card.tint])
    if (!maps.has(id)) {
      const map = texture(face(card, art, portraits))
      maps.set(id, map)
      if (card.art == null && card.name && window.trice?.picture) {
        requestPicture(id, card, map)
      }
    }
    return maps.get(id)
  }
  function create(card) {
    const group = new T.Group()
    scene.add(group)
    const shell = mesh(
      group,
      body,
      new T.MeshStandardMaterial({ color: 0x211c22, metalness: 0.25, roughness: 0.46 }),
    )
    shell.castShadow = true
    const front = mesh(group, faceGeo, cardSurface(getMap(card), room.keyPosition), 0, 0.031)
    front.rotation.x = -pi / 2
    const shadow = mesh(
      scene,
      new T.PlaneGeometry(2.8, 3.55),
      new T.MeshBasicMaterial({
        map: shadowMap,
        color: 0x000000,
        transparent: true,
        opacity: 0.91,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    shadow.rotation.x = -pi / 2
    const aura = mesh(group, faceGeo, new T.MeshBasicMaterial({ color: 0xffe3a6, toneMapped: false }))
    aura.rotation.x = -pi / 2
    aura.scale.set(1.047, 1.034, 1)
    aura.visible = false
    const node = {
      group,
      front,
      shadow,
      shell,
      aura,
      badges: [],
      spark: radiance(group, 0x7effee, 2.86, 0, 0.15, 0, 0),
    }
    front.userData.node = node
    cards.set(card.uid, node)
    return node
  }
  function updateBadges(node, card) {
    const { badges, group } = node
    const info = card.hidden ? {} : card.counters || {}
    const amounts = Object.entries(info).filter(([, n]) => n)
    const stats = tableCardBadgePt(card, events.cardMeta?.(card) || null)
    const note = cardAnnotation(card)
    const marker = card.zone === 'deck' || ['grave', 'rfg'].includes(card.zone)
    const deckMode =
      card.zone === 'deck'
        ? card.alwaysRevealTopCard
          ? 'REVEALED'
          : card.alwaysLookAtTopCard
            ? 'PRIVATE'
            : ''
        : ''
    const peeked = card.zone === 'table' && card.faceDown && card.peeked ? 'PEEKED' : ''
    const hash = JSON.stringify([amounts, stats, note, marker && card.count, deckMode, peeked])
    if (node.hash === hash) return
    node.hash = hash
    for (const b of badges) {
      b.material.map.dispose()
      discard(b)
    }
    badges.length = 0
    const placeBadge = (map, x, z, width, height) => {
      const m = mesh(
        group,
        new T.PlaneGeometry(width, height),
        new T.MeshBasicMaterial({
          map,
          ...cardStencil,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
        x,
        0.074,
        z,
      )
      m.rotation.x = -pi / 2
      badges.push(m)
    }
    const add = (s, col, x, z, size, round = false) =>
      placeBadge(label(s, col, round), x, z, size * (round ? 1.2 : 2.66), size)
    if (note) {
      const badge = annotationLabel(note)
      placeBadge(badge.map, 0, 0.34, badge.width, badge.height)
    }
    if (marker) add(String(card.count), '#d9ba80', 0, 1.08, 0.42, true)
    if (deckMode) add(deckMode, deckMode === 'REVEALED' ? '#f3c96b' : '#7ce8d8', 0, -1.04, 0.3)
    if (peeked) add(peeked, '#7ce8d8', 0, -1.04, 0.28)
    if (stats) add(stats, '#e7d39f', 0.51, 1.03, 0.36)
    amounts.slice(0, 4).forEach(([key, n], index) =>
      add(
        String(n),
        ['#fc7e60', '#98f296', '#71baff', '#dfb1ff'][key] || '#fedd95',
        // Leave the annotation clear by putting extra counters in the upper left.
        note && index >= 2 ? -0.64 : 0.64,
        -0.92 + (note ? index % 2 : index) * 0.48,
        0.51,
        true,
      ),
    )
  }
  function drawDiamond(ctx, x, y, r) {
    ctx.beginPath()
    ctx.moveTo(x, y - r)
    ctx.lineTo(x + r, y)
    ctx.lineTo(x, y + r)
    ctx.lineTo(x - r, y)
    ctx.closePath()
    ctx.fill()
  }
  function drawCornerBrackets(ctx, x, y, w, h, len, rad) {
    const corners = [
      [x, y, 1, 1],
      [x + w, y, -1, 1],
      [x + w, y + h, -1, -1],
      [x, y + h, 1, -1],
    ]
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath()
      ctx.moveTo(cx + dx * len, cy)
      ctx.lineTo(cx + dx * rad, cy)
      ctx.quadraticCurveTo(cx, cy, cx, cy + dy * rad)
      ctx.lineTo(cx, cy + dy * len)
      ctx.stroke()
    }
  }
  function updatePlaymatGrid(gameState) {
    if (!playmatEnabled || !gameState?.players?.length) {
      if (playmatMesh) playmatMesh.visible = false
      return
    }
    const total = gameState.players.length
    const isCmd = Boolean(gameState.commander)
    const board = events.boardLayout()
    const widths = Array.from({ length: total }, (_, side) => fieldGridWidth(gameState, side))
    const key = JSON.stringify([total, isCmd, board, widths])
    if (playmatMesh && playmatKey === key) {
      playmatMesh.visible = true
      return
    }
    playmatKey = key
    const WORLD_W = 24
    const WORLD_H = 15
    const S = 100
    const ctx = surface(WORLD_W * S, WORLD_H * S)
    const wx = (x) => (x + WORLD_W / 2) * S
    const wz = (z) => (z + WORLD_H / 2) * S
    const multi = total > 2

    const gold = (a) => `rgba(249, 218, 156, ${a})`
    const zoneNames = { deck: 'LIBRARY', grave: 'GRAVEYARD', rfg: 'EXILE', stack: 'COMMAND' }

    // Keep a fine dark edge under the gold on bright artwork. Bake both
    // strokes into the cached grid so switching mats costs no extra draws.
    function strokeGuide() {
      ctx.save()
      ctx.strokeStyle = 'rgba(10, 15, 23, 0.44)'
      ctx.lineWidth += 3
      ctx.stroke()
      ctx.restore()
      ctx.stroke()
    }
    function caption(text, x, y, maxWidth) {
      ctx.save()
      ctx.strokeStyle = 'rgba(10, 15, 23, 0.75)'
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeText(text, x, y, maxWidth)
      ctx.fillText(text, x, y, maxWidth)
      ctx.restore()
    }

    for (let side = 0; side < total; side++) {
      const seat = seatAt(side, total)
      const { sign, scale: s } = seat
      const { x: cx, z: cz, halfW, halfH } = battlefieldFrame(seat, side, total, board)
      const front = side === 0
      const bx = wx(cx - halfW)
      const by = wz(cz - halfH)
      const bw = halfW * 2 * S
      const bh = halfH * 2 * S
      const rad = Math.max(10, 22 * s)

      // Outer battlefield frame + subtle translucent wash
      ctx.fillStyle = front ? 'rgba(232, 199, 137, 0.032)' : 'rgba(232, 199, 137, 0.018)'
      ctx.strokeStyle = front ? gold(0.58) : gold(0.45)
      ctx.lineWidth = Math.max(2.4, 3 * s)
      ctx.beginPath()
      ctx.roundRect(bx, by, bw, bh, rad)
      ctx.fill()
      strokeGuide()

      // Stylized corner filigree brackets
      ctx.strokeStyle = front ? gold(0.78) : gold(0.6)
      ctx.lineWidth = Math.max(3.2, 4.2 * s)
      drawCornerBrackets(ctx, bx, by, bw, bh, Math.max(18, 42 * s), rad)

      // Horizontal dividers separating the 3 battlefield rows (Creatures / Permanents / Lands)
      const rowLines = [cz - sign * 0.925 * s, cz + sign * 0.925 * s]
      for (const rz of rowLines) {
        const py = wz(rz)
        const inset = Math.max(10, 18 * s)
        ctx.save()
        ctx.strokeStyle = front ? gold(0.57) : gold(0.45)
        ctx.lineWidth = Math.max(2.5, 2.8 * s)
        ctx.setLineDash([Math.max(11, 16 * s), Math.max(7, 10 * s)])
        ctx.beginPath()
        ctx.moveTo(bx + inset, py)
        ctx.lineTo(bx + bw - inset, py)
        strokeGuide()
        ctx.restore()

        // Column tick marks & center diamond ornament
        ctx.strokeStyle = front ? gold(0.56) : gold(0.4)
        ctx.lineWidth = Math.max(2, 2.5 * s)
        const cols = widths[side]
        for (let c = 1; c < cols; c++) {
          const tx = bx + (bw * c) / cols
          const tick = Math.max(5, 9 * s)
          ctx.beginPath()
          ctx.moveTo(tx, py - tick)
          ctx.lineTo(tx, py + tick)
          strokeGuide()
        }
        ctx.fillStyle = front ? gold(0.74) : gold(0.55)
        drawDiamond(ctx, wx(cx), py, Math.max(3.5, 6 * s))
      }

      // Subtle row captions on seat 0 (and opponent in 2p)
      if (front || !multi) {
        const labels = [
          [cz - sign * 1.85 * s, 'CREATURES'],
          [cz, 'PERMANENTS'],
          [cz + sign * 1.85 * s, 'LANDS'],
        ]
        ctx.fillStyle = front ? gold(0.72) : gold(0.55)
        ctx.font = `700 ${Math.round(Math.max(15, 19 * s))}px Cinzel, serif`
        ctx.textAlign = 'right'
        ctx.textBaseline = 'middle'
        for (const [lz, text] of labels) {
          caption(text, bx + bw - Math.max(14, 24 * s), wz(lz))
        }
      }

      // Stylized zone slots for Library, Graveyard, Exile, and Command Zone
      for (const spot of seatPileSpots(gameState, side, board)) {
        const isDeck = spot.zone === 'deck'
        const isCommand = spot.zone === 'stack'
        const slotScale = (spot.dense ? 0.77 : isDeck ? 1.02 : 0.9) * s * S
        const zw = W * slotScale
        const zh = H * slotScale
        const zx = wx(spot.x) - zw / 2
        const zy = wz(spot.z) - zh / 2
        const zRad = Math.max(8, 16 * s)

        ctx.fillStyle = isCommand
          ? 'rgba(255, 218, 138, 0.065)'
          : front
            ? 'rgba(130, 214, 198, 0.032)'
            : 'rgba(232, 199, 137, 0.018)'
        ctx.strokeStyle = isCommand ? 'rgba(255, 218, 138, 0.72)' : front ? gold(0.6) : gold(0.46)
        ctx.lineWidth = Math.max(2.4, (isCommand ? 3.4 : 2.9) * s)
        ctx.beginPath()
        ctx.roundRect(zx, zy, zw, zh, zRad)
        ctx.fill()
        strokeGuide()

        if (isCommand) {
          const pad = Math.max(5, 8 * s)
          ctx.strokeStyle = 'rgba(255, 218, 138, 0.44)'
          ctx.lineWidth = Math.max(1.3, 1.7 * s)
          ctx.beginPath()
          ctx.roundRect(zx + pad, zy + pad, zw - pad * 2, zh - pad * 2, Math.max(4, zRad - 4))
          ctx.stroke()
        }

        ctx.strokeStyle = isCommand ? 'rgba(255, 224, 152, 0.88)' : front ? gold(0.75) : gold(0.56)
        ctx.lineWidth = Math.max(2.8, 3.8 * s)
        drawCornerBrackets(ctx, zx, zy, zw, zh, Math.max(14, 28 * s), zRad)

        ctx.fillStyle = isCommand ? 'rgba(255, 224, 152, 0.9)' : front ? gold(0.82) : gold(0.68)
        ctx.font = `700 ${Math.round(Math.max(14, 19 * s))}px Cinzel, serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        caption(zoneNames[spot.zone] || spot.zone.toUpperCase(), wx(spot.x), wz(spot.z), zw * 0.87)
      }
    }

    // Centerline divider in 2-player matches
    if (!multi) {
      const midY = wz(boardCenterZ(total))
      const grad = ctx.createLinearGradient(wx(-7.8), midY, wx(7.8), midY)
      grad.addColorStop(0, gold(0))
      grad.addColorStop(0.2, gold(0.48))
      grad.addColorStop(0.5, gold(0.68))
      grad.addColorStop(0.8, gold(0.48))
      grad.addColorStop(1, gold(0))
      ctx.strokeStyle = grad
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(wx(-7.8), midY)
      ctx.lineTo(wx(7.8), midY)
      ctx.stroke()
      ctx.fillStyle = gold(0.76)
      drawDiamond(ctx, wx(0), midY, 8)
    }

    // Seat 0 hand drop boundary line
    if (!events.publicDisplay) {
      const hz = handDropZ(gameState)
      const hy = wz(hz)
      const hGrad = ctx.createLinearGradient(wx(-6.6), hy, wx(6.6), hy)
      hGrad.addColorStop(0, 'rgba(103, 229, 202, 0)')
      hGrad.addColorStop(0.18, 'rgba(103, 229, 202, 0.62)')
      hGrad.addColorStop(0.5, gold(0.72))
      hGrad.addColorStop(0.82, 'rgba(103, 229, 202, 0.62)')
      hGrad.addColorStop(1, 'rgba(103, 229, 202, 0)')
      ctx.save()
      ctx.strokeStyle = hGrad
      ctx.lineWidth = 3
      ctx.setLineDash([14, 10])
      ctx.beginPath()
      ctx.moveTo(wx(-6.6), hy)
      ctx.lineTo(wx(6.6), hy)
      ctx.stroke()
      ctx.restore()
      ctx.fillStyle = gold(0.76)
      drawDiamond(ctx, wx(0), hy, 6.5)
      ctx.fillStyle = gold(0.72)
      ctx.font = '700 18px Cinzel, serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      caption('HAND ZONE', wx(0), hy + 12)
    }

    const tex = texture(ctx)
    if (!playmatMesh) {
      playmatMesh = mesh(
        scene,
        new T.PlaneGeometry(WORLD_W, WORLD_H),
        new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
        0,
        0.01,
        0,
      )
      playmatMesh.rotation.x = -pi / 2
    } else {
      playmatMesh.material.map?.dispose()
      playmatMesh.material.map = tex
      playmatMesh.material.needsUpdate = true
      playmatMesh.visible = true
    }
  }
  function publicHandChanges(previous) {
    // Only use aggregate count changes. No hand meshes or hidden identities
    // are needed to animate a draw or a play from a seat.
    const playedFrom = new Map()
    if (
      previous?.players.length === game.players.length &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      let geom
      for (const [side, player] of game.players.entries()) {
        const prior = previous.players[side]
        const change = player.handCount - prior.handCount
        if (!change || player.name !== prior.name) continue
        geom ??= resolvePlayerArrowGeometry()
        const portrait = geom?.getPortrait(side)
        if (!portrait) continue
        if (change > 0 && prior.deck - player.deck === change) {
          const pile = geom.projectNode(cards.get('deck' + side))
          if (pile) events.drawCount(change, pile, portrait)
        } else if (change < 0) {
          pointRay(
            { clientX: geom.overlayRect.left + portrait.cx, clientY: geom.overlayRect.top + portrait.cy },
            camera,
          )
          const start = ray.ray.intersectPlane(tablePlane, new T.Vector3())
          if (start) playedFrom.set(side, { start, remaining: -change })
        }
      }
    }
    return playedFrom
  }
  function set(gameState, instant = false) {
    const previous = game
    game = gameState
    impact.observe(game, instant || reducedMotion.matches)
    if (instant || reducedMotion.matches) sparks.clear()
    // Practice mutates counts in place. Save only the last rendered totals.
    const previousCounts = pileCounts
    pileCounts = new Map()
    const playedFrom = events.publicDisplay && !instant ? publicHandChanges(previous) : null
    if (!events.publicDisplay) {
      handCount = game.cards.filter((c) => c.side === 0 && c.zone === 'hand').length
      fitHand()
    }
    const board = events.boardLayout()
    const ownCommandCount = gameState.commander
      ? gameState.cards.filter((c) => c.side === 0 && c.zone === 'stack').length
      : 0
    // Move nearby scenery when the field, a pile, or partner commanders occupy the bottom-left corner.
    room.align(
      boardCenterZ(gameState.players.length),
      Boolean(
        !board.left ||
        board.slots[1] ||
        board.slots[2] ||
        (board.slots[0] === 'stack' && ownCommandCount > 1),
      ),
    )
    updatePlaymatGrid(gameState)
    const active = new Set()
    const targets = new Map()
    const place = (card, x, z, y, yaw = 0, scale = 1, tilt = 0) => {
      const uid = card.uid
      active.add(uid)
      let n = cards.get(uid),
        fresh = !n
      if (!n) n = create(card)
      const dest = new T.Vector3(x, y, z)
      const change = !fresh && n.dest.distanceTo(dest) > 0.4
      const pileKey = card.zone + card.side
      if (card.zone === 'grave' || card.zone === 'rfg') pileCounts.set(pileKey, card.count)
      if (!hasScene || instant || reducedMotion.matches) n.arrival = null
      else if (fresh || n.zone !== card.zone || card.count > previousCounts.get(pileKey)) {
        n.arrival = arrival(card, n.zone, previousCounts.get(pileKey) ?? 0, events.cardMeta?.(card))
      }
      const keepPose = (hover === n || drag?.node === n) && !fresh && !change
      if (!hasScene || reducedMotion.matches || (instant && !keepPose) || card.zone === 'deck') {
        n.group.position.copy(dest)
        n.group.rotation.order = 'YXZ'
        n.group.rotation.set(tilt, yaw, 0)
        n.group.scale.setScalar(scale)
        n.jump = n.turnVelocity = 0
        n.docked = false
      } else if (fresh || change || n.zone !== card.zone) {
        if (fresh) {
          const play = playedFrom?.get(card.side)
          if (play?.remaining && (card.zone === 'table' || card.zone === 'stack')) {
            n.group.position.copy(play.start)
            play.remaining--
          } else if (
            lastDeckDrop &&
            card.zone !== 'deck' &&
            card.side === lastDeckDrop.side &&
            performance.now() - lastDeckDrop.time < 1500
          ) {
            n.group.position.copy(lastDeckDrop.pos)
            lastDeckDrop = null
          } else {
            const pile = cards.get('deck' + card.side)?.dest
            n.group.position.set(pile?.x ?? x, 1.21, pile?.z ?? z)
          }
          n.group.scale.setScalar(0.87)
          n.group.rotation.order = 'YXZ'
        }
        n.start = n.group.position.clone()
        n.startScale = n.group.scale.x
        n.jump = card.zone === 'hand' && n.zone === 'hand' ? 0 : 1
      }
      // Practice moves may mutate the existing card object in place.
      n.zone = card.zone
      n.card = card
      n.dest = dest
      n.yaw = yaw
      n.scale = scale
      n.tilt = tilt
      const map = getMap(card)
      if (n.front.material.map !== map) {
        n.front.material.map = map
        n.front.material.needsUpdate = true
      }
      if (card.zone === 'deck' || card.zone === 'grave' || card.zone === 'rfg') {
        if (!n.pile) {
          const edge = surface(32, 512)
          for (let k = 0; k < 512; k++) {
            edge.fillStyle = k % 8 < 2 ? '#281d19' : k % 3 ? '#937653' : '#59463c'
            edge.fillRect(0, k, 32, 1)
          }
          n.pile = mesh(
            n.group,
            new T.BoxGeometry(W * 0.993, 1, H * 0.993),
            new T.MeshStandardMaterial({ map: texture(edge), roughness: 0.7 }),
          )
          n.pile.castShadow = true
        }
        n.pile.visible = true
        n.pile.scale.y = Math.max(0.01, y / scale - 0.03)
        n.pile.position.y = (-y / scale) * 0.5
      } else if (n.pile) n.pile.visible = false
      updateBadges(n, card)
      targets.set(uid, dest)
    }
    const result = layout(game, board)
    seats = result.seats
    footprint = boardFootprint(game, seats, board)
    tiles.forEach((tile) => (tile.visible = false))
    for (const [i, s] of seats.entries()) {
      targets.set('player' + i, new T.Vector3(s.x + s.edge * 6 * s.scale, 0.46, s.z))
      const frame = seatFrame(game, s, i)
      if (frame) {
        const { active, x, width, height } = frame
        const m = tiles[i] || tile(i)
        m.visible = true
        m.position.set(x, 0.006, s.z)
        m.scale.set(width, height, 1)
        m.material.map = active ? (width / height > 2.3 ? wideTurnTile : turnTile) : idleTile
        m.material.opacity = active ? 1 : 0.55
      }
    }
    for (const p of result.positions) place(p.card, p.x, p.z, p.y, p.yaw, p.scale, p.tilt)
    for (const [key, n] of cards) {
      if (!active.has(key)) {
        if (hover === n) setHover(null)
        if (drag?.node === n) cancel()
        selectedUids.delete(key)
        n.group.removeFromParent()
        n.shadow.removeFromParent()
        for (const m of n.badges) m.material.map.dispose()
        if (n.pile) {
          n.pile.material.map.dispose()
          n.pile.geometry.dispose()
        }
        n.shadow.geometry.dispose()
        n.group.traverse((m) => {
          if (m.material) m.material.dispose()
        })
        for (const b of n.badges) b.geometry.dispose()
        n.shadow.material.dispose()
        cards.delete(key)
      }
    }
    const paths = new Set()
    const nextPlayerArrows = []
    for (const obj of arcs.values()) obj.userData.arrows = []
    for (const a of game.arrows) {
      const playerTarget = typeof a.to === 'string' && a.to.startsWith('player') ? Number(a.to.slice(6)) : NaN
      if (Number.isInteger(playerTarget) && playerTarget >= 0 && playerTarget < seats.length) {
        if (targets.has(a.from))
          nextPlayerArrows.push({ arrow: a, from: a.from, side: playerTarget, color: a.color })
        continue
      }
      const start = targets.get(a.from),
        end = targets.get(a.to)
      if (!start || !end || start.distanceTo(end) < 0.38) continue
      const key = JSON.stringify([start, end, a.color])
      paths.add(key)
      let arc = arcs.get(key)
      if (!arc) {
        arc = targeting(scene, start, end, a.color)
        arcs.set(key, arc)
      }
      if (!arc.userData.arrows) arc.userData.arrows = []
      arc.userData.arrows.push(a)
    }
    playerArrows = nextPlayerArrows
    for (const [key, obj] of arcs)
      if (!paths.has(key)) {
        discard(obj)
        arcs.delete(key)
      }
    if (hoveredArrow && !game.arrows.includes(hoveredArrow)) hoveredArrow = null
    if (maps.size > 100) {
      const used = new Set([...cards.values()].map((n) => n.front.material.map))
      for (const [key, m] of maps)
        if (!used.has(m)) {
          m.dispose()
          maps.delete(key)
          const pending = unresolved.get(key)
          if (pending) clearTimeout(pending.retryTimer)
          unresolved.delete(key)
        }
    }
    for (const uid of [...selectedUids]) {
      const n = cards.get(uid)
      if (!n || !selectable(n.card)) selectedUids.delete(uid)
    }
    if (attachSourceUid != null) {
      const attachNode = cards.get(attachSourceUid)
      if (!attachNode || attachNode.card.zone !== 'table') setAttachSource(null)
    }
    hasScene = true
  }
  function pointRay(e, view) {
    const rect = canvas.getBoundingClientRect()
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2)
    ray.setFromCamera(mouse, view)
  }
  function pointerHit(e, exclude = null) {
    pointRay(e, camera)
    const list = []
    for (const n of cards.values()) {
      if (
        !n.group.visible ||
        n === exclude ||
        (exclude && selectedUids.has(exclude.card.uid) && selectedUids.has(n.card.uid))
      )
        continue
      list.push(n.front)
    }
    const hit = ray.intersectObjects(list, false)[0]
    return hit ? { node: hit.object.userData.node, point: hit.point, distance: hit.distance } : null
  }
  // Props only use the ray after a card miss and never claim a drag or pinch.
  function hoverAt(e, cardHit) {
    const attaching = attachSourceUid != null
    const prop = !cardHit && !attaching && room.pick(ray.ray)
    setHover(cardHit?.node || null)
    hoveredArrow = !attaching && events.editable() ? hitArrow(e, cardHit)?.arrow || null : null
    canvas.style.cursor = attaching ? 'crosshair' : hover || hoveredArrow || prop ? 'pointer' : 'grab'
    return prop
  }
  const interactive = (card) =>
    !card.hidden || (events.editable() && card.side === 0 && card.zone === 'table')
  const canDragCard = (card) => canDragTableCard(card, { editable: events.editable(), live: events.live() })
  function draggedGroup(node) {
    return selectedUids.has(node.card.uid) ? selectedCards() : [node.card]
  }
  function cardDrop(e, node, point) {
    const side = playerSideAt(e.clientX, e.clientY)
    if (side != null && seats[side]) return { target: { side, zone: 'table' }, point: null }
    const under = pointerHit(e, node)?.node.card
    const excludeUids = new Set(
      draggedGroup(node)
        .map((c) => c.uid)
        .filter((uid) => uid != null),
    )
    return { target: dropTargetAt(game, point, under, events.boardLayout(), excludeUids), point }
  }
  function start(e) {
    const cardHit = pointerHit(e)
    const node = cardHit?.node || null
    const attaching = attachSourceUid != null
    const arrowHit = !attaching && e.button === 2 && events.editable() ? hitArrow(e, cardHit) : null
    drag = {
      node,
      arrow: arrowHit?.arrow || null,
      prop:
        !attaching &&
        !node &&
        e.button === 0 &&
        !e.shiftKey &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        room.pick(ray.ray),
      x: e.clientX,
      y: e.clientY,
      button: e.button,
      base: { ...goal },
      moved: false,
      shift: e.shiftKey,
      alt: e.altKey,
      baseSelection: new Set(selectedUids),
      marquee: false,
    }
    if (node && e.button === 0 && (interactive(node.card) || isValidAttachTarget(node.card))) setHover(node)
    return !!node
  }
  function move(e, moved) {
    if (attachSourceUid != null && e.pointerType !== 'touch') {
      attachCursor = { x: e.clientX, y: e.clientY }
    }
    const cardHit = pointerHit(e)
    const hit = cardHit?.node || null
    if (!drag) {
      hoverAt(e, cardHit)
      return
    }
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (moved) drag.moved = true
    if (!drag.moved) return
    hoveredArrow = null
    if (attachSourceUid != null && drag.node) {
      hoverAt(e, cardHit)
      return
    }
    const isArrowDrag =
      attachSourceUid == null &&
      drag.node &&
      events.editable() &&
      drag.node.card.zone !== 'deck' &&
      (drag.button === 2 || (drag.button === 0 && drag.shift))
    if (isArrowDrag) {
      canvas.style.cursor = 'crosshair'
      const col = arrowColorFor(e)
      const side = playerSideAt(e.clientX, e.clientY)
      if (side != null && seats[side]) {
        if (previewArc) {
          discard(previewArc)
          previewArc = null
        }
        previewPlayerArrow = { node: drag.node, side, color: col.hex }
        setArrowHoverPlayer(side, col.hex)
        return
      }
      previewPlayerArrow = null
      setArrowHoverPlayer(null)
      const start = drag.node.group.position.clone()
      let endPos = null
      if (hit && hit !== drag.node) {
        endPos = hit.group.position.clone()
      } else {
        endPos = ray.ray.intersectPlane(tablePlane, new T.Vector3())
      }
      if (previewArc) {
        discard(previewArc)
        previewArc = null
      }
      if (endPos && start.distanceTo(endPos) > 0.35) {
        previewArc = targeting(scene, start, endPos, col.hex)
      }
      return
    }
    if (attachSourceUid == null && !drag.node && drag.button === 0 && events.editable() && !drag.alt) {
      drag.marquee = true
      canvas.style.cursor = 'crosshair'
      updateSelectionBox(drag.x, drag.y, e.clientX, e.clientY, drag.shift, drag.baseSelection)
      return
    }
    canvas.style.cursor = 'grabbing'
    if (drag.node && events.editable() && drag.button === 0 && canDragCard(drag.node.card) && !drag.shift) {
      const p = ray.ray.intersectPlane(tablePlane, new T.Vector3())
      if (p) {
        drag.point = p
        const { target } = cardDrop(e, drag.node, p)
        setDropFeedback(target, e.clientX, e.clientY, draggedGroup(drag.node), p)
      }
    } else if (!drag.shift) {
      setDropFeedback(null)
      if (drag.button === 2 || drag.button === 1) {
        goal.x = clamp(drag.base.x - ((dx / canvas.clientHeight) * 13) / goal.zoom, -12, 12)
        goal.z = clamp(drag.base.z - ((dy / canvas.clientHeight) * 13) / goal.zoom, -8, 8)
      } else {
        goal.yaw = drag.base.yaw - dx * 0.004
        goal.pitch = clamp(drag.base.pitch + dy * 0.004, 0.012, 1.18)
      }
      events.camera('Free')
    }
  }
  function context(node, e) {
    if (selectedUids.size > 1 && selectedUids.has(node.card.uid) && events.contextMany)
      events.contextMany(selectedCards(), e.clientX, e.clientY)
    else if (events.context) events.context(node.card, e.clientX, e.clientY)
    else events.tap(node.card)
  }
  function finish(e) {
    if (!drag) return
    const previousClick = lastClick
    lastClick = null
    const { node, arrow: downArrow, prop, moved, point, button, shift, marquee } = drag
    const deckDropPos = deckDrag.active ? deckDrag.group.position.clone() : null
    drag = null
    clearDeckDrag()
    clearPreviewArc()
    setDropFeedback(null)
    hideSelectionBox()
    const endHit = pointerHit(e)
    const end = endHit?.node || null
    if (attachSourceUid != null) {
      if (!moved && button === 0) {
        if (node) events.pickTarget?.(node.card)
        else events.cancelAttach?.()
      } else if (!moved && button === 2) {
        events.cancelAttach?.()
      }
      hoverAt(e, endHit)
      return
    }
    if (!moved && button === 2 && downArrow && events.deleteArrow?.(downArrow)) {
      hoveredArrow = null
      setHover(end)
      canvas.style.cursor = hover ? 'pointer' : 'grab'
      return
    }
    if (!node) {
      const endProp = hoverAt(e, endHit)
      if (!marquee && !moved && button === 0) {
        if (prop && prop === endProp) prop()
        else clearSelection()
      }
      return
    }
    if (node) {
      const isMulti = selectedUids.size > 1 && selectedUids.has(node.card.uid)
      const isArrowDrop =
        moved && events.editable() && node.card.zone !== 'deck' && (button === 2 || (button === 0 && shift))
      if (isArrowDrop) {
        const col = arrowColorFor(e)
        const side = playerSideAt(e.clientX, e.clientY)
        if (side != null && seats[side]) {
          events.arrow(node.card, { playerSide: side }, col)
        } else if (end && end !== node) {
          events.arrow(node.card, { card: end.card }, col)
        }
      } else if (point) {
        const drop = cardDrop(e, node, ray.ray.intersectPlane(tablePlane, new T.Vector3()) || point)
        if (
          node.card.zone === 'deck' &&
          drop.target &&
          drop.target.zone !== 'deck' &&
          (drop.target.side === node.card.side || drop.target.zone === 'table')
        ) {
          lastDeckDrop = {
            side: drop.target.side,
            pos: deckDropPos || (drop.point || point).clone().setY(1.22),
            time: performance.now(),
          }
        }
        const group = isMulti ? selectedCards() : [node.card]
        if (isMulti) clearSelection()
        events.drop(group, drop.target, drop.point)
      } else if (!moved) {
        if (button === 2) {
          context(node, e)
        } else if (shift && button === 0 && selectable(node.card)) {
          if (selectedUids.has(node.card.uid)) selectedUids.delete(node.card.uid)
          else selectedUids.add(node.card.uid)
          events.select?.(selectedCards())
        } else if (node.card.zone === 'deck') {
          if (button === 1 && !node.card.hidden) events.inspect(node.card, getMap(node.card, true).image)
          else if (button === 0) events.draw(node.card.side)
        } else if (['grave', 'rfg'].includes(node.card.zone) && events.live())
          events.browse(node.card.side, node.card.zone)
        else if (interactive(node.card)) {
          if (events.pickTarget?.(node.card)) {
            setHover(end)
            canvas.style.cursor = hover ? 'pointer' : 'grab'
            return
          }
          if (button === 1) {
            events.inspect(node.card, getMap(node.card, true).image)
          } else if (button === 0 && events.dblclick && selectable(node.card)) {
            const time = performance.now()
            if (previousClick?.uid === node.card.uid && time - previousClick.time < 260) {
              if (isMulti && events.dblclickMany) events.dblclickMany(selectedCards())
              else events.dblclick(node.card)
            } else {
              lastClick = { uid: node.card.uid, time }
            }
          }
        }
      }
    }
    hoverAt(e, endHit)
  }
  canvas.onpointerleave = () => {
    setHover(null)
    hoveredArrow = null
  }
  function cancel() {
    lastClick = null
    if (drag?.marquee) {
      selectedUids.clear()
      for (const uid of drag.baseSelection) selectedUids.add(uid)
      events.select?.(selectedCards())
    }
    drag = null
    hoveredArrow = null
    clearDeckDrag()
    clearPreviewArc()
    setDropFeedback(null)
    hideSelectionBox()
    setHover(null)
    canvas.style.cursor = attachSourceUid != null ? 'crosshair' : 'grab'
  }
  function hold(e) {
    const node = drag?.node
    const attaching = attachSourceUid != null
    cancel()
    if (attaching) {
      events.cancelAttach?.()
      return
    }
    if (node && cards.get(node.card.uid) === node && !events.inMenu()) context(node, e)
  }

  function positionCamera(view, { pitch, yaw, zoom, x, z }) {
    // The TV has no hand fan. Center on the playmat, allowing for perspective
    // at the near edge and reserving the outer tenth on each side for seats.
    const distance = events.publicDisplay
      ? Math.max(22.6, 43 / view.aspect + 5.3 * Math.sin(pitch)) + 14 * Math.abs(Math.sin(yaw))
      : Math.max(27.6, (27.6 * 1.56) / view.aspect, seats.length === 4 ? podDistance : 0)
    // On wide tables leave room for both the gatehouse and the near bell.
    // Picking, pinch anchors and rendering all use the same pose.
    const castle =
      room.courtyard && !events.publicDisplay ? T.MathUtils.smoothstep(view.aspect, 1.12, 1.52) : 0
    const frame = Math.max(distance, castle * (34.7 + 3.8 * Math.abs(Math.sin(yaw))))
    origin.set(
      x,
      0,
      z + (events.publicDisplay ? boardCenterZ(seats.length) + 1.4 * Math.sin(pitch) : 0.32 - 0.36 * castle),
    )
    view.position.setFromSphericalCoords(frame / zoom, pitch, yaw).add(origin)
    view.lookAt(origin)
  }
  // Project against the destination pose so camera easing doesn't accumulate drift.
  const gestureCamera = camera.clone()
  function tablePoint(point) {
    gestureCamera.copy(camera)
    positionCamera(gestureCamera, goal)
    gestureCamera.updateMatrixWorld()
    pointRay(point, gestureCamera)
    return ray.ray.intersectPlane(tablePlane, new T.Vector3())
  }
  function navigate(previous, current) {
    const anchor = tablePoint(previous)
    if (previous.distance) goal.zoom = clamp(goal.zoom * (current.distance / previous.distance), 0.62, 3.9)
    const next = tablePoint(current)
    if (anchor && next) {
      goal.x = clamp(goal.x + anchor.x - next.x, -12, 12)
      goal.z = clamp(goal.z + anchor.z - next.z, -8, 8)
    }
    events.camera('Free')
  }
  bindTableInput(canvas, {
    start,
    move,
    finish,
    cancel,
    hold,
    navigate,
    selectingByTouch: events.selectingByTouch,
  })
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      goal.zoom = clamp(goal.zoom * Math.exp(-e.deltaY * 0.00093), 0.62, 3.9)
    },
    { passive: false },
  )
  const drawOrigin = new T.Vector3()
  function frame(time) {
    // The opaque menu has its own animated portrait. Skip the covered 3D scene.
    if (events.inMenu()) {
      frameTime = time
      impact.reset()
      return
    }
    // Moving between displays can change pixel density without changing the CSS box.
    if (renderer.getPixelRatio() !== renderScale()) resize()
    const elapsed = Math.max(0, (time - frameTime) / 1000)
    const step = Math.min(0.067, elapsed)
    const dt = impact.update(step, reducedMotion.matches || drag || elapsed > 0.15)
    now += dt
    frameTime = time
    const reduced = reducedMotion.matches
    const k = reduced ? 1 : 1 - Math.exp(-dt * 11)
    for (const d of Object.keys(goal)) cameraState[d] = ease(cameraState[d], goal[d], k)
    positionCamera(camera, cameraState)
    impact.offset(camera, camera.position.distanceTo(origin), canvas.clientHeight)
    camera.updateMatrixWorld()
    if (reduced) sparks.clear()
    else sparks.update(dt, canvas.height)
    const draggingDeck = drag?.node?.card.zone === 'deck' && drag.point ? drag.node : null
    if (draggingDeck) {
      const { group: dg, front: df, shadow: ds } = deckDrag
      if (!deckDrag.active) {
        const nextMap = draggingDeck.front.material.map || backMapFor(draggingDeck.card)
        if (df.material.map !== nextMap) {
          df.material.map = nextMap
          df.material.needsUpdate = true
        }
        dg.position.copy(draggingDeck.dest)
        dg.rotation.order = 'YXZ'
        dg.rotation.set(draggingDeck.tilt, draggingDeck.yaw, 0)
        dg.scale.setScalar(draggingDeck.scale)
        deckDrag.active = true
      }
      dg.visible = true
      ds.visible = true
      lean(dg, reduced ? null : drag.point, 0, k)
      dg.position.lerp(drag.point, k)
      dg.position.y += 1.22 * k
      dg.rotation.y = ease(dg.rotation.y, 0, k)
      dg.scale.setScalar(ease(dg.scale.x, draggingDeck.scale, k))
      ds.position.set(dg.position.x + 0.05, 0.012, dg.position.z + 0.07)
      ds.rotation.z = dg.rotation.y
      ds.scale.copy(dg.scale)
      ds.material.opacity = 0.95 / (1 + dg.position.y)
    } else if (deckDrag.active) {
      clearDeckDrag()
    }
    const groupDragDelta =
      drag?.point && drag.node && selectedUids.size > 1 && selectedUids.has(drag.node.card.uid)
        ? drag.point.clone().sub(drag.node.dest)
        : null
    for (const n of cards.values()) {
      const { group: g, card, dest } = n
      if (draggingDeck === n && card.count <= 1) {
        g.visible = false
        n.shadow.visible = false
        continue
      }
      const isSelected = selectedUids.has(card.uid)
      const held =
        drag?.node === n && drag.point && card.zone !== 'deck'
          ? drag.point
          : groupDragDelta && isSelected
            ? dest.clone().add(groupDragDelta)
            : null
      const raised =
        hover === n && !drag?.moved && card.zone !== 'deck' && (!card.hidden || Boolean(card.peeked))
      const hand = card.zone === 'hand' && card.side === 0
      n.shadow.visible = !hand || !!held
      g.visible = !compactHand || !hand || !!held
      if (held || reduced || !g.visible) n.jump = 0
      if (!g.visible) continue
      if (hand && !held) {
        // Camera-local units keep the same meshes pickable through orbit, focus and zoom.
        // Separate parallel faces in depth, compensating for perspective at each layer.
        n.lift = ease(n.lift || 0, raised ? 1 : isSelected ? 0.25 : 0, k)
        const depth = 3.6 - dest.y * 0.32 - n.lift * 0.42
        const span = (2 * depth) / camera.projectionMatrix.elements[5]
        const unit = Math.min(0.078, camera.aspect * 0.083)
        const bottom = 0.014 + handInset + (0.62 - dest.x ** 2 * 0.03 + n.lift) * unit
        g.position.set(dest.x * unit * span, (bottom + H * unit * 0.5 - 0.5) * span, -depth)
        // Bring a new draw from its projected pile into the camera-local
        // hand without scaling a world-size card through the near plane.
        let deal = 1
        if (n.jump > 0) {
          n.jump = Math.max(0, n.jump - dt / 0.34)
          deal = travel(1 - n.jump)
          drawOrigin.copy(n.start).applyMatrix4(camera.matrixWorldInverse)
          drawOrigin.multiplyScalar(depth / Math.max(0.5, -drawOrigin.z))
          g.position.lerp(drawOrigin, 1 - deal)
          g.position.y += Math.sin(pi * deal) * span * 0.07
        }
        g.position.applyMatrix4(camera.matrixWorld)
        g.quaternion.copy(camera.quaternion)
        g.rotateX(pi / 2)
        g.rotateY(n.yaw * 0.32 * (1 - n.lift) + 0.17 * Math.sin(pi * deal))
        g.scale.setScalar(unit * span * (1 + n.lift * 0.18) * (0.56 + 0.44 * deal))
        n.turnVelocity = 0
        n.spark.material.opacity = 0
        n.docked = true
      } else {
        if (n.docked) {
          g.rotation.set(0, 0, 0)
          if (held) {
            g.position.copy(held)
            g.scale.setScalar(n.scale)
          }
          n.docked = false
          n.lift = 0
        }
        lean(g, reduced ? null : held, n.tilt, k)
        if (n.jump > 0) {
          n.jump = Math.max(0, n.jump - dt / 0.42)
          const u = 1 - n.jump
          const progress = travel(u)
          g.position.lerpVectors(n.start, dest, progress)
          g.position.y += Math.sin(pi * progress) * 1.32
          const settle = Math.sin(pi * Math.max(0, (u - 0.54) / 0.46))
          g.scale.setScalar(ease(n.startScale, n.scale, progress) + n.scale * 0.042 * settle)
          n.spark.material.opacity = card.zone === 'table' ? Math.pow(u, 5) * 0.48 : 0
        } else {
          g.position.lerp(held || dest, k)
          // Highlight attached cards in place. Hover and local selection must
          // not lift them through their host, but a drag still picks them up.
          if (held) g.position.y += 1.22 * k
          else if (card.parent == null) g.position.y += (raised ? 0.22 : isSelected ? 0.14 : 0) * k
          n.spark.material.opacity *= 1 - k
          g.scale.setScalar(ease(g.scale.x, n.scale * (raised ? 1.065 : isSelected ? 1.04 : 1), k))
        }
        if (reduced) {
          g.rotation.y = n.yaw
          n.turnVelocity = 0
        } else turnCard(n, dt)
      }
      if (n.arrival && !n.jump) {
        if (!reduced && !held) sparks.start(n.arrival, dest, n.scale, n.yaw)
        n.arrival = null
      }
      const isAttachSource = attachSourceUid != null && card.uid === attachSourceUid
      const isAttachTarget = hover === n && isValidAttachTarget(card)
      const sheen = n.front.material.userData.sheen
      sheen.value = (held || raised) && !card.hidden && !card.faceDown ? 1 : 0
      n.aura.visible = !!raised || !!card.attacking || isSelected || isAttachSource || isAttachTarget
      n.aura.material.color.set(
        isAttachTarget
          ? 0x67e5ca
          : isAttachSource
            ? 0xf5cd56
            : isSelected
              ? 0x67e5ca
              : card.attacking
                ? 0xff7341
                : 0xffdda0,
      )
      const shadow = n.shadow
      shadow.rotation.z = g.rotation.y
      const scale = g.scale.x
      if (!held && !n.jump && (card.zone === 'table' || card.zone === 'stack')) {
        // Place the decal in the gap above the previous layer. Never lift it
        // with hover, which would let it shade unrelated cards from above.
        const lift = Math.max(0, g.position.y - dest.y)
        const width = scale + lift * 0.4
        shadow.position.set(
          g.position.x + 0.025 * scale,
          Math.max(0.012, dest.y - 0.042 * n.scale),
          g.position.z + 0.045 * scale,
        )
        shadow.scale.set((width * 1.92) / 2.8, (width * 2.56) / 3.55, 1)
        shadow.material.map = contactMap
        shadow.material.opacity = 0.79 / (1 + lift * 3)
      } else {
        shadow.position.set(g.position.x + 0.05, 0.012, g.position.z + 0.07)
        shadow.scale.copy(g.scale)
        shadow.material.map = shadowMap
        shadow.material.opacity = 0.95 / (1 + g.position.y)
      }
    }
    if (expandEdgeGlow.visible) {
      expandEdgeGlow.material.opacity = 0.8 + 0.16 * Math.sin(now * 5.8)
    }
    if (expandRowCue.visible) {
      expandRowCue.material.opacity = 0.88 + 0.12 * Math.sin(now * 5.8 + 0.6)
      expandRowCue.position.x =
        expandRowCue.userData.baseX + Math.sin(now * 5.8) * 0.045 * (expandRowCue.userData.scale || 1)
    }
    for (const a of arcs.values()) {
      a.userData.setHighlight?.(hoveredArrow != null && Boolean(a.userData.arrows?.includes(hoveredArrow)))
      a.userData.animate(now)
    }
    if (previewArc) previewArc.userData.animate(now)
    room.update(dt, elapsed - (step - dt))
    if (customSleeve?.animated) customSleeve.tick(dt * 1000, reducedMotion.matches)
    budget.begin(elapsed * 1000)
    try {
      renderTable()
    } finally {
      budget.end()
    }
    // Test the rendered view, but use the destination to avoid switching through
    // intermediate seats while the camera eases across the board.
    const focusSide = summaryFocus(footprint, projectSeat, goal, summarySeat !== null)
    if (focusSide !== summarySeat) {
      summarySeat = focusSide
      events.summary(focusSide)
    }
    drawPlayerArrows()
  }
  renderer.setAnimationLoop(frame)
  function focus(i) {
    const seat = seats[i]
    if (!seat) return
    if (goal.x === seat.x && goal.z === seat.z && goal.zoom !== 1) return reset()
    Object.assign(goal, {
      pitch: 0.34,
      yaw: 0,
      zoom: Math.min(3.65, 1.39 / seat.scale),
      x: seat.x,
      z: seat.z,
    })
    events.camera('Seat ' + (i + 1))
  }
  function refreshBadges() {
    for (const node of cards.values()) {
      if (node.card) updateBadges(node, node.card)
    }
  }
  function pictureFor(card) {
    if (
      card?.hidden &&
      !(card.peeked && card.name) &&
      customSleeve?.previewUrl &&
      shouldUseCustomSleeve(card, game, sleeveScope)
    ) {
      return { src: customSleeve.previewUrl }
    }
    return getMap(card, true).image
  }
  function projectCard(uid) {
    const node = cards.get(uid)
    if (node?.zone !== 'table') return null
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const { x, y, z } = node.dest
    const project = (dx, dz) => {
      arrowProj.set(x + dx, y + 0.031 * node.scale, z + dz).project(camera)
      return {
        x: rect.left + ((arrowProj.x + 1) * rect.width) / 2,
        y: rect.top + ((1 - arrowProj.y) * rect.height) / 2,
      }
    }
    const center = project(0, 0)
    if (arrowProj.z > 1 || Math.abs(arrowProj.x) > 1 || Math.abs(arrowProj.y) > 1) return null
    const axis = (p) => ({ x: p.x - center.x, y: p.y - center.y })
    const radius = W * node.scale * 0.67
    return { ...center, axisX: axis(project(radius, 0)), axisZ: axis(project(0, radius)) }
  }
  function captureFrame() {
    renderTable()
    const w = canvas.width
    const h = canvas.height
    if (!w || !h) return null
    const snap = document.createElement('canvas')
    snap.width = w
    snap.height = h
    const sctx = snap.getContext('2d')
    if (!sctx) return null
    sctx.drawImage(canvas, 0, 0, w, h)
    return snap
  }
  return {
    set,
    refreshBadges,
    focus,
    projectCard,
    soundPan({ uid, side, point }) {
      const node = cards.get(uid)
      const p = point || (node?.zone === 'table' && node.dest) || seats[side ?? node?.card?.side]
      if (!p) return 0
      arrowProj.set(p.x, 0, p.z).project(camera)
      return arrowProj.z <= 1 ? arrowProj.x * 0.72 : 0
    },
    captureFrame,
    entranceLight: () => room.probe,
    commanderLanded(uid) {
      if (cards.get(uid)?.zone === 'table' && !reducedMotion.matches) impact.strike()
    },
    selected: selectedCards,
    clearSelection,
    initialPlaymat: playmat,
    supportsDetail: !!bloom,
    setDetail(enabled) {
      detailed = !!bloom && enabled
      bloom?.setOcclusion(detailed)
    },
    setPlaymat: room.select,
    setPlaymatGrid: (enabled) => {
      playmatEnabled = Boolean(enabled)
      if (!playmatEnabled) {
        if (playmatMesh) playmatMesh.visible = false
      } else if (game) {
        updatePlaymatGrid(game)
      }
    },
    setSleeve: (handle, scope) => {
      customSleeve = handle || null
      if (scope !== undefined) sleeveScope = normalizeSleeveScope(scope)
      refreshCardBacks()
    },
    setSleeveScope: (scope) => {
      sleeveScope = normalizeSleeveScope(scope)
      refreshCardBacks()
    },
    commanderArt: (card) =>
      card?.art != null && !card.hidden ? illustrationTile(card.art, art, portraits) : pictureFor(card),
    picture: pictureFor,
    cycle: () => reset(mode + 1),
    reset,
    inspect: (card) => events.inspect(card, pictureFor(card)),
    hitPlayerArrowAt: (clientX, clientY) => hitTestPlayerArrows(clientX, clientY)?.arrow || null,
    hoverArrowAt: (clientX, clientY) => {
      hoveredArrow = events.editable() ? hitTestPlayerArrows(clientX, clientY)?.arrow || null : null
      return Boolean(hoveredArrow)
    },
    clearArrowHover: () => {
      hoveredArrow = null
    },
    setAttachSource,
  }
}
