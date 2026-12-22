import { soundField } from './sound-field.js'
// Sample-based tabletop foley & match alert engine for Manticore.
// Plays bundled clips from `sfx/*.mp3` via pooled HTMLAudioElement
// instances so it works identically on Electron `file://` and static web builds.
import { tableTransition } from './turn-notice.js'

export const AUDIO_STORAGE_KEY = 'manticore:audio'

export const DEFAULT_AUDIO_SETTINGS = Object.freeze({
  enabled: true,
  music: false,
  ambience: false,
  volume: 0.72,
  foley: true,
  alerts: true,
  alwaysMyTurn: true,
})

export const SOUND_CATEGORY = Object.freeze({
  // Tactile tabletop foley
  draw: 'foley',
  play: 'foley',
  tap: 'foley',
  untap: 'foley',
  untapAll: 'foley',
  shuffle: 'foley',
  grave: 'foley',
  exile: 'foley',
  tuck: 'foley',
  flip: 'foley',
  token: 'foley',
  counter: 'foley',
  arrow: 'foley',
  arrowClear: 'foley',
  dice: 'foley',
  coin: 'foley',
  lifeUp: 'foley',
  lifeDown: 'foley',
  // Turn, phase, chat & match flow alerts
  myTurn: 'alerts',
  turn: 'alerts',
  phase: 'alerts',
  combat: 'alerts',
  chat: 'alerts',
  gameStart: 'alerts',
  join: 'alerts',
  leave: 'alerts',
})

// Each cue maps to one or more recorded MP3 variations + balanced relative gain
export const CUE_BANK = Object.freeze({
  draw: { files: ['sfx/draw-1.mp3', 'sfx/draw-2.mp3', 'sfx/draw-3.mp3'], gain: 0.85, pitch: 0.04 },
  play: { files: ['sfx/play-1.mp3', 'sfx/play-2.mp3', 'sfx/play-3.mp3'], gain: 0.92, pitch: 0.04 },
  tap: { files: ['sfx/tap-1.mp3', 'sfx/tap-2.mp3'], gain: 0.72, pitch: 0.04 },
  untap: { files: ['sfx/untap-1.mp3', 'sfx/untap-2.mp3'], gain: 0.72, pitch: 0.04 },
  untapAll: { files: ['sfx/untap-all.mp3'], gain: 0.85, pitch: 0.03 },
  shuffle: { files: ['sfx/shuffle.mp3'], gain: 0.9, pitch: 0.03 },
  grave: { files: ['sfx/grave.mp3'], gain: 0.82, pitch: 0.04 },
  exile: { files: ['sfx/exile.mp3'], gain: 0.72, pitch: 0.02 },
  tuck: { files: ['sfx/tuck-1.mp3', 'sfx/tuck-2.mp3'], gain: 0.75, pitch: 0.04 },
  flip: { files: ['sfx/flip-1.mp3', 'sfx/flip-2.mp3'], gain: 0.82, pitch: 0.04 },
  token: { files: ['sfx/token-1.mp3', 'sfx/token-2.mp3'], gain: 0.82, pitch: 0.04 },
  counter: { files: ['sfx/counter-1.mp3', 'sfx/counter-2.mp3'], gain: 0.75, pitch: 0.05 },
  arrow: { files: ['sfx/arrow.mp3'], gain: 0.76, pitch: 0.04 },
  arrowClear: { files: ['sfx/arrow-clear.mp3'], gain: 0.7, pitch: 0.04 },
  dice: { files: ['sfx/dice-1.mp3', 'sfx/dice-2.mp3', 'sfx/dice-3.mp3'], gain: 0.95, pitch: 0.04 },
  coin: { files: ['sfx/coin.mp3'], gain: 0.82, pitch: 0.03 },
  lifeDown: { files: ['sfx/life-down.mp3'], gain: 0.78, pitch: 0.03 },
  lifeUp: { files: ['sfx/life-up.mp3'], gain: 0.78, pitch: 0.03 },
  myTurn: { files: ['sfx/my-turn.mp3'], gain: 0.88, pitch: 0 },
  turn: { files: ['sfx/turn.mp3'], gain: 0.7, pitch: 0 },
  phase: { files: ['sfx/phase.mp3'], gain: 0.62, pitch: 0.02 },
  combat: { files: ['sfx/combat.mp3'], gain: 0.8, pitch: 0.03 },
  chat: { files: ['sfx/chat.mp3'], gain: 0.72, pitch: 0 },
  gameStart: { files: ['sfx/game-start.mp3'], gain: 0.86, pitch: 0 },
  join: { files: ['sfx/join.mp3'], gain: 0.76, pitch: 0 },
  leave: { files: ['sfx/leave.mp3'], gain: 0.76, pitch: 0 },
})

const PRELOAD_CUES = ['play', 'draw', 'tap', 'untap', 'phase', 'turn', 'myTurn', 'combat', 'shuffle', 'dice']

const COOLDOWN_MS = {
  draw: 45,
  play: 45,
  tap: 40,
  untap: 40,
  untapAll: 180,
  shuffle: 280,
  grave: 55,
  exile: 80,
  tuck: 45,
  flip: 55,
  token: 65,
  counter: 55,
  arrow: 65,
  arrowClear: 80,
  dice: 220,
  coin: 220,
  lifeUp: 75,
  lifeDown: 75,
  myTurn: 300,
  turn: 180,
  phase: 55,
  combat: 140,
  chat: 160,
  gameStart: 400,
  join: 220,
  leave: 220,
}

const LOCAL_ECHO_WINDOW_MS = 650
const MAX_VOICES_PER_FILE = 3

export function zoneCue(targetZone) {
  if (targetZone === 'table') return 'play'
  if (targetZone === 'grave') return 'grave'
  if (targetZone === 'rfg') return 'exile'
  return 'tuck'
}

export function sanitizeAudioSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const vol = Number(src.volume)
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_AUDIO_SETTINGS.enabled,
    ambience: src.ambience === true,
    music: typeof src.music === 'boolean' ? src.music : DEFAULT_AUDIO_SETTINGS.music,
    volume: Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : DEFAULT_AUDIO_SETTINGS.volume,
    foley: typeof src.foley === 'boolean' ? src.foley : DEFAULT_AUDIO_SETTINGS.foley,
    alerts: typeof src.alerts === 'boolean' ? src.alerts : DEFAULT_AUDIO_SETTINGS.alerts,
    alwaysMyTurn:
      typeof src.alwaysMyTurn === 'boolean' ? src.alwaysMyTurn : DEFAULT_AUDIO_SETTINGS.alwaysMyTurn,
  }
}

export function loadAudioSettings(storage) {
  if (!storage) return { ...DEFAULT_AUDIO_SETTINGS }
  try {
    const raw = storage.getItem(AUDIO_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS }
    return sanitizeAudioSettings(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS }
  }
}

export function saveAudioSettings(storage, settings) {
  if (!storage) return
  try {
    storage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(sanitizeAudioSettings(settings)))
  } catch {}
}

/**
 * Pure mapper from (prevGame, nextGame, freshLog) to prioritized sound cues.
 * Handles both standalone live matches (rich `freshLog`) and companion mode (`log: []`).
 */
export function deriveMatchCues(prev, next, freshLog = []) {
  if (!prev || !next || prev.key !== next.key) return []
  const cues = []
  const seen = new Set()
  const push = (cue, opts = {}) => {
    if (!SOUND_CATEGORY[cue]) return
    const key = cue + ':' + (opts.byMe ? '1' : '0')
    if (seen.has(key)) return
    seen.add(key)
    cues.push({ cue, ...opts })
  }

  const myName = !next.spectating ? next.players?.[0]?.name || '' : ''
  const isMeName = (who) => Boolean(myName && who === myName)

  // 1. Match start / turn / phase state transitions (authoritative for all modes)
  const change = tableTransition(prev, next)
  if (change) push(change.cue)

  // 2. Arrows diff (not recorded in game.log)
  const prevArrows = prev.arrows || []
  const nextArrows = next.arrows || []
  const prevArrowKeys = new Set(prevArrows.map((a) => `${a.from}->${a.to}:${a.color || ''}`))
  const nextArrowKeys = new Set(nextArrows.map((a) => `${a.from}->${a.to}:${a.color || ''}`))
  let addedArrow = null
  for (const a of nextArrows) {
    const k = `${a.from}->${a.to}:${a.color || ''}`
    if (!prevArrowKeys.has(k)) {
      addedArrow = a
      break
    }
  }
  if (addedArrow) {
    const byMe = next.meId != null && addedArrow.ownerId === next.meId
    push('arrow', { byMe, uid: addedArrow.from })
  } else if (prevArrows.length > nextArrows.length) {
    let removedArrow = null
    for (const a of prevArrows) {
      const k = `${a.from}->${a.to}:${a.color || ''}`
      if (!nextArrowKeys.has(k)) {
        removedArrow = a
        break
      }
    }
    if (removedArrow) {
      const byMe = next.meId != null && removedArrow.ownerId === next.meId
      push('arrowClear', { byMe, uid: removedArrow.from })
    }
  }

  // 3. Life & player counter diffs (works for both Standalone and Companion)
  const prevPlayers = new Map((prev.players || []).map((p, i) => [p.id ?? i, p]))
  let sawLifeChange = false
  let sawCounterChange = false
  for (let i = 0; i < (next.players || []).length; i++) {
    const np = next.players[i]
    const pp = prevPlayers.get(np.id ?? i)
    if (!pp) continue
    const byMe = i === 0 && !next.spectating
    const prevLife = Number(pp.life)
    const nextLife = Number(np.life)
    if (Number.isFinite(prevLife) && Number.isFinite(nextLife) && prevLife !== nextLife) {
      sawLifeChange = true
      push(nextLife > prevLife ? 'lifeUp' : 'lifeDown', { byMe, side: i })
    }
    if (!sawCounterChange) {
      const prevCounters = new Map((pp.counters || []).map((c) => [c.id, c.count]))
      for (const c of np.counters || []) {
        const oldVal = prevCounters.get(c.id)
        if (oldVal != null && oldVal !== c.count) {
          sawCounterChange = true
          push('counter', { delta: c.count - oldVal, byMe, side: i })
          break
        }
      }
    }
    if (!next.started && !pp.ready && np.ready && !byMe) {
      push('join')
    }
  }

  // 4. Standalone structured log entries
  if (freshLog?.length) {
    for (const item of freshLog) {
      const text = String(item.text || '')
      const byMe = isMeName(item.who),
        side = next.players?.findIndex((p) => p.name === item.who)
      if (item.kind === 'chat') {
        if (!byMe) push('chat')
        continue
      }
      if (item.kind === 'event') {
        if (text === 'started') {
          push('gameStart')
        } else if (text.startsWith('rolled ')) {
          push(/\(d2\)\s*$/.test(text) ? 'coin' : 'dice', { byMe, side })
        } else if (text.includes('shuffled')) {
          push('shuffle', { byMe, side })
        } else if (text === 'joined the game') {
          if (!byMe) push('join')
        } else if (text === 'conceded the game' || text === 'left the game' || text === 'disconnected') {
          push('leave', { byMe, side })
        }
        continue
      }
      if (item.kind === 'action') {
        const drawMatch = /^drew (\d+) cards?/.exec(text)
        if (drawMatch) {
          push('draw', { count: Math.min(5, Math.max(1, Number(drawMatch[1]) || 1)), byMe, side })
        } else if (text === 'untapped all permanents') {
          push('untapAll', { byMe, side })
        } else if (text === 'tapped all permanents') {
          push('tap', { byMe, side })
        } else if (text.startsWith('tapped ')) {
          push('tap', { byMe, side })
        } else if (text.startsWith('untapped ')) {
          push('untap', { byMe, side })
        } else if (text.startsWith('declared ') && text.endsWith(' as attacker')) {
          push('combat', { byMe, side })
        } else if (text.startsWith('played ') || text.endsWith('’s battlefield')) {
          push('play', { byMe, side })
        } else if (text.startsWith('exiled ') || text.endsWith('’s exile')) {
          push('exile', { byMe, side })
        } else if (text.startsWith('destroyed ') || text.endsWith('graveyard')) {
          push('grave', { byMe, side })
        } else if (text.startsWith('moved ') || text.startsWith('put ')) {
          push('tuck', { byMe, side })
        } else if (text.startsWith('created token ')) {
          push('token', { byMe, side })
        } else if (text.startsWith('flipped ')) {
          push('flip', { byMe, side })
        } else if (text.startsWith('set counters on ')) {
          push('counter', { byMe, side })
        } else if (!sawLifeChange && text.startsWith('life is now ')) {
          push(/\(\+/.test(text) ? 'lifeUp' : 'lifeDown', { byMe, side })
        }
      }
    }
    return cues
  }

  // 5. Companion Watch-Cockatrice fallback (diff cards when log is unavailable)
  if (!next.interactive) {
    const prevCards = new Map((prev.cards || []).map((c) => [c.uid, c]))
    // Batch repeated draws and plays, anchoring each sound at the first
    // changed card. Compact multi-untaps to the existing single cue.
    const changes = new Map()
    function note(cue, card) {
      if (!changes.has(cue)) changes.set(cue, { uid: card.uid, side: card.side, count: 0 })
      changes.get(cue).count++
    }
    for (const c of next.cards || []) {
      const old = prevCards.get(c.uid)
      if (!old || old.zone !== c.zone) {
        if (!old && c.zone === 'hand') note('draw', c)
        else if (c.zone === 'table') note('play', c)
        else if (old && c.zone === 'grave') note('grave', c)
        else if (old && c.zone === 'rfg') note('exile', c)
      } else {
        if (!old.tapped && c.tapped) note('tap', c)
        if (old.tapped && !c.tapped) note('untap', c)
        if (!old.attacking && c.attacking) note('combat', c)
        if (Boolean(old.faceDown) !== Boolean(c.faceDown)) note('flip', c)
      }
    }
    for (const cue of ['draw', 'play', 'grave', 'exile', 'untap', 'tap', 'combat', 'flip']) {
      const change = changes.get(cue)
      if (!change) continue
      if (cue === 'draw' || cue === 'play') change.count = Math.min(cue === 'draw' ? 5 : 4, change.count)
      push(cue === 'untap' && change.count >= 3 ? 'untapAll' : cue, change)
    }
  }

  return cues
}

function jitter(base, amount = 0.04) {
  if (!amount) return base
  return base * (1 + (Math.random() * 2 - 1) * amount)
}

export function createSfx({
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
  createAudio = (src) => {
    if (typeof Audio === 'undefined') return null
    const el = new Audio(src)
    el.preload = 'auto'
    return el
  },
  schedule = (fn, ms) => setTimeout(fn, ms),
  now = () => Date.now(),
  panFor = () => 0,
  field = soundField(),
} = {}) {
  let settings = loadAudioSettings(storage)
  let preloaded = false
  let transitionVoice
  const pools = new Map()
  const lastFileIndex = new Map()
  const lastPlayed = new Map()
  const recentLocal = new Map()

  function getVoice(src) {
    let pool = pools.get(src)
    if (!pool) {
      pool = []
      pools.set(src, pool)
    }
    let voice = pool.find((a) => a.paused || a.ended)
    if (!voice) {
      if (pool.length < MAX_VOICES_PER_FILE) {
        voice = createAudio(src)
        if (!voice) return null
        pool.push(voice)
      } else {
        voice = pool.shift()
        pool.push(voice)
      }
    }
    return voice
  }

  function pickFile(name, files) {
    if (files.length <= 1) return files[0]
    const prev = lastFileIndex.get(name) ?? -1
    let idx = Math.floor(Math.random() * files.length)
    if (idx === prev) idx = (idx + 1) % files.length
    lastFileIndex.set(name, idx)
    return files[idx]
  }

  function fireOne(name, spec, gainScale = 1, pitchBias = 1, pan = 0) {
    const src = pickFile(name, spec.files)
    const transition = ['phase', 'combat', 'turn', 'myTurn', 'gameStart'].includes(name)
    if (transition) transitionVoice?.pause()
    const voice = getVoice(src)
    if (!voice) return
    if (transition) transitionVoice = voice
    const vol = Math.min(1, Math.max(0, settings.volume * (spec.gain ?? 0.85) * gainScale))
    field.position(voice, pan)
    voice.volume = vol
    const rate = Math.min(1.35, Math.max(0.7, jitter(pitchBias, spec.pitch ?? 0)))
    try {
      if ('preservesPitch' in voice) voice.preservesPitch = false
      voice.playbackRate = rate
      voice.currentTime = 0
    } catch {}
    try {
      const p = voice.play()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    } catch {}
  }

  function renderCue(name, opts = {}) {
    const spec = CUE_BANK[name]
    if (!spec?.files?.length) return
    const pan = SOUND_CATEGORY[name] === 'foley' ? panFor(opts) : 0
    const multi = name === 'draw' || name === 'play'
    const count = multi ? Math.max(1, Math.min(name === 'draw' ? 5 : 4, Number(opts.count) || 1)) : 1
    const pitchBias = name === 'counter' && (opts.delta ?? 1) < 0 ? 0.91 : 1

    if (count === 1) {
      fireOne(name, spec, 1, pitchBias, pan)
      return
    }
    const stepMs = name === 'draw' ? 62 : 70
    for (let i = 0; i < count; i++) {
      const hitGain = i === 0 ? 0.92 : 0.82
      const hitPitch = pitchBias * (1 + i * 0.018)
      if (i === 0) fireOne(name, spec, hitGain, hitPitch, pan)
      else schedule(() => fireOne(name, spec, hitGain, hitPitch, pan), i * stepMs)
    }
  }

  function shouldPlay(name) {
    const category = SOUND_CATEGORY[name]
    if (!category) return false
    if (settings.volume <= 0.001) return false
    if (name === 'myTurn' && settings.alwaysMyTurn) return true
    if (!settings.enabled) return false
    if (category === 'foley' && !settings.foley) return false
    if (category === 'alerts' && !settings.alerts) return false
    return true
  }

  function play(name, opts = {}) {
    if (!SOUND_CATEGORY[name]) return false
    const ts = now()

    if (opts.local) {
      const prevRec = recentLocal.get(name)
      const add = Math.max(1, Number(opts.echoCount ?? opts.count) || 1)
      const remaining = prevRec && ts - prevRec.ts < LOCAL_ECHO_WINDOW_MS ? prevRec.remaining + add : add
      recentLocal.set(name, { ts, remaining })
    } else if (opts.fromServer && opts.byMe) {
      const prevLocal = recentLocal.get(name)
      if (prevLocal && ts - prevLocal.ts < LOCAL_ECHO_WINDOW_MS && prevLocal.remaining > 0) {
        prevLocal.remaining--
        if (prevLocal.remaining <= 0) recentLocal.delete(name)
        return false
      }
    }

    if (!opts.force && !shouldPlay(name)) return false

    const cooldown = COOLDOWN_MS[name] ?? 50
    const prev = lastPlayed.get(name)
    if (!opts.force && prev != null && ts - prev < cooldown) return false
    lastPlayed.set(name, ts)

    renderCue(name, opts)
    return true
  }

  function playMatchDiff(prev, next, freshLog = []) {
    const cues = deriveMatchCues(prev, next, freshLog)
    let played = 0
    for (const item of cues) {
      if (play(item.cue, { ...item, fromServer: true })) played++
    }
    return played
  }

  let theme
  function setAmbience(id) {
    theme = id
    const audible = settings.enabled && settings.ambience && settings.volume > 0
    field.ambience(audible ? id : null, settings.volume)
  }
  function setSettings(patch) {
    settings = sanitizeAudioSettings({ ...settings, ...patch })
    saveAudioSettings(storage, settings)
    setAmbience(theme)
    return { ...settings }
  }

  function getSettings() {
    return { ...settings }
  }

  function toggleEnabled() {
    const next = setSettings({ enabled: !settings.enabled })
    if (next.enabled) play('join', { force: true })
    return next.enabled
  }

  function unlock() {
    field.unlock()
    if (preloaded) return
    if (!settings.enabled && !settings.alwaysMyTurn) return
    preloaded = true
    for (const cue of PRELOAD_CUES) {
      const files = CUE_BANK[cue]?.files || []
      for (const src of files) {
        const v = getVoice(src)
        if (v && typeof v.load === 'function') {
          try {
            v.load()
          } catch {}
        }
      }
    }
  }

  return {
    play,
    playMatchDiff,
    setAmbience,
    getSettings,
    setSettings,
    toggleEnabled,
    unlock,
  }
}
