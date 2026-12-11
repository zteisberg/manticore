import {
  createElement,
  BookOpen,
  Play,
  Pause,
  StepBack,
  StepForward,
  RotateCcw,
  Focus,
  Maximize,
  Video,
  Volume2,
  VolumeX,
  CircleHelp,
  X,
  Layers,
  GalleryHorizontalEnd,
  Plug,
  Eye,
  EyeOff,
} from 'lucide'
import { tabletop } from './table.js'
import { phases, beats, library } from './showcase.js'
import { pod } from './pods.js'
import { layout, seatAt, accents } from './layout.js'
const showcase = (step) => pod(step, Number(document.getElementById('count').value))
const el = (id) => document.getElementById(id)
const icon = (id, shape) => el(id).replaceChildren(createElement(shape))
for (const [id, shape] of Object.entries({
  zones: BookOpen,
  prev: StepBack,
  next: StepForward,
  reset: RotateCcw,
  play: Play,
  home: Focus,
  full: Maximize,
  help: CircleHelp,
  sound: VolumeX,
}))
  icon(id, shape)
el('camera').prepend(createElement(Video))
el('source').prepend(createElement(Plug))
function setupDialogs() {
  for (const d of document.querySelectorAll('dialog')) {
    d.onclick = (e) => {
      if (
        (e.target === d && e.clientX < d.getBoundingClientRect().left) ||
        (e.target === d && e.clientX > d.getBoundingClientRect().right)
      )
        d.close()
    }
    for (const x of d.querySelectorAll('.close')) {
      x.replaceChildren(createElement(X))
      x.onclick = () => d.close()
    }
  }
}
setupDialogs()
let previousLife = [],
  status = {},
  privateHand = false,
  deck = null,
  stock = [],
  inspecting = null
let step = 0,
  playing = false,
  game = showcase(0),
  live = false,
  table,
  voice,
  timer,
  autotimer,
  sound = false,
  uid = 0
function chime(hz = 360) {
  if (!sound) return
  voice ??= new AudioContext()
  const t = voice.currentTime
  for (const k of [1, 1.5, 2.01]) {
    const o = voice.createOscillator(),
      g = voice.createGain()
    o.frequency.value = hz * k
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.032 / k, t + 0.018)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72 / k)
    o.connect(g).connect(voice.destination)
    o.start()
    o.stop(t + 0.88)
  }
}
function toast(message) {
  el('toast').textContent = message
  el('toast').classList.add('visible')
  clearTimeout(timer)
  timer = setTimeout(() => el('toast').classList.remove('visible'), 1900)
}
function render(instant = false) {
  el('phase').textContent = phases[game.phase] || 'Waiting for play'
  el('turn').textContent = game.turn ? 'Turn ' + String(game.turn).padStart(2, '0') : 'Cockatrice'
  el('progress').replaceChildren(
    ...phases.map((title, i) => {
      const b = document.createElement('b')
      b.title = title
      b.className = i === game.phase ? 'current' : i < game.phase ? 'past' : ''
      return b
    }),
  )
  const total = game.players.length
  el('players').replaceChildren()
  el('players').className = total > 4 ? 'many' : total > 2 ? 'pod' : ''
  for (const [idx, p] of game.players.entries()) {
    const seat = seatAt(idx, total),
      box = document.createElement('section')
    box.className = 'player' + (idx === 1 ? ' rival' : '') + (seat.edge === 1 ? ' right' : '')
    box.style.setProperty('--tint', accents[idx % accents.length])
    box.style.top = seat.top + '%'
    box.title = p.name + ' · Focus seat ' + (idx + 1)
    el('players').append(box)
    box.classList.toggle('active', idx === game.active)
    box.innerHTML =
      '<div class="portrait"><div class="life"></div></div><div class="name"></div><div class="numbers"></div>'
    const portrait = box.querySelector('.portrait')
    portrait.onclick = () => table.focus(idx)
    if (idx >= 2) {
      const art = (idx - 2) % 4
      portrait.style.backgroundImage = 'url(seats.webp)'
      portrait.style.backgroundPosition = (art % 2 ? 100 : 0) + '% ' + (art > 1 ? 100 : 0) + '%'
    }
    if (idx >= 6) {
      portrait.style.backgroundImage = 'url(atlas.webp)'
      portrait.style.backgroundSize = '400% 200%'
      portrait.style.backgroundPosition = idx === 6 ? '0% 100%' : '66.6667% 0%'
    }
    const delta = p.life - previousLife[idx]
    if (delta && !instant) {
      const pop = document.createElement('strong')
      pop.className = 'delta'
      pop.textContent = (delta > 0 ? '+' : '') + delta
      pop.style.color = delta > 0 ? '#92ffd0' : '#ff9974'
      portrait.append(pop)
    }
    box.querySelector('.name').textContent = p.name + (p.conceded ? ' · Out' : '')
    box.querySelector('.life').textContent = p.life
    const numbers = box.querySelector('.numbers')
    numbers.title = 'Browse zones'
    numbers.onclick = () => browse(idx, 'table')
    for (const [shape, num] of [
      [GalleryHorizontalEnd, game.cards.filter((c) => c.zone === 'hand' && c.side === idx).length],
      [Layers, p.deck],
    ]) {
      const n = document.createElement('span')
      n.textContent = num
      numbers.append(createElement(shape), n)
    }
  }
  previousLife = game.players.map((p) => p.life)
  el('demo').hidden = live || !!deck
  el('liveInfo').hidden = !live && !deck
  el('redeal').hidden = !deck
  el('status').textContent = deck
    ? 'Practice'
    : !status.running
      ? 'Offline'
      : game.started
        ? 'Live · ' + total + ' seats'
        : 'Waiting'
  icon('privacy', privateHand ? EyeOff : Eye)
  el('steps').textContent = String(step + 1).padStart(2, '0') + ' / ' + beats.length
  el('caption').textContent = 'Demo match'
  if (el('library').open) refreshZones()
  table.set(
    privateHand
      ? {
          ...game,
          cards: game.cards.map((c) =>
            c.zone === 'hand' ? { uid: c.uid, side: c.side, zone: 'hand', hidden: true } : c,
          ),
        }
      : game,
    instant,
  )
}
function pause() {
  clearTimeout(autotimer)
  playing = false
  icon('play', Play)
}
function schedule() {
  if (!playing) return
  clearTimeout(autotimer)
  autotimer = setTimeout(() => {
    advance(1)
    schedule()
  }, 3100)
}
function advance(by) {
  if (live || deck) return
  step = (step + by + beats.length) % beats.length
  game = showcase(step)
  render()
  chime(231 + step * 18)
  toast(beats[step])
}
function edit() {
  if (live) return false
  pause()
  return true
}
function tap(card) {
  if (card.zone !== 'table' || !edit()) return
  card.tapped = !card.tapped
  chime(card.tapped ? 222 : 333)
  render()
}
function move(card, p) {
  if (!edit() || card.hidden) return
  card = game.cards.find((c) => c.uid === card.uid) || card
  const other = layout(game).positions.filter((o) => o.card.zone === 'table' && card.uid !== o.card.uid)
  if (card.zone === 'grave') game.players[card.side].grave = Math.max(0, game.players[card.side].grave - 1)
  Object.assign(card, {
    zone: 'table',
    world: true,
    scale: seatAt(card.side, game.players.length).scale,
    x: Math.min(10, Math.max(-10, p.x)),
    z: Math.min(6, Math.max(-6, p.z)),
  })
  card.lift = Math.max(
    0.075,
    ...other.filter((o) => Math.hypot(o.x - card.x, o.z - card.z) < 1.95 * o.scale).map((o) => o.y + 0.095),
  )
  render()
  chime(282)
}
function draw(side) {
  if (!edit()) return
  const p = game.players[side]
  if (!p.deck) return
  if (game.cards.filter((c) => c.zone === 'hand' && c.side === side).length >= 16)
    return toast('Play a card to make room')
  if (deck && side === 0) {
    const drawn = stock.pop()
    if (!drawn) return
    p.deck = stock.length
    game.cards.push({ ...drawn, uid: 'practice' + uid++, side: 0, zone: 'hand' })
    render()
    chime(481)
    return
  }
  p.deck--
  const art = (uid * 7 + 2) % library.length
  const [name, type, pt, tint, note] = library[art]
  game.cards.push({
    uid: 'draw' + uid++,
    side,
    art,
    name,
    type,
    pt,
    tint,
    note,
    zone: 'hand',
    hidden: !!side,
  })
  render()
  chime(481)
}
function arrow(a, b) {
  if (!edit()) return
  const i = game.arrows.findIndex((x) => x.from === a.uid && x.to === b.uid)
  if (i < 0) game.arrows.push({ from: a.uid, to: b.uid, color: a.side ? '#ff7045' : '#56eaff' })
  else game.arrows.splice(i, 1)
  render()
  chime(429)
}
const zones = { table: 'Battlefield', hand: 'Hand', grave: 'Graveyard', rfg: 'Exile', stack: 'Stack' }
let selectedSeat = 0,
  selectedZone = 'table'
function loadArt(pic, img) {
  pic.src = img.src || img.toDataURL()
}
function refreshZones() {
  const list = el('collection')
  if (!game.players.length) {
    el('library').close()
    return
  }
  selectedSeat = Math.min(selectedSeat, game.players.length - 1)
  const p = game.players[selectedSeat]
  el('seatName').textContent = p.name
  el('seatPicker').replaceChildren(
    ...game.players.map((x, i) => new Option(x.name, i, false, i === selectedSeat)),
  )
  const mine = game.cards.filter((c) => c.side === selectedSeat)
  const selected = mine.filter((c) => c.zone === selectedZone)
  el('tabs').replaceChildren(
    ...Object.entries(zones).map(([zone, label]) => {
      const b = document.createElement('button')
      const n = p[zone] ?? mine.filter((c) => c.zone === zone).length
      b.textContent = label + '  ' + n
      b.setAttribute('aria-pressed', zone === selectedZone)
      b.onclick = () => {
        selectedZone = zone
        refreshZones()
      }
      return b
    }),
  )
  list.replaceChildren()
  if (!selected.length) {
    const msg = document.createElement('p')
    msg.textContent = 'No cards in this zone.'
    list.append(msg)
  }
  for (const c of selected.slice(0, 240)) {
    const b = document.createElement('button'),
      pic = new Image(),
      name = document.createElement('span')
    const hidden = c.hidden || (c.zone === 'hand' && privateHand)
    name.textContent = hidden ? 'Face down' : c.name
    b.disabled = !!hidden
    pic.alt = name.textContent
    pic.dataset.uid = c.uid
    loadArt(pic, table.picture(hidden ? { hidden: true } : c))
    b.append(pic, name)
    b.onclick = () => table.inspect(c)
    list.append(b)
  }
  if (selected.length > 240) {
    const msg = document.createElement('p')
    msg.textContent = 'Showing the first 240 cards.'
    list.append(msg)
  }
}
function browse(seat = 0, zone = 'table') {
  if (!game.players.length) return toast('Waiting for a game')
  pause()
  selectedSeat = seat
  selectedZone = zone
  refreshZones()
  el('library').showModal()
}
el('seatPicker').onchange = () => {
  selectedSeat = Number(el('seatPicker').value)
  refreshZones()
}
el('zones').onclick = () => browse()
function inspect(card, img) {
  inspecting = card
  if (!live) pause()
  const d = el('details')
  const pic = new Image()
  loadArt(pic, img)
  pic.alt = card.name
  el('preview').replaceChildren(pic)
  el('kind').textContent = [card.type || card.zone, card.pt].filter(Boolean).join('  ·  ')
  el('title').textContent = card.name || 'Unknown card'
  const count = Object.values(card.counters || {}).filter(Boolean)
  el('note').textContent = [
    card.note,
    card.tapped ? 'Tapped' : '',
    count.length ? 'Counters ' + count.join(' / ') : '',
  ]
    .filter(Boolean)
    .join('   ·   ')
  el('actions').replaceChildren()
  function action(title, fn) {
    const b = document.createElement('button')
    b.textContent = title
    b.onclick = () => {
      d.close()
      fn()
    }
    el('actions').append(b)
  }
  if (!live && card.zone === 'table') {
    action(card.tapped ? 'Untap' : 'Tap', () => tap(card))
    for (const delta of [1, -1])
      action((delta > 0 ? '+' : '−') + ' Counter', () => {
        card.counters ??= {}
        card.counters[1] = Math.max(0, (card.counters[1] || 0) + delta)
        render()
      })
  } else if (!live)
    action('Play to table', () => {
      const s = seatAt(card.side, game.players.length)
      move(card, { x: s.x + 4.7 * s.scale, z: s.z - s.sign * 1.3 * s.scale })
    })
  d.showModal()
}
el('details').onclose = () => {
  inspecting = null
  el('preview').replaceChildren()
}
el('count').onchange = () => el('reset').click()
el('play').onclick = () => {
  if (playing) return pause()
  playing = true
  icon('play', Pause)
  advance(1)
  schedule()
}
el('next').onclick = () => {
  pause()
  advance(1)
}
el('prev').onclick = () => {
  pause()
  advance(-1)
}
el('reset').onclick = () => {
  pause()
  step = 0
  game = showcase(0)
  table.reset()
  render(true)
  toast('Demo reset')
}
el('sound').onclick = () => {
  sound = !sound
  icon('sound', sound ? Volume2 : VolumeX)
  chime(374)
}
el('camera').onclick = () => table.cycle()
el('home').onclick = () => table.reset()
el('help').onclick = () => {
  pause()
  el('guide').showModal()
}
el('full').onclick = () => window.trice.fullscreen()
window.onkeydown = (e) => {
  if (document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.target.tagName === 'SELECT' && e.key.startsWith('Arrow')) return
  const key = e.key.toLowerCase()
  if (/^[1-9]$/.test(key)) {
    table.focus(Number(key) - 1)
    return
  }
  if (key === 'h') {
    el('hud').hidden = !el('hud').hidden
    return
  }
  const id =
    {
      f: 'full',
      f11: 'full',
      home: 'home',
      c: 'camera',
      m: 'sound',
      g: 'zones',
      p: 'privacy',
      '?': 'help',
      escape: 'home',
    }[key] ||
    (!live && !deck && { ' ': 'play', arrowright: 'next', arrowleft: 'prev', r: 'reset' }[key])
  if (id) {
    e.preventDefault()
    el(id).click()
  }
}
function updateSources() {
  const running = status.running
  el('launchOptions').hidden = !!running
  el('attached').hidden = !running
  el('launch').disabled = !status.found
  el('sourceText').textContent = live ? 'Cockatrice' : running ? 'Sources' : 'Connect'
  el('source').classList.toggle('ready', !!running)
  el('connection').textContent = !status.found
    ? 'Cockatrice was not found in Program Files.'
    : status.notice || ''
  el('sessionNote').textContent = status.current
    ? 'Using one client perspective. Other hands remain hidden.'
    : 'Start or join a game in the Cockatrice window. You can switch to practice while you wait.'
  el('games').hidden = status.games?.length < 2
  el('games').replaceChildren(
    ...(status.games || []).map(
      (key) => new Option(key.replace('_client-', ' · Game '), key, false, key === status.current?.key),
    ),
  )
  el('watch').textContent = status.current ? 'Watch table' : 'Wait for game'
  if (status.errors)
    el('connection').textContent = 'Some events could not be read. Rejoin the game to resync.'
}
function follow(data, reset = false) {
  const last = game
  if (live && data.errors > (status.errors || 0)) toast('Missed a game event · Rejoin to resync')
  status = data
  updateSources()
  if (!live) return
  if (
    inspecting &&
    !data.current?.cards.some((c) => c.uid === inspecting.uid && !c.hidden && c.name === inspecting.name)
  )
    el('details').close()
  if (!data.running) {
    demo()
    toast('Cockatrice closed · Back to demo')
    return
  }
  game = data.current || { phase: -1, active: -1, players: [], cards: [], arrows: [] }
  if (reset || last.key !== game.key) table.reset()
  if (last.phase !== game.phase || last.active !== game.active) chime(316)
  render(reset || last.key !== game.key)
  if (!game.started) {
    el('phase').textContent = game.players.length ? 'Preparing decks' : 'Waiting for game'
    el('turn').textContent = 'Cockatrice'
  }
}
function watch(data) {
  pause()
  deck = null
  stock = []
  live = true
  el('connect').close()
  follow(data, true)
}
function demo() {
  pause()
  deck = null
  live = false
  stock = []
  privateHand = false
  el('connect').close()
  updateSources()
  el('reset').click()
}
function practice() {
  pause()
  live = false
  privateHand = false
  step = 0
  stock = deck.slice()
  for (let i = stock.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[stock[i], stock[j]] = [stock[j], stock[i]]
  }
  game = showcase(0)
  game.cards = game.cards.filter((c) => c.side !== 0)
  game.players[0] = { name: 'You', life: game.players.length > 2 ? 40 : 20, deck: 0, grave: 0, rfg: 0 }
  game.active = 0
  game.turn = 1
  game.phase = 3
  game.arrows = []
  for (const card of stock.splice(0, 7))
    game.cards.push({ ...card, uid: 'practice' + uid++, side: 0, zone: 'hand' })
  game.players[0].deck = stock.length
  table.reset()
  render(true)
  updateSources()
  el('connect').close()
  toast('Drag cards from your hand to the table')
}
el('importDeck').onclick = async () => {
  try {
    const xml = await window.trice.deck()
    if (!xml) return
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error()
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    const list = []
    for (const c of doc.querySelectorAll('cockatrice_deck > zone[name="main"] > card')) {
      const name = c.getAttribute('name'),
        print = c.getAttribute('providerId') || c.getAttribute('uuid') || ''
      const count = Number(c.getAttribute('number') || 1)
      if (!name || !Number.isInteger(count) || count < 1 || count + list.length > 4096) throw new Error()
      for (let i = 0; i < count; i++) list.push({ name, print })
    }
    if (!list.length) throw new Error()
    deck = list
    practice()
  } catch {
    el('connection').textContent = 'Could not read the main zone of this deck.'
  }
}
el('source').onclick = async () => {
  pause()
  status = await window.trice.status()
  updateSources()
  el('connect').showModal()
}
el('launch').onclick = async () => {
  el('launch').disabled = true
  try {
    const data = await window.trice.launch(el('online').checked)
    if (data.running) watch(data)
    else {
      status = data
      updateSources()
    }
  } catch {
    el('connection').textContent = 'Unable to start Cockatrice.'
  } finally {
    el('launch').disabled = false
  }
}
el('games').onchange = async () => follow(await window.trice.choose(el('games').value), true)
el('watch').onclick = () => watch(status)
el('demoMode').onclick = el('back').onclick = demo
el('privacy').onclick = () => {
  privateHand = !privateHand
  render(true)
  toast(privateHand ? 'Hand hidden' : 'Hand visible')
}
el('redeal').onclick = practice
async function start() {
  await Promise.all([document.fonts.load('600 42px Cinzel'), document.fonts.load('600 24px DM')])
  table = await tabletop(el('world'), {
    tap,
    draw,
    move,
    arrow,
    inspect,
    browse,
    live: () => live,
    art: (card, img) => {
      if (el('library').open) {
        for (const pic of el('collection').querySelectorAll('button:not(:disabled) img')) {
          const current = game.cards.find((c) => c.uid === pic.dataset.uid)
          if (current?.name === card.name && current.print === card.print) loadArt(pic, img)
        }
      }
      if (inspecting?.name === card.name && inspecting?.print === card.print)
        el('preview').querySelector('img').src = img.src
    },
    editable: () => !live,
    camera: (name) => (el('camera').querySelector('span').textContent = name),
  })
  window.trice.onFeed((data) => follow(data))
  status = await window.trice.status()
  updateSources()
  el('source').hidden = false
  render(true)
  el('loading').hidden = true
}
start().catch((err) => {
  console.error(err.stack)
  el('loading').textContent = 'Unable to open the table · ' + err.message
})
