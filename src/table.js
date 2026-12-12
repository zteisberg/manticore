import * as T from 'three'
import { layout, accents } from './layout.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { cardBack, face, image, label, texture, halo, surface } from './paint.js'
import { mesh, radiance, sceneSetting, targeting, discard } from './setting.js'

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
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio * 1.24))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.16, 140)
  scene.background = new T.Color(0x091117)
  const [board, art, portraits] = await Promise.all(
    ['board', 'atlas', 'portraits', 'seats'].map((name) => image(name + '.webp')),
  )
  const updateRoom = sceneSetting(scene, board)
  const tiles = []
  let seats = []
  function tile(i) {
    const ctx = surface(1000, 650),
      tint = accents[i % accents.length]
    ctx.lineWidth = 2
    ctx.strokeStyle = tint + '82'
    ctx.fillStyle = tint + '09'
    ctx.beginPath()
    ctx.roundRect(10, 10, 980, 630, 43)
    ctx.fill()
    ctx.stroke()
    for (const x of [1, -1])
      for (const y of [1, -1]) {
        ctx.save()
        ctx.translate(500, 325)
        ctx.scale(x, y)
        ctx.strokeStyle = tint
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.moveTo(366, 314)
        ctx.lineTo(446, 314)
        ctx.arcTo(490, 314, 490, 270, 43)
        ctx.lineTo(490, 217)
        ctx.stroke()
        ctx.restore()
      }
    const m = mesh(
      scene,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ map: texture(ctx), transparent: true, depthWrite: false }),
    )
    m.rotation.x = -pi / 2
    tiles.push(m)
    return m
  }
  const cards = new Map(),
    maps = new Map(),
    arcs = new Map(),
    ray = new T.Raycaster()
  const back = texture(cardBack())
  const cameraState = { pitch: 0.48, yaw: 0, zoom: 1, x: 0, z: 0 },
    goal = { ...cameraState }
  let mode = 0,
    hover,
    drag,
    previewArc = null,
    clickTimer,
    lastClickUid = null,
    lastClickTime = 0,
    hasScene = false,
    game,
    frameTime = performance.now(),
    now = 0
  function clearPreviewArc() {
    if (previewArc) {
      discard(previewArc)
      previewArc = null
    }
  }
  function arrowColorFor(e) {
    if (e.ctrlKey || e.metaKey) return { r: 245, g: 205, b: 54, hex: '#f5cd36' }
    if (e.altKey) return { r: 64, g: 165, b: 255, hex: '#40a5ff' }
    if (e.shiftKey) return { r: 64, g: 215, b: 105, hex: '#40d769' }
    return { r: 235, g: 64, b: 64, hex: '#eb4040' }
  }
  function playerSideAt(x, y) {
    for (const el of document.elementsFromPoint(x, y)) {
      const box = el.closest?.('.player[data-side]')
      if (box) return Number(box.dataset.side)
    }
    return null
  }
  const setHover = (node) => {
    if (hover === node) return
    hover = node
    events.hover?.(node?.card || null)
  }
  const mouse = new T.Vector2()
  const resize = () => {
    camera.aspect = innerWidth / innerHeight
    renderer.setSize(innerWidth, innerHeight, false)
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  function reset(preset = 0) {
    mode = preset % cameraModes.length
    const [name, pitch, yaw] = cameraModes[mode]
    Object.assign(goal, { pitch, yaw, zoom: 1, x: 0, z: 0 })
    events.camera(name)
  }
  const unresolved = new Map()
  function requestPicture(id, card, map) {
    if (unresolved.has(id)) return
    unresolved.set(id, { card, map })
    window.trice
      .picture(card.name, card.print || '')
      .then(async (url) => {
        if (!url || maps.get(id) !== map) return
        const img = await image(url)
        if (maps.get(id) !== map) return
        map.dispose()
        map.image = img
        map.needsUpdate = true
        unresolved.delete(id)
        events.art?.(card, img)
      })
      .catch(() => {})
  }
  window.trice.onRefresh(() => {
    for (const [id, { card, map }] of [...unresolved]) {
      unresolved.delete(id)
      if (maps.has(id)) requestPicture(id, card, map)
    }
  })
  function getMap(card) {
    if (card.hidden) return back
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
    const front = mesh(group, faceGeo, new T.MeshBasicMaterial({ map: getMap(card) }), 0, 0.03)
    front.rotation.x = -pi / 2
    const gloss = mesh(
      group,
      faceGeo,
      new T.MeshPhongMaterial({
        color: 0x000000,
        specular: 0x94cadd,
        shininess: 38,
        transparent: true,
        opacity: 0.26,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
      0,
      0.032,
    )
    gloss.rotation.x = -pi / 2
    const shadow = mesh(
      scene,
      new T.PlaneGeometry(2.8, 3.55),
      new T.MeshBasicMaterial({
        map: shadowMap,
        color: 0x000000,
        transparent: true,
        opacity: 0.91,
        depthWrite: false,
      }),
    )
    shadow.rotation.x = -pi / 2
    const aura = mesh(group, faceGeo, new T.MeshBasicMaterial({ color: 0xffe3a6 }))
    aura.rotation.x = -pi / 2
    aura.scale.set(1.047, 1.034, 1)
    aura.visible = false
    const node = {
      group,
      front,
      shadow,
      shell,
      aura,
      gloss,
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
    const stats = !card.hidden && card.art == null && card.pt
    const marker = card.zone === 'deck' || ['grave', 'rfg'].includes(card.zone)
    const hash = JSON.stringify([amounts, stats, marker && card.count])
    if (node.hash === hash) return
    node.hash = hash
    for (const b of badges) {
      b.material.map.dispose()
      discard(b)
    }
    badges.length = 0
    const add = (s, col, x, z, size, round = false) => {
      const m = mesh(
        group,
        new T.PlaneGeometry(size * (round ? 1.2 : 2.66), size),
        new T.MeshBasicMaterial({ map: label(s, col, round), transparent: true, depthWrite: false }),
        x,
        0.074,
        z,
      )
      m.rotation.x = -pi / 2
      badges.push(m)
    }
    if (marker) add(String(card.count), '#d9ba80', 0, 1.08, 0.42, true)
    if (stats) add(stats, '#e7d39f', 0.51, 1.03, 0.36)
    amounts
      .slice(0, 4)
      .forEach(([key, n], index) =>
        add(
          String(n),
          ['#fc7e60', '#98f296', '#71baff', '#dfb1ff'][key] || '#fedd95',
          0.64,
          -0.92 + index * 0.48,
          0.51,
          true,
        ),
      )
  }
  function set(gameState, instant = false) {
    game = gameState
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
      const keepPose = (hover === n || drag?.node === n) && !fresh && !change
      if (!hasScene || (instant && !keepPose) || card.zone === 'deck') {
        n.group.position.copy(dest)
        n.group.rotation.order = 'YXZ'
        n.group.rotation.set(tilt, yaw, 0)
        n.group.scale.setScalar(scale)
        n.jump = 0
      } else if (fresh || change) {
        if (fresh) {
          const pile = cards.get('deck' + card.side)?.dest
          n.group.position.set(pile?.x ?? x, 1.21, pile?.z ?? z)
          n.group.scale.setScalar(0.87)
          n.group.rotation.order = 'YXZ'
        }
        n.start = n.group.position.clone()
        n.jump = 1
      }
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
    const result = layout(game)
    seats = result.seats
    tiles.forEach((tile) => (tile.visible = false))
    for (const [i, s] of seats.entries()) {
      targets.set('player' + i, new T.Vector3(s.x + s.edge * 6 * s.scale, 0.46, s.z))
      if (seats.length > 2) {
        const m = tiles[i] || tile(i)
        m.visible = true
        m.position.set(s.x, 0.006, s.z)
        m.scale.set(
          s.solo && seats.length === 3 ? 15.65 : 8.73,
          Math.min(5.1, seats.length <= 4 ? 8.92 * s.scale : 10.92 / Math.ceil(seats.length / 2)),
          1,
        )
        m.material.opacity = i === game.active ? 1 : 0.55
      }
    }
    for (const p of result.positions) place(p.card, p.x, p.z, p.y, p.yaw, p.scale, p.tilt)
    for (const [key, n] of cards) {
      if (!active.has(key)) {
        if (hover === n) setHover(null)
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
    for (const a of game.arrows) {
      const start = targets.get(a.from),
        end = targets.get(a.to)
      if (!start || !end || start.distanceTo(end) < 0.38) continue
      const key = JSON.stringify([start, end, a.color])
      paths.add(key)
      if (!arcs.has(key)) arcs.set(key, targeting(scene, start, end, a.color))
    }
    for (const [key, obj] of arcs)
      if (!paths.has(key)) {
        discard(obj)
        arcs.delete(key)
      }
    if (maps.size > 100) {
      const used = new Set([...cards.values()].map((n) => n.front.material.map))
      for (const [key, m] of maps)
        if (!used.has(m)) {
          m.dispose()
          maps.delete(key)
          unresolved.delete(key)
        }
    }
    hasScene = true
  }
  function pointer(e, exclude = null) {
    mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
    ray.setFromCamera(mouse, camera)
    const list = []
    for (const n of cards.values()) if (n !== exclude) list.push(n.front)
    return ray.intersectObjects(list, false)[0]?.object.userData.node
  }
  const interactive = (card) =>
    !card.hidden || (events.editable() && card.side === 0 && card.zone === 'table')
  canvas.addEventListener('pointerdown', (e) => {
    const node = pointer(e)
    canvas.setPointerCapture(e.pointerId)
    drag = {
      node,
      x: e.clientX,
      y: e.clientY,
      button: e.button,
      base: { ...goal },
      moved: false,
      shift: e.shiftKey,
    }
    if (node && e.button === 0 && interactive(node.card)) setHover(node)
  })
  canvas.addEventListener('pointermove', (e) => {
    const hit = pointer(e)
    if (!drag) {
      setHover(hit)
      canvas.style.cursor = hover ? 'pointer' : 'grab'
      return
    }
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (Math.hypot(dx, dy) > 10) drag.moved = true
    if (!drag.moved) return
    const isArrowDrag =
      drag.node &&
      events.editable() &&
      drag.node.card.zone !== 'deck' &&
      (drag.button === 2 || (drag.button === 0 && drag.shift))
    if (isArrowDrag) {
      canvas.style.cursor = 'crosshair'
      const start = drag.node.group.position.clone()
      let endPos = null
      if (hit && hit !== drag.node) {
        endPos = hit.group.position.clone()
      } else {
        const side = playerSideAt(e.clientX, e.clientY)
        if (side != null && seats[side]) {
          const s = seats[side]
          endPos = new T.Vector3(s.x + s.edge * 6 * s.scale, 0.46, s.z)
        } else {
          endPos = ray.ray.intersectPlane(tablePlane, new T.Vector3())
        }
      }
      clearPreviewArc()
      if (endPos && start.distanceTo(endPos) > 0.35) {
        previewArc = targeting(scene, start, endPos, arrowColorFor(e).hex)
      }
      return
    }
    canvas.style.cursor = 'grabbing'
    if (drag.node && events.editable() && drag.button === 0 && interactive(drag.node.card) && !drag.shift) {
      const p = ray.ray.intersectPlane(tablePlane, new T.Vector3())
      if (p) drag.point = p
    } else if (!drag.shift) {
      if (drag.button === 2 || drag.button === 1) {
        goal.x = clamp(drag.base.x - ((dx / innerHeight) * 13) / goal.zoom, -12, 12)
        goal.z = clamp(drag.base.z - ((dy / innerHeight) * 13) / goal.zoom, -8, 8)
      } else {
        goal.yaw = drag.base.yaw - dx * 0.004
        goal.pitch = clamp(drag.base.pitch + dy * 0.004, 0.012, 1.18)
      }
      events.camera('Free')
    }
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!drag) return
    const { node, moved, point, button, shift } = drag
    drag = null
    clearPreviewArc()
    const end = pointer(e)
    if (node) {
      const isArrowDrop =
        moved && events.editable() && node.card.zone !== 'deck' && (button === 2 || (button === 0 && shift))
      if (isArrowDrop) {
        const col = arrowColorFor(e)
        if (end && end !== node) {
          events.arrow(node.card, { card: end.card }, col)
        } else {
          const side = playerSideAt(e.clientX, e.clientY)
          if (side != null) events.arrow(node.card, { playerSide: side }, col)
        }
      } else if (point) {
        const under = pointer(e, node)?.card || null
        events.move(node.card, point, under)
      } else if (!moved) {
        if (button === 2) {
          if (events.context) events.context(node.card, e.clientX, e.clientY)
          else events.tap(node.card)
        } else if (node.card.zone === 'deck') events.draw(node.card.side)
        else if (['grave', 'rfg'].includes(node.card.zone) && events.live())
          events.browse(node.card.side, node.card.zone)
        else if (interactive(node.card)) {
          if (events.pickTarget?.(node.card)) {
            setHover(end)
            canvas.style.cursor = hover ? 'pointer' : 'grab'
            return
          }
          const canDbl =
            events.dblclick &&
            events.editable() &&
            node.card.side === 0 &&
            (node.card.zone === 'table' || node.card.zone === 'hand' || node.card.zone === 'stack')
          if (canDbl) {
            const t = performance.now()
            if (lastClickUid === node.card.uid && t - lastClickTime < 260) {
              clearTimeout(clickTimer)
              lastClickUid = null
              lastClickTime = 0
              events.dblclick(node.card)
            } else {
              clearTimeout(clickTimer)
              lastClickUid = node.card.uid
              lastClickTime = t
              const snapCard = node.card
              const snapImg = node.front.material.map.image
              clickTimer = setTimeout(() => {
                lastClickUid = null
                events.inspect(snapCard, snapImg)
              }, 240)
            }
          } else {
            events.inspect(node.card, node.front.material.map.image)
          }
        }
      }
    }
    setHover(end)
    canvas.style.cursor = hover ? 'pointer' : 'grab'
  })
  canvas.onpointerleave = () => setHover(null)
  canvas.onpointercancel = () => {
    drag = null
    clearPreviewArc()
    setHover(null)
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      goal.zoom = clamp(goal.zoom * Math.exp(-e.deltaY * 0.00093), 0.62, 3.9)
    },
    { passive: false },
  )
  function frame(time) {
    const dt = Math.min(0.067, (time - frameTime) / 1000)
    now += dt
    frameTime = time
    const k = 1 - Math.exp(-dt * 11)
    for (const d of Object.keys(goal)) cameraState[d] = ease(cameraState[d], goal[d], k)
    const { pitch, yaw, zoom, x, z } = cameraState
    const distance = (26.2 / zoom) * Math.max(1, 1.56 / camera.aspect)
    origin.set(x, 0, z + 0.32)
    camera.position.setFromSphericalCoords(distance, pitch, yaw).add(origin)
    camera.lookAt(origin)
    for (const n of cards.values()) {
      const { group: g, card, dest } = n
      const held = drag?.node === n && drag.point
      const raised = hover === n && !drag?.moved && !card.hidden
      const hand = card.zone === 'hand' && card.side === 0
      if (n.jump > 0) {
        n.jump = Math.max(0, n.jump - dt * 1.84)
        const u = 1 - n.jump
        g.position.lerpVectors(n.start, dest, u * u * (3 - 2 * u))
        g.position.y += Math.sin(pi * u) * 1.6
        n.spark.material.opacity = card.zone === 'table' ? Math.pow(u, 5) * 0.48 : 0
      } else {
        g.position.lerp(held || dest, k)
        const offset = held ? 1.22 : raised ? (hand ? 0.42 : 0.22) : 0
        g.position.y += offset * k
        n.spark.material.opacity *= 1 - k
      }
      g.rotation.y = ease(g.rotation.y, raised && hand ? 0 : n.yaw, k)
      g.rotation.x = ease(g.rotation.x, held ? 0.09 : n.tilt, k)
      g.scale.setScalar(ease(g.scale.x, n.scale * (raised ? (hand ? 1.18 : 1.065) : 1), k))
      n.aura.visible = !!raised || !!card.attacking
      n.aura.material.color.set(card.attacking ? 0xff7341 : 0xffdda0)
      n.shadow.position.set(g.position.x + 0.05, 0.012, g.position.z + 0.07)
      n.shadow.rotation.z = g.rotation.y
      n.shadow.scale.copy(g.scale)
      n.shadow.material.opacity = 0.95 / (1 + g.position.y)
    }
    for (const a of arcs.values()) a.userData.animate(now)
    if (previewArc) previewArc.userData.animate(now)
    updateRoom(now, dt)
    renderer.render(scene, camera)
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
  return {
    set,
    focus,
    picture: (card) => getMap(card).image,
    cycle: () => reset(mode + 1),
    reset,
    inspect: (card) => events.inspect(card, getMap(card).image),
  }
}
