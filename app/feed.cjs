// Cockatrice prints a single protobuf TextFormat message per line. Only accept
// structured incoming game traffic from the process launched by this app.
const many = (value) => (value == null ? [] : Array.isArray(value) ? value : [value])
function readString(s) {
  const raw = s.slice(1, -1)
  if (!raw.includes('\\')) return raw
  const bytes = raw.replace(/\\([0-7]{1,3}|x[\da-fA-F]{2}|.)/g, (_, esc) => {
    if (esc[0] === 'x') return String.fromCharCode(parseInt(esc.slice(1), 16))
    if (/^[0-7]/.test(esc)) return String.fromCharCode(parseInt(esc, 8))
    return { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v' }[esc] ?? esc
  })
  return /\\[0-7]{3}|\\x/.test(raw) ? Buffer.from(bytes, 'latin1').toString('utf8') : bytes
}
function parse(text) {
  const tokens =
    /\s*(\[[\w.]+\]|[a-zA-Z_]\w*|[{}:]|0[xX][0-9a-fA-F]+|[-+]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|"(?:[^"\\]|\\.)*")/gy
  let index = 0
  function next() {
    tokens.lastIndex = index
    const m = tokens.exec(text)
    if (!m) throw new Error('Incomplete message')
    index = tokens.lastIndex
    return m[1]
  }
  function fields(depth) {
    if (depth > 24) throw new Error('Too many levels')
    const out = Object.create(null)
    while (index < text.length) {
      const key = next()
      if (key === '}' && depth > 0) return out
      // Online servers can send fields unknown to this Cockatrice version.
      // TextFormat prints their wire numbers. Consume the entire value (which
      // may itself be a message) without assigning meaning to it.
      const unknown = /^\d+$/.test(key)
      if (!unknown && !/^(?:[A-Za-z_]\w*|\[[\w.]+\])$/.test(key)) throw new Error('Bad field')
      const sep = next()
      let value
      if (sep === '{') value = fields(depth + 1)
      else if (sep === ':') {
        const t = next()
        if (t === '}' || t === '{' || t === ':') throw new Error('Missing value')
        if (unknown) continue
        value = t.startsWith('"')
          ? readString(t)
          : t === 'true'
            ? true
            : t === 'false'
              ? false
              : /^[-+.\d]/.test(t)
                ? Number(t)
                : t
      } else throw new Error('Bad separator')
      if (unknown || key === 'deck_list' || key === 'playmat_params' || key === 'avatar_bmp') continue
      if (key in out) {
        if (!Array.isArray(out[key])) out[key] = [out[key]]
        out[key].push(value)
      } else out[key] = value
    }
    if (depth) throw new Error('Incomplete nested message')
    return out
  }
  return fields(0)
}
function decode(line) {
  const m =
    /^3Dtrice\|(local_client|remote_client)\|(?:(.{1,100}?) )?IN \d+ bytes message_type: (GAME_EVENT_CONTAINER|SESSION_EVENT) /.exec(
      line,
    )
  if (!m || line.length > 8 * 1024 * 1024) return
  if (m[3] === 'SESSION_EVENT' && !line.includes('[Event_GameJoined.ext]')) return
  const message = parse(line.slice(m[0].length).trim())
  const join = message.session_event?.['[Event_GameJoined.ext]']
  const event = message.game_event_container
  const id = event?.game_id ?? join?.game_info?.game_id
  if (id == null) return
  return { key: m[1] + '-' + id, client: m[2] || '', id, join, event }
}

const zones = ['hand', 'table', 'stack', 'grave', 'rfg']
const sum = (value, max = 4096) => Math.min(max, Math.max(0, Number(value) || 0))
const color = (c) =>
  c ? '#' + [c.r, c.g, c.b].map((n) => sum(n, 255).toString(16).padStart(2, '0')).join('') : '#f49c51'
class Match {
  constructor(packet) {
    this.key = packet.key
    this.id = packet.id
    this.client = packet.client
    this.me = packet.join?.spectator ? null : (packet.join?.player_id ?? null)
    this.active = -1
    this.phase = -1
    this.turn = 0
    this.serial = 0
    this.started = false
    this.players = new Map()
    this.log = []
  }
  record(entry) {
    this.log.push({ id: ++this.serial, ...entry })
    if (this.log.length > 100) this.log.splice(0, this.log.length - 100)
  }
  player(id, props = {}) {
    if (!this.players.has(id)) {
      this.players.set(id, {
        id,
        name: 'Player ' + (id + 1),
        deck: 0,
        arrows: new Map(),
        counters: new Map(),
        zones: Object.fromEntries(zones.map((name) => [name, []])),
      })
    }
    const p = this.players.get(id)
    if (props.user_info?.name) p.name = props.user_info.name
    if (props.spectator != null) p.spectator = props.spectator
    if (props.conceded != null) p.conceded = props.conceded
    if (props.ready_start != null) p.ready = Boolean(props.ready_start)
    if (props.deck_hash != null) p.deckLoaded = Boolean(props.deck_hash)
    return p
  }
  card(info = {}) {
    return {
      uid: this.key + '-' + ++this.serial,
      id: info.id ?? -1,
      name: info.name || '',
      print: info.provider_id || '',
      gx: info.x ?? 0,
      gy: info.y ?? 0,
      tapped: info.tapped,
      attacking: info.attacking,
      down: info.face_down,
      pt: info.pt,
      note: info.annotation,
      locked: info.doesnt_untap,
      attach: info.attach_card_id != null ? [info.attach_player_id, info.attach_card_id] : null,
      counters: Object.fromEntries(many(info.counter_list).map((c) => [c.id, c.value])),
    }
  }
  snapshot(e) {
    if (e.game_started && !this.started) this.turn = 1
    this.started = e.game_started ?? this.started
    if (!this.started) {
      this.turn = 0
      this.active = -1
      this.phase = -1
      for (const p of this.players.values()) {
        p.deck = 0
        p.counters.clear()
        p.arrows.clear()
        for (const z of zones) p.zones[z] = []
      }
    }
    this.active = e.active_player_id ?? this.active
    this.phase = e.active_phase ?? this.phase
    for (const item of many(e.player_list)) {
      const props = item.properties
      const p = this.player(props.player_id, props)
      if (p.spectator) continue
      if (item.zone_list) {
        p.arrows.clear()
        p.counters.clear()
        for (const name of zones) p.zones[name] = []
      }
      for (const z of many(item.zone_list)) {
        if (z.name === 'deck') {
          p.deck = sum(z.card_count)
          continue
        }
        if (!zones.includes(z.name)) continue
        const cards = many(z.card_list).map((c) => this.card(c))
        while (cards.length < sum(z.card_count)) cards.push(this.card())
        p.zones[z.name] = cards
      }
      for (const c of many(item.counter_list)) p.counters.set(c.id, c)
      for (const a of many(item.arrow_list)) p.arrows.set(a.id, a)
    }
  }
  move(e) {
    const start = this.players.get(e.start_player_id),
      dest = this.players.get(e.target_player_id)
    if (!start || !dest) return
    const src = e.start_zone,
      tgt = e.target_zone || src
    const from = start.zones[src],
      to = dest.zones[tgt]
    let c
    if (src === 'deck') start.deck = Math.max(0, start.deck - 1)
    else if (Array.isArray(from)) {
      let i = from.findIndex((v) => v.id === e.card_id)
      if (i < 0 && e.position >= 0) i = e.position
      if (i < 0) i = from.findIndex((v) => v.id === -1)
      if (i >= 0) c = from.splice(i, 1)[0]
    }
    if (tgt === 'deck') {
      dest.deck++
      return
    }
    if (!Array.isArray(to)) return
    c ??= this.card()
    if (src !== tgt && tgt !== 'table')
      Object.assign(c, {
        tapped: false,
        attacking: false,
        pt: '',
        note: '',
        counters: {},
        locked: false,
        attach: null,
      })
    if (e.card_name != null) {
      c.name = e.card_name
      c.print = e.new_card_provider_id || ''
    }
    c.id = e.new_card_id ?? e.card_id ?? -1
    c.down = !!e.face_down
    c.gx = e.x ?? 0
    c.gy = e.y ?? 0
    if (tgt === 'hand' && dest.id !== this.me) {
      c.name = ''
      c.print = ''
    }
    to.splice(sum(e.x), 0, c)
  }
  apply(ev) {
    const ext = Object.keys(ev).find((k) => k.startsWith('[Event_'))
    if (!ext) return false
    const e = ev[ext],
      type = ext.slice(7, -5),
      id = ev.player_id
    switch (type) {
      case 'GameStateChanged':
        this.snapshot(e)
        return true
      case 'Join':
      case 'PlayerPropertiesChanged': {
        const props = e.player_properties || {},
          pid = props.player_id ?? id
        if (pid == null) return false
        this.player(pid, props)
        return (
          type === 'Join' ||
          props.conceded != null ||
          props.user_info != null ||
          props.ready_start != null ||
          props.deck_hash != null
        )
      }
      case 'Leave':
        if (id === this.me && e.reason !== 'USER_DISCONNECTED') this.closed = true
        else if (e.reason !== 'USER_DISCONNECTED') this.players.delete(id)
        return true
      case 'GameClosed':
      case 'Kicked':
        this.closed = true
        return true
      case 'SetActivePlayer':
        if (this.active >= 0 && this.active !== e.active_player_id) this.turn++
        this.active = e.active_player_id
        return true
      case 'SetActivePhase':
        this.phase = e.phase
        return true
      case 'GameSay': {
        const who = this.players.get(id)?.name || 'Table'
        this.record({ kind: 'chat', who, text: e.message || '' })
        return true
      }
      case 'MoveCard':
        this.move(e)
        return true
    }
    const p = this.players.get(id)
    if (!p || p.spectator) return false
    const list = p.zones[e.zone_name || e.start_zone || 'table']
    const zone = Array.isArray(list) ? list : []
    const card = zone.find((c) => c.id === e.card_id)
    switch (type) {
      case 'DrawCards': {
        const drawn = many(e.cards),
          n = sum(e.number ?? drawn.length)
        p.deck = Math.max(0, p.deck - n)
        for (let i = 0; i < n; i++) p.zones.hand.push(this.card(id === this.me ? drawn[i] : {}))
        break
      }
      case 'SetCounter': {
        const c = p.counters.get(e.counter_id) ?? { id: e.counter_id }
        c.count = e.value
        p.counters.set(c.id, c)
        break
      }
      case 'CreateCounter':
        p.counters.set(e.counter_info.id, e.counter_info)
        break
      case 'DelCounter':
        p.counters.delete(e.counter_id)
        break
      case 'CreateToken':
        zone.push({
          ...this.card({ ...e, id: e.card_id, name: e.card_name, provider_id: e.card_provider_id }),
          type: 'Token',
        })
        break
      case 'DestroyCard':
        if (card) zone.splice(zone.indexOf(card), 1)
        break
      case 'SetCardCounter':
        if (card) card.counters[e.counter_id] = e.counter_value
        break
      case 'SetCardAttr': {
        for (const c of e.card_id == null ? zone : card ? [card] : []) {
          const on = e.attr_value === '1'
          switch (e.attribute) {
            case 'AttrTapped':
              if (e.card_id != null || !c.locked || on) c.tapped = on
              break
            case 'AttrAttacking':
              c.attacking = on
              break
            case 'AttrDoesntUntap':
              c.locked = on
              break
            case 'AttrPT':
              c.pt = e.attr_value
              break
            case 'AttrAnnotation':
              c.note = e.attr_value
              break
            case 'AttrFaceDown':
              c.down = on
              break
          }
        }
        break
      }
      case 'FlipCard':
        if (card) {
          card.down = e.face_down
          card.name = e.card_name ?? card.name
          card.print = e.card_provider_id ?? card.print
        }
        break
      case 'AttachCard':
        if (card) card.attach = e.target_card_id != null ? [e.target_player_id, e.target_card_id] : null
        break
      case 'CreateArrow':
        p.arrows.set(e.arrow_info.id, e.arrow_info)
        break
      case 'DeleteArrow':
        p.arrows.delete(e.arrow_id)
        break
      case 'RollDie': {
        const vals = many(e.values)
        const rolled = vals.length ? vals.join(', ') : e.value != null ? String(e.value) : '?'
        this.record({ kind: 'event', who: p.name, text: `rolled ${rolled} (d${e.sides || 20})` })
        break
      }
      case 'Shuffle':
        this.record({ kind: 'event', who: p.name, text: 'shuffled their library' })
        break
      default:
        return false
    }
    return true
  }
  view() {
    const seats = [...this.players.values()].filter((p) => !p.spectator)
    const me = seats.findIndex((p) => p.id === this.me)
    if (me > 0) seats.unshift(...seats.splice(me, 1))
    const players = [],
      cards = [],
      arrows = []
    const ref = (pid, z, id) => this.players.get(pid)?.zones[z]?.find?.((c) => c.id === id)?.uid
    const interactive = this.client === 'standalone'
    for (const [side, p] of seats.entries()) {
      const life = [...p.counters.values()].find((c) => c.name === 'life') || p.counters.get(0)
      players.push({
        id: p.id,
        name: p.name,
        life: life?.count ?? '–',
        lifeId: life?.id ?? 0,
        deck: p.deck,
        grave: p.zones.grave.length,
        rfg: p.zones.rfg.length,
        conceded: p.conceded,
        ready: !!p.ready,
        deckLoaded: !!p.deckLoaded,
      })
      for (const zone of zones) {
        for (const c of p.zones[zone]) {
          const hidden = c.down || !c.name || (zone === 'hand' && p.id !== this.me)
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
            parent: c.attach ? ref(c.attach[0], 'table', c.attach[1]) : null,
          }
          cards.push(
            hidden
              ? base
              : {
                  ...base,
                  name: c.name,
                  print: c.print,
                  type: c.type,
                  pt: c.pt,
                  note: c.note,
                  counters: c.counters,
                },
          )
        }
      }
      for (const a of p.arrows.values()) {
        const from = ref(a.start_player_id, a.start_zone, a.start_card_id)
        const to = a.target_zone
          ? ref(a.target_player_id, a.target_zone, a.target_card_id)
          : 'player' + seats.findIndex((s) => s.id === a.target_player_id)
        if (from && to) {
          arrows.push(
            interactive
              ? { id: a.id, ownerId: p.id, from, to, color: color(a.arrow_color) }
              : { from, to, color: color(a.arrow_color) },
          )
        }
      }
    }
    return {
      players,
      cards,
      arrows,
      log: interactive ? this.log.slice(-80) : [],
      phase: this.phase,
      turn: this.turn,
      active: seats.findIndex((p) => p.id === this.active),
      started: this.started,
      key: this.key,
      gameId: this.id,
      meId: this.me,
      interactive,
      spectating: me === -1,
    }
  }
}
class Feed {
  constructor() {
    this.matches = new Map()
    this.errors = 0
    this.selected = null
  }
  packet(packet) {
    if (!packet) return false
    const { client, key, join, event } = packet
    let match = this.matches.get(key)
    // Local multiplayer emits one perspective per seat. Only follow the first.
    if (match && match.client !== client) return false
    if (join) {
      this.matches.set(key, new Match(packet))
      this.selected = key
      return true
    }
    if (!match) return false
    let changed = false
    for (const ev of many(event?.event_list)) changed = match.apply(ev) || changed
    if (match.closed) {
      this.matches.delete(key)
      if (this.selected === key) this.selected = this.matches.keys().next().value
    }
    return changed
  }
  remove(key) {
    if (!this.matches.delete(key)) return false
    if (this.selected === key) this.selected = this.matches.keys().next().value || null
    return true
  }
  clearClient(clientName) {
    let changed = false
    for (const [key, match] of [...this.matches.entries()]) {
      if (match.client === clientName) {
        this.matches.delete(key)
        changed = true
      }
    }
    if (changed && (!this.selected || !this.matches.has(this.selected))) {
      this.selected = this.matches.keys().next().value || null
    }
    return changed
  }
  line(text) {
    try {
      return this.packet(decode(text))
    } catch {
      this.errors++
      return true
    }
  }
  state() {
    return {
      current: this.matches.get(this.selected)?.view(),
      games: [...this.matches.keys()],
      errors: this.errors,
    }
  }
}
module.exports = { Feed, decode, parse, Match }
