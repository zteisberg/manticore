import {
  createElement,
  BookOpen,
  ScrollText,
  Play,
  Pause,
  StepBack,
  StepForward,
  RotateCcw,
  Focus,
  Maximize,
  Minimize,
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
  Globe,
  PanelRight,
  MessageSquarePlus,
  Settings,
  Keyboard,
  ChevronRight,
  Radio,
  FolderOpen,
  LogOut,
  Menu,
  RotateCw,
  SquareStack,
  SquareDashedMousePointer,
  Shuffle,
  Hexagon,
  Dices,
  Ellipsis,
  MessageSquare,
  FilePlus2,
  ClipboardPaste,
  Save,
  Search,
  Pencil,
  LayoutGrid,
  List,
  RefreshCw,
  Plus,
  ArrowUpDown,
  Crown,
  Sunrise,
  Sun,
  SunMoon,
  Moon,
  Swords,
  Shield,
  Sparkles,
  Sunset,
  Users,
} from 'lucide'
import releases from '../releases.json'
import { tabletop } from './table.js'
import { createSharing } from './sharing.js'
import { phases, beats, library } from './showcase.js'
import { createDemoMatch, createPracticeMatch } from './local-game.js'
import { layout, seatAt, accents, worldToGrid, fieldOffset, battlefieldFrame } from './layout.js'
import {
  LAND_ROW,
  isLandCard,
  liveTableCoordsForPlay,
  practiceLandSpot,
  shouldAutoPlaceLand,
} from './land-zone.js'
import { liveCardMoves } from './card-moves.js'
import { loadBoard, saveBoard } from './board-layout.js'
import { setupBoardEditor } from './board-editor.js'
import { setupPlaymats, loadPlaymatGrid, savePlaymatGrid } from './playmats.js'
import {
  createSleeveTexture,
  loadSleeveScope,
  loadStoredSleeveRecord,
  setupSleeveSettings,
} from './sleeves.js'
import { createLobby } from './lobby.js'
import { createMenus } from './menus.js'
import { animateMenuHair } from './menu-hair.js'
import { createMenuMusic } from './menu-music.js'
import { showCost, playerCounterRows } from './mana.js'
import { panel, button, node } from './brew.js'
import { castCommander, syncPracticeDeckTops } from './practice.js'
import { shuffle as shuffleCards } from './commander.js'
import { commanderMove, createOpeningHand } from './opening-hand.js'
import { effectiveCardPt, tableMetaTargets } from './card-stats.js'
import {
  concedeDialogCopy,
  isAltTokenShortcut,
  isConcedeShortcut,
  isCtrlTokenShortcut,
  isTokenKey,
  tokenButtonShortcut,
} from './shortcuts.js'
import { parseCod, serializeCod } from './cod.js'
import { createDeckEditor } from './deck.js'
import { createLibrary } from './deck-library.js'
import { createDeckStorage } from './deck-storage.js'
import { createSfx, zoneCue } from './sfx.js'
import {
  createCommanderTracker,
  loadCommanderEntranceEnabled,
  saveCommanderEntranceEnabled,
} from './commander-entrance.js'
import { createCommanderSfx } from './commander-sfx.js'
import { createCommanderOverlay } from './commander-overlay.js'
import {
  canControlTurn,
  canPassTurn,
  createTurnNotice,
  notYourTurnToast,
  passTurnTitle,
  tableTransition,
  turnWaitReason,
} from './turn-notice.js'
import {
  loadHandSortSettings,
  saveHandSortSettings,
  sortHandCards,
  orderHandCards,
  applyHandSort,
} from './hand-sort.js'
import { installTooltips } from './tooltips.js'
import { bindSeatControls } from './life-controls.js'
import {
  DEFAULT_CHAT_SPLIT,
  loadDrawerState,
  saveDrawerState,
  toggleDrawerOpen,
  setDrawerMode,
  toggleDrawerChat,
  toggleDrawerChatOnly,
  setDrawerChatSplit,
  drawerView,
} from './drawer.js'
const sfx = createSfx({ panFor: (opts) => table?.soundPan(opts) ?? 0 })
const el = (id) => document.getElementById(id)
const phaseIcons = [
  RotateCcw,
  Sunrise,
  GalleryHorizontalEnd,
  Sun,
  Swords,
  Swords,
  Shield,
  Sparkles,
  Sunset,
  SunMoon,
  Moon,
]
const icon = (id, shape) => el(id).replaceChildren(createElement(shape))
const turnNotice = createTurnNotice(el('turnNotice'), (turn, phase) =>
  icon('noticeSeal', turn ? Crown : phaseIcons[phase]),
)
for (const [id, shape] of Object.entries({
  zones: BookOpen,
  prev: StepBack,
  next: StepForward,
  reset: RotateCcw,
  play: Play,
  home: Focus,
  full: Maximize,
  help: CircleHelp,
  settingsBtn: Settings,
  sound: VolumeX,
  cardDrawerBtn: PanelRight,
  closeCardDrawer: X,
  gameChatBtn: MessageSquare,
  deGridBtn: LayoutGrid,
  deListBtn: List,
}))
  icon(id, shape)
const menuIcons = {
  menuResume: Play,
  menuConnect: Globe,
  menuDecks: FolderOpen,
  menuDeckEditor: Layers,
  menuPractice: Play,
  menuCompanion: Radio,
  menuDemo: Play,
  menuDisconnect: LogOut,
}
for (const [id, shape] of Object.entries({
  ...menuIcons,
  menuSettings: Settings,
  menuHelp: Keyboard,
  menuFeedback: MessageSquarePlus,
  menuFull: Maximize,
  camera: Video,
  touchSelect: SquareDashedMousePointer,
  source: Plug,
  lobbyBtn: Globe,
  feedbackBtn: MessageSquarePlus,
  back: Menu,
  untapBtn: RotateCcw,
  drawBtn: SquareStack,
  shuffleBtn: Shuffle,
  tokenBtn: Hexagon,
  rollBtn: Dices,
  moreActionsBtn: Ellipsis,
  redeal: RotateCw,
  deNewBtn: FilePlus2,
  deOpenBtn: FolderOpen,
  deImportTextBtn: ClipboardPaste,
  deSaveBtn: Save,
  dePracticeBtn: Play,
  deSearchForm: Search,
  dlImportFolderBtn: FolderOpen,
  dlImportFilesBtn: FilePlus2,
  dlNewBtn: Plus,
  dlPodBtn: SquareStack,
  dlEditorBtn: Layers,
  openCreateGame: Plus,
  lobbyRefresh: RefreshCw,
  lobbyInfoRefresh: RefreshCw,
  lobbyInfoDisconnect: LogOut,
  lobbyTabGames: Swords,
  lobbyTabRooms: Layers,
  lobbyTabChat: MessageSquare,
  lobbyTabPlayers: Users,
  lobbyTabInfo: Globe,
  handSortBtn: ArrowUpDown,
  openingSortBtn: ArrowUpDown,
  drawerChatBtn: MessageSquare,
})) {
  el(id).prepend(createElement(shape))
}
for (const id of Object.keys(menuIcons)) el(id).append(createElement(ChevronRight))
function setupPatchNotes() {
  const [latest] = releases
  const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
  function setDate(time, date) {
    time.dateTime = date
    time.textContent = dates.format(new Date(date))
  }
  el('patchTitle').prepend(createElement(ScrollText))
  el('menuVersion').textContent = 'v' + latest.version
  el('patchPreview').textContent = latest.notes[0]
  setDate(el('patchDate'), latest.date)
  el('patchHistory').append(createElement(ChevronRight))
  el('patchHistory').onclick = () => {
    const history = el('patchReleases')
    if (!history.childElementCount) {
      for (const { version, date, notes } of releases) {
        const heading = document.createElement('h3')
        const time = document.createElement('time')
        setDate(time, date)
        heading.append('v' + version, time)
        const list = document.createElement('ul')
        for (const note of notes) {
          const item = document.createElement('li')
          item.textContent = note
          list.append(item)
        }
        history.append(heading, list)
      }
    }
    el('patchDialog').showModal()
    history.scrollTop = 0
  }
}
setupPatchNotes()
document.querySelector('.de-title-row').append(createElement(Pencil))

// Scatter lights at the edges and along the forest silhouette. CSS handles all motion after setup.
const motes = document.querySelector('.menu-motes')
for (const [left, right, count] of [
  [0, 11, 9],
  [39, 51, 16],
  [78, 100, 18],
]) {
  for (let i = 0; i < count; i++) {
    const mote = document.createElement('i')
    const duration = 9 + Math.random() * 10
    mote.style.left = `${left + Math.random() * (right - left)}%`
    mote.style.top = `${((i + Math.random()) / count) * 100}%`
    mote.style.fontSize = `${0.1 + Math.random() * 0.2}rem`
    mote.style.animationDuration = `${duration}s`
    mote.style.animationDelay = `${-Math.random() * duration}s`
    motes.append(mote)
  }
}

const FEEDBACK_URL =
  'https://docs.google.com/document/d/1IuqEsI9Zu330-lhz7-2HRsKBvO14NAGPVxkeLLzgvhY/edit?usp=sharing'
function openFeedback() {
  if (window.trice?.openExternal) window.trice.openExternal(FEEDBACK_URL)
  else window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer')
}
function setupDialogs() {
  for (const d of document.querySelectorAll('dialog')) {
    if (d.getAttribute('closedby') === 'none') {
      d.oncancel = (event) => event.preventDefault()
      continue
    }
    d.onclick = (e) => {
      if (
        e.target === d &&
        (e.clientX || e.clientY) &&
        (e.clientX < d.getBoundingClientRect().left ||
          e.clientX > d.getBoundingClientRect().right ||
          e.clientY < d.getBoundingClientRect().top ||
          e.clientY > d.getBoundingClientRect().bottom)
      )
        d.close()
    }
    for (const x of d.querySelectorAll('.close')) {
      x.replaceChildren(createElement(X))
      if (!x.hasAttribute('aria-label')) x.setAttribute('aria-label', 'Close')
      x.onclick = () => d.close()
    }
  }
}
setupDialogs()
installTooltips()
document.addEventListener(
  'contextmenu',
  (e) => {
    if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable="true"]')) return
    e.preventDefault()
  },
  true,
)
let previousLife = [],
  status = {},
  privateHand = false,
  deck = null,
  practiceRecordId = null,
  inspecting = null
const emptyTable = () => ({ phase: -1, active: -1, turn: 0, players: [], cards: [], arrows: [] })
let step = 0,
  playing = false,
  inMenu = true,
  activeSession = false,
  game = emptyTable(),
  live = false,
  localMatch = null,
  table,
  lobby,
  menus,
  deckEditor,
  sleeveUi,
  deckStorage,
  timer,
  autotimer,
  uid = 0,
  lastLogId = 0,
  lastRevealId = 0,
  pendingPeekUid = null,
  unreadChat = false,
  hoveredCard = null,
  previewCard = null,
  drawerState = loadDrawerState(typeof localStorage !== 'undefined' ? localStorage : null),
  drawerChatSignature = '',
  playmatGrid = loadPlaymatGrid(),
  commanderEntranceEnabled = loadCommanderEntranceEnabled(),
  board = loadBoard(),
  handSort = loadHandSortSettings(),
  handManualOrder = [],
  handSortVersion = 0,
  opening = null
const commanderTracker = createCommanderTracker()
const commanderSfx = createCommanderSfx({ getAudioSettings: () => sfx.getSettings() })
const commanderOverlay = createCommanderOverlay({
  root: el('commanderEntrance'),
  canvas: el('commanderEntranceCanvas'),
  skipBtn: el('commanderEntranceSkip'),
  getPicture: (card) => (card && table ? table.commanderArt(card) : null),
  getCardScreenPos: (cardUid) => (cardUid && table?.projectCard ? table.projectCard(cardUid) : null),
  onLand: (uid) => table?.commanderLanded(uid),
  getLighting: () => table?.entranceLight(),
  captureBoard: () => table?.captureFrame?.() || null,
  isFullscreenMode: () => inMenu,
  sfx: commanderSfx,
  isEnabled: () => commanderEntranceEnabled,
  canPlayNow: () => !inMenu && !el('mirrorDialog')?.open && !document.querySelector('dialog[open]'),
})
function previewCommanderEntrance() {
  const sample = game.cards?.find((c) => c.zone === 'stack' && !c.hidden && c.name) ||
    game.cards?.find((c) => c.leader != null && !c.hidden && c.name) ||
    game.cards?.find((c) => c.zone === 'table' && !c.hidden && c.name) || {
      uid: null,
      art: 5,
      name: 'Cindermaw',
      type: 'Elder dragon',
      pt: '5/5',
      tint: '#ff7756',
    }
  const seatIndex = sample.side ?? 0
  const playerName = game.players?.[seatIndex]?.name || 'Liora'
  if (el('settingsDialog')?.open) el('settingsDialog').close()
  commanderOverlay.enqueue(
    {
      uid: sample.uid || null,
      card: sample,
      name: sample.name,
      print: sample.print || '',
      side: seatIndex,
      playerName,
      accent: accents[Math.max(0, seatIndex) % accents.length] || '#e5bd6c',
      preview: true,
    },
    { force: true },
  )
}
const cardMetaCache = new Map()
const cardMetaPromises = new Map()
const cardMetaAttempted = new Set()
const pendingHandPlays = new Set()
const sharing = createSharing(
  el,
  () => game,
  () => lobby?.state(),
)
el('mirrorDialog').addEventListener('close', () => render(true))
function resetHandManualOrder() {
  handManualOrder = []
  handSortVersion++
}
function visibleOwnHand(source = game) {
  return (source?.cards || []).filter((c) => c && c.side === 0 && c.zone === 'hand' && !c.hidden)
}
function lookupCachedMeta(card) {
  return card?.name ? cardMetaCache.get(card.name) || null : null
}
function orderedGameView(source = game) {
  return applyHandSort(source, {
    auto: handSort.auto,
    by: handSort.by,
    manualOrder: handManualOrder,
    getMeta: lookupCachedMeta,
  })
}
async function ensureCardMeta(cards, { forceRetry = false } = {}) {
  const fetcher = window.trice?.cardMeta
  if (!fetcher || !Array.isArray(cards) || !cards.length) return false
  const names = []
  const seen = new Set()
  for (const c of cards) {
    if (!c || c.hidden || c.art != null || !c.name) continue
    const name = String(c.name).trim()
    if (!name || seen.has(name) || cardMetaCache.has(name)) continue
    if (!forceRetry && cardMetaAttempted.has(name) && !cardMetaPromises.has(name)) continue
    seen.add(name)
    names.push(name)
  }
  if (!names.length) return false

  const waiting = []
  const fresh = []
  for (const name of names) {
    if (cardMetaPromises.has(name)) waiting.push(cardMetaPromises.get(name))
    else fresh.push(name)
  }
  let added = false
  if (fresh.length) {
    const req = (async () => {
      try {
        const res = await fetcher(fresh)
        const stillMissing = []
        for (const name of fresh) {
          const info = res?.[name] || null
          if (info) {
            cardMetaCache.set(name, info)
            added = true
          } else {
            stillMissing.push(name)
          }
        }
        if (stillMissing.length && window.trice?.deckMeta) {
          const fallback = await window.trice.deckMeta(stillMissing)
          for (const name of stillMissing) {
            const info = fallback?.[name] || null
            if (info) {
              cardMetaCache.set(name, info)
              added = true
            }
          }
        }
      } catch {
      } finally {
        for (const name of fresh) {
          cardMetaAttempted.add(name)
          cardMetaPromises.delete(name)
        }
      }
      if (added && !inMenu) table?.refreshBadges()
      return added
    })()
    for (const name of fresh) cardMetaPromises.set(name, req)
    waiting.push(req)
  }
  const results = await Promise.all(waiting)
  return added || results.some(Boolean)
}
function canShowOwnHand() {
  return !privateHand || Boolean(opening?.isRevealed())
}
function needsHandPlayMeta(card, faceDown = false) {
  if (faceDown || !card || card.zone !== 'hand' || card.hidden || card.faceDown || card.art != null) {
    return false
  }
  if (!card.name || cardMetaCache.has(card.name)) return false
  if (isLandCard(card, null)) return false
  return Boolean(window.trice?.cardMeta)
}
function withHandPlayMeta(cards, fn, { faceDown = false, timeoutMs = 250 } = {}) {
  const list = (Array.isArray(cards) ? cards : [cards]).filter(Boolean)
  const missing = list.filter((c) => needsHandPlayMeta(c, faceDown))
  if (!missing.length) return fn(list)
  const locked = list.filter((c) => c.zone === 'hand' && !pendingHandPlays.has(c.uid))
  if (!locked.length) return null
  for (const c of locked) pendingHandPlays.add(c.uid)
  const timer = new Promise((resolve) => setTimeout(resolve, timeoutMs))
  return Promise.race([ensureCardMeta(missing), timer]).then(() => {
    for (const c of locked) pendingHandPlays.delete(c.uid)
    const liveCards = list
      .map((c) => game.cards.find((x) => x.uid === c.uid && x.zone === c.zone))
      .filter(Boolean)
    if (!liveCards.length) return null
    return fn(liveCards)
  })
}
function hydrateHandMeta(cards) {
  if (inMenu || !canShowOwnHand()) return
  const missing = cards.filter(
    (c) =>
      c &&
      !c.hidden &&
      c.art == null &&
      c.name &&
      !cardMetaCache.has(c.name) &&
      !cardMetaAttempted.has(c.name) &&
      !cardMetaPromises.has(c.name),
  )
  if (!missing.length) return
  const version = handSortVersion
  ensureCardMeta(missing).then((updated) => {
    if (updated && handSort.auto && !inMenu && canShowOwnHand() && version === handSortVersion) {
      render(false)
    }
  })
}
function syncHandSortUi(source = game) {
  const bar = el('handSortBar')
  const modeLabel = handSort.by === 'color' ? 'color' : 'card type'
  const showBar =
    !inMenu &&
    !privateHand &&
    game.players.length > 0 &&
    (!live || (Boolean(game.started) && !game.spectating))
  if (bar) bar.hidden = !showBar
  el('openHand').hidden = !showBar
  el('handCount').textContent = source.cards.filter((c) => c.side === 0 && c.zone === 'hand').length
  if (!showBar && el('library').classList.contains('hand-screen')) el('library').close()
  const visibleCount = visibleOwnHand(source).length
  const sortBtn = el('handSortBtn')
  if (sortBtn) {
    sortBtn.disabled = visibleCount < 2
    sortBtn.title =
      visibleCount < 2 ? 'Need at least 2 cards in hand to sort' : `Sort hand now by ${modeLabel}`
  }
  for (const btn of el('handSortBy')?.querySelectorAll('button[data-sort]') || []) {
    btn.setAttribute('aria-pressed', String(btn.dataset.sort === handSort.by))
  }
  const autoBtn = el('handAutoSortBtn')
  if (autoBtn) {
    autoBtn.setAttribute('aria-pressed', String(handSort.auto))
    autoBtn.title = handSort.auto
      ? `Auto-sort hand is on (${modeLabel}) · Click to turn off`
      : `Automatically keep hand sorted by ${modeLabel}`
  }
  if (el('optHandAutoSort')) el('optHandAutoSort').checked = handSort.auto
  if (el('optHandSortBy')) el('optHandSortBy').value = handSort.by
  opening?.refreshSort?.()
}
async function sortHandNow(by = handSort.by, { silent = false } = {}) {
  const nextBy = by === 'color' ? 'color' : 'type'
  if (nextBy !== handSort.by) {
    handSort = saveHandSortSettings({ ...handSort, by: nextBy })
  }
  syncHandSortUi()
  const hand = visibleOwnHand(game)
  if (hand.length < 2) {
    if (!silent) toast('Need at least 2 cards in hand to sort')
    return
  }
  const version = handSortVersion
  await ensureCardMeta(hand, { forceRetry: true })
  if (version !== handSortVersion || inMenu) return
  const currentHand = visibleOwnHand(game)
  if (currentHand.length < 2) return
  const sorted = sortHandCards(currentHand, handSort.by, lookupCachedMeta)
  handManualOrder = sorted.map((c) => c.uid)
  render(false)
  sfx.play('tuck')
  if (!silent) toast(`Sorted hand by ${handSort.by === 'color' ? 'color' : 'card type'}`)
}
function setHandAutoSort(nextAuto, { silent = false } = {}) {
  const auto = Boolean(nextAuto)
  if (handSort.auto && !auto) {
    handManualOrder = visibleOwnHand(orderedGameView(game)).map((c) => c.uid)
  }
  handSort = saveHandSortSettings({ ...handSort, auto })
  syncHandSortUi()
  if (auto) {
    const hand = visibleOwnHand(game)
    if (!inMenu && game.players.length) {
      render(false)
      if (hand.length >= 2) sfx.play('tuck')
      const version = handSortVersion
      ensureCardMeta(hand, { forceRetry: true }).then((updated) => {
        if (updated && handSort.auto && !inMenu && canShowOwnHand() && version === handSortVersion) {
          render(false)
        }
      })
    }
    if (!silent) toast(`Auto-sort hand on (${handSort.by === 'color' ? 'color' : 'card type'})`)
  } else if (!silent) {
    toast('Auto-sort hand off')
  }
}
function setHandSortBy(nextBy, { silent = false } = {}) {
  const by = nextBy === 'color' ? 'color' : 'type'
  if (by === handSort.by) return
  handSort = saveHandSortSettings({ ...handSort, by })
  syncHandSortUi()
  if (handSort.auto && !inMenu && game.players.length) {
    const hand = visibleOwnHand(game)
    render(false)
    if (hand.length >= 2) sfx.play('tuck')
    const version = handSortVersion
    ensureCardMeta(hand, { forceRetry: true }).then((updated) => {
      if (updated && handSort.auto && !inMenu && canShowOwnHand() && version === handSortVersion) {
        render(false)
      }
    })
    if (!silent) toast(`Auto-sorting hand by ${by === 'color' ? 'color' : 'card type'}`)
  }
}
function prewarmCardNames(names) {
  if (!window.trice?.isWeb || !window.trice?.cardMeta || !Array.isArray(names) || !names.length) return
  const unique = []
  const seen = new Set()
  for (const raw of names) {
    const n = String(raw || '').trim()
    if (!n) continue
    const low = n.toLowerCase()
    if (seen.has(low)) continue
    seen.add(low)
    unique.push(n)
    if (unique.length >= 250) break
  }
  if (unique.length) {
    window.trice
      .cardMeta(unique)
      .then((res) => {
        if (!res) return
        for (const [name, info] of Object.entries(res)) {
          if (info && !cardMetaCache.has(name)) cardMetaCache.set(name, info)
        }
        if (!inMenu) table?.refreshBadges()
      })
      .catch(() => {})
  }
}
function prewarmDeckXml(xml) {
  if (!window.trice?.isWeb || !xml || /<!DOCTYPE|<!ENTITY/i.test(xml)) return
  try {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    const names = []
    for (const c of doc.querySelectorAll('cockatrice_deck > zone > card')) {
      const name = c.getAttribute('name')
      if (name) names.push(name)
    }
    prewarmCardNames(names)
  } catch {}
}
async function getCardMetaOne(name) {
  if (!name) return null
  if (!cardMetaCache.has(name)) await ensureCardMeta([{ name }], { forceRetry: true })
  return cardMetaCache.get(name) || null
}
const activeGameApi = () => (localMatch ? localMatch.api : window.trice.game)
const gameApiProxy = new Proxy(
  {},
  {
    get:
      (_target, prop) =>
      (...args) =>
        activeGameApi()?.[prop]?.(...args),
  },
)
const isServerGame = () => live && !!game.interactive
const isChatAvailable = () => (live || Boolean(localMatch)) && !!game.interactive
const isDrawerChatVisible = () =>
  !inMenu && !el('hud').hidden && drawerState.open && drawerState.chat && isChatAvailable()
const isChatVisible = () => el('gameChatDialog').open || isDrawerChatVisible()
function syncUnreadChatUi() {
  if (isChatVisible()) unreadChat = false
  const showUnread = unreadChat && isChatAvailable() && !isChatVisible()
  el('gameChatBtn').classList.toggle('unread', showUnread)
  el('drawerChatBtn').classList.toggle('unread', showUnread)
}
function syncDrawerVisibility({ forceChatScroll = false } = {}) {
  const interactive = isChatAvailable()
  const view = drawerView(drawerState, {
    hasCard: Boolean(previewCard),
    interactive,
  })
  el('cardDrawer').hidden = !view.open
  el('cardDrawer').classList.toggle('has-chat', view.showChat)
  el('cardDrawer').setAttribute(
    'aria-label',
    view.chatOnly ? 'Table chat' : view.showChat ? 'Card preview and table chat' : 'Hovered card preview',
  )
  el('drawerTitle').textContent = view.title
  el('cardDrawerBtn').setAttribute('aria-pressed', String(view.open))
  el('cardDrawerBtn').title = view.open
    ? view.showChat
      ? 'Hide card & chat drawer (I)'
      : 'Hide card preview drawer (I)'
    : view.showChat
      ? 'Show card & chat drawer (I)'
      : 'Show card preview drawer (I)'
  const closeLabel = view.chatOnly
    ? 'Hide table chat drawer (I)'
    : view.showChat
      ? 'Hide card & chat drawer (I)'
      : 'Hide card preview (I)'
  el('closeCardDrawer').title = closeLabel
  el('closeCardDrawer').setAttribute('aria-label', closeLabel)
  el('drawerCardPane').hidden = !view.showCard
  el('drawerEmpty').hidden = !view.showEmpty
  el('drawerContent').hidden = !view.showContent
  el('drawerArtWrap').hidden = !view.showArt
  el('drawerTextWrap').hidden = !view.showText
  el('drawerSplitter').hidden = !view.showSplitter
  el('drawerChat').hidden = !view.showChat
  el('drawerChatForm').hidden = !view.canSendChat
  el('drawerBody').style.setProperty('--drawer-chat-ratio', String(view.chatSplit))
  for (const btn of el('drawerModes').querySelectorAll('button[data-mode]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === view.activeMode))
  }
  el('drawerChatBtn').setAttribute('aria-pressed', String(view.showChat))
  el('drawerChatBtn').title = view.showChat ? 'Hide table chat in drawer' : 'Show table chat in drawer'
  const expandLabel = view.chatOnly ? 'Show card preview above chat' : 'Expand chat to fill drawer'
  el('drawerChatHeading').textContent = view.chatOnly ? 'Match log' : 'Table chat'
  el('drawerChatExpand').setAttribute('aria-pressed', String(view.chatOnly))
  el('drawerChatExpand').title = expandLabel
  el('drawerChatExpand').setAttribute('aria-label', expandLabel)
  icon('drawerChatExpand', view.chatOnly ? Minimize : Maximize)
  syncUnreadChatUi()
  if (view.open && view.showChat) refreshDrawerChat(forceChatScroll)
}
function clearPreview() {
  hoveredCard = null
  previewCard = null
  syncDrawerVisibility()
}
const canSeeCardFace = (card) =>
  Boolean(card && (!card.hidden || (card.peeked && card.name)) && !(card.zone === 'hand' && privateHand))
async function renderDrawer(card = previewCard, opts = {}) {
  if (canSeeCardFace(card)) previewCard = card
  syncDrawerVisibility(opts)
  if (!drawerState.open) return
  const active = previewCard
  if (!canSeeCardFace(active)) return
  if (drawerState.chat && drawerState.chatOnly) return
  if (table) {
    const img = table.picture(active)
    el('drawerArt').src = img.src || img.toDataURL()
    el('drawerArt').alt = active.name || 'Card'
  }
  el('drawerName').textContent = active.name || 'Unknown card'
  showCost(el('drawerCost'))
  el('drawerType').textContent = active.type || (active.zone === 'deck' ? 'Library' : active.zone || '')
  const cachedMeta = lookupCachedMeta(active)
  el('drawerPt').textContent =
    active.faceDown && active.peeked
      ? String(cachedMeta?.pt ?? '').trim()
      : effectiveCardPt(active, cachedMeta)
  const counts = Object.values(active.counters || {}).filter(Boolean)
  const deckBadge =
    active.zone === 'deck'
      ? active.alwaysRevealTopCard
        ? 'Top of library · Always revealed'
        : active.alwaysLookAtTopCard
          ? 'Top of library · Private view'
          : 'Top of library (revealed)'
      : ''
  const badges = [
    deckBadge,
    active.faceDown && active.peeked ? 'Face down (peeked)' : '',
    active.tapped ? 'Tapped' : '',
    active.attacking ? 'Attacking' : '',
    active.locked ? 'Doesn’t untap' : '',
    counts.length ? 'Counters: ' + counts.join(' / ') : '',
    active.art != null
      ? active.annotation
        ? `Note: ${active.annotation}`
        : ''
      : active.note
        ? `Note: ${active.note}`
        : '',
  ].filter(Boolean)
  el('drawerStatus').hidden = !badges.length
  el('drawerStatus').textContent = badges.join(' · ')
  el('drawerText').textContent = active.art != null ? active.note || '' : ''
  if (active.art != null) return

  const meta = await getCardMetaOne(active.name)
  if (previewCard !== active) return
  if (meta) {
    showCost(el('drawerCost'), meta.manacost || '')
    el('drawerType').textContent = meta.type || meta.maintype || active.type || ''
    el('drawerPt').textContent =
      active.faceDown && active.peeked ? String(meta.pt ?? '').trim() : effectiveCardPt(active, meta)
    el('drawerText').textContent = meta.text || ''
  }
}
function persistDrawer() {
  saveDrawerState(drawerState, typeof localStorage !== 'undefined' ? localStorage : null)
}
function toggleDrawer(force) {
  const wasOpen = drawerState.open
  drawerState = toggleDrawerOpen(drawerState, force)
  persistDrawer()
  renderDrawer(previewCard, { forceChatScroll: !wasOpen && drawerState.open && drawerState.chat })
}
el('cardDrawerBtn').onclick = () => toggleDrawer()
el('closeCardDrawer').onclick = () => toggleDrawer(false)
el('drawerModes').onclick = (e) => {
  const btn = e.target.closest('button[data-mode]')
  if (!btn) return
  const wasChatOnly = drawerState.chatOnly
  drawerState = setDrawerMode(drawerState, btn.dataset.mode)
  persistDrawer()
  if (wasChatOnly) renderDrawer(previewCard)
  else syncDrawerVisibility()
}
el('drawerChatBtn').onclick = () => {
  const wasShown = drawerState.chat
  drawerState = toggleDrawerChat(drawerState)
  persistDrawer()
  if (!wasShown && drawerState.chat) {
    syncDrawerVisibility({ forceChatScroll: true })
  } else {
    renderDrawer(previewCard)
  }
}
el('drawerChatExpand').onclick = () => {
  const wasOnly = drawerState.chatOnly
  drawerState = toggleDrawerChatOnly(drawerState)
  persistDrawer()
  if (wasOnly) renderDrawer(previewCard)
  else syncDrawerVisibility({ forceChatScroll: true })
}
{
  const splitter = el('drawerSplitter')
  let dragPointer = null
  const applySplitFromClientY = (clientY) => {
    const rect = el('drawerBody').getBoundingClientRect()
    if (!rect.height) return
    const ratio = (rect.bottom - clientY) / rect.height
    drawerState = setDrawerChatSplit(drawerState, ratio)
    el('drawerBody').style.setProperty('--drawer-chat-ratio', String(drawerState.chatSplit))
  }
  splitter.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    dragPointer = e.pointerId
    splitter.classList.add('dragging')
    splitter.setPointerCapture?.(e.pointerId)
    applySplitFromClientY(e.clientY)
    e.preventDefault()
  })
  splitter.addEventListener('pointermove', (e) => {
    if (dragPointer !== e.pointerId) return
    applySplitFromClientY(e.clientY)
  })
  const finishDrag = (e) => {
    if (dragPointer !== e.pointerId) return
    dragPointer = null
    splitter.classList.remove('dragging')
    splitter.releasePointerCapture?.(e.pointerId)
    persistDrawer()
  }
  splitter.addEventListener('pointerup', finishDrag)
  splitter.addEventListener('pointercancel', finishDrag)
  splitter.addEventListener('dblclick', () => {
    drawerState = setDrawerChatSplit(drawerState, DEFAULT_CHAT_SPLIT)
    persistDrawer()
    syncDrawerVisibility()
  })
  splitter.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Home' || e.key === '0') {
      e.preventDefault()
      const next =
        e.key === 'ArrowUp'
          ? drawerState.chatSplit + 0.05
          : e.key === 'ArrowDown'
            ? drawerState.chatSplit - 0.05
            : DEFAULT_CHAT_SPLIT
      drawerState = setDrawerChatSplit(drawerState, next)
      persistDrawer()
      syncDrawerVisibility()
    }
  })
}
const phaseLabels = [
  'Untap',
  'Upkeep',
  'Draw',
  'Main I',
  'Combat',
  'Attack',
  'Block',
  'Damage',
  'End combat',
  'Main II',
  'Cleanup',
]
const phaseKeys = { f5: 0, f6: 2, f7: 3, f8: 4, f9: 9, f10: 10 }
const phaseHints = { 0: ' · Double-click to untap all', 2: ' · Double-click to draw a card' }
// Keep each target mounted across server updates between clicks.
const phaseButtons = phases.map((phase, i) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = phaseLabels[i]
  b.setAttribute('aria-label', phase)
  const key = Object.keys(phaseKeys)
    .find((k) => phaseKeys[k] === i)
    ?.toUpperCase()
  if (key) b.setAttribute('aria-keyshortcuts', key)
  b.onclick = () => onPhaseClick(i)
  el('phaseButtons').append(b)
  return b
})
let lastPhaseClick = { phase: -1, at: 0 }
function onPhaseClick(i) {
  if (!canPlay()) return
  if (!isMyTurn()) {
    lastPhaseClick = { phase: -1, at: 0 }
    toast(notYourTurnToast(game))
    return
  }
  const now = performance.now()
  const isDouble = lastPhaseClick.phase === i && now - lastPhaseClick.at < 450
  if (isDouble && (i === 0 || i === 2)) {
    lastPhaseClick = { phase: -1, at: 0 }
    if (i === 0) el('untapBtn').click()
    else el('drawBtn').click()
    return
  }
  lastPhaseClick = { phase: i, at: now }
  if (game.phase !== i) runGameCmd(activeGameApi().setActivePhase(game.gameId, i))
}
const canPlay = () =>
  !inMenu && (live || Boolean(localMatch)) && !!game.interactive && !!game.started && !game.spectating
const isMyTurn = () => canControlTurn(game, canPlay())
opening = createOpeningHand({
  el,
  api: gameApiProxy,
  picture: (pic, card) => loadArt(pic, table.picture(card)),
  uid: () => 'practice' + uid++,
  refreshPractice: () => {
    clearPreview()
    render()
  },
  handSort: {
    getState: () => ({ ...handSort }),
    orderHand: (cards) =>
      orderHandCards(cards, {
        auto: handSort.auto,
        by: handSort.by,
        manualOrder: handManualOrder,
        getMeta: lookupCachedMeta,
      }),
    sortNow: () => sortHandNow(),
    setBy: (by) => setHandSortBy(by),
    toggleAuto: () => setHandAutoSort(!handSort.auto),
    hydrate: (cards) => hydrateHandMeta(cards),
    contextMenu: (x, y, opts) => menus?.openOpeningHandMenu(x, y, opts),
  },
})
async function runGameCmd(promise, okToast = '') {
  try {
    const res = await promise
    if (!res?.ok) toast(res?.error || 'Action failed')
    else if (okToast) toast(okToast)
    return res
  } catch (err) {
    toast(err?.message || 'Action failed')
    return null
  }
}
function renderChatLog(logEl, entries, { interactive = true, forceScroll = false } = {}) {
  if (!logEl) return
  const nearBottom = forceScroll || logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 36
  logEl.replaceChildren()
  if (!interactive) {
    const empty = document.createElement('div')
    empty.className = 'empty-state'
    empty.textContent = 'Table chat and match log appear here during live server matches.'
    logEl.append(empty)
    return
  }
  if (!entries.length) {
    const empty = document.createElement('div')
    empty.className = 'empty-state'
    empty.textContent = 'No messages or rolls yet.'
    logEl.append(empty)
    return
  }
  for (const item of entries) {
    const line = document.createElement('div')
    line.className =
      'chat-line' + (item.kind === 'event' ? ' welcome' : item.kind === 'action' ? ' action' : '')
    const who = document.createElement('strong')
    who.textContent = item.who
    line.append(who, document.createTextNode(item.text))
    logEl.append(line)
  }
  if (nearBottom) logEl.scrollTop = logEl.scrollHeight
}
function refreshDrawerChat(forceScroll = false) {
  if (!drawerState.open || !drawerState.chat) return
  const interactive = isChatAvailable()
  const entries = interactive ? game.log || [] : []
  const sig = `${interactive ? 1 : 0}:${game.key || ''}:${entries.length}:${entries.at(-1)?.id || 0}`
  if (!forceScroll && sig === drawerChatSignature) return
  drawerChatSignature = sig
  renderChatLog(el('drawerChatLog'), entries, { interactive, forceScroll })
}
function refreshGameChat(forceScroll = false) {
  const interactive = isChatAvailable()
  const entries = interactive ? game.log || [] : []
  if (el('gameChatDialog').open || forceScroll) {
    renderChatLog(el('gameChatLog'), entries, { interactive, forceScroll })
  }
  refreshDrawerChat(forceScroll)
}
const musicButton = el('menuMusic')
const musicOption = el('optMenuMusic')
const musicGestures = ['pointerdown', 'touchend', 'keydown', 'click']
function startWaitingMusic(e) {
  // A first gesture that mutes the music must never start it, even briefly.
  if (e.key?.toLowerCase() === 'm' || e.composedPath().includes(musicButton)) return
  if (e.target.closest?.('label')?.control === musicOption) return
  menuMusic.retry()
}
const menuMusic = createMenuMusic(el('menuTrack'), (state) => {
  const muted = state === 'muted'
  const label = muted ? 'Unmute music' : 'Mute music'
  const speaker = createElement(muted ? VolumeX : Volume2)
  speaker.setAttribute('aria-hidden', 'true')
  musicButton.replaceChildren(speaker, label)
  musicButton.title = `${label} (M) · The Hollow Crown`
  musicOption.checked = !muted
  if (state === 'blocked') musicButton.title += ' · Music starts on your first menu interaction'
  if (state === 'unavailable') musicButton.title += ' · Audio unavailable'
  for (const event of musicGestures) {
    if (state === 'blocked')
      window.addEventListener(event, startWaitingMusic, { capture: true, passive: true })
    else window.removeEventListener(event, startWaitingMusic, true)
  }
})
let ambientMat
function syncMenuMusic() {
  sfx.setAmbience(!inMenu && !document.hidden ? ambientMat?.id : null)
  menuMusic.sync(inMenu && !document.hidden, sfx.getSettings())
}
function setMenuMusic(music) {
  sfx.setSettings({ music })
  syncMenuMusic()
}
musicButton.onclick = () => setMenuMusic(!sfx.getSettings().music)
musicOption.onchange = (e) => setMenuMusic(e.target.checked)
document.addEventListener('visibilitychange', syncMenuMusic)
// Read the saved mute before starting audio, without waiting for the 3D table.
syncMenuMusic()
function syncAudioUi() {
  const cfg = sfx.getSettings()
  icon('sound', cfg.enabled ? Volume2 : VolumeX)
  el('sound').setAttribute('aria-pressed', String(cfg.enabled))
  el('sound').title = cfg.enabled ? 'Mute sound effects (M)' : 'Unmute sound effects (M)'
  const pct = Math.round(cfg.volume * 100)
  if (el('optSoundEnabled')) el('optSoundEnabled').checked = cfg.enabled
  if (el('optSoundVolume')) el('optSoundVolume').value = String(pct)
  if (el('optSoundVolumeVal')) el('optSoundVolumeVal').textContent = `${pct}%`
  el('optAmbience').checked = cfg.ambience
  if (el('optSoundFoley')) el('optSoundFoley').checked = cfg.foley
  if (el('optSoundAlerts')) el('optSoundAlerts').checked = cfg.alerts
  if (el('optSoundAlwaysMyTurn')) el('optSoundAlwaysMyTurn').checked = cfg.alwaysMyTurn
}
syncAudioUi()
window.addEventListener('pointerdown', () => sfx.unlock(), { passive: true })
window.addEventListener('keydown', () => sfx.unlock(), { passive: true })
function toast(message) {
  el('toast').textContent = message
  el('toast').classList.add('visible')
  clearTimeout(timer)
  timer = setTimeout(() => el('toast').classList.remove('visible'), 1900)
}
function updateMenu() {
  if (inMenu) {
    turnNotice.clear()
    menus?.cancelAttach?.({ silent: true })
  }
  const s = lobby?.state()
  const connected = !!s?.connected
  const busy = ['connecting', 'identifying', 'authenticating', 'registering', 'activating'].includes(
    s?.status,
  )
  el('mainMenu').hidden = !inMenu
  syncMenuMusic()
  el('mainMenu').classList.toggle('dismissible', activeSession)
  el('hud').hidden = inMenu
  el('menuResume').hidden = !activeSession
  el('menuConnect').classList.toggle('primary', !activeSession)
  el('menuCompanion').hidden = Boolean(window.trice?.isWeb)
  el('menuConnectLabel').textContent = connected
    ? 'Open server lobby'
    : busy
      ? 'Connecting to server…'
      : 'Connect to server'
  el('menuConnect').title = connected
    ? 'Browse rooms, chat, and join or host tables'
    : 'Sign in to a Cockatrice server for live matches'
  el('menuDisconnect').hidden = !connected && !busy
  el('menuSubtitle').textContent = connected
    ? `Connected to ${s.server?.name || s.server?.host} as ${s.user?.name || 'Player'}`
    : busy
      ? `Signing in to ${s.server?.name || s.server?.host || 'server'}…`
      : 'Commander tabletop for Cockatrice'
}
function openMenu() {
  pause()
  inMenu = true
  el('connect').close()
  el('concedeDialog').close()
  updateMenu()
}
function resumeGame() {
  if (!activeSession) return
  inMenu = false
  updateMenu()
  render(false)
}
function menu() {
  sharing.stop()
  pause()
  commanderOverlay.clear()
  commanderTracker.reset(null)
  menus?.cancelAttach?.({ silent: true })
  opening.sync(null)
  deck = null
  live = false
  localMatch = null
  activeSession = false
  inMenu = true
  privateHand = false
  resetHandManualOrder()
  clearPreview()
  game = emptyTable()
  el('connect').close()
  el('concedeDialog').close()
  updateMenu()
  updateSources()
  table?.reset()
  table?.set(game, true)
}
let summarySeat = null
const playerBoxes = []
const seatSummary = document.createElement('aside')
seatSummary.className = 'seat-summary'
seatSummary.setAttribute('aria-label', 'Player summary')

function arrangePlayers(focus) {
  const prevFocus = summarySeat
  summarySeat = focus
  const players = el('players')
  const total = playerBoxes.length
  for (const [side, box] of playerBoxes.entries()) {
    box.classList.toggle('viewed', focus !== null && side === focus)
  }
  if (focus === null) {
    players.className = total > 4 ? 'many' : total > 2 ? 'pod' : ''
    players.replaceChildren(...playerBoxes)
    seatSummary.replaceChildren()
    return
  }
  players.className = 'cropped'
  const needsRows =
    seatSummary.childElementCount !== total ||
    playerBoxes.some((box, side) => seatSummary.children[side] !== box)
  if (needsRows) {
    const scroll = seatSummary.scrollTop
    seatSummary.replaceChildren(...playerBoxes)
    seatSummary.scrollTop = scroll
  }
  if (players.childElementCount !== 1 || players.firstElementChild !== seatSummary) {
    players.replaceChildren(seatSummary)
  }
  const viewed = focus >= 0 ? playerBoxes[focus] : null
  if (viewed && prevFocus !== focus) {
    const top = viewed.offsetTop
    const bottom = top + viewed.offsetHeight
    if (top < seatSummary.scrollTop) seatSummary.scrollTop = top
    else if (bottom > seatSummary.scrollTop + seatSummary.clientHeight) {
      seatSummary.scrollTop = bottom - seatSummary.clientHeight
    }
  }
}

function render(instant = false) {
  sharing.update()
  if (el('mirrorDialog').open) return
  if (inMenu) {
    updateMenu()
    return
  }
  if (live && !game.started) {
    const joinedMeta = game.interactive
      ? lobby?.state()?.joinedGames?.find((g) => g.id === game.gameId)
      : null
    const readyCount = game.players.filter((p) => p.ready).length
    el('phase').textContent = game.players.length
      ? game.interactive && joinedMeta?.maxPlayers
        ? `${game.players.length}/${joinedMeta.maxPlayers} seats · ${readyCount} ready`
        : 'Preparing decks'
      : 'Waiting for game'
    el('turn').textContent = game.interactive ? lobby?.state()?.server?.name || 'Server' : 'Cockatrice'
  } else {
    el('phase').textContent = phases[game.phase] || 'Waiting for play'
    el('turn').textContent = game.turn ? 'Turn ' + String(game.turn).padStart(2, '0') : 'Cockatrice'
  }
  const playable = canPlay()
  syncConcedeDialog()
  const myTurn = canControlTurn(game, playable)
  const passable = canPassTurn(game, playable)
  const waitReason = playable && !myTurn ? turnWaitReason(game) : ''
  el('touchSelect').hidden = live && !playable
  const showPhases = (!live || game.started) && game.phase >= 0
  el('phaseButtons').hidden = !showPhases
  el('phaseActions').hidden = !playable
  el('hud').classList.toggle('playable', playable)
  const nextPhaseBtn = el('nextPhaseBtn')
  const nextTurnBtn = el('nextTurnBtn')
  if (playable && !myTurn) {
    nextPhaseBtn.setAttribute('aria-disabled', 'true')
    nextPhaseBtn.title = `Next phase · ${waitReason}`
  } else {
    nextPhaseBtn.removeAttribute('aria-disabled')
    nextPhaseBtn.title = 'Next phase (Tab / Ctrl+Space)'
  }
  if (playable && !passable) nextTurnBtn.setAttribute('aria-disabled', 'true')
  else nextTurnBtn.removeAttribute('aria-disabled')
  nextTurnBtn.title = passTurnTitle(game, playable)
  for (const [i, b] of phaseButtons.entries()) {
    b.disabled = !playable
    if (playable && !myTurn) b.setAttribute('aria-disabled', 'true')
    else b.removeAttribute('aria-disabled')
    const key = b.getAttribute('aria-keyshortcuts')
    if (myTurn) {
      const base =
        phases[i] === phaseLabels[i] && !key && !phaseHints[i] ? `Switch to ${phases[i]}` : phases[i]
      b.title = base + (key ? ` (${key})` : '') + (phaseHints[i] || '')
    } else if (playable) {
      b.title = `${phases[i]} · ${waitReason}`
    } else if (phases[i] !== phaseLabels[i]) {
      b.title = phases[i]
    } else {
      b.removeAttribute('title')
    }
    if (i === game.phase) b.setAttribute('aria-current', 'step')
    else b.removeAttribute('aria-current')
    b.classList.toggle('past', i < game.phase)
  }
  const total = game.players.length
  playerBoxes.length = 0
  for (const [idx, p] of game.players.entries()) {
    const seat = seatAt(idx, total),
      box = document.createElement('section')
    box.className = 'player' + (idx === 1 ? ' rival' : '') + (seat.edge === 1 ? ' right' : '')
    box.dataset.side = String(idx)
    box.style.setProperty('--tint', accents[idx % accents.length])
    box.style.setProperty('--seat-top', seat.top + '%')
    playerBoxes.push(box)
    box.classList.toggle('active', idx === game.active)
    box.innerHTML = '<div class="portrait"></div><div class="name"></div><div class="numbers"></div>'
    const portrait = box.querySelector('.portrait')
    if (p.avatar) {
      portrait.classList.add('has-avatar')
      portrait.style.backgroundImage = `url("${p.avatar}")`
    } else if (idx >= 2) {
      const art = (idx - 2) % 4
      portrait.style.backgroundImage = 'url(seats.webp)'
      portrait.style.backgroundPosition = (art % 2 ? 100 : 0) + '% ' + (art > 1 ? 100 : 0) + '%'
    }
    if (!p.avatar && idx >= 6) {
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
    box.querySelector('.name').textContent = p.name
    bindSeatControls({
      portrait,
      player: p,
      seatIndex: idx,
      editable: Boolean((deck && localMatch) || (playable && idx === 0)),
      onFocus: () => table.focus(idx),
      onAdjustLife: (change) => {
        if (playable && idx === 0) {
          runGameCmd(activeGameApi().incCounter(game.gameId, p.lifeId ?? 0, change))
          return
        }
        if (deck && localMatch) {
          localMatch.adjustPlayerCounter(p.id, p.lifeId ?? 0, change)
          return
        }
        if (deck) {
          p.life += change
          render()
        }
      },
      onModifyLife: () => {
        if (playable && idx === 0) openLifeDialog()
        else if (deck) el('practiceCounters').click()
      },
    })
    const numbers = box.querySelector('.numbers')
    numbers.title = 'Click to browse zones'
    numbers.onclick = () => browse(idx, 'table')
    if (live && !game.started && game.interactive) {
      numbers.textContent = p.ready ? 'Ready' : p.deckLoaded ? 'Loaded' : 'No deck'
      numbers.classList.toggle('ready', Boolean(p.ready))
      continue
    }
    if (p.conceded) {
      numbers.textContent = 'Out'
      continue
    }
    const handCount = game.cards.filter((c) => c.zone === 'hand' && c.side === idx).length
    numbers.title = `Hand: ${handCount} · Library: ${p.deck} · Click to browse zones`
    for (const [shape, num] of [
      [GalleryHorizontalEnd, handCount],
      [Layers, p.deck],
    ]) {
      const n = document.createElement('span')
      n.textContent = num
      numbers.append(createElement(shape), n)
    }
    if (deck && p.tax?.length > 1 && p.tax.some(Boolean)) {
      const tax = node('span', 'Tax +' + p.tax.join(' / +'))
      tax.title = p.leaders.map((name, i) => name + ' +' + p.tax[i]).join('\n')
      numbers.append(tax)
    }
    const visibleCounters = playerCounterRows(p, {
      playable,
      seatIndex: idx,
      commander: Boolean(game.commander),
    })
    if (visibleCounters.length) {
      const bar = document.createElement('div')
      bar.className = 'player-counters'
      for (const c of visibleCounters) {
        const pill = document.createElement('button')
        pill.type = 'button'
        pill.className =
          'mana-pill' +
          (c.cls ? ' ' + c.cls : '') +
          (c.nonzero ? ' nonzero' : '') +
          (c.editable ? '' : ' readonly')
        if (!c.cls && c.color) pill.style.borderColor = c.color
        const badge = document.createElement('em')
        badge.textContent = c.badge
        pill.append(badge, String(c.count))
        pill.disabled = !c.editable
        pill.setAttribute('aria-label', `${c.label} · ${c.count}`)
        pill.title = c.title
        if (c.editable) {
          pill.onclick = (e) => {
            e.stopPropagation()
            runGameCmd(activeGameApi().incCounter(game.gameId, c.id, e.shiftKey ? 5 : 1))
          }
          pill.oncontextmenu = (e) => {
            e.preventDefault()
            e.stopPropagation()
            runGameCmd(activeGameApi().incCounter(game.gameId, c.id, e.shiftKey ? -5 : -1))
          }
          pill.onmousedown = (e) => {
            if (e.button === 1) {
              e.preventDefault()
              e.stopPropagation()
            }
          }
          pill.onauxclick = (e) => {
            if (e.button === 1) {
              e.preventDefault()
              e.stopPropagation()
              openCounterDialog({ id: c.id, label: c.label, value: c.count })
            }
          }
        }
        bar.append(pill)
      }
      box.append(bar)
    }
  }
  arrangePlayers(summarySeat)
  previousLife = game.players.map((p) => p.life)
  const serverGame = isServerGame()
  const chatAvailable = isChatAvailable()
  const joinedMeta = serverGame ? lobby?.state()?.joinedGames?.find((g) => g.id === game.gameId) : null
  const isHost = Boolean(joinedMeta && joinedMeta.hostId === joinedMeta.playerId)
  el('demo').hidden = live || !!deck
  el('liveInfo').hidden = !live && !deck && !localMatch
  el('redeal').hidden = !deck
  el('practiceEdit').hidden = !deck
  el('practiceCounters').hidden = !deck
  el('practiceSeat').hidden = !deck || deck.length < 2
  el('loadGameDeck').hidden = !(serverGame && !game.started && !game.spectating)
  el('readyBtn').hidden = !(serverGame && !game.started && !game.spectating)
  el('forceStartBtn').hidden = !(serverGame && !game.started && !game.spectating && isHost)
  el('untapBtn').hidden = !playable
  el('drawBtn').hidden = !playable
  el('shuffleBtn').hidden = !playable
  el('tokenBtn').hidden = !playable
  el('rollBtn').hidden = !playable
  el('gameChatBtn').hidden = !chatAvailable
  syncDrawerVisibility({ forceChatScroll: false })
  el('moreActionsBtn').hidden = !playable
  el('leaveGameBtn').hidden = !serverGame
  if (joinedMeta) {
    el('readyBtn').textContent = joinedMeta.ready ? 'Ready ✓' : 'Ready'
    el('readyBtn').setAttribute('aria-pressed', String(!!joinedMeta.ready))
    el('readyBtn').title = joinedMeta.ready
      ? 'Marked ready · Click to unready'
      : joinedMeta.deckLoaded
        ? 'Mark ready to start the match'
        : 'Load a deck first to mark ready'
    el('loadGameDeck').textContent = joinedMeta.deckLoaded ? 'Change deck' : 'Load deck'
    el('loadGameDeck').title = joinedMeta.deckLoaded
      ? 'Replace your submitted .cod deck'
      : 'Submit a .cod deck to this match'
  }
  el('status').textContent = deck
    ? 'Practice'
    : localMatch
      ? 'Demo'
      : !status.running && !status.standalone
        ? 'Offline'
        : serverGame
          ? game.started
            ? 'Server · ' + total + ' seats'
            : 'Lobby · ' + total + ' seats'
          : game.started
            ? 'Live · ' + total + ' seats'
            : 'Waiting'
  icon('privacy', privateHand ? EyeOff : Eye)
  el('privacy').title = privateHand ? 'Show your hand (P)' : 'Hide your hand for screen sharing (P)'
  el('privacy').setAttribute('aria-pressed', String(privateHand))
  el('steps').textContent = String(step + 1).padStart(2, '0') + ' / ' + beats.length
  el('caption').textContent = 'Demo match'
  if (!handSort.auto && handManualOrder.length) {
    const activeHandUids = new Set(visibleOwnHand(game).map((c) => c.uid))
    handManualOrder = handManualOrder.filter((id) => activeHandUids.has(id))
  }
  const displayGame = orderedGameView(game)
  syncHandSortUi(displayGame)
  if (canShowOwnHand()) hydrateHandMeta(visibleOwnHand(game))
  void ensureCardMeta(tableMetaTargets(game.cards))
  if (el('library').open) refreshZones()
  table.set(
    privateHand
      ? {
          ...game,
          cards: game.cards.map((c) =>
            c.zone === 'hand' ? { uid: c.uid, side: c.side, zone: 'hand', hidden: true } : c,
          ),
        }
      : displayGame,
    instant,
  )
  menus?.syncAttach?.()
  opening.sync(game, false, privateHand)
}
function pause() {
  clearTimeout(autotimer)
  playing = false
  icon('play', Play)
  el('play').title = 'Play demo (Space)'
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
  if (live || deck || inMenu) return
  step = (step + by + beats.length) % beats.length
  const seats = Number(el('count').value)
  const key = localMatch?.mode === 'demo' ? localMatch.key : `demo-${seats}`
  localMatch = createDemoMatch(step, seats, {
    key,
    onUpdate: () => syncLocalMatch(),
  })
  lastLogId = 0
  lastRevealId = 0
  syncLocalMatch({ fromDemoBeat: true })
  toast(beats[step])
}
function edit() {
  if (live || inMenu) return false
  pause()
  return true
}
function tap(card) {
  if (card.zone !== 'table') return
  if (canPlay()) {
    if (card.ownerId !== game.meId) return
    sfx.play(card.tapped ? 'untap' : 'tap', { local: true, uid: card.uid })
    runGameCmd(
      activeGameApi().setCardAttr(game.gameId, {
        zone: 'table',
        cardId: card.cardId,
        attribute: 'AttrTapped',
        value: card.tapped ? '0' : '1',
      }),
    )
    return
  }
  if (!edit()) return
  card.tapped = !card.tapped
  sfx.play(card.tapped ? 'tap' : 'untap', { uid: card.uid })
  render()
}
function fieldCenter(side) {
  const seat = seatAt(side, game.players.length)
  return { ...seat, x: seat.x + fieldOffset(side, game.players.length, board) }
}
function playCards(cards, side = 0) {
  moveCards(cards, { side, zone: 'table' })
}

function moveCards(cards, target, point = null) {
  if (!target || !cards.length) return
  const { side, zone: targetZone } = target
  const player = game.players[side]
  if (!player) return
  const crossPlayer = side !== cards[0].side
  // Servatrice only permits a change of controller onto a battlefield.
  if (crossPlayer && targetZone !== 'table') return toast('Drop on the player’s battlefield or portrait')
  const list = cards.filter(
    (c) => c.side === cards[0].side && (targetZone === 'table' || c.zone !== targetZone),
  )
  if (!list.length) return
  if (list.length === 1 && list[0].zone === 'deck' && targetZone === 'hand' && !crossPlayer) {
    draw(side)
    return
  }
  const transferNote = (count) =>
    `Moved ${count === 1 ? 'card' : count + ' cards'} to ${player.name}’s battlefield`
  if (canPlay()) {
    const gameId = game.gameId
    const send = async (ready) => {
      if (!canPlay() || game.gameId !== gameId || game.players[side]?.id !== player.id) return
      const current = ready.filter((c) =>
        c.zone === 'deck'
          ? c.side === 0 && (game.players[0]?.deck || 0) > 0
          : game.cards.some(
              (item) =>
                item.uid === c.uid &&
                item.zone === c.zone &&
                item.ownerId === game.meId &&
                item.cardId === c.cardId,
            ),
      )
      const moves = liveCardMoves(game, current, target, point, board, lookupCachedMeta)
      if (!moves.length) return
      sfx.play(zoneCue(targetZone), {
        side,
        point,
        uid: list[0].uid,
        local: true,
        count: moves.length,
        echoCount: moves.length,
      })
      const results = await Promise.all(
        moves.map((opts) => runGameCmd(activeGameApi().moveCard(gameId, opts))),
      )
      if (!results.every((res) => res?.ok)) return
      if (crossPlayer) toast(transferNote(moves.length))
      else if (targetZone !== 'table' && (targetZone !== 'hand' || moves.length > 1)) {
        const label = {
          grave: 'graveyard',
          rfg: 'exile',
          hand: 'hand',
          stack: game.commander ? 'Command Zone' : 'stack',
          deck: 'top of library',
        }[targetZone]
        toast(moves.length > 1 ? `Moved ${moves.length} cards to ${label}` : `Moved to ${label}`)
      }
    }
    if (targetZone === 'table') withHandPlayMeta(list, send)
    else send(list)
    return
  }
  if (!edit()) return
  if (targetZone !== 'table') {
    let moved = 0
    for (const c of list) {
      if (c.zone === 'deck') {
        const drawn = takeTopDeckCard(c.side)
        if (!drawn) continue
        Object.assign(drawn, {
          side,
          zone: targetZone,
          tapped: false,
          hidden: targetZone === 'hand' && side !== 0,
        })
        if (targetZone === 'grave' || targetZone === 'rfg') {
          game.cards.unshift(drawn)
          player[targetZone] = (player[targetZone] || 0) + 1
        } else {
          game.cards.push(drawn)
        }
        moved++
        continue
      }
      const card = game.cards.find((x) => x.uid === c.uid) || c
      if (!card || card.hidden) continue
      if (card.zone === 'grave' || card.zone === 'rfg') {
        const source = game.players[card.side]
        source[card.zone] = Math.max(0, (source[card.zone] || 0) - 1)
      }
      if (targetZone === 'deck') {
        const idx = game.cards.indexOf(card)
        if (idx >= 0) game.cards.splice(idx, 1)
        if (deck && player.stock)
          player.stock.push({ name: card.name, print: card.print, leader: card.leader })
        player.deck = (player.deck || 0) + 1
      } else {
        Object.assign(card, { zone: targetZone, tapped: false, hidden: targetZone === 'hand' && side !== 0 })
        delete card.world
        if (targetZone === 'grave') player.grave = (player.grave || 0) + 1
        if (targetZone === 'rfg') player.rfg = (player.rfg || 0) + 1
      }
      moved++
    }
    if (!moved) return
    table?.clearSelection?.()
    render()
    sfx.play(zoneCue(targetZone), { side, point, uid: list[0].uid, count: moved })
    return
  }
  withHandPlayMeta(list, (ready) => {
    if (!edit() || game.players[side] !== player) return
    const p = point || fieldCenter(side)
    const scale = seatAt(side, game.players.length).scale
    const dropInLandRow = Boolean(point && worldToGrid(game, side, p, board).gy === LAND_ROW)
    const entries = []
    for (const c of ready) {
      if (c.zone === 'deck') {
        const drawn = takeTopDeckCard(c.side)
        if (!drawn) continue
        game.cards.push(drawn)
        entries.push({ card: drawn, autoLand: false })
        continue
      }
      const card = game.cards.find((x) => x.uid === c.uid) || c
      if (!card || card.hidden) continue
      const meta = lookupCachedMeta(card)
      const autoLand = !dropInLandRow && shouldAutoPlaceLand(card, 'table', { meta })
      entries.push({ card, autoLand })
    }
    if (!entries.length) return
    const fanCount = entries.filter((e) => !e.autoLand).length
    const frame = battlefieldFrame(seatAt(side, game.players.length), side, game.players.length, board)
    const halfSpan = frame.halfW - 0.81 * scale
    const stepX = crossPlayer
      ? Math.min(1.75 * scale, (2 * halfSpan) / Math.max(1, fanCount - 1))
      : 1.75 * scale
    const width = Math.max(0, fanCount - 1) * stepX
    const startX = crossPlayer
      ? Math.max(frame.x - halfSpan, Math.min(frame.x + halfSpan - width, p.x - width / 2))
      : p.x - width / 2
    const placedLands = []
    const existingTable = layout(game, board)
      .positions.filter((o) => o.card.zone === 'table' && !entries.some((e) => e.card.uid === o.card.uid))
      .map((o) => ({ x: o.x, z: o.z, y: o.y, scale: o.scale }))
    let fanIdx = 0
    const commanderCasts = []
    for (const { card, autoLand } of entries) {
      const fromZone = card.zone
      if (card.zone === 'grave' || card.zone === 'rfg') {
        const source = game.players[card.side]
        source[card.zone] = Math.max(0, (source[card.zone] || 0) - 1)
      }
      if (deck) castCommander(game, card)
      let targetX
      let targetZ
      if (autoLand) {
        const spot = practiceLandSpot(game, side, board, { excludeUid: card.uid, extraOccupied: placedLands })
        placedLands.push(spot)
        targetX = Math.min(10, Math.max(-10, spot.x))
        targetZ = Math.min(6, Math.max(-6, spot.z))
      } else {
        targetX = Math.min(10, Math.max(-10, startX + fanIdx * stepX))
        targetZ = Math.min(6, Math.max(-6, p.z))
        fanIdx++
      }
      const lift = Math.max(
        0.075,
        ...existingTable
          .filter((o) => Math.hypot(o.x - targetX, o.z - targetZ) < 1.95 * o.scale)
          .map((o) => o.y + 0.095),
      )
      existingTable.push({ x: targetX, z: targetZ, y: lift, scale })
      Object.assign(card, {
        side,
        zone: 'table',
        world: true,
        scale,
        x: targetX - fieldOffset(side, game.players.length, board),
        z: targetZ,
        lift,
      })
      if (fromZone === 'stack') {
        const cast = commanderTracker.claimCast(game, card, fromZone)
        if (cast) commanderCasts.push(cast)
      }
    }
    render()
    let playedEntrance = false
    for (const cast of commanderCasts) {
      if (commanderOverlay.enqueue(cast)) playedEntrance = true
    }
    if (!playedEntrance)
      sfx.play(zoneCue(targetZone), { side, point, uid: list[0].uid, count: entries.length })
    if (crossPlayer) toast(transferNote(entries.length))
  })
}
function dblclickMany(cards) {
  const list = (cards || []).filter((c) => c && c.side === 0)
  if (!list.length) return
  if (list.length === 1) {
    dblclick(list[0])
    return
  }
  const tableCards = list.filter((c) => c.zone === 'table')
  if (tableCards.length) {
    const shouldTap = tableCards.some((c) => !c.tapped)
    if (canPlay()) {
      const owned = tableCards.filter((c) => c.ownerId === game.meId)
      if (owned.length) {
        sfx.play(shouldTap ? 'tap' : 'untap', { local: true, echoCount: owned.length })
      }
      for (const c of owned) {
        runGameCmd(
          activeGameApi().setCardAttr(game.gameId, {
            zone: 'table',
            cardId: c.cardId,
            attribute: 'AttrTapped',
            value: shouldTap ? '1' : '0',
          }),
        )
      }
      return
    }
    if (!edit()) return
    for (const c of tableCards) {
      const liveCard = game.cards.find((x) => x.uid === c.uid) || c
      liveCard.tapped = shouldTap
    }
    sfx.play(!shouldTap && tableCards.length >= 3 ? 'untapAll' : shouldTap ? 'tap' : 'untap')
    render()
    return
  }
  const playableCards = list.filter((c) => c.zone === 'hand' || c.zone === 'stack')
  if (!playableCards.length) return
  if (canPlay()) {
    const owned = playableCards.filter((c) => c.ownerId === game.meId)
    if (!owned.length) return
    withHandPlayMeta(owned, (ready) => {
      if (!canPlay()) return
      const activeOwned = ready.filter((c) => c.ownerId === game.meId)
      if (!activeOwned.length) return
      sfx.play('play', { local: true, count: activeOwned.length, echoCount: activeOwned.length })
      for (const c of activeOwned) {
        const { x, y } = liveTableCoordsForPlay(c, { meta: lookupCachedMeta(c) })
        runGameCmd(
          activeGameApi().moveCard(game.gameId, {
            startPlayerId: game.meId,
            startZone: c.zone,
            cardId: c.cardId,
            targetPlayerId: game.meId,
            targetZone: 'table',
            x,
            y,
          }),
        )
      }
      table?.clearSelection?.()
    })
    return
  }
  playCards(playableCards)
}
function dblclick(card) {
  if (card.zone === 'table') {
    tap(card)
    return
  }
  if (card.zone === 'hand' || card.zone === 'stack') {
    if (canPlay()) {
      if (card.ownerId !== game.meId) return
      withHandPlayMeta(card, ([current]) => {
        if (!canPlay() || !current || current.ownerId !== game.meId) return
        const { x, y } = liveTableCoordsForPlay(current, { meta: lookupCachedMeta(current) })
        sfx.play('play', { local: true })
        runGameCmd(
          activeGameApi().moveCard(game.gameId, {
            startPlayerId: game.meId,
            startZone: current.zone,
            cardId: current.cardId,
            targetPlayerId: game.meId,
            targetZone: 'table',
            x,
            y,
          }),
        )
      })
      return
    }
    if (!edit()) return
    playCards([card], card.side)
  }
}
function takeTopDeckCard(side) {
  const p = game.players[side]
  if (!p?.deck) return null
  if (deck && p.stock) {
    const drawn = p.stock.pop()
    if (!drawn) {
      p.deck = 0
      syncPracticeDeckTops(game)
      return null
    }
    p.deck = p.stock.length
    syncPracticeDeckTops(game)
    return { ...drawn, uid: 'practice' + uid++, side, zone: 'deck', hidden: false }
  }
  p.deck--
  const art = (uid * 7 + 2) % library.length
  const [name, type, pt, tint, note] = library[art]
  return {
    uid: 'draw' + uid++,
    side,
    art,
    name,
    type,
    pt,
    tint,
    note,
    zone: 'deck',
    hidden: false,
  }
}
function draw(side) {
  if (canPlay()) {
    if (side !== 0) return
    sfx.play('draw', { local: true, side })
    runGameCmd(activeGameApi().drawCards(game.gameId, 1))
    return
  }
  if (!edit()) return
  const p = game.players[side]
  if (!p?.deck) return
  if (game.cards.filter((c) => c.zone === 'hand' && c.side === side).length >= 16)
    return toast('Play a card to make room')
  const drawn = takeTopDeckCard(side)
  if (!drawn) return
  Object.assign(drawn, { zone: 'hand', hidden: side !== 0 })
  game.cards.push(drawn)
  render()
  sfx.play('draw', { side })
}
function arrow(a, target, color = { r: 235, g: 64, b: 64, hex: '#eb4040' }) {
  const targetCard = target?.card || (target?.uid ? target : null)
  const targetSide = targetCard ? null : target?.playerSide
  if (canPlay()) {
    const toUid = targetCard ? targetCard.uid : targetSide != null ? 'player' + targetSide : null
    const targetPlayerId = targetCard ? targetCard.ownerId : game.players[targetSide]?.id
    if (toUid == null || targetPlayerId == null) return
    const existing = game.arrows.find((x) => x.from === a.uid && x.to === toUid && x.ownerId === game.meId)
    const deleting =
      existing?.id != null && (!color?.hex || existing.color?.toLowerCase() === color.hex.toLowerCase())
    sfx.play(deleting ? 'arrowClear' : 'arrow', { local: true, uid: a.uid })
    if (deleting) {
      runGameCmd(activeGameApi().deleteArrow(game.gameId, existing.id))
    } else {
      if (existing?.id != null) {
        runGameCmd(activeGameApi().deleteArrow(game.gameId, existing.id))
      }
      runGameCmd(
        activeGameApi().createArrow(game.gameId, {
          startPlayerId: a.ownerId,
          startZone: a.zone,
          startCardId: a.cardId,
          targetPlayerId,
          targetZone: targetCard?.zone,
          targetCardId: targetCard?.cardId,
          color: { r: color.r ?? 235, g: color.g ?? 64, b: color.b ?? 64 },
        }),
      )
    }
    return
  }
  if (!edit()) return
  const toUid = targetCard ? targetCard.uid : targetSide != null ? 'player' + targetSide : null
  if (!toUid) return
  const hex = color?.hex || '#eb4040'
  const i = game.arrows.findIndex((x) => x.from === a.uid && x.to === toUid)
  if (i < 0) game.arrows.push({ from: a.uid, to: toUid, color: hex })
  else if ((game.arrows[i].color || '').toLowerCase() === hex.toLowerCase()) game.arrows.splice(i, 1)
  else game.arrows[i].color = hex
  render()
  sfx.play(i < 0 ? 'arrow' : 'arrowClear', { uid: a.uid })
}
const pendingArrowDeletes = new Set()
function canDeleteArrow(a) {
  if (!a) return false
  if (canPlay()) {
    const ownedOrLocal = Boolean(localMatch) || a.ownerId === game.meId
    return ownedOrLocal && a.id != null && !pendingArrowDeletes.has(`${game.gameId}:${a.id}`)
  }
  return !live && !inMenu
}
function deleteArrow(a) {
  if (!canDeleteArrow(a)) return false
  if (canPlay()) {
    const key = `${game.gameId}:${a.id}`
    pendingArrowDeletes.add(key)
    sfx.play('arrowClear', { local: true })
    runGameCmd(activeGameApi().deleteArrow(game.gameId, a.id)).finally(() => pendingArrowDeletes.delete(key))
    return true
  }
  if (!edit()) return false
  let i = game.arrows.indexOf(a)
  if (i < 0) i = game.arrows.findIndex((x) => x.from === a.from && x.to === a.to && x.color === a.color)
  if (i < 0) return false
  game.arrows.splice(i, 1)
  render()
  sfx.play('arrowClear')
  return true
}
function clearArrows() {
  if (canPlay()) {
    const mine = (game.arrows || []).filter((x) => canDeleteArrow(x))
    for (const a of mine) {
      const key = `${game.gameId}:${a.id}`
      pendingArrowDeletes.add(key)
      runGameCmd(activeGameApi().deleteArrow(game.gameId, a.id)).finally(() =>
        pendingArrowDeletes.delete(key),
      )
    }
    if (mine.length) {
      sfx.play('arrowClear', { local: true, echoCount: mine.length })
      toast('Cleared arrows')
    }
    return
  }
  if (!live && !inMenu && game.arrows?.length && edit()) {
    game.arrows = []
    render()
    sfx.play('arrowClear')
    toast('Cleared arrows')
  }
}
const zoneLabels = () => ({
  table: 'Battlefield',
  hand: 'Hand',
  stack: game.commander ? 'Command Zone' : 'Stack',
  grave: 'Graveyard',
  rfg: 'Exile',
})
let selectedSeat = 0,
  selectedZone = 'table',
  sbDumpInFlight = false,
  lastSbDumpKey = '',
  lastSbDumpAt = 0
async function requestSideboardDump() {
  if (sbDumpInFlight || !canPlay() || game.gameId == null || game.meId == null) return
  const key = `${game.gameId}:${game.players[0]?.sb ?? 0}`
  const now = Date.now()
  if (key === lastSbDumpKey && now - lastSbDumpAt < 3000) return
  sbDumpInFlight = true
  lastSbDumpKey = key
  lastSbDumpAt = now
  try {
    await activeGameApi().dumpZone(game.gameId, {
      playerId: game.meId,
      zoneName: 'sb',
      numberCards: -1,
    })
  } catch {
  } finally {
    sbDumpInFlight = false
  }
}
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
  const handScreen = el('library').classList.contains('hand-screen')
  el('seatName').textContent = handScreen ? 'Hand (' + el('handCount').textContent + ')' : p.name
  el('seatPicker').replaceChildren(
    ...game.players.map((x, i) => new Option(x.name, i, false, i === selectedSeat)),
  )
  const viewCards = selectedSeat === 0 ? orderedGameView(game).cards : game.cards
  const mine = viewCards.filter((c) => c.side === selectedSeat)
  const reserve = mine.filter((c) => c.zone === 'sb')
  const selected = mine.filter(
    (c) => c.zone === selectedZone || (selectedZone === 'stack' && c.zone === 'sb'),
  )
  if (canPlay() && selectedSeat === 0 && selectedZone === 'stack' && reserve.some((c) => c.hidden)) {
    requestSideboardDump()
  }
  el('tabs').replaceChildren(
    ...Object.entries(zoneLabels()).map(([zone, label]) => {
      const b = document.createElement('button')
      const n =
        (p[zone] ?? mine.filter((c) => c.zone === zone).length) + (zone === 'stack' ? reserve.length : 0)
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
  if (canPlay() && selectedSeat === 0 && selectedZone === 'stack' && reserve.some((c) => !c.hidden)) {
    const deploy = button(
      'Place in command zone',
      async () => {
        deploy.disabled = true
        try {
          const toMove = reserve
            .map((c, idx) => ({ card: c, id: c.cardId >= 0 ? c.cardId : idx }))
            .filter(({ card }) => !card.hidden)
            .sort((a, b) => b.id - a.id)
          for (const { id } of toMove) {
            const res = await runGameCmd(activeGameApi().moveCard(game.gameId, commanderMove(game, id)))
            if (!res?.ok) break
          }
        } finally {
          deploy.disabled = false
        }
      },
      'Move your commander(s) from reserve onto the command zone',
    )
    list.append(deploy)
  }
  if (!selected.length) {
    const msg = document.createElement('p')
    msg.textContent = 'No cards in this zone.'
    list.append(msg)
  }
  for (const c of handScreen ? selected : selected.slice(0, 240)) {
    const b = document.createElement('button'),
      pic = new Image(),
      name = document.createElement('span')
    const peekedFace = Boolean(c.faceDown && c.peeked && c.name)
    const hidden = (c.hidden && !peekedFace) || (c.zone === 'hand' && privateHand)
    const ownFaceDown = c.faceDown && canPlay() && c.ownerId === game.meId && c.zone === 'table'
    name.textContent = hidden
      ? 'Face down'
      : peekedFace
        ? c.name + ' · Face down'
        : c.zone === 'sb'
          ? c.name + ' · In reserve'
          : c.name
    b.disabled = Boolean(hidden && !ownFaceDown)
    if (!b.disabled) b.title = 'Click to inspect · Right-click for actions'
    pic.alt = name.textContent
    pic.dataset.uid = c.uid
    loadArt(pic, table.picture(hidden ? { hidden: true, side: selectedSeat, ownerId: c.ownerId } : c))
    b.append(pic, name)
    b.onclick = () => table.inspect(c)
    b.oncontextmenu = (e) => {
      e.preventDefault()
      if (!b.disabled) menus?.openCardMenu(c, e.clientX, e.clientY)
    }
    if (handScreen && !hidden && (!live || (canPlay() && c.ownerId === game.meId))) {
      const tile = document.createElement('div')
      const play = document.createElement('button')
      play.className = 'hand-play'
      play.textContent = 'Play'
      play.setAttribute('aria-label', 'Play ' + c.name)
      play.onclick = () => {
        el('library').close()
        dblclick(c)
      }
      tile.append(b, play)
      list.append(tile)
    } else list.append(b)
  }
  if (!handScreen && selected.length > 240) {
    const msg = document.createElement('p')
    msg.textContent = 'Showing the first 240 cards.'
    list.append(msg)
  }
}
el('openHand').onclick = () => browse(0, 'hand', true)
el('library').addEventListener('close', () => {
  if (el('library').open || !el('library').classList.contains('hand-screen')) return
  el('library').classList.remove('hand-screen')
  el('openHand').after(el('handSortBar'))
})
function browse(seat = 0, zone = 'table', handScreen = false) {
  if (!game.players.length) return toast('Waiting for a game')
  el('library').classList.toggle('hand-screen', handScreen)
  if (handScreen) el('handTools').append(el('handSortBar'))
  else el('openHand').after(el('handSortBar'))
  pause()
  selectedSeat = seat
  selectedZone = zone === 'sb' ? 'stack' : zone
  refreshZones()
  el('library').showModal()
  el('collection').scrollTop = 0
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
  const peekedFace = Boolean(card.faceDown && card.peeked && card.name)
  const canReadFace = (!card.hidden || peekedFace) && Boolean(card.name)
  pic.alt = canReadFace ? card.name : 'Face down card'
  el('preview').replaceChildren(pic)
  let ptInput
  function showStats(meta) {
    const pt = peekedFace ? String(meta?.pt ?? '').trim() : effectiveCardPt(card, meta)
    const zoneTag =
      card.zone === 'deck'
        ? card.alwaysRevealTopCard
          ? 'Top of library · Always revealed'
          : card.alwaysLookAtTopCard
            ? 'Top of library · Private view'
            : 'Top of library'
        : peekedFace
          ? 'Face down (peeked)'
          : ''
    el('kind').textContent = [meta?.type || meta?.maintype || card.type || card.zone, pt, zoneTag]
      .filter(Boolean)
      .join('  ·  ')
    // A late lookup must not overwrite edits or submit printed stats as a manual override.
    if (ptInput) ptInput.defaultValue = effectiveCardPt(card, meta)
    return effectiveCardPt(card, meta)
  }
  const cached = card.art == null && canReadFace ? lookupCachedMeta(card) : null
  const initialPt = showStats(cached)
  el('title').textContent = card.faceDown && !peekedFace ? 'Face down permanent' : card.name || 'Unknown card'
  if (!cached && card.art == null && canReadFace) {
    getCardMetaOne(card.name).then((meta) => {
      if (meta && inspecting === card && d.open) showStats(meta)
    })
  }
  const count = Object.values(card.counters || {}).filter(Boolean)
  el('note').textContent = [
    card.note,
    card.tapped ? 'Tapped' : '',
    count.length ? 'Counters ' + count.join(' / ') : '',
  ]
    .filter(Boolean)
    .join('   ·   ')
  el('actions').replaceChildren()
  if (card.zone === 'related') {
    d.showModal()
    return
  }
  function action(title, fn, tip = '') {
    const b = document.createElement('button')
    b.textContent = title
    if (tip) b.title = tip
    b.onclick = () => {
      d.close()
      fn()
    }
    el('actions').append(b)
  }
  if (card.zone === 'deck') {
    if (canPlay() && card.side === 0) {
      action('Draw card', () => el('drawBtn').click())
      action('Play to table', () => menus?.moveTopOfDeck('table'))
      action(
        'Play face down',
        () => menus?.moveTopOfDeck('table', { faceDown: true }),
        'Put the top card of your library onto the battlefield face down',
      )
      action('Graveyard', () => menus?.moveTopOfDeck('grave'))
      action('Exile', () => menus?.moveTopOfDeck('rfg'))
      action('Bottom of Deck', () => menus?.moveTopOfDeck('deck', { x: -1 }))
    } else if (!live && card.side === 0 && edit()) {
      action('Draw card', () => draw(0))
    } else if (canPlay() && card.side !== 0 && !card.hidden) {
      action('Clone as token', () => menus?.cloneCardAsToken(card))
    }
  } else if (canPlay() && card.ownerId === game.meId) {
    const moveTo = (targetZone, extra = {}) => {
      if (targetZone === 'table') {
        return withHandPlayMeta(
          card,
          ([current]) => {
            if (!canPlay() || !current || current.ownerId !== game.meId) return
            const coords = liveTableCoordsForPlay(current, {
              meta: lookupCachedMeta(current),
              faceDown: Boolean(extra.faceDown),
              x: extra.x,
              y: extra.y,
            })
            return runGameCmd(
              activeGameApi().moveCard(game.gameId, {
                startPlayerId: game.meId,
                startZone: current.zone,
                cardId: current.cardId,
                targetPlayerId: game.meId,
                targetZone,
                x: coords.x,
                y: coords.y,
                faceDown: extra.faceDown,
                tapped: extra.tapped,
              }),
            )
          },
          { faceDown: Boolean(extra.faceDown) },
        )
      }
      return runGameCmd(
        activeGameApi().moveCard(game.gameId, {
          startPlayerId: game.meId,
          startZone: card.zone,
          cardId: card.cardId,
          targetPlayerId: game.meId,
          targetZone,
          x: extra.x ?? 0,
          y: extra.y ?? 0,
          faceDown: extra.faceDown,
          tapped: extra.tapped,
        }),
      )
    }
    if (card.zone === 'table') {
      action(card.tapped ? 'Untap' : 'Tap', () => tap(card))
      action(card.attacking ? 'Stop attacking' : 'Attack', () =>
        runGameCmd(
          activeGameApi().setCardAttr(game.gameId, {
            zone: 'table',
            cardId: card.cardId,
            attribute: 'AttrAttacking',
            value: card.attacking ? '0' : '1',
          }),
        ),
      )
      action(card.faceDown ? 'Flip face up' : 'Flip face down', () =>
        runGameCmd(
          activeGameApi().flipCard(game.gameId, {
            zone: 'table',
            cardId: card.cardId,
            faceDown: !card.faceDown,
          }),
        ),
      )
      if (card.faceDown) {
        action(
          'Peek at card face',
          () => menus?.peekCard(card),
          'Privately look at this face-down permanent without revealing it to opponents',
        )
      }
      action(
        card.locked ? 'Allow untap' : 'Doesn’t untap',
        () =>
          runGameCmd(
            activeGameApi().setCardAttr(game.gameId, {
              zone: 'table',
              cardId: card.cardId,
              attribute: 'AttrDoesntUntap',
              value: card.locked ? '0' : '1',
            }),
          ),
        card.locked
          ? 'Include this permanent in Untap All again'
          : 'Keep this permanent tapped during Untap All',
      )
      action(
        '+ Counter',
        () =>
          runGameCmd(
            activeGameApi().incCardCounter(game.gameId, {
              zone: 'table',
              cardId: card.cardId,
              counterId: 0,
              delta: 1,
            }),
          ),
        'Add a counter to this card (Ctrl+.)',
      )
      action(
        '− Counter',
        () =>
          runGameCmd(
            activeGameApi().incCardCounter(game.gameId, {
              zone: 'table',
              cardId: card.cardId,
              counterId: 0,
              delta: -1,
            }),
          ),
        'Remove a counter from this card (Ctrl+,)',
      )
      action('To Hand', () => moveTo('hand'))
      action(game.commander ? 'Command Zone' : 'Stack', () => moveTo('stack'))
      action('Graveyard', () => moveTo('grave'), 'Move to graveyard (Ctrl+Del)')
      action('Exile', () => moveTo('rfg'))
      action('Commander reserve', () => moveTo('sb'), 'Move to sideboard / commander reserve')
      action('Top of Deck', () => moveTo('deck', { x: 0 }))
      action('Bottom of Deck', () => moveTo('deck', { x: -1 }), 'Put on bottom of library (Ctrl+B)')

      const form = document.createElement('form')
      form.className = 'inspect-form'
      ptInput = document.createElement('input')
      ptInput.placeholder = 'P/T (e.g. 4/4)'
      ptInput.defaultValue = initialPt
      const noteInput = document.createElement('input')
      noteInput.placeholder = 'Annotation…'
      const initialNote = card.art != null ? card.annotation || '' : card.note || ''
      noteInput.value = initialNote
      const saveBtn = document.createElement('button')
      saveBtn.type = 'submit'
      saveBtn.textContent = 'Set P/T & note'
      form.onsubmit = async (e) => {
        e.preventDefault()
        d.close()
        if (ptInput.value.trim() !== ptInput.defaultValue) {
          await runGameCmd(
            activeGameApi().setCardAttr(game.gameId, {
              zone: 'table',
              cardId: card.cardId,
              attribute: 'AttrPT',
              value: ptInput.value.trim(),
            }),
          )
        }
        if (noteInput.value !== initialNote) {
          await runGameCmd(
            activeGameApi().setCardAttr(game.gameId, {
              zone: 'table',
              cardId: card.cardId,
              attribute: 'AttrAnnotation',
              value: noteInput.value.trim(),
            }),
          )
        }
      }
      form.append(ptInput, noteInput, saveBtn)
      el('actions').append(form)
    } else {
      action('Play to table', () => moveTo('table'))
      action(
        'Play face down',
        () => moveTo('table', { faceDown: true }),
        'Put onto the battlefield face down (Morph / Manifest)',
      )
      if (card.zone === 'hand') {
        action(
          'Reveal to all',
          () =>
            runGameCmd(
              activeGameApi().revealCards(game.gameId, {
                zoneName: 'hand',
                cardId: card.cardId,
              }),
            ),
          'Reveal this card to all players',
        )
      }
      if (card.zone !== 'hand') action('To Hand', () => moveTo('hand'))
      if (card.zone !== 'stack') action(game.commander ? 'Command Zone' : 'Stack', () => moveTo('stack'))
      if (card.zone !== 'grave') action('Graveyard', () => moveTo('grave'), 'Move to graveyard (Ctrl+Del)')
      if (card.zone !== 'rfg') action('Exile', () => moveTo('rfg'))
      if (card.zone !== 'sb')
        action('Commander reserve', () => moveTo('sb'), 'Move to sideboard / commander reserve')
      action('Top of Deck', () => moveTo('deck', { x: 0 }))
      action('Bottom of Deck', () => moveTo('deck', { x: -1 }), 'Put on bottom of library (Ctrl+B)')
    }
  } else if (!live && card.zone === 'table') {
    action(card.tapped ? 'Untap' : 'Tap', () => tap(card))
    if (card.side === 0 && card.art == null) {
      action(card.faceDown ? 'Flip face up' : 'Flip face down', () => {
        card.faceDown = !card.faceDown
        card.hidden = Boolean(card.faceDown)
        card.peeked = false
        sfx.play('flip')
        render()
      })
      if (card.faceDown) {
        action('Peek at card face', () => menus?.peekCard(card))
      }
    }
    for (const delta of [1, -1])
      action((delta > 0 ? '+' : '−') + ' Counter', () => {
        card.counters ??= {}
        card.counters[1] = Math.max(0, (card.counters[1] || 0) + delta)
        render()
      })
  } else if (!live) action('Play to table', () => playCards([card], card.side))
  if (card.zone !== 'deck' && ((!live && !card.hidden) || (canPlay() && card.ownerId === game.meId))) {
    game.players.forEach((player, side) => {
      if (side !== card.side)
        action(`To ${player.name}’s board`, () => {
          if (game.players[side]?.id === player.id) playCards([card], side)
        })
    })
  }
  d.showModal()
}
el('details').onclose = () => {
  if (el('details').open) return
  inspecting = null
  el('preview').replaceChildren()
}
el('count').onchange = () => el('reset').click()
el('play').onclick = () => {
  if (playing) return pause()
  playing = true
  icon('play', Pause)
  el('play').title = 'Pause demo (Space)'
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
  turnNotice.clear()
  clearPreview()
  resetHandManualOrder()
  step = 0
  const seats = Number(el('count').value)
  localMatch = createDemoMatch(0, seats, {
    onUpdate: () => syncLocalMatch(),
  })
  table.reset()
  syncLocalMatch({ reset: true, instant: true, fromDemoBeat: true })
  toast('Demo reset')
}
el('sound').onclick = () => {
  sfx.toggleEnabled()
  syncAudioUi()
}
el('camera').onclick = () => table.cycle()
const touchSelect = el('touchSelect')
const selectingByTouch = () => !touchSelect.hidden && touchSelect.getAttribute('aria-pressed') === 'true'
touchSelect.onclick = () => {
  const enabled = !selectingByTouch()
  touchSelect.setAttribute('aria-pressed', String(enabled))
  touchSelect.title = enabled
    ? 'Box-select active · Tap to switch back to drag-to-pan'
    : 'Switch empty-space drag from pan to box-select'
  toast(enabled ? 'Drag on empty space to select cards' : 'Drag on empty space to pan')
}
el('home').onclick = () => table.reset()
el('help').onclick = () => {
  pause()
  el('guide').showModal()
}
function syncTokenShortcutUi() {
  const lockState = window.trice?.keyboardLockState?.() || { supported: false, active: false }
  const { kbd, title } = tokenButtonShortcut({
    isWeb: !!window.trice?.isWeb,
    keyboardLockActive: !!lockState.active,
    keyboardLockSupported: !!lockState.supported,
  })
  const btn = el('tokenBtn')
  btn.title = title
  const badge = btn.querySelector('kbd')
  if (badge) badge.textContent = kbd
}
if (window.trice.isWeb) {
  const root = document.documentElement
  root.classList.add('web')
  function syncFullscreen() {
    const fit = root.classList.contains('fit')
    const active = !!(document.fullscreenElement || document.webkitFullscreenElement || fit)
    root.classList.toggle('expanded', active)
    const label = fit ? 'Exit fit mode' : active ? 'Exit fullscreen' : 'Fullscreen'
    el('full').title = label + ' (F)'
    el('full').setAttribute('aria-pressed', String(active))
    icon('full', active ? Minimize : Maximize)
    icon('menuFull', active ? Minimize : Maximize)
    el('menuFull').append(label)
    el('menuFull').title = label + ' (F)'
    syncTokenShortcutUi()
  }
  const onFullscreenChange = () => {
    syncFullscreen()
    void window.trice.syncKeyboardLock?.().then(syncTokenShortcutUi)
  }
  document.addEventListener('fullscreenchange', onFullscreenChange)
  document.addEventListener('webkitfullscreenchange', onFullscreenChange)
  syncFullscreen()
  el('full').onclick = async () => {
    const mode = await window.trice.fullscreen()
    if (mode === 'error') return toast('Use the browser controls to exit fullscreen')
    root.classList.toggle('fit', mode === 'fit')
    syncFullscreen()
    if (mode === 'fit') toast('Fullscreen unavailable · F exits fit mode')
  }
} else {
  el('full').onclick = () => window.trice.fullscreen()
  syncTokenShortcutUi()
}
const hasActiveWebMatch = () => {
  if (!window.trice?.isWeb) return false
  const s = lobby?.state?.()
  if (s?.connected && s.joinedGames?.length) return true
  return live && !!game.interactive && game.gameId != null
}
window.addEventListener('beforeunload', (e) => {
  if (!hasActiveWebMatch()) return
  e.preventDefault()
  e.returnValue = ''
})
window.addEventListener(
  'keydown',
  (e) => {
    if (isCtrlTokenShortcut(e)) {
      if (!canPlay() || inMenu) return
      e.preventDefault()
      if (e.repeat || editingText(e) || document.querySelector('dialog[open]')) return
      el('tokenBtn').click()
      return
    }
    if (!e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
    const k = e.key?.toLowerCase()
    if (k === 'n' && !window.trice?.isWeb) {
      if (!canPlay() || inMenu || e.repeat || editingText(e) || document.querySelector('dialog[open]')) return
      e.preventDefault()
      menus?.toggleTopCardMode('reveal')
      return
    }
    if (k !== 'r') return
    if (inMenu || !activeSession || editingText(e) || document.querySelector('dialog[open]')) return
    e.preventDefault()
    clearArrows()
  },
  { capture: true },
)
function editingText(e) {
  return e.isComposing || e.target.isContentEditable || e.target.matches?.('input, textarea, select')
}
window.onkeydown = (e) => {
  if (e.defaultPrevented || editingText(e)) return
  if (
    !window.trice?.isWeb &&
    canPlay() &&
    e.ctrlKey &&
    e.shiftKey &&
    !e.altKey &&
    !e.metaKey &&
    isTokenKey(e)
  ) {
    e.preventDefault()
    if (e.repeat || menus?.useRelatedMenuShortcut() || document.querySelector('dialog[open]')) return
    menus?.createRelated(hoveredCard || table?.selected?.()[0])
    return
  }
  if (document.querySelector('dialog[open]')) return
  const key = e.key.toLowerCase()
  // Opt into specific Command chords. Leave Safari's tabs, location bar, reload,
  // bookmarks, search, print, save and system shortcuts alone.
  if (
    e.metaKey &&
    (e.ctrlKey || e.altKey || e.shiftKey || !['u', 'f3', 'enter', 'delete', 'backspace'].includes(key))
  )
    return
  const selectedOwn = canPlay() ? (table?.selected?.() || []).filter((c) => c.ownerId === game.meId) : []
  const ownHover = canPlay() && hoveredCard && hoveredCard.ownerId === game.meId ? hoveredCard : null
  const ownTargets = selectedOwn.length ? selectedOwn : ownHover ? [ownHover] : []

  if (e.altKey && !e.ctrlKey) {
    if (isAltTokenShortcut(e) && canPlay()) {
      e.preventDefault()
      if (!e.repeat) el('tokenBtn').click()
      return
    }
    if (key === 'y' && canPlay()) {
      e.preventDefault()
      menus?.moveTopOfDeck('grave')
      return
    }
    if (!ownTargets.length) return
    const tableTargets = ownTargets.filter((c) => c.zone === 'table')
    if (key === '.' && tableTargets.length) {
      e.preventDefault()
      for (const c of tableTargets) {
        runGameCmd(
          activeGameApi().incCardCounter(game.gameId, {
            zone: 'table',
            cardId: c.cardId,
            counterId: 0,
            delta: 1,
          }),
        )
      }
    } else if (key === ',' && tableTargets.length) {
      e.preventDefault()
      for (const c of tableTargets) {
        runGameCmd(
          activeGameApi().incCardCounter(game.gameId, {
            zone: 'table',
            cardId: c.cardId,
            counterId: 0,
            delta: -1,
          }),
        )
      }
    } else if (key === 'n' && ownHover) {
      e.preventDefault()
      table.inspect(ownHover)
    }
    return
  }

  if (e.ctrlKey || e.metaKey) {
    if (key === 'f' && !e.shiftKey) {
      e.preventDefault()
      el('full').click()
      return
    }
    if (key === 'f3' && canPlay()) {
      e.preventDefault()
      browse(0, 'stack')
      return
    }
    if (!canPlay()) return
    if (key === 'u') {
      e.preventDefault()
      el('untapBtn').click()
    } else if (key === 'd' && e.shiftKey) {
      e.preventDefault()
      runGameCmd(activeGameApi().undoDraw(game.gameId))
    } else if (key === 'd') {
      e.preventDefault()
      el('drawBtn').click()
    } else if (key === 'e') {
      e.preventDefault()
      el('moreActionsBtn').click()
      el('actDrawNum').focus()
      el('actDrawNum').select()
    } else if (key === 's') {
      e.preventDefault()
      el('shuffleBtn').click()
    } else if (key === 'm') {
      e.preventDefault()
      el('moreActionsBtn').click()
      el('actMullNum').focus()
      el('actMullNum').select()
    } else if (key === 'i') {
      e.preventDefault()
      el('rollBtn').click()
    } else if (key === 'l') {
      e.preventDefault()
      openLifeDialog()
    } else if (key === 'w') {
      e.preventDefault()
      menus?.openDeckView({ numberCards: 3, isReversed: e.shiftKey })
    } else if (
      canPlay() &&
      hoveredCard &&
      !hoveredCard.hidden &&
      !hoveredCard.faceDown &&
      key === 'j' &&
      hoveredCard.zone === 'table'
    ) {
      e.preventDefault()
      menus?.cloneCardAsToken(hoveredCard)
    } else if (key === ' ') {
      e.preventDefault()
      el('nextPhaseBtn').click()
    } else if (key === 'enter') {
      e.preventDefault()
      el('nextTurnBtn').click()
    } else if (ownTargets.length && (key === 'delete' || key === 'backspace')) {
      e.preventDefault()
      for (const c of ownTargets) {
        runGameCmd(
          activeGameApi().moveCard(game.gameId, {
            startPlayerId: game.meId,
            startZone: c.zone,
            cardId: c.cardId,
            targetPlayerId: game.meId,
            targetZone: 'grave',
            x: 0,
            y: 0,
          }),
        )
      }
      if (selectedOwn.length) table?.clearSelection?.()
    } else if (ownTargets.length && key === 'b') {
      e.preventDefault()
      for (const c of ownTargets) {
        runGameCmd(
          activeGameApi().moveCard(game.gameId, {
            startPlayerId: game.meId,
            startZone: c.zone,
            cardId: c.cardId,
            targetPlayerId: game.meId,
            targetZone: 'deck',
            x: -1,
            y: 0,
          }),
        )
      }
      if (selectedOwn.length) table?.clearSelection?.()
    } else if (ownTargets.some((c) => c.zone === 'table') && (key === '.' || key === '>')) {
      e.preventDefault()
      for (const c of ownTargets) {
        if (c.zone !== 'table') continue
        runGameCmd(
          activeGameApi().incCardCounter(game.gameId, {
            zone: 'table',
            cardId: c.cardId,
            counterId: 0,
            delta: 1,
          }),
        )
      }
    } else if (ownTargets.some((c) => c.zone === 'table') && (key === ',' || key === '<')) {
      e.preventDefault()
      for (const c of ownTargets) {
        if (c.zone !== 'table') continue
        runGameCmd(
          activeGameApi().incCardCounter(game.gameId, {
            zone: 'table',
            cardId: c.cardId,
            counterId: 0,
            delta: -1,
          }),
        )
      }
    } else if (ownHover && key === 'p') {
      e.preventDefault()
      table.inspect(ownHover)
    }
    return
  }

  if (inMenu) {
    if (key === 'm' && !e.repeat) musicButton.click()
    else if (key === 'escape' && activeSession) {
      e.preventDefault()
      resumeGame()
    } else if (key === '?') el('help').click()
    else if (key === 'f' || key === 'f11') {
      e.preventDefault()
      el('full').click()
    }
    return
  }

  if (canPlay()) {
    const phaseKey = phaseKeys[key]
    if (phaseKey != null) {
      e.preventDefault()
      if (!isMyTurn()) {
        toast(notYourTurnToast(game))
        return
      }
      if (game.phase !== phaseKey) runGameCmd(activeGameApi().setActivePhase(game.gameId, phaseKey))
      return
    }
    if (key === 'tab') {
      e.preventDefault()
      el('nextPhaseBtn').click()
      return
    }
    if (key === 'f11' || key === 'f12') {
      e.preventDefault()
      const me = game.players[0]
      if (me) runGameCmd(activeGameApi().incCounter(game.gameId, me.lifeId ?? 0, key === 'f12' ? 1 : -1))
      return
    }
    if (isConcedeShortcut(e)) {
      e.preventDefault()
      if (!e.repeat) openConcedeDialog()
      return
    }
    if (key === 'f3') {
      e.preventDefault()
      menus?.openDeckView({ numberCards: -1 })
      return
    }
    if (key === 'f4') {
      e.preventDefault()
      browse(0, 'grave')
      return
    }
  }
  if (key === 'enter' && e.shiftKey && isChatAvailable()) {
    e.preventDefault()
    if (isDrawerChatVisible()) {
      refreshDrawerChat(true)
      el('drawerChatInput').focus()
    } else {
      el('gameChatBtn').click()
    }
    return
  }

  if (key === 'escape' && menus?.cancelAttach?.()) {
    e.preventDefault()
    return
  }
  if (key === 'escape' && table?.selected?.().length) {
    e.preventDefault()
    table.clearSelection()
    return
  }
  if (/^[1-9]$/.test(key)) {
    table.focus(Number(key) - 1)
    return
  }
  if (key === 'h') {
    el('hud').hidden = !el('hud').hidden
    if (!el('hud').hidden) syncDrawerVisibility()
    return
  }
  const id =
    {
      f: 'full',
      f11: 'full',
      home: 'home',
      c: 'camera',
      i: 'cardDrawerBtn',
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
  const connected = status.standalone
  el('launchOptions').hidden = !!running
  el('attached').hidden = !running
  el('launch').disabled = !status.found
  el('sourceText').textContent = connected
    ? lobby?.state()?.server?.name || 'Server'
    : live
      ? 'Cockatrice'
      : running
        ? 'Sources'
        : 'Connect'
  el('source').classList.toggle('ready', !!(running || connected))
  el('source').title = connected
    ? `Connected to ${lobby?.state()?.server?.name || 'server'} · Change table source`
    : live
      ? 'Watching Cockatrice · Change table source'
      : 'Connect to a server, watch Cockatrice, or load a deck'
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
function applyGameSnapshot(next, { reset = false, instant = false } = {}) {
  const last = game
  if (
    inspecting &&
    inspecting.zone !== 'related' &&
    !(
      (inspecting.zone === 'deck' && next?.players?.[inspecting.side]?.deckTop?.name === inspecting.name) ||
      next?.cards.some(
        (c) =>
          c.uid === inspecting.uid &&
          ((!c.hidden && c.name === inspecting.name) ||
            (c.faceDown && c.ownerId === next?.meId && c.zone === 'table')),
      )
    )
  )
    el('details').close()
  game = next || { phase: -1, active: -1, players: [], cards: [], arrows: [], log: [], reveals: [] }
  if (el('mirrorDialog').open) {
    sharing.update()
    return
  }
  if (reset || last.key !== game.key || (last.started && !game.started)) clearPreview()
  let fresh = []
  if (reset || last.key !== game.key) {
    resetHandManualOrder()
    table.reset()
    lastLogId = game.log?.at(-1)?.id || 0
    lastRevealId = game.reveals?.at(-1)?.id || 0
    pendingPeekUid = null
    unreadChat = false
  } else {
    if (game.log?.length) {
      fresh = game.log.filter((entry) => entry.id > lastLogId)
      if (fresh.length) {
        lastLogId = fresh.at(-1).id
        for (const item of fresh) {
          if (item.kind === 'event') toast(`${item.who} ${item.text}`)
          else if (item.kind === 'chat' && !isChatVisible()) unreadChat = true
        }
        if (isChatVisible()) refreshGameChat()
      }
    }
    if (game.reveals?.length) {
      const freshReveals = game.reveals.filter((r) => r.id > lastRevealId)
      if (freshReveals.length) {
        lastRevealId = freshReveals.at(-1).id
        const latest = freshReveals.at(-1)
        if (
          latest.ownerId !== game.meId ||
          latest.grantWriteAccess ||
          latest.zone === 'deck' ||
          latest.random
        ) {
          menus?.showReveal(latest)
        } else {
          const cardLabel =
            latest.cards.length === 1 && latest.cards[0].name
              ? latest.cards[0].name
              : `${latest.cards.length} cards`
          toast(
            `Revealed ${cardLabel}${latest.otherPlayerName ? ` to ${latest.otherPlayerName}` : ' to all players'}`,
          )
        }
      }
    }
  }
  let commanderCasts = []
  if (!reset && last.key === game.key) {
    commanderCasts = commanderTracker.observeTransition(last, game)
    sfx.playMatchDiff(last, game, fresh)
    const change = tableTransition(last, game)
    if (!inMenu && change) turnNotice.show(game, change)
    else if (!game.started || game.active < 0 || game.phase < 0) turnNotice.clear()
  } else {
    commanderTracker.reset(`${game.key ?? 'live'}#${game.openingId ?? 0}`)
    commanderOverlay.clear()
    turnNotice.clear()
  }
  render(instant || reset || last.key !== game.key)
  for (const cast of commanderCasts) commanderOverlay.enqueue(cast)
  if (pendingPeekUid) {
    const peeked = game.cards?.find((c) => c.uid === pendingPeekUid && c.peeked && c.name)
    if (peeked) {
      pendingPeekUid = null
      renderDrawer(peeked)
      table?.inspect(peeked)
    }
  }
}
function syncLocalMatch({ reset = false, instant = false, fromDemoBeat = false } = {}) {
  if (!localMatch) return
  if (!fromDemoBeat && playing) pause()
  applyGameSnapshot(localMatch.view(), { reset, instant })
}
function follow(data, reset = false) {
  opening.prune(data.games)
  if (live && data.errors > (status.errors || 0)) toast('Missed a game event · Rejoin to resync')
  status = data
  updateSources()
  if (!live) return
  if (!data.running && !data.standalone) {
    menu()
    toast('Session ended · Back to menu')
    return
  }
  applyGameSnapshot(data.current, { reset })
}
function watch(data) {
  pause()
  deck = null
  localMatch = null
  inMenu = false
  live = true
  activeSession = true
  updateMenu()
  el('connect').close()
  follow(data, true)
}
function demo() {
  sharing.stop()
  pause()
  commanderOverlay.clear()
  deck = null
  live = false
  inMenu = false
  activeSession = true
  privateHand = false
  updateMenu()
  el('connect').close()
  updateSources()
  el('reset').click()
}
function practice() {
  if (!deck) return
  pause()
  commanderOverlay.clear()
  turnNotice.clear()
  clearPreview()
  live = false
  inMenu = false
  activeSession = true
  privateHand = false
  resetHandManualOrder()
  updateMenu()
  step = 0
  localMatch = createPracticeMatch(deck, {
    seats: Number(el('count').value),
    onUpdate: () => syncLocalMatch(),
  })
  table.reset()
  syncLocalMatch({ reset: true, instant: true })
  updateSources()
  el('connect').close()
  sfx.play('shuffle')
}
function launchPractice(decks, recordId = null) {
  sharing.stop()
  deck = structuredClone(decks)
  practiceRecordId = recordId
  prewarmCardNames(deck.flatMap((d) => [...d.main, ...d.side].map((c) => c.name)))
  practice()
}
el('practiceSeat').onclick = () => {
  if (!deck || deck.length < 2 || !localMatch) return
  clearPreview()
  resetHandManualOrder()
  table.reset()
  localMatch.rotateSeat()
}
el('practiceEdit').onclick = () => {
  deckEditor.open(practiceRecordId ? { recordId: practiceRecordId } : null)
}
el('practiceCounters').onclick = () => {
  const { row, heading, line } = panel('Life & commander tax')
  for (const p of game.players) {
    heading(p.name)
    const counter = (label, initial, step, onChange) => {
      let current = initial
      const value = node('strong', String(current))
      function change(delta) {
        current = step === 2 ? Math.max(0, current + delta) : current + delta
        value.textContent = current
        onChange(delta)
      }
      row(
        node('span', label),
        button('−' + step, () => change(-step), `Decrease ${label} by ${step}`),
        value,
        button('+' + step, () => change(step), `Increase ${label} by ${step}`),
      )
    }
    counter('Life', p.life, 1, (delta) => localMatch?.adjustPlayerCounter(p.id, p.lifeId ?? 0, delta))
    p.leaders?.forEach((name, i) =>
      counter(name, p.tax?.[i] ?? 0, 2, (delta) => localMatch?.adjustCommanderTax(p.id, i, delta)),
    )
  }
  line(
    'Playing a commander from the command zone adds two to its next tax. Adjust here for moves that were not casts.',
  )
}
el('importDeck').onclick = async () => {
  if (status.qaDeck) {
    try {
      const xml = await window.trice.deck()
      if (!xml) return
      const d = parseCod(xml)
      if (!d.main.length) throw new Error()
      launchPractice([d], null)
    } catch {
      toast('Could not read the main deck in this file')
    }
    return
  }
  el('connect').close()
  deckStorage?.open('practice')
}
el('source').onclick = async () => {
  pause()
  status = await window.trice.status()
  updateSources()
  const tab = !window.trice?.isWeb && status.running && !status.standalone ? 'companion' : 'standalone'
  await lobby.openConnect(tab)
}
el('loadGameDeck').onclick = () => {
  if (!game.interactive || game.gameId == null) return
  deckStorage?.open('server')
}
el('readyBtn').onclick = async () => {
  if (!game.interactive || game.gameId == null) return
  const joinedMeta = lobby?.state()?.joinedGames?.find((g) => g.id === game.gameId)
  if (!joinedMeta?.deckLoaded) return toast('Load a deck first')
  const nextReady = !joinedMeta?.ready
  const res = await lobby.readyStart(game.gameId, nextReady)
  if (!res.ok) toast(res.error || 'Could not update ready state')
  else {
    toast(nextReady ? 'Marked ready to start' : 'Unmarked ready')
    render(true)
  }
}
el('forceStartBtn').onclick = async () => {
  if (!game.interactive || game.gameId == null) return
  const joinedMeta = lobby?.state()?.joinedGames?.find((g) => g.id === game.gameId)
  if (!joinedMeta?.deckLoaded) return toast('Load a deck first')
  const res = await lobby.readyStart(game.gameId, true, true)
  if (!res.ok) toast(res.error || 'Could not start game')
  else {
    toast('Starting game…')
    render(true)
  }
}
el('leaveGameBtn').onclick = async () => {
  if (!game.interactive || game.gameId == null) return
  await lobby.leaveGame(game.gameId)
}
el('nextPhaseBtn').onclick = () => {
  if (!canPlay()) return
  if (!isMyTurn()) return toast(notYourTurnToast(game))
  const next = game.phase + 1
  if (next >= phases.length) runGameCmd(activeGameApi().nextTurn(game.gameId))
  else runGameCmd(activeGameApi().setActivePhase(game.gameId, next))
}
el('nextTurnBtn').onclick = () => {
  if (!canPlay()) return
  if (!canPassTurn(game, true)) return toast(notYourTurnToast(game))
  runGameCmd(activeGameApi().nextTurn(game.gameId))
}
el('untapBtn').onclick = () => {
  if (!canPlay()) return
  sfx.play('untapAll', { local: true })
  runGameCmd(
    activeGameApi().setCardAttr(game.gameId, {
      zone: 'table',
      attribute: 'AttrTapped',
      value: '0',
    }),
  )
}
el('drawBtn').onclick = () => {
  if (!canPlay()) return
  sfx.play('draw', { local: true })
  runGameCmd(activeGameApi().drawCards(game.gameId, 1))
}
el('shuffleBtn').onclick = () => {
  if (!canPlay()) return
  sfx.play('shuffle', { local: true })
  runGameCmd(activeGameApi().shuffle(game.gameId))
}
let counterDialogState = { id: 0, label: 'life', base: 40 }
function syncCounterDialog(nextVal) {
  const val = Math.max(-9999, Math.min(9999, Math.trunc(Number(nextVal) || 0)))
  const diff = val - counterDialogState.base
  el('lifeValue').value = String(val)
  el('lifeDelta').value = diff === 0 ? '' : String(diff)
  el('lifeDialogMeta').textContent =
    diff === 0
      ? `Current ${counterDialogState.label}: ${counterDialogState.base}`
      : `Current ${counterDialogState.label}: ${counterDialogState.base} → ${val} (${diff > 0 ? '+' : ''}${diff})`
}
function openCounterDialog({ id, label, value }) {
  if (!canPlay()) return
  counterDialogState = { id: Number(id ?? 0), label: label || 'life', base: Number(value ?? 0) }
  el('lifeDialogTitle').textContent = `Modify ${counterDialogState.label}`
  el('lifeValueLabel').textContent = `New ${counterDialogState.label}`
  el('lifeSubmit').textContent = `Set ${counterDialogState.label}`
  syncCounterDialog(counterDialogState.base)
  el('lifeDialog').showModal()
  el('lifeValue').focus()
  el('lifeValue').select()
}
function openLifeDialog() {
  const me = game.players[0]
  if (!me) return
  openCounterDialog({ id: me.lifeId ?? 0, label: 'life', value: Number(me.life ?? 40) })
}
el('lifePresets').onclick = (e) => {
  const btn = e.target.closest('button[data-delta]')
  if (!btn) return
  const cur = Number(el('lifeValue').value)
  const base = Number.isFinite(cur) ? cur : counterDialogState.base
  syncCounterDialog(base + Number(btn.dataset.delta || 0))
  el('lifeValue').focus()
}
el('lifeValue').oninput = () => {
  const raw = el('lifeValue').value.trim()
  if (raw === '' || raw === '-') return
  const val = Number(raw)
  if (!Number.isFinite(val)) return
  const diff = Math.trunc(val) - counterDialogState.base
  el('lifeDelta').value = diff === 0 ? '' : String(diff)
  el('lifeDialogMeta').textContent =
    diff === 0
      ? `Current ${counterDialogState.label}: ${counterDialogState.base}`
      : `Current ${counterDialogState.label}: ${counterDialogState.base} → ${Math.trunc(val)} (${diff > 0 ? '+' : ''}${diff})`
}
el('lifeDelta').oninput = () => {
  const raw = el('lifeDelta').value.trim()
  if (raw === '' || raw === '-' || raw === '+') return
  const diff = Number(raw)
  if (!Number.isFinite(diff)) return
  const val = Math.max(-9999, Math.min(9999, counterDialogState.base + Math.trunc(diff)))
  el('lifeValue').value = String(val)
  el('lifeDialogMeta').textContent =
    diff === 0
      ? `Current ${counterDialogState.label}: ${counterDialogState.base}`
      : `Current ${counterDialogState.label}: ${counterDialogState.base} → ${val} (${diff > 0 ? '+' : ''}${Math.trunc(diff)})`
}
el('lifeForm').onsubmit = (e) => {
  e.preventDefault()
  if (!canPlay()) return
  const nextVal = Math.max(-9999, Math.min(9999, Math.trunc(Number(el('lifeValue').value))))
  if (!Number.isFinite(nextVal)) return
  el('lifeDialog').close()
  if (nextVal !== counterDialogState.base) {
    runGameCmd(activeGameApi().setCounter(game.gameId, counterDialogState.id, nextVal))
  }
}
function syncDicePresets() {
  const cur = String(el('rollSides').value)
  for (const btn of el('dicePresets').querySelectorAll('button')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.sides === cur))
  }
}
el('dicePresets').onclick = (e) => {
  const btn = e.target.closest('button[data-sides]')
  if (!btn) return
  el('rollSides').value = btn.dataset.sides
  syncDicePresets()
}
el('rollSides').oninput = syncDicePresets
el('rollBtn').onclick = () => {
  if (!canPlay()) return
  syncDicePresets()
  el('rollDialog').showModal()
  el('rollSides').focus()
  el('rollSides').select()
}
el('rollForm').onsubmit = (e) => {
  e.preventDefault()
  if (!canPlay()) return
  const sides = Math.max(2, Math.min(1000, Number(el('rollSides').value) || 20))
  const count = Math.max(1, Math.min(20, Number(el('rollCount').value) || 1))
  el('rollDialog').close()
  runGameCmd(activeGameApi().rollDie(game.gameId, sides, count))
}
el('tokenBtn').onclick = () => menus?.openTokenDialog()
async function sendTableChat(inputEl) {
  if (!game.interactive || game.gameId == null) return
  const msg = inputEl.value.trim()
  if (!msg) return
  inputEl.value = ''
  await runGameCmd(activeGameApi().say(game.gameId, msg))
}
el('gameChatBtn').onclick = () => {
  unreadChat = false
  syncUnreadChatUi()
  refreshGameChat(true)
  el('gameChatDialog').showModal()
  el('gameChatInput').focus()
}
el('gameChatForm').onsubmit = async (e) => {
  e.preventDefault()
  await sendTableChat(el('gameChatInput'))
}
el('drawerChatForm').onsubmit = async (e) => {
  e.preventDefault()
  await sendTableChat(el('drawerChatInput'))
  refreshDrawerChat(true)
}
el('drawerChatInput').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault()
    el('drawerChatInput').blur()
  }
})
el('moreActionsBtn').onclick = () => {
  if (!canPlay()) return
  const me = game.players[0]
  const conceded = !!me?.conceded
  const revOn = !!me?.alwaysRevealTopCard
  const lookOn = !!me?.alwaysLookAtTopCard
  const revBtn = el('actAlwaysRevealTop')
  revBtn.setAttribute('aria-pressed', String(revOn))
  revBtn.textContent = revOn ? '✓ Always reveal top card' : 'Always reveal top card'
  const lookBtn = el('actAlwaysLookTop')
  lookBtn.setAttribute('aria-pressed', String(lookOn))
  lookBtn.textContent = lookOn ? '✓ Always look at top card' : 'Always look at top card'
  const handCount = game.cards.filter((c) => c.side === 0 && c.zone === 'hand').length
  el('actRevealHand').disabled = handCount === 0
  el('actRevealRandomHand').disabled = handCount === 0
  el('actConcede').textContent = conceded ? 'Unconcede' : 'Concede game'
  el('actConcede').title = conceded
    ? 'Rejoin the match after conceding (F2)'
    : 'Concede the match (F2 · you can still spectate or unconcede)'
  el('tableActionsDialog').showModal()
}
el('actDrawBtn').onclick = () => {
  if (!canPlay()) return
  el('tableActionsDialog').close()
  runGameCmd(activeGameApi().drawCards(game.gameId, Number(el('actDrawNum').value) || 1))
}
el('actMullBtn').onclick = () => {
  if (!canPlay()) return
  el('tableActionsDialog').close()
  runGameCmd(activeGameApi().mulligan(game.gameId, Number(el('actMullNum').value)))
}
el('actUndoDraw').onclick = () => {
  if (!canPlay()) return
  el('tableActionsDialog').close()
  runGameCmd(activeGameApi().undoDraw(game.gameId))
}
el('actAlwaysRevealTop').onclick = () => {
  if (!canPlay()) return
  el('tableActionsDialog').close()
  menus?.toggleTopCardMode('reveal')
}
el('actAlwaysLookTop').onclick = () => {
  if (!canPlay()) return
  el('tableActionsDialog').close()
  menus?.toggleTopCardMode('look')
}
el('actRevealHand').onclick = () => {
  if (!canPlay()) return
  el('tableActionsDialog').close()
  runGameCmd(activeGameApi().revealCards(game.gameId, { zoneName: 'hand' }))
}
el('actRevealRandomHand').onclick = () => {
  if (!canPlay()) return
  el('tableActionsDialog').close()
  runGameCmd(activeGameApi().revealCards(game.gameId, { zoneName: 'hand', cardId: -2 }))
}
let concedeDialogState = null
function syncConcedeDialog() {
  const dialog = el('concedeDialog')
  if (!dialog?.open) return
  if (
    !canPlay() ||
    !concedeDialogState ||
    game.gameId !== concedeDialogState.gameId ||
    Boolean(game.players[0]?.conceded) !== concedeDialogState.unconcede
  ) {
    dialog.close()
  }
}
function openConcedeDialog() {
  if (!canPlay()) return
  const conceded = !!game.players[0]?.conceded
  const copy = concedeDialogCopy(conceded)
  concedeDialogState = { gameId: game.gameId, unconcede: conceded }
  const dialog = el('concedeDialog')
  dialog.classList.toggle('is-warning', copy.warning)
  el('concedeMeta').textContent = copy.meta
  el('concedeTitle').textContent = copy.title
  el('concedeMessage').textContent = copy.message
  const confirmBtn = el('concedeConfirm')
  confirmBtn.textContent = copy.confirmLabel
  confirmBtn.classList.toggle('danger', copy.warning)
  confirmBtn.classList.toggle('primary', !copy.warning)
  if (!dialog.open) dialog.showModal()
  el('concedeCancel').focus()
}
el('concedeCancel').onclick = () => {
  concedeDialogState = null
  el('concedeDialog').close()
}
el('concedeDialog').onclose = () => {
  if (!el('concedeDialog').open) concedeDialogState = null
}
el('concedeConfirm').onclick = () => {
  const pending = concedeDialogState
  concedeDialogState = null
  el('concedeDialog').close()
  if (!pending || !canPlay() || game.gameId !== pending.gameId) return
  if (Boolean(game.players[0]?.conceded) !== pending.unconcede) return
  runGameCmd(activeGameApi().concede(game.gameId, pending.unconcede))
}
el('actConcede').onclick = () => {
  if (!canPlay()) return
  el('tableActionsDialog').close()
  openConcedeDialog()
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
el('demoMode').onclick = el('menuDemo').onclick = demo
el('back').onclick = openMenu
el('menuResume').onclick = resumeGame
el('mainMenu').onclick = (e) => {
  if (activeSession && e.target === el('mainMenu')) resumeGame()
}
el('menuConnect').onclick = async () => {
  if (lobby?.state()?.connected) lobby.openLobby()
  else await lobby.openConnect('standalone')
}
el('menuCompanion').onclick = async () => {
  status = await window.trice.status()
  updateSources()
  await lobby.openConnect('companion')
}
el('menuDecks').onclick = () => deckStorage?.open('manage')
el('menuPractice').onclick = () => deckStorage?.open('practice')
el('menuDeckEditor').onclick = () => deckEditor?.open()
el('menuDisconnect').onclick = () => lobby.disconnect()
el('menuHelp').onclick = () => el('guide').showModal()
setupBoardEditor(
  () => board,
  (next) => {
    board = next
    const saved = saveBoard(board)
    if (!inMenu) el('settingsDialog').close()
    render(true)
    el('boardStorageWarning').hidden = saved
    if (!saved && !inMenu) toast('Board layout applied for this session only')
  },
)
el('menuSettings').onclick = el('settingsBtn').onclick = () => {
  el('optPlaymatGrid').checked = playmatGrid
  el('optCommanderEntrance').checked = commanderEntranceEnabled
  sleeveUi?.sync()
  syncHandSortUi()
  syncAudioUi()
  el('settingsDialog').showModal()
}
el('handSortBtn').onclick = () => sortHandNow()
el('handSortBy').onclick = (e) => {
  const btn = e.target.closest('button[data-sort]')
  if (!btn) return
  setHandSortBy(btn.dataset.sort)
}
el('handAutoSortBtn').onclick = () => setHandAutoSort(!handSort.auto)
el('optHandAutoSort').onchange = () => setHandAutoSort(el('optHandAutoSort').checked)
el('optHandSortBy').onchange = () => setHandSortBy(el('optHandSortBy').value)
el('optPlaymatGrid').onchange = () => {
  playmatGrid = el('optPlaymatGrid').checked
  savePlaymatGrid(playmatGrid)
  table?.setPlaymatGrid(playmatGrid)
}
el('optCommanderEntrance').onchange = () => {
  commanderEntranceEnabled = saveCommanderEntranceEnabled(el('optCommanderEntrance').checked)
  if (!commanderEntranceEnabled) commanderOverlay.clear()
}
el('optCommanderEntrancePreview').onclick = () => previewCommanderEntrance()
el('optSoundEnabled').onchange = () => {
  sfx.setSettings({ enabled: el('optSoundEnabled').checked })
  syncAudioUi()
  if (el('optSoundEnabled').checked) sfx.play('join', { force: true })
}
el('optSoundVolume').oninput = () => {
  const pct = Number(el('optSoundVolume').value) || 0
  sfx.setSettings({ volume: pct / 100 })
  syncMenuMusic()
  el('optSoundVolumeVal').textContent = `${pct}%`
}
el('optSoundVolume').onchange = () => {
  if ((Number(el('optSoundVolume').value) || 0) > 0) sfx.play('phase', { force: true })
}
let soundTestIdx = 0
const soundTestCues = ['myTurn', 'play', 'shuffle', 'dice']
el('optSoundTest').onclick = () => {
  const cue = soundTestCues[soundTestIdx++ % soundTestCues.length]
  sfx.play(cue, { force: true })
}
el('optAmbience').onchange = () => sfx.setSettings({ ambience: el('optAmbience').checked })
el('optSoundFoley').onchange = () => {
  sfx.setSettings({ foley: el('optSoundFoley').checked })
  if (el('optSoundFoley').checked && sfx.getSettings().enabled) sfx.play('play')
}
el('optSoundAlerts').onchange = () => {
  sfx.setSettings({ alerts: el('optSoundAlerts').checked })
  if (el('optSoundAlerts').checked && sfx.getSettings().enabled) sfx.play('chat')
}
el('optSoundAlwaysMyTurn').onchange = () => {
  sfx.setSettings({ alwaysMyTurn: el('optSoundAlwaysMyTurn').checked })
}
el('menuFeedback').onclick = el('feedbackBtn').onclick = openFeedback
el('menuFull').onclick = () => el('full').click()
el('privacy').onclick = () => {
  privateHand = !privateHand
  if (privateHand && previewCard?.zone === 'hand') clearPreview()
  render(true)
  toast(privateHand ? 'Hand hidden' : 'Hand visible')
}
el('redeal').onclick = practice
async function start() {
  await Promise.all([document.fonts.load('600 42px Cinzel'), document.fonts.load('600 24px DM')])
  table = await tabletop(el('world'), {
    inMenu: () => inMenu || el('mirrorDialog').open,
    tap,
    dblclick,
    dblclickMany,
    draw,
    drop: moveCards,
    arrow,
    canDeleteArrow,
    deleteArrow,
    inspect,
    browse,
    context: (card, x, y) => menus?.handleTableContext(card, x, y),
    contextMany: (cards, x, y) => menus?.openMultiCardMenu(cards, x, y),
    pickTarget: (card) => menus?.tryCompleteAttach(card) || false,
    cancelAttach: (opts) => menus?.cancelAttach?.(opts) || false,
    hover: (card) => {
      hoveredCard = card
      if (canSeeCardFace(card)) renderDrawer(card)
    },
    live: () => live || Boolean(localMatch),
    art: (card, img) => {
      if (el('library').open || el('openingHand').open) {
        for (const pic of document.querySelectorAll(
          '#collection button:not(:disabled) img, #openingCards img[data-face]',
        )) {
          const current = game.cards.find((c) => c.uid === pic.dataset.uid)
          if (current?.name === card.name && current.print === card.print) loadArt(pic, img)
        }
      }
      menus?.refreshDeckArt(card, img)
      if (
        previewCard?.name === card.name &&
        (previewCard?.print || '') === (card.print || '') &&
        drawerState.open
      ) {
        el('drawerArt').src = img.src || img.toDataURL()
      }
      if (inspecting?.name === card.name && (inspecting?.print || '') === (card.print || ''))
        el('preview').querySelector('img').src = img.src
      commanderOverlay.updateArt(card, img)
    },
    editable: () => canPlay() || (!live && !localMatch && !inMenu),
    cardMeta: lookupCachedMeta,
    selectingByTouch,
    playmatGrid,
    boardLayout: () => board,
    summary: arrangePlayers,
    camera: (name) => {
      el('camera').querySelector('span').textContent = name
      el('camera').title = `Camera: ${name} · Click to cycle angles (C)`
    },
  })
  if (table.supportsDetail) {
    const option = el('optDetail')
    el('detailRow').hidden = false
    try {
      option.checked = localStorage.getItem('manticore:detail') === '1'
    } catch {}
    table.setDetail(option.checked)
    option.onchange = () => {
      table.setDetail(option.checked)
      try {
        localStorage.setItem('manticore:detail', option.checked ? '1' : '0')
      } catch {}
    }
  }
  ambientMat = table.initialPlaymat
  syncMenuMusic()
  setupPlaymats(el('playmats'), table.initialPlaymat, async (mat) => {
    if (!(await table.setPlaymat(mat))) return false
    ambientMat = mat
    syncMenuMusic()
    return true
  })
  sleeveUi = setupSleeveSettings(
    {
      dialog: el('settingsDialog'),
      dropzone: el('sleeveDropzone'),
      preview: el('sleevePreview'),
      animBadge: el('sleeveAnimBadge'),
      meta: el('sleeveMeta'),
      quality: el('sleeveQuality'),
      uploadBtn: el('sleeveUploadBtn'),
      pasteBtn: el('sleevePasteBtn'),
      resetBtn: el('sleeveResetBtn'),
      fileInput: el('sleeveFileInput'),
      urlForm: el('sleeveUrlForm'),
      urlInput: el('sleeveUrlInput'),
      urlApplyBtn: el('sleeveUrlApply'),
      allSeatsToggle: el('optSleeveAllSeats'),
      status: el('sleeveStatus'),
    },
    {
      toast,
      onApply: (handle, scope) => {
        table.setSleeve(handle, scope)
        if (el('library').open) refreshZones()
      },
      onScope: (scope) => {
        table.setSleeveScope(scope)
        if (el('library').open) refreshZones()
      },
    },
  )
  loadStoredSleeveRecord()
    .then(async (rec) => {
      const scope = rec?.scope || loadSleeveScope()
      if (rec?.bytes?.byteLength) {
        const handle = await createSleeveTexture(rec)
        table.setSleeve(handle, scope)
        sleeveUi.setInitial(handle, scope)
      } else {
        table.setSleeveScope(scope)
        sleeveUi.setInitial(null, scope)
      }
    })
    .catch(() => {})
  const playersBox = el('players')
  const overCounter = (e) => e.target instanceof Element && e.target.closest('.mana-pill, .life, .life-step')
  let playersArrowDown = null
  playersBox.addEventListener('pointerdown', (e) => {
    if (e.button !== 2 || e.pointerType === 'touch') return
    if (overCounter(e)) return
    if (menus?.isAttaching?.()) {
      menus.cancelAttach()
      return
    }
    const targetArrow = table?.hitPlayerArrowAt?.(e.clientX, e.clientY)
    if (!targetArrow) return
    playersArrowDown = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, arrow: targetArrow }
  })
  window.addEventListener('pointerup', (e) => {
    if (!playersArrowDown || e.pointerId !== playersArrowDown.pointerId) return
    const down = playersArrowDown
    playersArrowDown = null
    if (e.button === 2 && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 10) {
      if (deleteArrow(down.arrow)) table?.clearArrowHover?.()
    }
  })
  window.addEventListener('pointercancel', () => {
    playersArrowDown = null
  })
  window.addEventListener('blur', () => {
    playersArrowDown = null
  })
  playersBox.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || !game.arrows?.length || menus?.isAttaching?.()) return
    if (overCounter(e)) table?.clearArrowHover?.()
    else table?.hoverArrowAt?.(e.clientX, e.clientY)
  })
  playersBox.addEventListener('pointerleave', () => table?.clearArrowHover?.())
  menus = createMenus({
    el,
    toast,
    getGame: () => game,
    getGameApi: activeGameApi,
    canPlay,
    runGameCmd,
    getTable: () => table,
    draw,
    tap,
    moveCards,
    playCards,
    isLive: () => live || Boolean(localMatch),
    getCardMeta: lookupCachedMeta,
    withHandPlayMeta,
    browse,
    inspect,
    handSort: {
      getState: () => ({ ...handSort }),
      sortBy: (mode) => sortHandNow(mode),
      toggleAuto: () => setHandAutoSort(!handSort.auto),
    },
    spawnLocalToken: (opts = {}) => {
      if (!edit()) return
      if (opts.transformCard) {
        if (opts.transformCard.zone !== 'stack') opts.transformCard.zone = 'table'
        opts.transformCard.name = opts.name || opts.transformCard.name
        opts.transformCard.pt = opts.pt || ''
        opts.transformCard.print = opts.providerId || opts.transformCard.print || ''
        sfx.play('flip')
        render()
        return
      }
      const existing = game.cards.filter((c) => c.side === 0 && c.zone === 'table').length
      game.cards.push({
        uid: 'tok' + uid++,
        side: 0,
        zone: 'table',
        type: 'Token',
        name: opts.name || 'Token',
        pt: opts.pt || '',
        note: opts.note || '',
        print: opts.providerId || '',
        spot: { x: -2.4 + (existing % 5) * 1.25, z: 1.4 + Math.floor(existing / 5) * 1.1 },
      })
      sfx.play('token')
      render()
    },
    setLocalAnnotation: (card, note) => {
      if (!edit() || !card || card.art != null) return
      card.note = note
      render()
    },
    flipLocalCard: (card) => {
      if (!edit() || !card || card.art != null) return
      card.faceDown = !card.faceDown
      card.hidden = Boolean(card.faceDown)
      card.peeked = false
      sfx.play('flip')
      render()
    },
    peekLocalCard: (card) => {
      if (!edit() || !card || !card.faceDown || !card.name) return
      card.peeked = true
      render()
      renderDrawer(card)
      table?.inspect(card)
    },
    setLocalTopCardMode: (mode) => {
      if (!edit()) return
      const me = game.players[0]
      if (!me?.stock) return
      if (mode === 'reveal') {
        const next = !me.alwaysRevealTopCard
        me.alwaysRevealTopCard = next
        if (next) me.alwaysLookAtTopCard = false
        toast(next ? 'Always reveal top card on' : 'Always reveal top card off')
      } else {
        const next = !me.alwaysLookAtTopCard
        me.alwaysLookAtTopCard = next
        if (next) me.alwaysRevealTopCard = false
        toast(next ? 'Always look at top card on' : 'Always look at top card off')
      }
      syncPracticeDeckTops(game)
      render()
    },
    shuffleLocalDeck: () => {
      if (!edit()) return
      const me = game.players[0]
      if (!me?.stock) return
      me.stock = shuffleCards(me.stock)
      syncPracticeDeckTops(game)
      sfx.play('shuffle')
      render()
      toast('Shuffled library')
    },
    onPeekStart: (cardUid) => {
      pendingPeekUid = cardUid
    },
  })
  async function submitServerDeckXml(xml, deckName = '') {
    if (!game.interactive || game.gameId == null) return false
    const res = await lobby.selectDeck(game.gameId, xml)
    if (!res.ok) {
      toast(res.error || 'Could not submit deck')
      return false
    }
    prewarmDeckXml(xml)
    toast(deckName ? `Submitted "${deckName}" to server` : 'Deck submitted to server')
    render(true)
    return true
  }
  const deckLib = createLibrary((s) => {
    const saved = el('deSaved')
    if (saved) saved.textContent = s
  })
  const deckLibReady = deckLib.init()
  deckStorage = createDeckStorage({
    el,
    lib: deckLib,
    ready: deckLibReady,
    toast,
    getGame: () => game,
    onEditRecord: (record, opts = {}) => {
      if (opts.silent) {
        deckEditor.syncActive()
        return
      }
      deckEditor.open(record ? { record } : null)
    },
    onPracticeRecord: (record) => {
      if (!record?.deck) return
      deckLib.select(record)
      launchPractice([record.deck], record.id)
    },
    onSubmitServerRecord: async (record) => {
      if (!record?.deck) return false
      deckLib.select(record)
      return submitServerDeckXml(serializeCod(record.deck), record.deck.name)
    },
    onOpenEditor: (initialDeck) => deckEditor.open(initialDeck),
    onOpenPod: () => deckEditor.openPod(),
  })
  deckEditor = createDeckEditor({
    el,
    toast,
    lib: deckLib,
    ready: deckLibReady,
    getGame: () => game,
    onOpenLibrary: () => deckStorage.open('manage'),
    onPracticeDeck: (decks, recordId) => launchPractice(decks, recordId),
    onSubmitServerDeck: (xml) => submitServerDeckXml(xml, deckEditor.getDeck()?.name),
  })
  lobby = createLobby({
    el,
    toast,
    onEnterGame: async (key) => {
      const data = await window.trice.choose(key)
      watch(data)
    },
    onLeaveLive: () => {
      if (live && game.interactive) menu()
    },
    onStateChange: () => {
      if (inMenu) updateMenu()
      if (!inMenu && live && game.interactive && !game.started) render(false)
    },
  })
  await lobby.init()
  window.trice.onFeed((data) => follow(data))
  status = await window.trice.status()
  updateSources()
  el('source').hidden = false
  syncDrawerVisibility()
  syncHandSortUi()
  menu()
  animateMenuHair(el('mainMenu'))
  el('loading').hidden = true
}
start().catch((err) => {
  console.error(err.stack)
  el('loading').textContent = 'Unable to open the table · ' + err.message
})
