import { ENTRANCE_TIMELINE } from './commander-entrance.js'
// Synchronized procedural Web Audio sound engine for the Commander first-cast
// cracking-glass entrance animation. Respects Manticore's audio settings and
// supports instant smooth fade-out when the user skips the animation.

const CRACK_TIMESTAMPS_S = [0.09, 0.19, 0.29, 0.4, 0.5, 0.6, 0.69, 0.77]
const GLASS_PARTIALS_HZ = [2420, 3180, 4190, 5340, 6610, 7890, 9120]

function createNoiseBuffer(ctx, durationSec = 0.35) {
  const sampleRate = ctx.sampleRate || 44100
  const length = Math.max(256, Math.floor(sampleRate * durationSec))
  const buffer = ctx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)
  // Deterministic crisp white noise with gentle high-frequency bite.
  let seed = 0x51a7c3d1
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = seed / 2147483648 - 1
  }
  return buffer
}

function makePanNode(ctx, pan) {
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner()
    p.pan.value = Math.max(-0.85, Math.min(0.85, pan))
    return p
  }
  return null
}

function connectChain(nodes) {
  let prev = null
  for (const node of nodes) {
    if (!node) continue
    if (prev) prev.connect(node)
    prev = node
  }
}

export function createCommanderSfx({
  getAudioSettings = () => ({ enabled: true, volume: 0.72, foley: true }),
  createAudioContext = () => {
    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext || window.webkitAudioContext
        : typeof globalThis !== 'undefined'
          ? globalThis.AudioContext || globalThis.webkitAudioContext
          : null
    return Ctor ? new Ctor() : null
  },
} = {}) {
  let ctx = null
  let noiseBuf = null

  function ensureContext() {
    if (!ctx) {
      try {
        ctx = createAudioContext()
      } catch {
        ctx = null
      }
    }
    if (!ctx) return null
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        const res = ctx.resume()
        if (res && typeof res.catch === 'function') res.catch(() => {})
      } catch {}
    }
    if (!noiseBuf && typeof ctx.createBuffer === 'function') {
      noiseBuf = createNoiseBuffer(ctx, 0.45)
    }
    return ctx
  }

  function canPlay(force = false) {
    const s = getAudioSettings() || {}
    const vol = Number(s.volume ?? 0.72)
    if (!Number.isFinite(vol) || vol <= 0.001) return false
    if (force) return true
    if (s.enabled === false) return false
    if (s.foley === false) return false
    return true
  }

  function play({ reducedMotion = false, force = false, hasTarget = false } = {}) {
    if (!canPlay(force)) return { played: false, stop: () => {} }
    const audio = ensureContext()
    if (!audio) return { played: false, stop: () => {} }

    const s = getAudioSettings() || {}
    const baseVolume = Math.max(0, Math.min(1, Number(s.volume ?? 0.72)))
    const now = audio.currentTime + 0.012
    const activeNodes = []

    const master = audio.createGain()
    master.gain.setValueAtTime(0.0001, now)
    master.gain.linearRampToValueAtTime(baseVolume * 0.85, now + 0.015)

    // Soft dynamics limiter if available so layered transients stay clean.
    const comp =
      typeof audio.createDynamicsCompressor === 'function' ? audio.createDynamicsCompressor() : null
    if (comp) {
      comp.threshold.value = -10
      comp.knee.value = 12
      comp.ratio.value = 6
      comp.attack.value = 0.003
      comp.release.value = 0.14
      master.connect(comp)
      comp.connect(audio.destination)
    } else {
      master.connect(audio.destination)
    }

    const track = (node) => {
      activeNodes.push(node)
      return node
    }

    const scheduleCrack = (t, intensity = 1, pan = 0) => {
      // Sharp brittle impulse crack through dual high-Q glassy bandpass filters.
      const freqs = [2800 + intensity * 1400, 5600 + intensity * 1900]
      for (let i = 0; i < freqs.length; i++) {
        const src = track(audio.createBufferSource())
        src.buffer = noiseBuf
        const bp = audio.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.setValueAtTime(freqs[i], t)
        bp.Q.setValueAtTime(i === 0 ? 5.5 : 8.5, t)

        const gain = audio.createGain()
        const peak = (i === 0 ? 0.36 : 0.24) * intensity
        gain.gain.setValueAtTime(0.0001, t)
        gain.gain.linearRampToValueAtTime(peak, t + 0.0022)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032 + intensity * 0.022)

        connectChain([src, bp, gain, makePanNode(audio, pan), master])
        src.start(t, (i * 0.07 + t * 0.13) % 0.2, 0.07)
        src.stop(t + 0.07)
      }

      // Micro crystalline ping at the fracture point.
      const osc = track(audio.createOscillator())
      osc.type = 'triangle'
      const freq = GLASS_PARTIALS_HZ[Math.floor((t * 100) % GLASS_PARTIALS_HZ.length)]
      osc.frequency.setValueAtTime(freq, t)
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, t + 0.045)
      const g = audio.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.065 * intensity, t + 0.0018)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.048)
      connectChain([osc, g, makePanNode(audio, pan), master])
      osc.start(t)
      osc.stop(t + 0.055)
    }

    const scheduleShardTinkle = (t, freq, gainPeak, decay, pan) => {
      const osc = track(audio.createOscillator())
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t)
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t + decay)

      const overtone = track(audio.createOscillator())
      overtone.type = 'triangle'
      overtone.frequency.setValueAtTime(freq * 1.49, t)

      const g = audio.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(gainPeak, t + 0.002)
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay)

      const gOver = audio.createGain()
      gOver.gain.setValueAtTime(0.0001, t)
      gOver.gain.linearRampToValueAtTime(gainPeak * 0.35, t + 0.0015)
      gOver.gain.exponentialRampToValueAtTime(0.0001, t + decay * 0.65)

      const panner = makePanNode(audio, pan)
      connectChain([osc, g, panner, master])
      connectChain([overtone, gOver, panner, master])
      osc.start(t)
      osc.stop(t + decay + 0.01)
      overtone.start(t)
      overtone.stop(t + decay * 0.7 + 0.01)
    }

    const scheduleHeroSwell = (startTime, durationSec) => {
      // Restrained dark-fantasy fifth chord underscoring the art reveal (D2 + A2 + D3).
      const notes = [
        { freq: 73.42, gain: 0.14, type: 'sine' },
        { freq: 110.0, gain: 0.085, type: 'triangle' },
        { freq: 146.83, gain: 0.065, type: 'triangle' },
        { freq: 220.0, gain: 0.032, type: 'sine' },
      ]
      const lp = audio.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(220, startTime)
      lp.frequency.exponentialRampToValueAtTime(920, startTime + 0.32)
      lp.frequency.exponentialRampToValueAtTime(360, startTime + durationSec)
      lp.connect(master)

      for (const n of notes) {
        const osc = track(audio.createOscillator())
        osc.type = n.type
        osc.frequency.setValueAtTime(n.freq, startTime)
        const g = audio.createGain()
        g.gain.setValueAtTime(0.0001, startTime)
        g.gain.linearRampToValueAtTime(n.gain, startTime + 0.16)
        g.gain.setValueAtTime(n.gain * 0.85, startTime + Math.max(0.22, durationSec * 0.62))
        g.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec)
        osc.connect(g)
        g.connect(lp)
        osc.start(startTime)
        osc.stop(startTime + durationSec + 0.02)
      }
    }

    if (reducedMotion) {
      // Gentle crystalline chime + warm swell for reduced-motion mode.
      scheduleShardTinkle(now + 0.02, 2640, 0.11, 0.24, -0.15)
      scheduleShardTinkle(now + 0.09, 3960, 0.08, 0.28, 0.15)
      scheduleHeroSwell(now + 0.05, 1.35)
    } else {
      // 1. Glass pane impact strike at t = 0.00s.
      const sub = track(audio.createOscillator())
      sub.type = 'sine'
      sub.frequency.setValueAtTime(128, now)
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.19)
      const subGain = audio.createGain()
      subGain.gain.setValueAtTime(0.0001, now)
      subGain.gain.linearRampToValueAtTime(0.32, now + 0.008)
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22)
      connectChain([sub, subGain, master])
      sub.start(now)
      sub.stop(now + 0.24)

      scheduleCrack(now + 0.02, 0.95, 0)

      // 2. Spreading spiderweb fractures (0.15s -> 0.73s).
      CRACK_TIMESTAMPS_S.forEach((dt, idx) => {
        const pan = (idx % 2 === 0 ? -1 : 1) * (0.18 + (idx / CRACK_TIMESTAMPS_S.length) * 0.45)
        const intensity = 0.55 + (idx / CRACK_TIMESTAMPS_S.length) * 0.6
        scheduleCrack(now + dt, intensity, pan)
      })

      // 3. Staggered battlefield chunks detach & fall out starting at t = 0.84s.
      const shatterT = now + ENTRANCE_TIMELINE.shatterMs / 1000
      // Heavy slab break transient (mid-low crunch + sharp high glass shear).
      const slabNoise = track(audio.createBufferSource())
      slabNoise.buffer = noiseBuf
      const slabHp = audio.createBiquadFilter()
      slabHp.type = 'highpass'
      slabHp.frequency.setValueAtTime(1450, shatterT)
      const slabGain = audio.createGain()
      slabGain.gain.setValueAtTime(0.0001, shatterT)
      slabGain.gain.linearRampToValueAtTime(0.55, shatterT + 0.004)
      slabGain.gain.exponentialRampToValueAtTime(0.0001, shatterT + 0.16)
      connectChain([slabNoise, slabHp, slabGain, master])
      slabNoise.start(shatterT, 0.02, 0.18)
      slabNoise.stop(shatterT + 0.19)

      // Rapid secondary chunk breakaway snaps as surrounding battlefield slabs peel loose.
      for (const [dt, pan, amp] of [
        [0.055, -0.35, 0.78],
        [0.11, 0.38, 0.74],
        [0.165, -0.25, 0.68],
        [0.22, 0.28, 0.62],
      ]) {
        scheduleCrack(shatterT + dt, amp, pan)
      }

      const slabBody = track(audio.createOscillator())
      slabBody.type = 'triangle'
      slabBody.frequency.setValueAtTime(520, shatterT)
      slabBody.frequency.exponentialRampToValueAtTime(140, shatterT + 0.13)
      const slabBodyGain = audio.createGain()
      slabBodyGain.gain.setValueAtTime(0.0001, shatterT)
      slabBodyGain.gain.linearRampToValueAtTime(0.24, shatterT + 0.004)
      slabBodyGain.gain.exponentialRampToValueAtTime(0.0001, shatterT + 0.14)
      connectChain([slabBody, slabBodyGain, master])
      slabBody.start(shatterT)
      slabBody.stop(shatterT + 0.16)

      // Tumbling glass shard cascade (0.80s -> 1.56s).
      const shardCount = 16
      for (let i = 0; i < shardCount; i++) {
        const frac = i / (shardCount - 1)
        const t = shatterT + 0.02 + frac * 0.72 + ((i * 37) % 10) * 0.004
        const baseFreq = GLASS_PARTIALS_HZ[i % GLASS_PARTIALS_HZ.length]
        const freq = baseFreq * (1.08 - frac * 0.24)
        const peak = 0.095 * (1 - frac * 0.58)
        const decay = 0.04 + (1 - frac) * 0.065
        const pan = Math.sin(i * 1.9) * 0.65
        scheduleShardTinkle(t, freq, peak, decay, pan)
      }

      // Warm heroic reveal swell under the revealed artwork.
      scheduleHeroSwell(shatterT + 0.02, 1.38)

      // 4. Airy crystalline dissolve back into the tabletop (2.15s -> 2.75s).
      const dissolveT = now + ENTRANCE_TIMELINE.titleOutMs / 1000
      const breeze = track(audio.createBufferSource())
      breeze.buffer = noiseBuf
      const breezeBp = audio.createBiquadFilter()
      breezeBp.type = 'bandpass'
      breezeBp.frequency.setValueAtTime(2600, dissolveT)
      breezeBp.frequency.exponentialRampToValueAtTime(750, dissolveT + 0.42)
      breezeBp.Q.setValueAtTime(2.8, dissolveT)
      const breezeGain = audio.createGain()
      breezeGain.gain.setValueAtTime(0.0001, dissolveT)
      breezeGain.gain.linearRampToValueAtTime(0.11, dissolveT + 0.08)
      breezeGain.gain.exponentialRampToValueAtTime(0.0001, dissolveT + 0.45)
      connectChain([breeze, breezeBp, breezeGain, master])
      breeze.start(dissolveT, 0, 0.45)
      breeze.stop(dissolveT + 0.46)
      if (hasTarget) {
        const hit = now + ENTRANCE_TIMELINE.landMs / 1000
        const thud = track(audio.createOscillator()),
          gain = audio.createGain()
        thud.frequency.setValueAtTime(146, hit)
        thud.frequency.exponentialRampToValueAtTime(54, hit + 0.12)
        gain.gain.setValueAtTime(0.0001, hit)
        gain.gain.linearRampToValueAtTime(0.26, hit + 0.005)
        gain.gain.exponentialRampToValueAtTime(0.0001, hit + 0.2)
        connectChain([thud, gain, master])
        thud.start(hit)
        thud.stop(hit + 0.22)
        scheduleShardTinkle(hit + 0.008, 1810, 0.053, 0.19, 0)
      }
    }

    let stopped = false
    function stop(fadeMs = 80) {
      if (stopped) return
      stopped = true
      try {
        const t = audio.currentTime
        const fadeSec = Math.max(0.015, fadeMs / 1000)
        if (typeof master.gain.cancelScheduledValues === 'function') {
          master.gain.cancelScheduledValues(t)
        }
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value || 0.0001), t)
        master.gain.exponentialRampToValueAtTime(0.0001, t + fadeSec)
        for (const node of activeNodes) {
          try {
            if (typeof node.stop === 'function') node.stop(t + fadeSec + 0.02)
          } catch {}
        }
      } catch {}
    }

    return { played: true, stop }
  }

  return {
    play,
    canPlay,
  }
}
