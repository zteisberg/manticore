import { tabletop } from './table.js'
import { createElement, GalleryHorizontalEnd, Layers } from 'lucide'
import { loadBoard } from './board-layout.js'
import { loadPlaymatGrid } from './playmats.js'
import { createSleeveTexture, loadSleeveScope, loadStoredSleeveRecord, onSleeveChanged } from './sleeves.js'
import { accents, seatAt } from './layout.js'
import { phases } from './showcase.js'
import { joinSpectator, publicTable, watchTarget } from './sharing-state.js'
import {
  COMMANDER_ENTRANCE_STORAGE_KEY,
  createCommanderTracker,
  loadCommanderEntranceEnabled,
} from './commander-entrance.js'
import { createCommanderOverlay } from './commander-overlay.js'
import { createSpectatorFeed } from './spectator.js'

const el = (id) => document.getElementById(id)
const noop = () => {}
function drawCount(count, from, to) {
  const badge = document.createElement('strong')
  badge.className = 'tv-draw'
  badge.textContent = '+' + count
  el('players').append(badge)
  const move = (x, y) => `translate(${x}px, ${y}px) translate(-50%, -50%)`
  const flight = badge.animate(
    [
      { transform: move(from.x, from.y), opacity: 0 },
      { transform: move((from.x + to.cx) / 2, (from.y + to.cy) / 2 - 24), opacity: 1 },
      { transform: move(to.cx, to.cy), opacity: 0 },
    ],
    { duration: 640, easing: 'ease-in-out' },
  )
  flight.onfinish = () => badge.remove()
}
function drawSeats(game) {
  const total = game.players.length
  el('players').className = total > 4 ? 'many' : total > 2 ? 'pod' : ''
  el('players').replaceChildren(
    ...game.players.map((p, side) => {
      const box = document.createElement('section')
      const seat = seatAt(side, total)
      box.className = 'player'
      box.dataset.side = side
      box.classList.toggle('active', side === game.active)
      box.classList.toggle('right', seat.edge === 1)
      box.style.setProperty('--seat-top', seat.top + '%')
      box.style.setProperty('--tint', accents[side % accents.length])
      box.innerHTML = '<div class="portrait"></div><div class="name"></div><div class="numbers"></div>'
      box.firstChild.textContent = p.conceded ? 'Out' : p.life
      box.querySelector('.name').textContent = p.name
      for (const [icon, value, label] of [
        [GalleryHorizontalEnd, p.handCount, 'in hand'],
        [Layers, p.deck, 'in library'],
      ]) {
        const stat = document.createElement('span')
        stat.setAttribute('aria-label', `${value} ${label}`)
        stat.append(createElement(icon), String(value))
        box.lastChild.append(stat)
      }
      return box
    }),
  )
}

export async function startDisplay(query) {
  document.title = 'Manticore · Public table'
  document.body.classList.add('tv')
  el('mainMenu').hidden = true
  const hud = el('hud')
  const bar = document.createElement('div')
  bar.id = 'tvBar'
  bar.innerHTML =
    '<strong>Public table</strong><span></span><button>Camera</button><button>Fullscreen</button>'
  hud.replaceChildren(el('players'), el('arrowOverlay'), bar)
  hud.hidden = false
  const [camera, full] = bar.querySelectorAll('button')
  full.hidden = window.parent !== window
  document.body.classList.toggle('mirrored', full.hidden)
  full.onclick = async () => {
    const result = await window.trice.fullscreen()
    if (result === 'fit' || result === 'error') full.hidden = true
  }
  const board = loadBoard()
  let commanderOverlay = null
  await Promise.all([document.fonts.load('600 42px Cinzel'), document.fonts.load('600 24px DM')])
  const spectator = createSpectatorFeed(hud, bar, (card) => table.picture(card))
  const table = await tabletop(el('world'), {
    publicDisplay: true,
    drawCount,
    inMenu: () => !el('loading').hidden,
    live: () => true,
    editable: () => false,
    selectingByTouch: () => false,
    playmatGrid: loadPlaymatGrid(),
    boardLayout: () => board,
    camera: (name) => (camera.textContent = name),
    summary: noop,
    tap: noop,
    inspect: noop,
    draw: noop,
    browse: noop,
    art(card, img) {
      commanderOverlay?.updateArt(card, img)
      spectator.art(card, img)
    },
  })
  let displaySleeve = null
  async function syncDisplaySleeve() {
    const rec = await loadStoredSleeveRecord()
    const scope = rec?.scope || loadSleeveScope()
    let next = null
    if (rec?.bytes?.byteLength) {
      try {
        next = await createSleeveTexture(rec)
      } catch {}
    }
    const prev = displaySleeve
    displaySleeve = next
    table.setSleeve(next, scope)
    prev?.dispose?.()
  }
  await syncDisplaySleeve()
  onSleeveChanged(() => syncDisplaySleeve())
  camera.onclick = () => table.cycle()
  window.onkeydown = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || el('watchDialog').open) return
    if (event.key.toLowerCase() === 'c') camera.click()
    if (event.key.toLowerCase() === 'f' && !full.hidden) full.click()
  }
  let entranceEnabled = loadCommanderEntranceEnabled()
  const commanderTracker = createCommanderTracker()
  commanderOverlay = createCommanderOverlay({
    root: el('commanderEntrance'),
    canvas: el('commanderEntranceCanvas'),
    skipBtn: el('commanderEntranceSkip'),
    getPicture: (card) => (card ? table.commanderArt(card) : null),
    getCardScreenPos: (cardUid) => (cardUid ? table.projectCard(cardUid) : null),
    onLand: (uid) => table?.commanderLanded(uid),
    getLighting: () => table?.entranceLight(),
    captureBoard: () => table.captureFrame(),
    isEnabled: () => entranceEnabled,
    onActiveChange: spectator.setPaused,
    canPlayNow: () => el('loading').hidden && !el('watchDialog').open,
  })
  window.addEventListener('storage', (event) => {
    if (event.key === COMMANDER_ENTRANCE_STORAGE_KEY) {
      entranceEnabled = loadCommanderEntranceEnabled()
      if (!entranceEnabled) commanderOverlay.clear()
    }
  })
  let seatCount = 0
  let lastGame = null
  const show = (game) => {
    drawSeats(game)
    bar.querySelector('span').textContent =
      [game.turn && 'Turn ' + game.turn, game.players[game.active]?.name, phases[game.phase]]
        .filter(Boolean)
        .join(' · ') || 'Waiting for play'
    const reset = !el('loading').hidden || seatCount !== game.players.length
    const casts = !reset && lastGame ? commanderTracker.observeTransition(lastGame, game) : []
    if (reset) {
      commanderTracker.reset('display')
      commanderOverlay.clear()
    }
    table.set(game, reset)
    lastGame = game
    seatCount = game.players.length
    el('loading').hidden = true
    for (const cast of casts) commanderOverlay.enqueue(cast)
    spectator.update(game)
  }
  const hold = (text) => {
    spectator.clear()
    commanderOverlay.clear()
    el('loading').textContent = text
    el('loading').hidden = false
  }
  if (query.has('watch')) {
    const target = watchTarget(query.get('watch'))
    if (!target || !window.trice.isWeb) return hold('Invalid spectator link')
    return spectate(target, show, hold)
  }
  hold('Waiting for the shared table…')
  const channel = new BroadcastChannel(query.get('display'))
  channel.onmessage = ({ data }) => {
    if (data === 'end') {
      channel.close()
      hold('Sharing ended')
    } else if (data?.players) show(data)
  }
  channel.postMessage('ready')
}

async function spectate({ server, roomId, gameId }, show, hold) {
  const api = window.trice
  const dialog = el('watchDialog')
  const status = el('watchStatus')
  const user = el('watchUser')
  const password = el('watchPassword')
  const remember = el('watchRemember')
  const gamePassword = el('watchGamePassword')
  const submit = el('watchSubmit')
  const profiles = await api.server.profiles()
  const saved = profiles.saved.find(
    (p) => p.host === server.host && p.hasSecret && p.id === profiles.autoReconnectProfileId,
  )
  const signOut = document.createElement('button')
  signOut.textContent = 'Sign out'
  signOut.title = 'Disconnect and forget this spectator login'
  el('tvBar').append(signOut)
  signOut.onclick = async () => {
    watching = false
    hold('Signed out. Stop mirroring before reloading.')
    const profile = (await api.server.profiles()).saved.find(
      (p) => p.host === server.host && p.username === user.value.trim(),
    )
    await api.server.disconnect()
    if (profile) await api.server.deleteProfile(profile.id)
  }
  el('watchTitle').textContent = server.name + ' · Game ' + gameId
  user.value = saved?.username || ''
  remember.checked = Boolean(saved)
  dialog.showModal()
  let watching = false
  function receive({ current }) {
    if (!watching) return
    if (current?.gameId !== gameId || !current.spectating) {
      watching = false
      hold('Spectator session ended. Stop mirroring before reloading.')
      return
    }
    show(publicTable(current))
  }
  api.onFeed(receive)
  api.server.onState((state) => {
    if (watching && !state.connected) receive({})
  })
  async function join() {
    submit.disabled = true
    status.textContent = 'Connecting to ' + server.name + '…'
    try {
      const result = await api.server.connect({
        host: server.host,
        port: server.websocketPort,
        transport: 'wss',
        username: user.value.trim(),
        password: password.value,
        saveProfile: remember.checked || Boolean(saved),
        rememberSecret: remember.checked,
      })
      password.value = ''
      if (!result.ok) throw new Error(result.error)
      status.textContent = 'Joining as a spectator…'
      const view = await joinSpectator(api, roomId, gameId, gamePassword.value)
      gamePassword.value = ''
      watching = true
      dialog.close()
      receive(view)
    } catch (err) {
      status.textContent = err.message
      await api.server.disconnect()
    } finally {
      submit.disabled = false
    }
  }
  el('watchForm').onsubmit = (event) => {
    event.preventDefault()
    if (!submit.disabled) join()
  }
  dialog.oncancel = (event) => event.preventDefault()
  if (saved) await join()
}
