import {
  ArrowDown,
  ArrowRightLeft,
  BookOpen,
  Crown,
  Dices,
  Eye,
  GalleryHorizontalEnd,
  Heart,
  Layers,
  MessageCircle,
  MessagesSquare,
  RotateCw,
  Shuffle,
  Sparkles,
  Swords,
  X,
  createElement,
} from 'lucide'
import { accents } from './layout.js'
import { playSpotlights, spectatorChanges } from './spectator-events.js'

const symbols = {
  turn: Crown,
  phase: BookOpen,
  chat: MessageCircle,
  play: Layers,
  tap: RotateCw,
  move: ArrowRightLeft,
  life: Heart,
  draw: GalleryHorizontalEnd,
  roll: Dices,
  attack: Swords,
  shuffle: Shuffle,
}

export function createSpectatorFeed(hud, bar, picture) {
  const panel = document.createElement('aside')
  panel.id = 'tvFeed'
  panel.setAttribute('aria-label', 'Table chat and public game events')
  panel.innerHTML = `
    <div class="tv-feed-heading">
      <h2>Match feed</h2>
      <button title="Enlarge feed text" aria-label="Enlarge feed text" aria-pressed="false">Aa</button>
    </div>
    <div id="tvEntries" role="log" tabindex="0" aria-label="Chat and game events"></div>
    <button class="tv-latest" hidden>Latest</button>`
  const list = panel.querySelector('#tvEntries')
  const [size, latest] = panel.querySelectorAll('button')
  latest.prepend(createElement(ArrowDown))
  const toggle = document.createElement('button')
  toggle.append(createElement(MessagesSquare), 'Feed')
  toggle.setAttribute('aria-controls', panel.id)
  toggle.setAttribute('aria-expanded', 'true')
  toggle.title = 'Show or hide chat and game events'
  bar.append(toggle)
  const stage = document.createElement('section')
  stage.id = 'tvSpotlights'
  stage.setAttribute('aria-label', 'Cards just played')
  hud.append(panel, stage)

  let previous
  let following = true
  const tint = (who) => accents[previous.players.findIndex((p) => p.name === who)] || 'var(--gold)'
  function scrollToLatest() {
    following = true
    latest.hidden = true
    list.scrollTop = list.scrollHeight
  }
  latest.onclick = scrollToLatest
  list.onscroll = () => {
    following = list.scrollHeight - list.clientHeight - list.scrollTop < 30
    latest.hidden = following
  }
  new ResizeObserver(() => {
    if (following) scrollToLatest()
  }).observe(list)
  toggle.onclick = () => {
    panel.hidden = !panel.hidden
    document.body.classList.toggle('feed-off', panel.hidden)
    toggle.setAttribute('aria-expanded', String(!panel.hidden))
    if (!panel.hidden) scrollToLatest()
  }
  size.onclick = () => {
    const enlarged = panel.classList.toggle('large')
    size.setAttribute('aria-pressed', String(enlarged))
    if (following) scrollToLatest()
  }

  const faces = new Map()
  const source = (image) => image.src || image.toDataURL()
  function show({ who, play }) {
    const figure = document.createElement('figure')
    figure.style.setProperty('--seat', tint(who))
    const image = new Image()
    image.alt = play.name
    image.src = source(picture(play))
    const caption = document.createElement('figcaption')
    caption.textContent = who
    figure.append(image, caption)
    stage.append(figure)
    faces.set(figure, play)
    return figure
  }
  const spots = playSpotlights(show, (figure) => {
    faces.delete(figure)
    figure.remove()
  })
  stage.onclick = spots.clear
  const close = document.createElement('button')
  close.title = 'Dismiss card previews'
  close.setAttribute('aria-label', close.title)
  close.append(createElement(X))
  stage.append(close)

  function append(item) {
    const row = document.createElement(item.play ? 'button' : 'div')
    row.className = 'tv-entry feed-' + item.kind
    row.style.setProperty('--seat', tint(item.who))
    const text = document.createElement('div')
    const who = document.createElement('strong')
    who.textContent = item.who
    text.append(who, item.kind === 'chat' ? '' : ' ', item.text)
    row.append(createElement(symbols[item.kind] || Sparkles), text)
    if (item.play) {
      row.title = 'Show ' + item.play.name + ' again'
      row.append(createElement(Eye))
      row.onclick = () => {
        spots.clear()
        spots.add(item)
      }
    }
    list.append(row)
  }
  return {
    clear: spots.clear,
    setPaused(value) {
      stage.hidden = value
      spots.setPaused(value)
    },
    art(card, image) {
      // Replace generated placeholders when the 3D table's art cache resolves.
      for (const [figure, play] of faces) {
        if (play.name === card.name && (play.print || '') === (card.print || '')) {
          figure.firstChild.src = source(image)
        }
      }
    },
    update(game) {
      const { reset, entries } = spectatorChanges(previous, game)
      previous = game
      if (reset) {
        spots.clear()
        list.replaceChildren()
        following = true
      }
      for (const item of entries) {
        append(item)
        if (!reset && item.play) spots.add(item)
      }
      while (list.childElementCount > 100) list.firstChild.remove()
      if (following && entries.length) scrollToLatest()
    },
  }
}
