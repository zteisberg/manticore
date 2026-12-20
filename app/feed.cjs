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

const zones = ['hand', 'table', 'stack', 'grave', 'rfg', 'sb']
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
const sum = (value, max = 4096) => Math.min(max, Math.max(0, Number(value) || 0))
const color = (c) =>
  c ? '#' + [c.r, c.g, c.b].map((n) => sum(n, 255).toString(16).padStart(2, '0')).join('') : '#f49c51'
function avatarDataUrl(raw) {
  if (!raw || raw.length < 8 || raw.length > 2 * 1024 * 1024) return ''
  const b = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
  let mime = ''
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) mime = 'image/png'
  else if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) mime = 'image/jpeg'
  else if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) mime = 'image/gif'
  else if (b[0] === 0x42 && b[1] === 0x4d) mime = 'image/bmp'
  else if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  )
    mime = 'image/webp'
  return mime ? `data:${mime};base64,${b.toString('base64')}` : ''
}
let nextOpeningId = 0
class Match {
  constructor(packet) {
    this.key = packet.key
    this.id = packet.id
    this.client = packet.client
    this.me = packet.join?.spectator ? null : (packet.join?.player_id ?? null)
    this.commander = true
    this.active = -1
    this.phase = -1
    this.turn = 0
    this.serial = 0
    this.started = false
    this.resuming = Boolean(packet.join?.resuming || packet.join?.game_info?.started)
    this.openingId = null
    this.players = new Map()
    this.log = []
    this.publicLog = []
    this.reveals = []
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
  record(entry, broadcast, play) {
    this.log.push({ id: ++this.serial, ...entry })
    if (this.log.length > 250) this.log.splice(0, this.log.length - 250)
    // Only explicitly public actions can leave the player UI. Capture the face
    // at play time, even if another move resolves in the same packet.
    if (broadcast) {
      const item = { id: this.serial, kind: broadcast, who: entry.who, text: entry.text }
      if (play) item.play = { name: play.name, print: play.print, pt: play.pt }
      this.publicLog.push(item)
      if (this.publicLog.length > 100) this.publicLog.shift()
    }
  }
  player(id, props = {}) {
    if (!this.players.has(id)) {
      this.players.set(id, {
        id,
        name: 'Player ' + (id + 1),
        deck: 0,
        alwaysRevealTopCard: false,
        alwaysLookAtTopCard: false,
        deckTop: null,
        arrows: new Map(),
        counters: new Map(),
        zones: Object.fromEntries(zones.map((name) => [name, []])),
      })
    }
    const p = this.players.get(id)
    if (props.user_info?.name) p.name = props.user_info.name
    if (props.user_info?.avatar_bmp?.length) {
      const url = avatarDataUrl(props.user_info.avatar_bmp)
      if (url) p.avatar = url
    }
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
      peeked: false,
      pt: info.pt,
      note: info.annotation,
      locked: info.doesnt_untap,
      attach: info.attach_card_id != null ? [info.attach_player_id, info.attach_card_id] : null,
      counters: Object.fromEntries(many(info.counter_list).map((c) => [c.id, c.value])),
    }
  }
  snapshot(e) {
    if (e.game_started && !this.started) {
      // A reconnect also receives a started snapshot. Only deal on a new game.
      if (!this.resuming) this.openingId = ++nextOpeningId
      this.turn = 1
      this.record({ kind: 'event', who: 'Game', text: 'started' }, 'event')
    }
    this.started = e.game_started ?? this.started
    if (!this.started) {
      this.resuming = false
      this.openingId = null
      this.turn = 0
      this.active = -1
      this.phase = -1
      for (const p of this.players.values()) {
        p.deck = 0
        p.alwaysRevealTopCard = false
        p.alwaysLookAtTopCard = false
        p.deckTop = null
        p.counters.clear()
        p.arrows.clear()
        for (const z of zones) p.zones[z] = []
      }
      this.reveals = []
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
          p.alwaysRevealTopCard = Boolean(z.always_reveal_top_card)
          p.alwaysLookAtTopCard = Boolean(z.always_look_at_top_card)
          const top = many(z.card_list)[0]
          p.deckTop =
            p.deck > 0 && top?.name
              ? { name: top.name, print: top.provider_id || '', pt: top.pt || '' }
              : null
          continue
        }
        if (!zones.includes(z.name)) continue
        const cards = many(z.card_list).map((c) => this.card(c))
        while (cards.length < sum(z.card_count)) cards.push(this.card())
        if (z.name === 'sb') cards.forEach((v, idx) => (v.id = idx))
        p.zones[z.name] = cards
      }
      for (const c of many(item.counter_list)) {
        const cid = c.id ?? 0
        p.counters.set(cid, { ...c, id: cid, count: c.count ?? 0 })
      }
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
    if (src === 'deck') {
      start.deck = Math.max(0, start.deck - 1)
      if (e.position === 0 || e.position == null || e.card_id === 0 || start.deck === 0) start.deckTop = null
    } else if (Array.isArray(from)) {
      let i =
        src === 'sb' && e.position >= 0 && e.position < from.length
          ? e.position
          : e.card_id >= 0
            ? from.findIndex((v) => v.id === e.card_id)
            : -1
      if (i < 0 && e.position >= 0 && e.position < from.length) i = e.position
      if (i < 0) i = from.findIndex((v) => v.id === -1)
      if (i < 0 && src === 'sb' && from.length) i = 0
      if (i >= 0) c = from.splice(i, 1)[0]
      if (src === 'sb') from.forEach((v, idx) => (v.id = idx))
    }
    const crossPlayer = start.id !== dest.id
    if (tgt === 'deck') {
      dest.deck++
      if (e.x === 0 || dest.deck === 1) dest.deckTop = null
      const label = c?.name && src !== 'hand' && src !== 'sb' && !c.down ? c.name : 'a card'
      const pos = e.x === 0 ? 'top of ' : e.x === -1 ? 'bottom of ' : ''
      this.record({
        kind: 'action',
        who: start.name,
        text: `put ${label} onto ${pos}${this.zoneLabel('deck', crossPlayer ? dest.name : '')}`,
      })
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
      const changedName = c.name !== e.card_name
      c.name = e.card_name
      if (e.new_card_provider_id) c.print = e.new_card_provider_id
      else if (changedName) c.print = ''
    }
    c.id = e.new_card_id ?? e.card_id ?? -1
    if (crossPlayer && src === 'table' && tgt === 'table') {
      // Auras and equipment still refer to the permanent by its old controller and ID.
      for (const player of this.players.values()) {
        for (const child of player.zones.table) {
          if (child.attach?.[0] === start.id && child.attach[1] === e.card_id) child.attach = [dest.id, c.id]
        }
      }
    }
    c.down = !!e.face_down
    if (src !== tgt || !c.down) c.peeked = false
    c.gx = e.x ?? 0
    c.gy = e.y ?? 0
    if ((tgt === 'hand' || tgt === 'sb') && dest.id !== this.me) {
      c.name = ''
      c.print = ''
    }
    to.splice(sum(e.x), 0, c)
    if (tgt === 'sb') to.forEach((v, idx) => (v.id = idx))
    if (src !== tgt || crossPlayer) {
      const hidden = c.down || !c.name || ((tgt === 'hand' || tgt === 'sb') && dest.id !== this.me)
      const label = hidden ? (c.down ? 'a face-down card' : 'a card') : c.name
      const verb = crossPlayer
        ? `moved ${label} to ${this.zoneLabel(tgt, dest.name)}`
        : tgt === 'table'
          ? `played ${label}`
          : tgt === 'rfg'
            ? `exiled ${label}`
            : `moved ${label} to ${this.zoneLabel(tgt)}`
      const visibleZone = ['table', 'stack', 'grave', 'rfg'].includes(tgt)
      const played = tgt === 'table' && src !== 'table' && !hidden && !c.peeked
      this.record(
        { kind: 'action', who: start.name, text: verb },
        visibleZone && !c.peeked ? (played ? 'play' : 'move') : null,
        played ? c : null,
      )
    }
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
        const prevConceded = this.players.get(pid)?.conceded
        const player = this.player(pid, props)
        if (type === 'Join' && !player.spectator) {
          this.record({ kind: 'event', who: player.name, text: 'joined the game' }, 'event')
        } else if (props.conceded != null && Boolean(props.conceded) !== Boolean(prevConceded)) {
          this.record(
            {
              kind: 'event',
              who: player.name,
              text: props.conceded ? 'conceded the game' : 'unconceded',
            },
            'event',
          )
        }
        return (
          type === 'Join' ||
          props.conceded != null ||
          props.user_info != null ||
          props.ready_start != null ||
          props.deck_hash != null
        )
      }
      case 'Leave': {
        const who = this.players.get(id)?.name || 'Player'
        if (id === this.me && e.reason !== 'USER_DISCONNECTED') this.closed = true
        else if (e.reason !== 'USER_DISCONNECTED') this.players.delete(id)
        this.record(
          {
            kind: 'event',
            who,
            text: e.reason === 'USER_DISCONNECTED' ? 'disconnected' : 'left the game',
          },
          'event',
        )
        return true
      }
      case 'GameClosed':
      case 'Kicked':
        this.closed = true
        return true
      case 'SetActivePlayer': {
        if (this.active >= 0 && this.active !== e.active_player_id) this.turn++
        this.active = e.active_player_id
        const activeName = this.players.get(this.active)?.name || 'Player'
        this.record(
          { kind: 'action', who: 'Turn ' + Math.max(1, this.turn), text: `${activeName}’s turn` },
          'turn',
        )
        return true
      }
      case 'SetActivePhase':
        this.phase = e.phase
        if (PHASE_NAMES[e.phase]) {
          this.record({ kind: 'action', who: 'Phase', text: PHASE_NAMES[e.phase] }, 'phase')
        }
        return true
      case 'GameSay': {
        const who = this.players.get(id)?.name || 'Table'
        this.record({ kind: 'chat', who, text: e.message || '' }, 'chat')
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
    const publicCard = zone === p.zones.table && !card?.down && !card?.peeked
    switch (type) {
      case 'DrawCards': {
        const drawn = many(e.cards),
          n = sum(e.number ?? drawn.length)
        p.deck = Math.max(0, p.deck - n)
        if (n) p.deckTop = null
        for (let i = 0; i < n; i++) p.zones.hand.push(this.card(id === this.me ? drawn[i] : {}))
        if (n)
          this.record({ kind: 'action', who: p.name, text: `drew ${n} card${n === 1 ? '' : 's'}` }, 'draw')
        break
      }
      case 'RevealCards': {
        const zoneName = e.zone_name || 'table'
        const cardIds = many(e.card_id)
        const revealed = many(e.cards)
        const other =
          e.other_player_id != null && e.other_player_id >= 0 ? this.players.get(e.other_player_id) : null
        const count = e.number_of_cards ?? (revealed.length || cardIds.length)
        const isPeek =
          revealed.some((rc) => rc.face_down) ||
          (revealed.length === 0 && zoneName === 'table' && e.other_player_id === id)
        if (isPeek) {
          if (revealed.length) {
            for (const rc of revealed) {
              const target = p.zones[zoneName]?.find?.((c) => c.id === rc.id)
              if (target) {
                if (rc.name) target.name = rc.name
                if (rc.provider_id) target.print = rc.provider_id
                target.peeked = true
              }
              this.record({
                kind: 'action',
                who: p.name,
                text: rc.name ? `peeked at face-down card (${rc.name})` : 'peeked at a face-down card',
              })
            }
          } else {
            this.record({ kind: 'action', who: p.name, text: 'peeked at a face-down card' })
          }
          break
        }
        const isDeckTop =
          zoneName === 'deck' &&
          cardIds.length === 1 &&
          cardIds[0] === 0 &&
          revealed.length <= 1 &&
          (e.number_of_cards == null || e.number_of_cards <= 1)
        const toWho = other ? ` to ${other.name}` : ''
        if (isDeckTop) {
          const top = revealed[0]
          const privateLook = !other && !p.alwaysRevealTopCard && p.alwaysLookAtTopCard
          if (top?.name) {
            if (p.deck > 0) p.deckTop = { name: top.name, print: top.provider_id || '', pt: top.pt || '' }
            this.record({
              kind: 'action',
              who: p.name,
              text: privateLook
                ? `looked at top card of library: ${top.name}`
                : `revealed top card of library${toWho}: ${top.name}`,
            })
          } else {
            this.record({
              kind: 'action',
              who: p.name,
              text: privateLook ? 'looked at top card of library' : `revealed top card of library${toWho}`,
            })
          }
          break
        }
        const isRandom = cardIds.length === 1 && cardIds[0] === -2
        const names = revealed.map((rc) => rc.name).filter(Boolean)
        let text
        if (e.grant_write_access && zoneName === 'deck') {
          text = `lent their library${toWho}`
        } else if (isRandom) {
          const n = names.length || count || 1
          text = names.length
            ? `revealed random card${n === 1 ? '' : 's'} from ${this.zoneLabel(zoneName)}${toWho}: ${names.join(', ')}`
            : `revealed ${n} random card${n === 1 ? '' : 's'} from ${this.zoneLabel(zoneName)}${toWho}`
        } else if (zoneName === 'deck' && count > 0 && count < p.deck) {
          text = names.length
            ? `revealed top ${count} card${count === 1 ? '' : 's'} of library${toWho}: ${names.join(', ')}`
            : `revealed top ${count} card${count === 1 ? '' : 's'} of library${toWho}`
        } else if (revealed.length === 1 && revealed[0].name && cardIds.length) {
          text = `revealed ${revealed[0].name} from ${this.zoneLabel(zoneName)}${toWho}`
        } else {
          text = `revealed ${this.zoneLabel(zoneName)}${toWho}`
        }
        this.record({ kind: 'action', who: p.name, text })
        if (revealed.length > 0) {
          this.reveals.push({
            id: ++this.serial,
            ownerId: p.id,
            ownerName: p.name,
            zone: zoneName,
            otherPlayerId: e.other_player_id ?? -1,
            otherPlayerName: other?.name || '',
            grantWriteAccess: Boolean(e.grant_write_access),
            random: isRandom,
            cards: revealed.map((rc, idx) => ({
              id: rc.id ?? idx,
              name: rc.name || '',
              print: rc.provider_id || '',
              pt: rc.pt || '',
              faceDown: !!rc.face_down,
            })),
          })
          if (this.reveals.length > 20) this.reveals.splice(0, this.reveals.length - 20)
        }
        break
      }
      case 'ChangeZoneProperties': {
        const zoneName = e.zone_name || 'deck'
        if (zoneName === 'deck') {
          if (e.always_reveal_top_card != null) {
            p.alwaysRevealTopCard = Boolean(e.always_reveal_top_card)
            this.record({
              kind: 'action',
              who: p.name,
              text: p.alwaysRevealTopCard
                ? 'is now always revealing the top card of their library'
                : 'stopped always revealing the top card of their library',
            })
          }
          if (e.always_look_at_top_card != null) {
            p.alwaysLookAtTopCard = Boolean(e.always_look_at_top_card)
            this.record({
              kind: 'action',
              who: p.name,
              text: p.alwaysLookAtTopCard
                ? 'is now always looking at the top card of their library'
                : 'stopped always looking at the top card of their library',
            })
          }
          if (!p.alwaysRevealTopCard && (!p.alwaysLookAtTopCard || p.id !== this.me)) {
            p.deckTop = null
          }
        }
        break
      }
      case 'DumpZone': {
        const owner = this.players.get(e.zone_owner_id)
        const zoneText =
          owner && owner.id !== p.id ? this.zoneLabel(e.zone_name, owner.name) : this.zoneLabel(e.zone_name)
        const n = e.number_cards
        const text =
          n === 1 && !e.is_reversed
            ? `is looking at the top card of ${zoneText}`
            : n > 0
              ? `is looking at the ${e.is_reversed ? 'bottom' : 'top'} ${n} cards of ${zoneText}`
              : `is looking at ${zoneText}`
        this.record({ kind: 'action', who: p.name, text })
        break
      }
      case 'SetCounter': {
        const cid = e.counter_id ?? 0
        const value = e.value ?? 0
        const c = p.counters.get(cid) ?? { id: cid }
        const prev = c.count
        c.count = value
        p.counters.set(c.id, c)
        const label =
          c.name === 'life' || c.id === 0
            ? 'life'
            : this.commander && c.name === 'storm'
              ? 'Commander Tax'
              : c.name || `counter #${c.id}`
        const diff = typeof prev === 'number' ? value - prev : 0
        const deltaText = diff ? ` (${diff > 0 ? '+' : ''}${diff})` : ''
        this.record(
          { kind: 'action', who: p.name, text: `${label} is now ${value}${deltaText}` },
          label === 'life' ? 'life' : 'counter',
        )
        break
      }
      case 'CreateCounter':
        if (e.counter_info) {
          const cid = e.counter_info.id ?? 0
          p.counters.set(cid, { ...e.counter_info, id: cid, count: e.counter_info.count ?? 0 })
        }
        break
      case 'DelCounter':
        p.counters.delete(e.counter_id)
        break
      case 'CreateToken':
        zone.push({
          ...this.card({ ...e, id: e.card_id, name: e.card_name, provider_id: e.card_provider_id }),
          type: 'Token',
        })
        this.record(
          {
            kind: 'action',
            who: p.name,
            text: e.face_down
              ? 'created a face-down token'
              : `created token ${e.card_name || 'Token'}${e.pt ? ` (${e.pt})` : ''}`,
          },
          zone === p.zones.table && 'move',
        )
        break
      case 'DestroyCard':
        if (card) {
          zone.splice(zone.indexOf(card), 1)
          this.record(
            { kind: 'action', who: p.name, text: `destroyed ${card.name || 'a card'}` },
            publicCard && 'move',
          )
        }
        break
      case 'SetCardCounter':
        if (card) {
          card.counters[e.counter_id] = e.counter_value
          this.record(
            {
              kind: 'action',
              who: p.name,
              text: `set counters on ${card.name || 'a card'} to ${e.counter_value}`,
            },
            publicCard && 'counter',
          )
        }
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
        const on = e.attr_value === '1'
        if (e.card_id == null && e.attribute === 'AttrTapped') {
          this.record(
            {
              kind: 'action',
              who: p.name,
              text: on ? 'tapped all permanents' : 'untapped all permanents',
            },
            publicCard && 'tap',
          )
        } else if (card) {
          const label = card.down ? 'a face-down card' : card.name || 'a card'
          if (e.attribute === 'AttrTapped')
            this.record(
              { kind: 'action', who: p.name, text: `${on ? 'tapped' : 'untapped'} ${label}` },
              publicCard && 'tap',
            )
          else if (e.attribute === 'AttrAttacking')
            this.record(
              {
                kind: 'action',
                who: p.name,
                text: on ? `declared ${label} as attacker` : `removed ${label} from combat`,
              },
              publicCard && 'attack',
            )
          else if (e.attribute === 'AttrPT')
            this.record(
              {
                kind: 'action',
                who: p.name,
                text: `set P/T of ${label} to ${e.attr_value || 'default'}`,
              },
              publicCard && 'counter',
            )
          else if (e.attribute === 'AttrAnnotation')
            this.record({
              kind: 'action',
              who: p.name,
              text: e.attr_value ? `annotated ${label}: ${e.attr_value}` : `cleared annotation on ${label}`,
            })
          else if (e.attribute === 'AttrDoesntUntap')
            this.record({
              kind: 'action',
              who: p.name,
              text: on ? `set ${label} to not untap` : `allowed ${label} to untap`,
            })
        }
        break
      }
      case 'FlipCard':
        if (card) {
          card.down = e.face_down
          card.peeked = false
          card.name = e.card_name ?? card.name
          card.print = e.card_provider_id ?? card.print
          this.record({
            kind: 'action',
            who: p.name,
            text: e.face_down
              ? `flipped ${card.name || 'a card'} face down`
              : `flipped ${card.name || 'a card'} face up`,
          })
        }
        break
      case 'AttachCard':
        if (card) {
          card.attach = e.target_card_id != null ? [e.target_player_id, e.target_card_id] : null
          const tgt =
            e.target_card_id != null
              ? this.players.get(e.target_player_id)?.zones.table?.find((c) => c.id === e.target_card_id)
                  ?.name || 'a card'
              : null
          this.record({
            kind: 'action',
            who: p.name,
            text: tgt ? `attached ${card.name || 'a card'} to ${tgt}` : `unattached ${card.name || 'a card'}`,
          })
        }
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
        this.record({ kind: 'event', who: p.name, text: `rolled ${rolled} (d${e.sides || 20})` }, 'roll')
        break
      }
      case 'Shuffle':
        if ((e.zone_name || 'deck') === 'deck' && (e.start == null || e.start === 0)) p.deckTop = null
        this.record({ kind: 'event', who: p.name, text: 'shuffled their library' }, 'shuffle')
        break
      default:
        return false
    }
    return true
  }
  applyDump({ playerId, zoneName, cards }) {
    const p = this.players.get(playerId)
    if (!p || !Array.isArray(p.zones[zoneName])) return false
    const list = many(cards).map((c) => this.card(c))
    if (zoneName === 'sb') list.forEach((v, idx) => (v.id = idx))
    p.zones[zoneName] = list
    return true
  }
  view() {
    const seats = [...this.players.values()].filter((p) => !p.spectator).sort((a, b) => a.id - b.id)
    const me = seats.findIndex((p) => p.id === this.me)
    if (me > 0) seats.push(...seats.splice(0, me))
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
        avatar: p.avatar || '',
        life: life?.count ?? '–',
        lifeId: life?.id ?? 0,
        deck: p.deck,
        alwaysRevealTopCard: Boolean(p.alwaysRevealTopCard),
        alwaysLookAtTopCard: Boolean(p.alwaysLookAtTopCard),
        deckTop:
          p.deck > 0 && p.deckTop?.name
            ? { name: p.deckTop.name, print: p.deckTop.print || '', pt: p.deckTop.pt || '' }
            : null,
        grave: p.zones.grave.length,
        rfg: p.zones.rfg.length,
        sb: p.zones.sb.length,
        counters: [...p.counters.values()]
          .filter((c) => c.name !== 'life' && c.id !== 0)
          .sort((a, b) => a.id - b.id)
          .map((c) => ({
            id: c.id,
            name: c.name || '',
            count: c.count ?? 0,
            color: c.counter_color ? color(c.counter_color) : '',
          })),
        conceded: p.conceded,
        ready: !!p.ready,
        deckLoaded: !!p.deckLoaded,
      })
      for (const zone of zones) {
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
            parent: c.attach ? ref(c.attach[0], 'table', c.attach[1]) : null,
          }
          // A face-down permanent can have a public annotation. Keep all other hidden fields private.
          if (zone === 'table' && c.down && c.note) base.note = c.note
          if (zone === 'table' && c.down && c.peeked && c.name) {
            base.peeked = true
            base.name = c.name
            base.print = c.print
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
        const targetSeat = seats.findIndex((s) => s.id === a.target_player_id)
        const to =
          a.target_zone && a.target_card_id !== -1
            ? ref(a.target_player_id, a.target_zone, a.target_card_id)
            : targetSeat >= 0
              ? 'player' + targetSeat
              : null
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
      publicLog: this.publicLog.slice(),
      log: interactive ? this.log.slice(-200) : [],
      reveals: interactive ? this.reveals.slice(-20) : [],
      phase: this.phase,
      turn: this.turn,
      active: seats.findIndex((p) => p.id === this.active),
      started: this.started,
      openingId: this.openingId,
      key: this.key,
      gameId: this.id,
      meId: this.me,
      commander: this.commander,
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
    const { client, key, join, event, dump } = packet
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
    if (dump) {
      changed = match.applyDump(dump) || changed
    }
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
