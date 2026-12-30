// Local in-memory game engine for Practice and Demo modes.
// Emits the exact same view shape and implements the exact same game command API
// as a live standalone Servatrice match so grid slots, context menus, library
// browsing, tokens, attachments, counters, reveals, phases, and shortcuts work identically.
import { copies, shuffle } from './commander.js'
import { MAX_GRID_COL } from './layout.js'
import { pod } from './pods.js'
import { library } from './showcase.js'

const ZONES = ['hand', 'table', 'stack', 'grave', 'rfg', 'sb']
const PHASE_NAMES = [
  'Untap',
  'Upkeep',
  'Draw',
  'Main 1',
  'Start of Combat',
  'Declare Attackers',
  'Declare Blockers',
  'Combat Damage',
  'End of Combat',
  'Main 2',
  'End',
]
const STANDARD_COUNTERS = [
  { id: 1, name: 'w' },
  { id: 2, name: 'u' },
  { id: 3, name: 'b' },
  { id: 4, name: 'r' },
  { id: 5, name: 'g' },
  { id: 6, name: 'x' },
  { id: 7, name: 'storm' },
]

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

function toHexColor(c) {
  if (!c) return '#eb4040'
  if (typeof c === 'string') return c
  const byte = (n) =>
    clamp(Math.trunc(Number(n) || 0), 0, 255)
      .toString(16)
      .padStart(2, '0')
  return '#' + byte(c.r) + byte(c.g) + byte(c.b)
}

function buildDemoStock(count, seed = 0) {
  const out = []
  const total = Math.max(0, Math.trunc(Number(count) || 0))
  for (let i = 0; i < total; i++) {
    const art = (i * 7 + seed * 3 + 2) % library.length
    const [name, type, pt, tint, flavor] = library[art]
    out.push({ art, name, type, pt, tint, flavor })
  }
  return out
}

export function allocateTableSlot(tableCards, row = 0, requestedX = -1, { excludeCard = null } = {}) {
  const gy = clamp(Math.trunc(Number(row) || 0), 0, 2)
  const hosts = (tableCards || []).filter((c) => c && c !== excludeCard && !c.attach)
  const occupied = new Set()
  for (const c of hosts) {
    const cgx = Math.max(0, Math.trunc(c.gx ?? 0))
    const cgy = clamp(Math.trunc(c.gy ?? 0), 0, 2)
    if (cgy !== gy) continue
    const col = Math.floor(cgx / 3)
    const sub = cgx % 3
    occupied.add(`${col}:${sub}`)
  }

  if (requestedX != null && requestedX >= 0) {
    const col = clamp(Math.floor(Math.trunc(requestedX) / 3), 0, MAX_GRID_COL)
    for (let sub = 0; sub < 3; sub++) {
      if (!occupied.has(`${col}:${sub}`)) return { gx: col * 3 + sub, gy }
    }
    return { gx: col * 3 + 2, gy }
  }

  for (let col = 0; col <= MAX_GRID_COL; col++) {
    if (!occupied.has(`${col}:0`)) return { gx: col * 3, gy }
  }
  for (let sub = 1; sub < 3; sub++) {
    for (let col = 0; col <= MAX_GRID_COL; col++) {
      if (!occupied.has(`${col}:${sub}`)) return { gx: col * 3 + sub, gy }
    }
  }
  return { gx: MAX_GRID_COL * 3 + 2, gy }
}

let nextLocalGameId = 900000
let nextLocalOpeningId = 900000

export class LocalMatch {
  constructor({ key, mode = 'practice', commander = true, onUpdate = null } = {}) {
    this.id = ++nextLocalGameId
    this.key = key || `${mode}-${this.id}`
    this.mode = mode
    this.commander = Boolean(commander)
    this.started = true
    this.active = 0
    this.phase = 3
    this.turn = 1
    this.me = 0
    this.serial = 0
    this.nextCardId = 1
    this.nextArrowId = 1
    this.players = new Map()
    this.log = []
    this.publicLog = []
    this.reveals = []
    this.onUpdate = onUpdate
    this.api = this._createApi()
  }

  _notify() {
    this.onUpdate?.()
  }

  _nextCardId() {
    return this.nextCardId++
  }

  _makeCard(data = {}) {
    const id = this._nextCardId()
    const art = data.art != null ? data.art : undefined
    return {
      uid: data.uid || `${this.key}-c${id}`,
      id,
      name: data.name || '',
      print: data.print || data.providerId || '',
      type: data.type || '',
      pt: data.pt || '',
      art,
      tint: data.tint,
      flavor: art != null ? (data.flavor ?? data.note ?? '') : undefined,
      note: art != null ? '' : data.note || '',
      annotation: art != null ? data.annotation || '' : '',
      gx: data.gx ?? 0,
      gy: data.gy ?? 0,
      tapped: Boolean(data.tapped),
      attacking: Boolean(data.attacking),
      locked: Boolean(data.locked),
      down: Boolean(data.faceDown || data.down),
      peeked: Boolean(data.peeked),
      attach: data.attach || null,
      counters: data.counters ? { ...data.counters } : {},
      leader: data.leader != null ? data.leader : undefined,
      isToken: Boolean(data.isToken),
      destroyOnZoneChange: Boolean(data.destroyOnZoneChange),
    }
  }

  addPlayer({ id, name, life = 40, stock = [], tax = [], leaders = [], openingId = null, realDeck = false }) {
    const counters = new Map([[0, { id: 0, name: 'life', count: life }]])
    for (const c of STANDARD_COUNTERS) counters.set(c.id, { id: c.id, name: c.name, count: 0 })
    const p = {
      id,
      name: name || `Seat ${id + 1}`,
      avatar: '',
      alwaysRevealTopCard: false,
      alwaysLookAtTopCard: false,
      deckTop: null,
      conceded: false,
      ready: true,
      deckLoaded: true,
      realDeck: Boolean(realDeck),
      openingId,
      tax: tax.slice(),
      leaders: leaders.slice(),
      stock: stock.map((c) => this._makeCard(c)),
      drawHistory: [],
      counters,
      arrows: new Map(),
      zones: Object.fromEntries(ZONES.map((z) => [z, []])),
    }
    this.players.set(id, p)
    this._syncDeckTop(p)
    return p
  }

  _syncDeckTop(p) {
    if (!p) return
    const show = Boolean(p.alwaysRevealTopCard || (p.id === this.me && p.alwaysLookAtTopCard))
    const top = show && p.stock.length ? p.stock[0] : null
    p.deckTop = top?.name ? { name: top.name, print: top.print || '', pt: top.pt || '' } : null
  }

  _syncAllDeckTops() {
    for (const p of this.players.values()) this._syncDeckTop(p)
  }

  zoneLabel(z, ownerName = '') {
    if (ownerName) {
      if (z === 'stack') return `${ownerName}’s ${this.commander ? 'command zone' : 'stack'}`
      const owned = {
        table: 'battlefield',
        hand: 'hand',
        grave: 'graveyard',
        rfg: 'exile',
        deck: 'library',
        sb: 'commander reserve',
      }[z]
      return owned ? `${ownerName}’s ${owned}` : `${ownerName}’s ${z}`
    }
    if (z === 'stack') return this.commander ? 'the command zone' : 'the stack'
    return (
      {
        table: 'the battlefield',
        hand: 'their hand',
        grave: 'their graveyard',
        rfg: 'exile',
        deck: 'their library',
        sb: 'their commander reserve',
      }[z] || z
    )
  }

  record(entry, broadcast = null, play = null) {
    this.log.push({ id: ++this.serial, ...entry })
    if (this.log.length > 250) this.log.splice(0, this.log.length - 250)
    if (broadcast) {
      const item = { id: this.serial, kind: broadcast, who: entry.who, text: entry.text }
      if (play) item.play = { name: play.name, print: play.print, pt: play.pt }
      this.publicLog.push(item)
      if (this.publicLog.length > 100) this.publicLog.shift()
    }
  }

  _clearArrowsForCard(playerId, zoneName, cardId) {
    for (const p of this.players.values()) {
      for (const [aid, a] of [...p.arrows.entries()]) {
        if (
          (a.start_player_id === playerId && a.start_zone === zoneName && a.start_card_id === cardId) ||
          (a.target_player_id === playerId && a.target_zone === zoneName && a.target_card_id === cardId)
        ) {
          p.arrows.delete(aid)
        }
      }
    }
  }

  _detachChildrenOf(playerId, cardId) {
    for (const p of this.players.values()) {
      for (const child of p.zones.table) {
        if (child.attach?.[0] === playerId && child.attach[1] === cardId) {
          child.attach = null
          if (child.gx < 0) {
            const slot = allocateTableSlot(p.zones.table, child.gy ?? 0, -1, { excludeCard: child })
            child.gx = slot.gx
            child.gy = slot.gy
          }
        }
      }
    }
  }

  _repointChildrenOf(oldPlayerId, cardId, newPlayerId) {
    for (const p of this.players.values()) {
      for (const child of p.zones.table) {
        if (child.attach?.[0] === oldPlayerId && child.attach[1] === cardId) {
          child.attach = [newPlayerId, cardId]
        }
      }
    }
  }

  _wouldAttachCycle(sourcePlayerId, sourceCardId, targetPlayerId, targetCardId) {
    if (sourcePlayerId === targetPlayerId && sourceCardId === targetCardId) return true
    const seen = new Set([`${sourcePlayerId}:${sourceCardId}`])
    let curP = targetPlayerId
    let curId = targetCardId
    while (curP != null && curId != null) {
      const key = `${curP}:${curId}`
      if (seen.has(key)) return true
      seen.add(key)
      const card = this.players.get(curP)?.zones.table.find((c) => c.id === curId)
      if (!card?.attach) break
      ;[curP, curId] = card.attach
    }
    return false
  }

  _resetCardBattlefieldState(c) {
    c.tapped = false
    c.attacking = false
    c.locked = false
    c.down = false
    c.peeked = false
    c.attach = null
    c.counters = {}
    if (c.art != null) {
      c.annotation = ''
      c.pt = library[c.art]?.[2] || ''
    } else {
      c.pt = ''
      c.note = ''
    }
  }

  adjustPlayerCounter(playerId, counterId, delta) {
    const p = this.players.get(playerId)
    if (!p) return false
    const cid = Number(counterId ?? 0)
    const c = p.counters.get(cid) ?? { id: cid, name: cid === 0 ? 'life' : `counter #${cid}`, count: 0 }
    const next = clamp(Math.trunc((c.count ?? 0) + (Number(delta) || 0)), -9999, 9999)
    return this.setPlayerCounter(playerId, cid, next)
  }

  setPlayerCounter(playerId, counterId, value) {
    const p = this.players.get(playerId)
    if (!p) return false
    const cid = Number(counterId ?? 0)
    const c = p.counters.get(cid) ?? { id: cid, name: cid === 0 ? 'life' : `counter #${cid}`, count: 0 }
    const prev = c.count ?? 0
    const next = clamp(Math.trunc(Number(value) || 0), -9999, 9999)
    c.count = next
    p.counters.set(cid, c)
    const label =
      c.name === 'life' || cid === 0
        ? 'life'
        : this.commander && c.name === 'storm'
          ? 'Commander Tax'
          : c.name || `counter #${cid}`
    const diff = next - prev
    const deltaText = diff ? ` (${diff > 0 ? '+' : ''}${diff})` : ''
    this.record(
      { kind: 'action', who: p.name, text: `${label} is now ${next}${deltaText}` },
      label === 'life' ? 'life' : 'counter',
    )
    this._notify()
    return true
  }

  adjustCommanderTax(playerId, leaderIndex, delta) {
    const p = this.players.get(playerId)
    if (!p || leaderIndex < 0 || leaderIndex >= p.tax.length) return false
    const prev = p.tax[leaderIndex] || 0
    const next = Math.max(0, prev + delta)
    p.tax[leaderIndex] = next
    const storm = p.counters.get(7)
    if (storm) {
      storm.count = p.tax.reduce((acc, v) => acc + (v || 0), 0)
    }
    this._notify()
    return true
  }

  rotateSeat() {
    const ids = [...this.players.keys()].sort((a, b) => a - b)
    if (ids.length < 2) return false
    const idx = ids.indexOf(this.me)
    const nextId = ids[(idx + 1) % ids.length]
    this.me = nextId
    this.active = nextId
    this.turn++
    this.phase = 0
    const nextPlayer = this.players.get(nextId)
    this._syncAllDeckTops()
    this.record(
      {
        kind: 'action',
        who: 'Turn ' + Math.max(1, this.turn),
        text: `${nextPlayer?.name || 'Player'}’s turn`,
      },
      'turn',
    )
    this._notify()
    return true
  }

  _me() {
    return this.players.get(this.me) || null
  }

  _createApi() {
    const ok = (extra = {}) => Promise.resolve({ ok: true, ...extra })
    const fail = (error) => Promise.resolve({ ok: false, error })

    return {
      drawCards: (_gameId, number = 1) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const n = clamp(Math.trunc(Number(number) || 1), 1, p.stock.length)
        if (!n) return fail('Library is empty')
        for (let i = 0; i < n; i++) {
          const card = p.stock.shift()
          if (!card) break
          this._resetCardBattlefieldState(card)
          p.zones.hand.push(card)
          p.drawHistory.push(card.id)
        }
        this._syncDeckTop(p)
        this.record({ kind: 'action', who: p.name, text: `drew ${n} card${n === 1 ? '' : 's'}` }, 'draw')
        this._notify()
        return ok()
      },

      undoDraw: (_gameId) => {
        const p = this._me()
        if (!p) return fail('No active player')
        let card = null
        while (p.drawHistory.length) {
          const cid = p.drawHistory.pop()
          const idx = p.zones.hand.findIndex((c) => c.id === cid)
          if (idx >= 0) {
            card = p.zones.hand.splice(idx, 1)[0]
            break
          }
        }
        if (!card) return fail('No recent draw to undo')
        p.stock.unshift(card)
        this._syncDeckTop(p)
        this.record({ kind: 'action', who: p.name, text: 'undid their last draw' })
        this._notify()
        return ok()
      },

      shuffle: (_gameId) => {
        const p = this._me()
        if (!p) return fail('No active player')
        p.stock = shuffle(p.stock)
        this._syncDeckTop(p)
        this.record({ kind: 'event', who: p.name, text: 'shuffled their library' }, 'shuffle')
        this._notify()
        return ok()
      },

      mulligan: (_gameId, number = 7) => {
        const p = this._me()
        if (!p) return fail('No active player')
        while (p.zones.hand.length) {
          const c = p.zones.hand.pop()
          this._resetCardBattlefieldState(c)
          p.stock.push(c)
        }
        p.drawHistory = []
        p.stock = shuffle(p.stock)
        const count = clamp(Math.trunc(Number(number) ?? 7), 0, p.stock.length)
        for (let i = 0; i < count; i++) {
          const old = p.stock.shift()
          if (!old) break
          // Fresh UID on redraw so opening-hand mulligan waits always see replacement cards cleanly.
          const fresh = this._makeCard({
            name: old.name,
            print: old.print,
            type: old.type,
            pt: old.pt,
            art: old.art,
            tint: old.tint,
            flavor: old.flavor,
            leader: old.leader,
          })
          p.zones.hand.push(fresh)
          p.drawHistory.push(fresh.id)
        }
        this._syncDeckTop(p)
        this.record({ kind: 'event', who: p.name, text: `mulliganed to ${count}` }, 'shuffle')
        this._notify()
        return ok()
      },

      rollDie: (_gameId, sides = 20, count = 1) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const s = clamp(Math.trunc(Number(sides) || 20), 2, 1000)
        const n = clamp(Math.trunc(Number(count) || 1), 1, 20)
        const vals = Array.from({ length: n }, () => Math.floor(Math.random() * s) + 1)
        this.record({ kind: 'event', who: p.name, text: `rolled ${vals.join(', ')} (d${s})` }, 'roll')
        this._notify()
        return ok({ values: vals })
      },

      moveCard: (_gameId, opts = {}) => {
        const startId = opts.startPlayerId ?? this.me
        const targetId = opts.targetPlayerId ?? startId
        const start = this.players.get(startId)
        const dest = this.players.get(targetId)
        if (!start || !dest) return fail('Invalid player')
        const src = opts.startZone || 'table'
        const tgt = opts.targetZone || src
        const crossPlayer = start.id !== dest.id
        if (crossPlayer && tgt !== 'table')
          return fail('Can only transfer cards to another player’s battlefield')

        let card = null
        if (src === 'deck') {
          if (!start.stock.length) return fail('Library is empty')
          const rawIdx = Math.trunc(Number(opts.cardId ?? 0))
          const idx = rawIdx >= 0 && rawIdx < start.stock.length ? rawIdx : 0
          card = start.stock.splice(idx, 1)[0]
        } else {
          const from = start.zones[src]
          if (!Array.isArray(from)) return fail('Invalid source zone')
          let idx = from.findIndex((c) => c.id === opts.cardId)
          if (idx < 0 && src === 'sb' && opts.cardId >= 0 && opts.cardId < from.length) idx = opts.cardId
          if (idx < 0) return fail('Card not found')
          card = from.splice(idx, 1)[0]
        }
        if (!card) return fail('Card not found')

        if (src !== tgt || crossPlayer) {
          this._clearArrowsForCard(start.id, src, card.id)
        }
        if (src === 'table' && tgt !== 'table') {
          this._detachChildrenOf(start.id, card.id)
        }

        // Token cleanup on zone change (matches Servatrice destroyOnZoneChange).
        if (card.destroyOnZoneChange && src === 'table' && tgt !== 'table') {
          this.record(
            { kind: 'action', who: start.name, text: `destroyed ${card.name || 'a token'}` },
            'move',
          )
          this._syncDeckTop(start)
          this._notify()
          return ok()
        }

        if (tgt === 'deck') {
          const label = card.name && src !== 'hand' && src !== 'sb' && !card.down ? card.name : 'a card'
          this._resetCardBattlefieldState(card)
          const x = opts.x ?? 0
          if (x === 0) dest.stock.unshift(card)
          else if (x < 0 || x >= dest.stock.length) dest.stock.push(card)
          else dest.stock.splice(x, 0, card)
          const pos = x === 0 ? 'top of ' : x < 0 ? 'bottom of ' : ''
          this._syncDeckTop(start)
          this._syncDeckTop(dest)
          this.record({
            kind: 'action',
            who: start.name,
            text: `put ${label} onto ${pos}${this.zoneLabel('deck', crossPlayer ? dest.name : '')}`,
          })
          this._notify()
          return ok()
        }

        const to = dest.zones[tgt]
        if (!Array.isArray(to)) return fail('Invalid destination zone')

        const wasFaceDown = Boolean(card.down)
        if (src !== tgt && tgt !== 'table') {
          this._resetCardBattlefieldState(card)
        }

        if (tgt === 'table') {
          if (src === 'table' && crossPlayer) {
            this._repointChildrenOf(start.id, card.id, dest.id)
          }
          // Moving an attached permanent onto a table slot detaches it from its old host.
          card.attach = null
          if (opts.faceDown != null) card.down = Boolean(opts.faceDown)
          else if (src !== 'table') card.down = false
          if (src !== 'table' || !card.down) card.peeked = false
          if (opts.tapped != null) card.tapped = Boolean(opts.tapped)

          const slot = allocateTableSlot(to, opts.y ?? 0, opts.x ?? -1, { excludeCard: card })
          card.gx = slot.gx
          card.gy = slot.gy
          to.push(card)

          // Commander cast tax tracking when moving from Command Zone to Battlefield.
          if (src === 'stack' && card.leader != null && start.tax[card.leader] != null) {
            start.tax[card.leader] += 2
            const storm = start.counters.get(7)
            if (storm) storm.count = (storm.count || 0) + 2
          }
        } else if (tgt === 'grave' || tgt === 'rfg') {
          to.unshift(card)
        } else {
          to.push(card)
        }

        if (src === 'deck') this._syncDeckTop(start)

        if (src !== tgt || crossPlayer) {
          const hidden = card.down || !card.name || ((tgt === 'hand' || tgt === 'sb') && dest.id !== this.me)
          const label = hidden ? (card.down || wasFaceDown ? 'a face-down card' : 'a card') : card.name
          const verb = crossPlayer
            ? `moved ${label} to ${this.zoneLabel(tgt, dest.name)}`
            : tgt === 'table'
              ? `played ${label}`
              : tgt === 'rfg'
                ? `exiled ${label}`
                : `moved ${label} to ${this.zoneLabel(tgt)}`
          const visibleZone = ['table', 'stack', 'grave', 'rfg'].includes(tgt)
          const played = tgt === 'table' && src !== 'table' && !hidden && !card.peeked
          this.record(
            { kind: 'action', who: start.name, text: verb },
            visibleZone && !card.peeked ? (played ? 'play' : 'move') : null,
            played ? card : null,
          )
        }
        this._notify()
        return ok()
      },

      setCardAttr: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.zone || 'table'
        const list = p.zones[zoneName]
        if (!Array.isArray(list)) return fail('Invalid zone')
        const on = opts.value === '1' || opts.value === true

        if (opts.cardId == null) {
          for (const c of list) {
            if (opts.attribute === 'AttrTapped' && (!c.locked || on)) c.tapped = on
            else if (opts.attribute === 'AttrAttacking') c.attacking = on
            else if (opts.attribute === 'AttrDoesntUntap') c.locked = on
          }
          if (opts.attribute === 'AttrTapped') {
            this.record(
              { kind: 'action', who: p.name, text: on ? 'tapped all permanents' : 'untapped all permanents' },
              zoneName === 'table' ? 'tap' : null,
            )
          }
          this._notify()
          return ok()
        }

        const card = list.find((c) => c.id === opts.cardId)
        if (!card) return fail('Card not found')
        const publicCard = zoneName === 'table' && !card.down && !card.peeked
        const label = card.down ? 'a face-down card' : card.name || 'a card'
        switch (opts.attribute) {
          case 'AttrTapped':
            card.tapped = on
            this.record(
              { kind: 'action', who: p.name, text: `${on ? 'tapped' : 'untapped'} ${label}` },
              publicCard ? 'tap' : null,
            )
            break
          case 'AttrAttacking':
            card.attacking = on
            this.record(
              {
                kind: 'action',
                who: p.name,
                text: on ? `declared ${label} as attacker` : `removed ${label} from combat`,
              },
              publicCard ? 'attack' : null,
            )
            break
          case 'AttrDoesntUntap':
            card.locked = on
            this.record({
              kind: 'action',
              who: p.name,
              text: on ? `set ${label} to not untap` : `allowed ${label} to untap`,
            })
            break
          case 'AttrPT':
            card.pt = String(opts.value ?? '')
            this.record(
              {
                kind: 'action',
                who: p.name,
                text: `set P/T of ${label} to ${card.pt || 'default'}`,
              },
              publicCard ? 'counter' : null,
            )
            break
          case 'AttrAnnotation': {
            const text = String(opts.value ?? '')
            if (card.art != null) card.annotation = text
            else card.note = text
            this.record({
              kind: 'action',
              who: p.name,
              text: text ? `annotated ${label}: ${text}` : `cleared annotation on ${label}`,
            })
            break
          }
          case 'AttrFaceDown':
            card.down = on
            if (!on) card.peeked = false
            break
        }
        this._notify()
        return ok()
      },

      flipCard: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.zone || 'table'
        const card = p.zones[zoneName]?.find((c) => c.id === opts.cardId)
        if (!card) return fail('Card not found')
        card.down = Boolean(opts.faceDown)
        card.peeked = false
        this.record({
          kind: 'action',
          who: p.name,
          text: card.down
            ? `flipped ${card.name || 'a card'} face down`
            : `flipped ${card.name || 'a card'} face up`,
        })
        this._notify()
        return ok()
      },

      incCardCounter: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.zone || 'table'
        const card = p.zones[zoneName]?.find((c) => c.id === opts.cardId)
        if (!card) return fail('Card not found')
        const cid = opts.counterId ?? 0
        const next = Math.max(0, (card.counters[cid] || 0) + (Number(opts.delta) || 0))
        if (next === 0) delete card.counters[cid]
        else card.counters[cid] = next
        const publicCard = zoneName === 'table' && !card.down && !card.peeked
        this.record(
          { kind: 'action', who: p.name, text: `set counters on ${card.name || 'a card'} to ${next}` },
          publicCard ? 'counter' : null,
        )
        this._notify()
        return ok()
      },

      setCardCounter: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.zone || 'table'
        const card = p.zones[zoneName]?.find((c) => c.id === opts.cardId)
        if (!card) return fail('Card not found')
        const cid = opts.counterId ?? 0
        const next = Math.max(0, Math.trunc(Number(opts.value) || 0))
        if (next === 0) delete card.counters[cid]
        else card.counters[cid] = next
        const publicCard = zoneName === 'table' && !card.down && !card.peeked
        this.record(
          { kind: 'action', who: p.name, text: `set counters on ${card.name || 'a card'} to ${next}` },
          publicCard ? 'counter' : null,
        )
        this._notify()
        return ok()
      },

      attachCard: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.startZone || 'table'
        const card = p.zones[zoneName]?.find((c) => c.id === opts.cardId)
        if (!card) return fail('Card not found')
        if (opts.targetCardId == null) {
          card.attach = null
          if (card.gx < 0) {
            const slot = allocateTableSlot(p.zones.table, card.gy ?? 0, -1, { excludeCard: card })
            card.gx = slot.gx
            card.gy = slot.gy
          }
          this.record({ kind: 'action', who: p.name, text: `unattached ${card.name || 'a card'}` })
          this._notify()
          return ok()
        }
        const targetPlayer = this.players.get(opts.targetPlayerId)
        const targetCard = targetPlayer?.zones.table.find((c) => c.id === opts.targetCardId)
        if (!targetCard) return fail('Target card not found')
        if (this._wouldAttachCycle(p.id, card.id, targetPlayer.id, targetCard.id)) {
          return fail('Cannot attach card in a cycle')
        }
        card.attach = [targetPlayer.id, targetCard.id]
        this.record({
          kind: 'action',
          who: p.name,
          text: `attached ${card.name || 'a card'} to ${targetCard.down ? 'a face-down card' : targetCard.name || 'a card'}`,
        })
        this._notify()
        return ok()
      },

      createToken: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.zone || opts.targetZone || 'table'
        const list = p.zones[zoneName]
        if (!Array.isArray(list)) return fail('Invalid zone')

        // The target is the source card. The command zone is the destination.
        if (opts.targetMode === 1 && opts.targetCardId != null) {
          const sourceZone = opts.targetZone || zoneName
          const source = p.zones[sourceZone]
          const target = source?.find((c) => c.id === opts.targetCardId)
          if (!target) return fail('Target card not found')
          if (source !== list) {
            this._clearArrowsForCard(p.id, sourceZone, target.id)
            source.splice(source.indexOf(target), 1)
            Object.assign(target, allocateTableSlot(list, opts.y ?? 0, opts.x ?? -1))
            list.push(target)
          }
          target.name = opts.name || target.name
          target.pt = opts.pt || ''
          target.print = opts.providerId || target.print
          target.type = opts.type || ''
          target.destroyOnZoneChange = opts.destroyOnZoneChange === true
          delete target.art
          this.record({ kind: 'action', who: p.name, text: `transformed card into ${target.name}` }, 'move')
          this._notify()
          return ok()
        }

        const shouldAttach = opts.targetMode === 0 && opts.targetCardId != null
        const targetHost = shouldAttach ? p.zones.table.find((c) => c.id === opts.targetCardId) : null
        const row = opts.y ?? (opts.pt ? 0 : 1)
        const slot = targetHost ? { gx: -1, gy: 0 } : allocateTableSlot(list, row, opts.x ?? -1)
        const token = this._makeCard({
          name: opts.name || 'Token',
          pt: opts.pt || '',
          print: opts.providerId || '',
          type: opts.type || 'Token',
          art: opts.art,
          tint: opts.tint,
          note: opts.art != null ? '' : opts.annotation || '',
          annotation: opts.art != null ? opts.annotation || '' : '',
          gx: slot.gx,
          gy: slot.gy,
          faceDown: Boolean(opts.faceDown),
          attach: targetHost ? [p.id, targetHost.id] : null,
          isToken: true,
          destroyOnZoneChange: opts.destroyOnZoneChange !== false,
        })
        list.push(token)
        this.record(
          {
            kind: 'action',
            who: p.name,
            text: token.down
              ? 'created a face-down token'
              : `created token ${token.name}${token.pt ? ` (${token.pt})` : ''}`,
          },
          zoneName === 'table' ? 'move' : null,
        )
        this._notify()
        return ok({ cardId: token.id })
      },

      createArrow: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const arrowId = this.nextArrowId++
        p.arrows.set(arrowId, {
          id: arrowId,
          start_player_id: opts.startPlayerId ?? p.id,
          start_zone: opts.startZone || 'table',
          start_card_id: opts.startCardId,
          target_player_id: opts.targetPlayerId,
          target_zone: opts.targetZone || '',
          target_card_id: opts.targetCardId ?? -1,
          arrow_color: toHexColor(opts.color),
        })
        this._notify()
        return ok({ arrowId })
      },

      deleteArrow: (_gameId, arrowId) => {
        const p = this._me()
        if (!p) return fail('No active player')
        if (!p.arrows.delete(arrowId)) {
          // Also allow removing pre-seeded Demo arrows cleanly.
          for (const other of this.players.values()) {
            if (other.arrows.delete(arrowId)) break
          }
        }
        this._notify()
        return ok()
      },

      incCounter: (_gameId, counterId = 0, delta = 0) => {
        const p = this._me()
        if (!p) return fail('No active player')
        this.adjustPlayerCounter(p.id, counterId, delta)
        return ok()
      },

      setCounter: (_gameId, counterId = 0, value = 0) => {
        const p = this._me()
        if (!p) return fail('No active player')
        this.setPlayerCounter(p.id, counterId, value)
        return ok()
      },

      setActivePhase: (_gameId, phase) => {
        const next = clamp(Math.trunc(Number(phase) || 0), 0, PHASE_NAMES.length - 1)
        this.phase = next
        if (PHASE_NAMES[next]) {
          this.record({ kind: 'action', who: 'Phase', text: PHASE_NAMES[next] }, 'phase')
        }
        this._notify()
        return ok()
      },

      nextTurn: (_gameId) => {
        const ids = [...this.players.keys()].sort((a, b) => a - b)
        if (!ids.length) return fail('No players')
        const activePlayers = ids.filter((id) => !this.players.get(id)?.conceded)
        const pool = activePlayers.length ? activePlayers : ids
        const idx = pool.indexOf(this.active)
        const nextId = pool[(idx + 1) % pool.length]
        this.active = nextId
        this.turn++
        this.phase = 0
        const nextPlayer = this.players.get(nextId)
        this.record(
          {
            kind: 'action',
            who: 'Turn ' + Math.max(1, this.turn),
            text: `${nextPlayer?.name || 'Player'}’s turn`,
          },
          'turn',
        )
        this._notify()
        return ok()
      },

      concede: (_gameId, unconcede = false) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const next = !unconcede
        if (p.conceded !== next) {
          p.conceded = next
          this.record(
            { kind: 'event', who: p.name, text: next ? 'conceded the game' : 'unconceded' },
            'event',
          )
          this._notify()
        }
        return ok()
      },

      dumpZone: (_gameId, opts = {}) => {
        const playerId = opts.playerId ?? this.me
        const p = this.players.get(playerId)
        if (!p) return fail('Invalid player')
        const zoneName = opts.zoneName || 'deck'
        const numberCards = opts.numberCards ?? -1
        const isReversed = Boolean(opts.isReversed)
        let cards = []
        let cardCount = 0

        if (zoneName === 'deck') {
          const toDump = (c, idx) => ({
            id: idx,
            name: c.name,
            print: c.print || '',
            pt: c.pt || '',
            ...(c.art != null ? { art: c.art, type: c.type || '', tint: c.tint } : {}),
          })
          cardCount = p.stock.length
          if (numberCards < 0) {
            cards = p.stock.map(toDump)
          } else if (isReversed) {
            const count = Math.min(numberCards, p.stock.length)
            for (let i = 0; i < count; i++) {
              const idx = p.stock.length - 1 - i
              cards.push(toDump(p.stock[idx], idx))
            }
          } else {
            const count = Math.min(numberCards, p.stock.length)
            cards = p.stock.slice(0, count).map(toDump)
          }
        } else if (Array.isArray(p.zones[zoneName])) {
          const list = p.zones[zoneName]
          cardCount = list.length
          cards = list.map((c, idx) => ({
            id: zoneName === 'sb' ? idx : c.id,
            name: c.name,
            print: c.print || '',
            pt: c.pt || '',
            ...(c.art != null ? { art: c.art, type: c.type || '', tint: c.tint } : {}),
          }))
        } else {
          return fail('Invalid zone')
        }

        const n = numberCards
        const zoneText = this.zoneLabel(zoneName)
        const text =
          n === 1 && !isReversed
            ? `is looking at the top card of ${zoneText}`
            : n > 0
              ? `is looking at the ${isReversed ? 'bottom' : 'top'} ${n} cards of ${zoneText}`
              : `is looking at ${zoneText}`
        this.record({ kind: 'action', who: p.name, text })
        this._notify()
        return ok({ zone: { cardCount, cards } })
      },

      changeZoneProperties: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.zoneName || 'deck'
        if (zoneName === 'deck') {
          if (opts.alwaysRevealTopCard != null) {
            p.alwaysRevealTopCard = Boolean(opts.alwaysRevealTopCard)
            this.record({
              kind: 'action',
              who: p.name,
              text: p.alwaysRevealTopCard
                ? 'is now always revealing the top card of their library'
                : 'stopped always revealing the top card of their library',
            })
          }
          if (opts.alwaysLookAtTopCard != null) {
            p.alwaysLookAtTopCard = Boolean(opts.alwaysLookAtTopCard)
            this.record({
              kind: 'action',
              who: p.name,
              text: p.alwaysLookAtTopCard
                ? 'is now always looking at the top card of their library'
                : 'stopped always looking at the top card of their library',
            })
          }
          this._syncDeckTop(p)
        }
        this._notify()
        return ok()
      },

      revealCards: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.zoneName || 'table'
        const other =
          opts.playerId != null && opts.playerId >= 0 ? this.players.get(opts.playerId) || null : null
        const ids = Array.isArray(opts.cardIds) ? opts.cardIds : opts.cardId != null ? [opts.cardId] : []

        // Private peek at own face-down permanent(s)
        if (zoneName === 'table' && opts.playerId === p.id && ids.length) {
          for (const cid of ids) {
            const target = p.zones.table.find((c) => c.id === cid)
            if (target?.down) {
              target.peeked = true
              this.record({
                kind: 'action',
                who: p.name,
                text: target.name
                  ? `peeked at face-down card (${target.name})`
                  : 'peeked at a face-down card',
              })
            }
          }
          this._notify()
          return ok()
        }

        const toReveal = (c, id) => ({
          id,
          name: c.name,
          print: c.print || '',
          pt: c.pt || '',
          faceDown: false,
          ...(c.art != null ? { art: c.art, type: c.type || '', tint: c.tint } : {}),
        })
        const isRandom = ids.length === 1 && ids[0] === -2
        let revealed = []
        if (zoneName === 'deck') {
          const topCount = opts.topCards ?? (ids.length === 1 && ids[0] === 0 ? 1 : p.stock.length)
          const count = Math.min(Math.max(1, topCount), p.stock.length)
          revealed = p.stock.slice(0, count).map((c, idx) => toReveal(c, idx))
        } else {
          const list = p.zones[zoneName] || []
          if (isRandom && list.length) {
            const pick = list[Math.floor(Math.random() * list.length)]
            revealed = [toReveal(pick, pick.id)]
          } else if (ids.length) {
            revealed = ids
              .map((cid) => list.find((c) => c.id === cid))
              .filter(Boolean)
              .map((c) => toReveal(c, c.id))
          } else {
            revealed = list.map((c) => toReveal(c, c.id))
          }
        }

        const toWho = other ? ` to ${other.name}` : ''
        const names = revealed.map((c) => c.name).filter(Boolean)
        const text = opts.grantWriteAccess
          ? `lent their ${this.zoneLabel(zoneName)}${toWho}`
          : isRandom
            ? `revealed random card from ${this.zoneLabel(zoneName)}${toWho}: ${names.join(', ')}`
            : zoneName === 'deck' && opts.topCards
              ? `revealed top ${revealed.length} card${revealed.length === 1 ? '' : 's'} of library${toWho}: ${names.join(', ')}`
              : revealed.length === 1 && names[0]
                ? `revealed ${names[0]} from ${this.zoneLabel(zoneName)}${toWho}`
                : `revealed ${this.zoneLabel(zoneName)}${toWho}`
        this.record({ kind: 'action', who: p.name, text })
        if (revealed.length) {
          this.reveals.push({
            id: ++this.serial,
            ownerId: p.id,
            ownerName: p.name,
            zone: zoneName,
            otherPlayerId: opts.playerId ?? -1,
            otherPlayerName: other?.name || '',
            grantWriteAccess: Boolean(opts.grantWriteAccess),
            random: isRandom,
            cards: revealed,
          })
          if (this.reveals.length > 20) this.reveals.splice(0, this.reveals.length - 20)
        }
        this._notify()
        return ok()
      },

      revealRandomCards: (_gameId, opts = {}) => {
        const p = this._me()
        if (!p) return fail('No active player')
        const zoneName = opts.zoneName || 'hand'
        const list = (p.zones[zoneName] || []).slice()
        const count = Math.min(Math.max(1, Math.trunc(Number(opts.numberOfCards) || 1)), list.length)
        const picked = shuffle(list)
          .slice(0, count)
          .map((c) => ({ id: c.id, name: c.name, print: c.print || '', pt: c.pt || '', faceDown: false }))
        const other =
          opts.playerId != null && opts.playerId >= 0 ? this.players.get(opts.playerId) || null : null
        const toWho = other ? ` to ${other.name}` : ''
        const names = picked.map((c) => c.name).filter(Boolean)
        this.record({
          kind: 'action',
          who: p.name,
          text: `revealed ${picked.length} random card${picked.length === 1 ? '' : 's'} from ${this.zoneLabel(zoneName)}${toWho}: ${names.join(', ')}`,
        })
        if (picked.length) {
          this.reveals.push({
            id: ++this.serial,
            ownerId: p.id,
            ownerName: p.name,
            zone: zoneName,
            otherPlayerId: opts.playerId ?? -1,
            otherPlayerName: other?.name || '',
            grantWriteAccess: false,
            random: true,
            cards: picked,
          })
          if (this.reveals.length > 20) this.reveals.splice(0, this.reveals.length - 20)
        }
        this._notify()
        return ok()
      },

      say: (_gameId, message = '') => {
        const p = this._me()
        if (!p) return fail('No active player')
        this.record({ kind: 'chat', who: p.name, text: String(message) }, 'chat')
        this._notify()
        return ok()
      },
    }
  }

  view() {
    const seats = [...this.players.values()].sort((a, b) => a.id - b.id)
    const meIdx = seats.findIndex((p) => p.id === this.me)
    if (meIdx > 0) seats.push(...seats.splice(0, meIdx))

    const players = []
    const cards = []
    const arrows = []
    const ref = (pid, z, id) => this.players.get(pid)?.zones[z]?.find((c) => c.id === id)?.uid

    for (const [side, p] of seats.entries()) {
      const life = p.counters.get(0)
      players.push({
        id: p.id,
        name: p.name,
        avatar: p.avatar || '',
        life: life?.count ?? 40,
        lifeId: 0,
        deck: p.stock.length,
        alwaysRevealTopCard: Boolean(p.alwaysRevealTopCard),
        alwaysLookAtTopCard: Boolean(p.alwaysLookAtTopCard),
        deckTop:
          p.stock.length > 0 && p.deckTop?.name
            ? { name: p.deckTop.name, print: p.deckTop.print || '', pt: p.deckTop.pt || '' }
            : null,
        grave: p.zones.grave.length,
        rfg: p.zones.rfg.length,
        sb: p.zones.sb.length,
        tax: p.tax.slice(),
        leaders: p.leaders.slice(),
        counters: [...p.counters.values()]
          .filter((c) => c.name !== 'life' && c.id !== 0)
          .sort((a, b) => a.id - b.id)
          .map((c) => ({
            id: c.id,
            name: c.name || '',
            count: c.count ?? 0,
            color: '',
          })),
        conceded: p.conceded,
        ready: true,
        deckLoaded: true,
      })

      for (const zone of ZONES) {
        for (const c of p.zones[zone]) {
          const hidden = c.down || !c.name || ((zone === 'hand' || zone === 'sb') && p.id !== this.me)
          const base = {
            uid: c.uid,
            cardId: c.id,
            ownerId: p.id,
            zone,
            side,
            gx: c.gx,
            gy: c.gy,
            tapped: c.tapped,
            attacking: c.attacking,
            locked: !!c.locked,
            faceDown: !!c.down,
            hidden,
            leader: c.leader,
            parent: c.attach ? ref(c.attach[0], 'table', c.attach[1]) : null,
          }
          if (zone === 'table' && c.down) {
            if (c.art != null && c.annotation) base.annotation = c.annotation
            else if (c.art == null && c.note) base.note = c.note
          }
          if (zone === 'table' && c.down && c.peeked && c.name) {
            base.peeked = true
            base.name = c.name
            base.print = c.print
            if (c.art != null) {
              base.art = c.art
              base.type = c.type
              base.tint = c.tint
            }
          }
          if (hidden) {
            cards.push(base)
          } else {
            const visible = {
              ...base,
              name: c.name,
              print: c.print,
              type: c.type,
              pt: c.pt,
              note: c.art != null ? c.flavor : c.note,
              counters: { ...c.counters },
            }
            if (c.art != null) {
              visible.art = c.art
              visible.tint = c.tint
              if (c.annotation) visible.annotation = c.annotation
            }
            cards.push(visible)
          }
        }
      }

      for (const a of p.arrows.values()) {
        const from = ref(a.start_player_id, a.start_zone, a.start_card_id)
        const targetSeat = seats.findIndex((s) => s.id === a.target_player_id)
        const to =
          a.target_zone && a.target_card_id !== -1
            ? ref(a.target_player_id, a.target_zone, a.target_card_id)
            : targetSeat >= 0
              ? 'player' + targetSeat
              : null
        if (from && to) {
          arrows.push({ id: a.id, ownerId: p.id, from, to, color: a.arrow_color })
        }
      }
    }

    const mePlayer = this.players.get(this.me)
    return {
      players,
      cards,
      arrows,
      publicLog: this.publicLog.slice(),
      log: this.log.slice(-200),
      reveals: this.reveals.slice(-20),
      phase: this.phase,
      turn: this.turn,
      active: seats.findIndex((p) => p.id === this.active),
      started: this.started,
      openingId: mePlayer?.openingId ?? null,
      key: this.key,
      gameId: this.id,
      meId: this.me,
      commander: this.commander,
      interactive: true,
      spectating: false,
      local: true,
    }
  }
}

function seedFromPod(match, template, { skipSides = 0, includeArrows = true } = {}) {
  const uidToRef = new Map()
  for (let side = skipSides; side < template.players.length; side++) {
    const tp = template.players[side]
    const p = match.addPlayer({
      id: side,
      name: tp.name,
      life: tp.life,
      stock: buildDemoStock(tp.deck, side),
    })
    const sideCards = template.cards.filter((c) => c.side === side)
    for (const c of sideCards) {
      const zone = ZONES.includes(c.zone) ? c.zone : 'table'
      const card = match._makeCard({
        uid: c.uid,
        name: c.name || (zone === 'hand' ? library[(side + p.zones.hand.length) % library.length][0] : ''),
        print: c.print || '',
        type: c.type || '',
        pt: c.pt || '',
        art: c.art,
        tint: c.tint,
        flavor: c.note || '',
        gx: c.gx ?? 0,
        gy: c.gy ?? 0,
        tapped: Boolean(c.tapped),
        attacking: Boolean(c.attacking),
        counters: c.counters,
      })
      p.zones[zone].push(card)
      uidToRef.set(c.uid, { playerId: side, zone, cardId: card.id })
    }
    // Pad graveyard cards to match template grave count so Browse Graveyard and top-card actions align.
    const graveNeed = Math.max(0, (tp.grave || 0) - p.zones.grave.length)
    for (let i = 0; i < graveNeed; i++) {
      const art = (side * 3 + i + 6) % library.length
      const [name, type, pt, tint, flavor] = library[art]
      p.zones.grave.push(match._makeCard({ art, name, type, pt, tint, flavor }))
    }
  }

  if (includeArrows && Array.isArray(template.arrows)) {
    for (const a of template.arrows) {
      const fromRef = uidToRef.get(a.from)
      if (!fromRef) continue
      const owner = match.players.get(fromRef.playerId)
      if (!owner) continue
      const playerMatch = /^player(\d+)$/.exec(String(a.to || ''))
      let targetPlayerId = null
      let targetZone = ''
      let targetCardId = -1
      if (playerMatch) {
        targetPlayerId = Number(playerMatch[1])
      } else {
        const toRef = uidToRef.get(a.to)
        if (!toRef) continue
        targetPlayerId = toRef.playerId
        targetZone = toRef.zone
        targetCardId = toRef.cardId
      }
      const arrowId = match.nextArrowId++
      owner.arrows.set(arrowId, {
        id: arrowId,
        start_player_id: fromRef.playerId,
        start_zone: fromRef.zone,
        start_card_id: fromRef.cardId,
        target_player_id: targetPlayerId,
        target_zone: targetZone,
        target_card_id: targetCardId,
        arrow_color: toHexColor(a.color),
      })
    }
  }
}

export function createPracticeMatch(decks, { seats = 2, onUpdate = null } = {}) {
  const totalSeats = decks.length === 1 ? Math.max(2, seats) : decks.length
  const template = pod(0, totalSeats)
  const match = new LocalMatch({ mode: 'practice', commander: true, onUpdate })
  match.active = 0
  match.turn = 1
  match.phase = 3
  match.me = 0

  for (const [side, d] of decks.entries()) {
    const allMain = shuffle(copies(d.main))
    const handCards = allMain.splice(0, 7)
    const commanders = copies(d.side)
    const p = match.addPlayer({
      id: side,
      name: d.name || 'Seat ' + (side + 1),
      life: 40,
      stock: allMain,
      tax: commanders.map(() => 0),
      leaders: commanders.map((c) => c.name),
      openingId: ++nextLocalOpeningId,
      realDeck: true,
    })
    for (const c of handCards) p.zones.hand.push(match._makeCard(c))
    commanders.forEach((c, leader) => p.zones.stack.push(match._makeCard({ ...c, leader })))
  }

  // Seed remaining example seats (if practicing with 1 deck in a multi-seat pod) at 40 life.
  for (let side = decks.length; side < template.players.length; side++) {
    template.players[side].life = 40
  }
  seedFromPod(match, template, { skipSides: decks.length, includeArrows: false })
  return match
}

export function createDemoMatch(step = 0, seats = 4, { onUpdate = null, key = null } = {}) {
  const template = pod(step, seats)
  const match = new LocalMatch({
    key: key || `demo-${seats}`,
    mode: 'demo',
    commander: Boolean(template.commander),
    onUpdate,
  })
  match.active = template.active
  match.phase = template.phase
  match.turn = template.turn
  match.me = 0
  seedFromPod(match, template, { skipSides: 0, includeArrows: true })
  return match
}
