// Procedural Web Audio tabletop foley & match alert engine for Manticore.
// Zero external dependencies and zero network/media-src requirements.

export const AUDIO_STORAGE_KEY = 'manticore:audio'

export const DEFAULT_AUDIO_SETTINGS = Object.freeze({
  enabled: true,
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
  if (!prev.started && next.started) {
    push('gameStart')
  } else if (prev.active !== next.active && next.active >= 0) {
    if (next.active === 0 && !next.spectating) push('myTurn')
    else push('turn')
  } else if (prev.phase !== next.phase && next.phase >= 0) {
    push(next.phase === 5 ? 'combat' : 'phase')
  }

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
    push('arrow', { byMe })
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
      push('arrowClear', { byMe })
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
      push(nextLife > prevLife ? 'lifeUp' : 'lifeDown', { byMe })
    }
    if (!sawCounterChange) {
      const prevCounters = new Map((pp.counters || []).map((c) => [c.id, c.count]))
      for (const c of np.counters || []) {
        const oldVal = prevCounters.get(c.id)
        if (oldVal != null && oldVal !== c.count) {
          sawCounterChange = true
          push('counter', { delta: c.count - oldVal, byMe })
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
      const byMe = isMeName(item.who)
      if (item.kind === 'chat') {
        if (!byMe) push('chat')
        continue
      }
      if (item.kind === 'event') {
        if (text === 'started') {
          push('gameStart')
        } else if (text.startsWith('rolled ')) {
          push(/\(d2\)\s*$/.test(text) ? 'coin' : 'dice', { byMe })
        } else if (text.includes('shuffled')) {
          push('shuffle', { byMe })
        } else if (text === 'joined the game') {
          if (!byMe) push('join')
        } else if (text === 'conceded the game' || text === 'left the game' || text === 'disconnected') {
          push('leave', { byMe })
        }
        continue
      }
      if (item.kind === 'action') {
        const drawMatch = /^drew (\d+) cards?/.exec(text)
        if (drawMatch) {
          push('draw', { count: Math.min(5, Math.max(1, Number(drawMatch[1]) || 1)), byMe })
        } else if (text === 'untapped all permanents') {
          push('untapAll', { byMe })
        } else if (text === 'tapped all permanents') {
          push('tap', { byMe })
        } else if (text.startsWith('tapped ')) {
          push('tap', { byMe })
        } else if (text.startsWith('untapped ')) {
          push('untap', { byMe })
        } else if (text.startsWith('declared ') && text.endsWith(' as attacker')) {
          push('combat', { byMe })
        } else if (text.startsWith('played ')) {
          push('play', { byMe })
        } else if (text.startsWith('exiled ')) {
          push('exile', { byMe })
        } else if (text.startsWith('destroyed ') || text.includes('to their graveyard')) {
          push('grave', { byMe })
        } else if (text.startsWith('moved ') || text.startsWith('put ')) {
          push('tuck', { byMe })
        } else if (text.startsWith('created token ')) {
          push('token', { byMe })
        } else if (text.startsWith('flipped ')) {
          push('flip', { byMe })
        } else if (text.startsWith('set counters on ')) {
          push('counter', { byMe })
        } else if (!sawLifeChange && text.startsWith('life is now ')) {
          push(/\(\+/.test(text) ? 'lifeUp' : 'lifeDown', { byMe })
        }
      }
    }
    return cues
  }

  // 5. Companion Watch-Cockatrice fallback (diff cards when log is unavailable)
  if (!next.interactive) {
    const prevCards = new Map((prev.cards || []).map((c) => [c.uid, c]))
    let draws = 0
    let plays = 0
    let graves = 0
    let exiles = 0
    let taps = 0
    let untaps = 0
    let flips = 0
    let attacks = 0
    for (const c of next.cards || []) {
      const old = prevCards.get(c.uid)
      if (!old) {
        if (c.zone === 'hand') draws++
        else if (c.zone === 'table') plays++
        continue
      }
      if (old.zone !== c.zone) {
        if (c.zone === 'table') plays++
        else if (c.zone === 'grave') graves++
        else if (c.zone === 'rfg') exiles++
      } else {
        if (!old.tapped && c.tapped) taps++
        else if (old.tapped && !c.tapped) untaps++
        if (!old.attacking && c.attacking) attacks++
        if (Boolean(old.faceDown) !== Boolean(c.faceDown)) flips++
      }
    }
    if (draws) push('draw', { count: Math.min(5, draws) })
    if (plays) push('play', { count: Math.min(4, plays) })
    if (graves) push('grave')
    if (exiles) push('exile')
    if (untaps >= 3) push('untapAll')
    else if (untaps) push('untap')
    if (taps) push('tap')
    if (attacks) push('combat')
    if (flips) push('flip')
  }

  return cues
}

function jitter(base, amount = 0.06) {
  return base * (1 + (Math.random() * 2 - 1) * amount)
}

function makeNoiseBuffer(ctx, pink = false, seconds = 1.2) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds))
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  if (!pink) {
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }
  // Voss-McCartney / Paul Kellet pink noise approximation for warmer felt/wood textures
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1
    b0 = 0.99886 * b0 + white * 0.0555179
    b1 = 0.99332 * b1 + white * 0.0750759
    b2 = 0.969 * b2 + white * 0.153852
    b3 = 0.8665 * b3 + white * 0.3104856
    b4 = 0.55 * b4 + white * 0.5329522
    b5 = -0.7616 * b5 - white * 0.016898
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11
    b6 = white * 0.115926
  }
  return buffer
}

export function createSfx({
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
  createContext = () => {
    const Ctor = typeof AudioContext !== 'undefined' ? AudioContext : globalThis.webkitAudioContext
    return Ctor ? new Ctor() : null
  },
  now = () => Date.now(),
} = {}) {
  let settings = loadAudioSettings(storage)
  let ctx = null
  let master = null
  let whiteBuf = null
  let pinkBuf = null
  const lastPlayed = new Map()
  const recentLocal = new Map()

  function ensureContext() {
    if (!ctx) {
      ctx = createContext()
      if (!ctx) return null
      master = ctx.createGain()
      master.gain.value = settings.volume
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor()
        comp.threshold.value = -16
        comp.knee.value = 18
        comp.ratio.value = 4
        comp.attack.value = 0.004
        comp.release.value = 0.12
        master.connect(comp)
        comp.connect(ctx.destination)
      } else {
        master.connect(ctx.destination)
      }
      if (typeof ctx.createBuffer === 'function') {
        whiteBuf = makeNoiseBuffer(ctx, false, 1.2)
        pinkBuf = makeNoiseBuffer(ctx, true, 1.2)
      }
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {})
    }
    return ctx
  }

  function noiseBurst(
    t,
    {
      pink = false,
      dur = 0.06,
      gain = 0.14,
      freq = 1800,
      endFreq,
      q = 1.6,
      type = 'bandpass',
      attack = 0.004,
    },
  ) {
    if (!ctx || !master) return
    const buf = pink ? pinkBuf : whiteBuf
    if (!buf) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    const offset = Math.random() * Math.max(0.05, buf.duration - dur - 0.05)
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(Math.max(40, freq), t)
    if (endFreq != null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur)
    }
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(gain, t + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(filter)
    filter.connect(env)
    env.connect(master)
    src.start(t, offset, dur + 0.02)
  }

  function tone(
    t,
    { type = 'sine', freq = 330, endFreq, dur = 0.14, gain = 0.08, attack = 0.006, filterFreq },
  ) {
    if (!ctx || !master) return
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(24, freq), t)
    if (endFreq != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t + dur)
    }
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(gain, t + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    if (filterFreq) {
      const filt = ctx.createBiquadFilter()
      filt.type = 'lowpass'
      filt.frequency.setValueAtTime(filterFreq, t)
      osc.connect(filt)
      filt.connect(env)
    } else {
      osc.connect(env)
    }
    env.connect(master)
    osc.start(t)
    osc.stop(t + dur + 0.03)
  }

  function brassBell(t, hz, { dur = 0.42, gain = 0.065 } = {}) {
    // Warm Astrolabe bronze/brass partial stack
    tone(t, { type: 'sine', freq: hz, dur, gain, attack: 0.012 })
    tone(t, {
      type: 'triangle',
      freq: hz * 1.5,
      dur: dur * 0.68,
      gain: gain * 0.34,
      attack: 0.01,
      filterFreq: hz * 3.2,
    })
    tone(t, { type: 'sine', freq: hz * 2.005, dur: dur * 0.46, gain: gain * 0.22, attack: 0.008 })
  }

  function renderCue(name, opts = {}) {
    if (!ensureContext()) return
    const t = ctx.currentTime + 0.004
    const count = Math.max(1, Math.min(5, Number(opts.count) || 1))

    switch (name) {
      case 'draw':
        for (let i = 0; i < count; i++) {
          const at = t + i * 0.052
          const lift = 1 + i * 0.05
          noiseBurst(at, {
            dur: 0.068,
            gain: 0.145 * (count > 1 ? 0.85 : 1),
            freq: jitter(1650 * lift, 0.07),
            endFreq: jitter(3400 * lift, 0.07),
            q: 2.1,
            attack: 0.008,
          })
          noiseBurst(at + 0.014, {
            dur: 0.022,
            gain: 0.075,
            freq: jitter(4200, 0.08),
            q: 1.4,
            attack: 0.002,
          })
        }
        break

      case 'play':
        for (let i = 0; i < Math.min(count, 4); i++) {
          const at = t + i * 0.058
          // Crisp sleeved-card snap + warm felt mat thump
          noiseBurst(at, {
            dur: 0.046,
            gain: 0.15,
            freq: jitter(1250, 0.08),
            endFreq: jitter(620, 0.08),
            q: 1.5,
            attack: 0.002,
          })
          noiseBurst(at, {
            pink: true,
            dur: 0.065,
            gain: 0.16,
            freq: jitter(520, 0.07),
            type: 'lowpass',
            q: 0.8,
            attack: 0.002,
          })
          tone(at, {
            type: 'sine',
            freq: jitter(158, 0.07),
            endFreq: jitter(60, 0.06),
            dur: 0.062,
            gain: 0.13,
            attack: 0.002,
          })
        }
        break

      case 'tap':
        noiseBurst(t, {
          dur: 0.054,
          gain: 0.105,
          freq: jitter(1950, 0.07),
          endFreq: jitter(920, 0.07),
          q: 2.0,
          attack: 0.005,
        })
        tone(t + 0.006, {
          type: 'triangle',
          freq: jitter(285, 0.06),
          endFreq: jitter(165, 0.06),
          dur: 0.038,
          gain: 0.055,
          attack: 0.002,
          filterFreq: 750,
        })
        break

      case 'untap':
        noiseBurst(t, {
          dur: 0.048,
          gain: 0.1,
          freq: jitter(1150, 0.07),
          endFreq: jitter(2550, 0.07),
          q: 2.0,
          attack: 0.004,
        })
        tone(t + 0.005, {
          type: 'triangle',
          freq: jitter(235, 0.06),
          endFreq: jitter(375, 0.06),
          dur: 0.034,
          gain: 0.05,
          attack: 0.002,
          filterFreq: 950,
        })
        break

      case 'untapAll':
        for (let i = 0; i < 5; i++) {
          const at = t + i * 0.034
          const f = 1100 + i * 240
          noiseBurst(at, {
            dur: 0.044,
            gain: 0.085 - i * 0.006,
            freq: jitter(f, 0.05),
            endFreq: jitter(f * 1.9, 0.05),
            q: 2.1,
            attack: 0.003,
          })
          tone(at + 0.004, {
            type: 'triangle',
            freq: 220 + i * 32,
            endFreq: 330 + i * 44,
            dur: 0.032,
            gain: 0.032,
            attack: 0.002,
            filterFreq: 900,
          })
        }
        break

      case 'shuffle': {
        // Riffle cascade + square-up deck pat
        const flaps = 10
        let cursor = t
        for (let i = 0; i < flaps; i++) {
          const progress = i / (flaps - 1)
          const step = 0.029 - Math.sin(progress * Math.PI) * 0.013
          noiseBurst(cursor, {
            dur: 0.026,
            gain: 0.085 + Math.sin(progress * Math.PI) * 0.055,
            freq: jitter(2200 + progress * 900, 0.1),
            endFreq: jitter(1450 + progress * 400, 0.1),
            q: 2.4,
            attack: 0.002,
          })
          cursor += step
        }
        // Soft square-up tap on table
        const pat = cursor + 0.035
        noiseBurst(pat, {
          pink: true,
          dur: 0.055,
          gain: 0.14,
          freq: 620,
          type: 'lowpass',
          q: 0.7,
          attack: 0.002,
        })
        tone(pat, { type: 'sine', freq: 128, endFreq: 56, dur: 0.058, gain: 0.11, attack: 0.002 })
        break
      }

      case 'grave':
        noiseBurst(t, {
          pink: true,
          dur: 0.085,
          gain: 0.16,
          freq: jitter(740, 0.08),
          endFreq: 260,
          type: 'lowpass',
          q: 0.9,
          attack: 0.003,
        })
        tone(t, {
          type: 'sine',
          freq: jitter(116, 0.06),
          endFreq: 48,
          dur: 0.085,
          gain: 0.12,
          attack: 0.003,
        })
        break

      case 'exile':
        noiseBurst(t, {
          dur: 0.19,
          gain: 0.075,
          freq: jitter(2800, 0.05),
          endFreq: jitter(5400, 0.05),
          q: 3.2,
          attack: 0.02,
        })
        tone(t + 0.01, { type: 'sine', freq: jitter(880, 0.02), dur: 0.25, gain: 0.032, attack: 0.015 })
        tone(t + 0.035, { type: 'sine', freq: jitter(1318.5, 0.02), dur: 0.24, gain: 0.024, attack: 0.018 })
        break

      case 'tuck':
        noiseBurst(t, {
          dur: 0.056,
          gain: 0.105,
          freq: jitter(2350, 0.08),
          endFreq: jitter(1250, 0.08),
          q: 2.0,
          attack: 0.005,
        })
        break

      case 'flip':
        noiseBurst(t, {
          dur: 0.032,
          gain: 0.11,
          freq: jitter(1750, 0.08),
          endFreq: jitter(2750, 0.08),
          q: 2.2,
          attack: 0.003,
        })
        noiseBurst(t + 0.036, {
          dur: 0.036,
          gain: 0.12,
          freq: jitter(2600, 0.08),
          endFreq: jitter(1300, 0.08),
          q: 1.8,
          attack: 0.002,
        })
        break

      case 'token':
        // Warm wooden/ceramic token drop + subtle gold glint
        tone(t, {
          type: 'triangle',
          freq: jitter(410, 0.06),
          endFreq: jitter(195, 0.06),
          dur: 0.048,
          gain: 0.085,
          attack: 0.002,
          filterFreq: 1100,
        })
        noiseBurst(t, { pink: true, dur: 0.038, gain: 0.09, freq: 950, type: 'lowpass', attack: 0.002 })
        tone(t + 0.012, { type: 'sine', freq: jitter(784, 0.03), dur: 0.13, gain: 0.03, attack: 0.005 })
        break

      case 'counter': {
        const up = (opts.delta ?? 1) >= 0
        const root = jitter(up ? 587 : 466, 0.04)
        tone(t, { type: 'sine', freq: root, dur: 0.065, gain: 0.055, attack: 0.002 })
        tone(t, { type: 'triangle', freq: root * 2, dur: 0.045, gain: 0.025, attack: 0.002 })
        noiseBurst(t, { dur: 0.016, gain: 0.045, freq: up ? 3600 : 2600, q: 2.5, attack: 0.001 })
        break
      }

      case 'arrow':
        noiseBurst(t, {
          dur: 0.068,
          gain: 0.075,
          freq: jitter(920, 0.06),
          endFreq: jitter(3100, 0.06),
          q: 2.8,
          attack: 0.004,
        })
        tone(t, {
          type: 'sine',
          freq: jitter(330, 0.04),
          endFreq: jitter(520, 0.04),
          dur: 0.065,
          gain: 0.042,
          attack: 0.003,
        })
        break

      case 'arrowClear':
        tone(t, {
          type: 'sine',
          freq: 410,
          endFreq: 245,
          dur: 0.055,
          gain: 0.032,
          attack: 0.003,
        })
        break

      case 'dice': {
        // Polyhedral die bouncing to rest on a wooden table
        const hits = [0, 0.042, 0.094, 0.158, 0.232, 0.312]
        hits.forEach((off, i) => {
          const decay = Math.pow(0.76, i)
          const at = t + off + (i ? (Math.random() - 0.5) * 0.008 : 0)
          noiseBurst(at, {
            dur: 0.024,
            gain: 0.13 * decay,
            freq: jitter(1850 + i * 110, 0.12),
            q: 2.4,
            attack: 0.001,
          })
          tone(at, {
            type: 'triangle',
            freq: jitter(740 + (i % 2) * 140, 0.1),
            endFreq: jitter(360, 0.1),
            dur: 0.028,
            gain: 0.075 * decay,
            attack: 0.001,
            filterFreq: 1800,
          })
        })
        break
      }

      case 'coin':
        // Metallic coin ping
        tone(t, { type: 'sine', freq: jitter(2340, 0.02), dur: 0.3, gain: 0.048, attack: 0.002 })
        tone(t, { type: 'sine', freq: jitter(3615, 0.02), dur: 0.22, gain: 0.03, attack: 0.002 })
        tone(t, { type: 'sine', freq: jitter(5120, 0.02), dur: 0.14, gain: 0.018, attack: 0.002 })
        noiseBurst(t, { dur: 0.018, gain: 0.06, freq: 4400, q: 3.0, attack: 0.001 })
        break

      case 'lifeDown':
        tone(t, { type: 'sine', freq: 138, endFreq: 62, dur: 0.135, gain: 0.12, attack: 0.004 })
        tone(t + 0.006, {
          type: 'triangle',
          freq: 204,
          endFreq: 98,
          dur: 0.11,
          gain: 0.04,
          attack: 0.004,
          filterFreq: 420,
        })
        break

      case 'lifeUp':
        tone(t, { type: 'sine', freq: 392, dur: 0.16, gain: 0.055, attack: 0.006 })
        tone(t + 0.052, { type: 'sine', freq: 493.88, dur: 0.2, gain: 0.055, attack: 0.006 })
        break

      case 'myTurn':
        // Warm Astrolabe two-note brass motif (D4 -> A4)
        brassBell(t, 293.66, { dur: 0.34, gain: 0.065 })
        brassBell(t + 0.115, 440, { dur: 0.48, gain: 0.075 })
        break

      case 'turn':
        brassBell(t, 220, { dur: 0.22, gain: 0.045 })
        break

      case 'phase':
        // Subtle watchmaker escapement tick
        noiseBurst(t, { dur: 0.018, gain: 0.055, freq: jitter(2500, 0.06), q: 3.0, attack: 0.001 })
        tone(t, { type: 'sine', freq: jitter(520, 0.03), dur: 0.032, gain: 0.026, attack: 0.002 })
        break

      case 'combat':
        // Restrained brass combat cue (A3 + E4 fifth)
        tone(t, { type: 'triangle', freq: 220, dur: 0.22, gain: 0.06, attack: 0.008, filterFreq: 680 })
        tone(t + 0.015, {
          type: 'triangle',
          freq: 329.63,
          dur: 0.24,
          gain: 0.048,
          attack: 0.01,
          filterFreq: 960,
        })
        break

      case 'chat':
        tone(t, { type: 'sine', freq: 659.25, dur: 0.11, gain: 0.048, attack: 0.005 })
        tone(t + 0.055, { type: 'sine', freq: 880, dur: 0.15, gain: 0.046, attack: 0.005 })
        break

      case 'gameStart':
        brassBell(t, 293.66, { dur: 0.32, gain: 0.055 })
        brassBell(t + 0.075, 369.99, { dur: 0.36, gain: 0.055 })
        brassBell(t + 0.15, 440, { dur: 0.52, gain: 0.068 })
        break

      case 'join':
        brassBell(t, 440, { dur: 0.2, gain: 0.042 })
        break

      case 'leave':
        brassBell(t, 329.63, { dur: 0.19, gain: 0.042 })
        brassBell(t + 0.095, 246.94, { dur: 0.26, gain: 0.042 })
        break

      default:
        break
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

  function setSettings(patch) {
    settings = sanitizeAudioSettings({ ...settings, ...patch })
    if (master) master.gain.value = settings.volume
    saveAudioSettings(storage, settings)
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
    if (!settings.enabled && !settings.alwaysMyTurn) return
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {})
    }
  }

  return {
    play,
    playMatchDiff,
    getSettings,
    setSettings,
    toggleEnabled,
    unlock,
  }
}
