// One loop per active playmat, synthesized locally. Each band is a pair of
// one-pole filters driven by independent stereo noise. All slow swells make
// an integer number of cycles across the loop.
const scenes = {
  meadow: [
    [0.31, 0.075, 0.072, 6],
    [0.076, 0.012, 0.12, 3],
  ],
  tides: [
    [0.063, 0.009, 0.22, 3],
    [0.49, 0.082, 0.055, 3],
  ],
  caldera: [
    [0.024, 0.005, 0.42, 4],
    [0.18, 0.03, 0.04, 7],
  ],
  frost: [
    [0.046, 0.008, 0.24, 2],
    [0.19, 0.042, 0.07, 5],
  ],
  hollow: [
    [0.029, 0.011, 0.38, 2],
    [0.23, 0.074, 0.024, 4],
  ],
  classic: [
    [0.036, 0.009, 0.15, 3],
    [0.17, 0.045, 0.019, 6],
  ],
}
const rate = 22050,
  length = rate * 18,
  tau = Math.PI * 2
export function ambienceBuffer(context, id) {
  const bands = scenes[id]
  if (!bands) return null
  const loop = context.createBuffer(2, length, rate)
  let seed = 1747
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let channel = 0; channel < 2; channel++) {
    const data = loop.getChannelData(channel)
    for (const [fast, slow, gain, cycles] of bands) {
      let a = 0,
        b = 0
      for (let i = 0; i < length; i++) {
        const noise = random() * 2 - 1
        a += fast * (noise - a)
        b += slow * (noise - b)
        const swell = 0.65 + 0.35 * Math.sin((tau * i * cycles) / length + channel * 0.55)
        data[i] += (a - b) * gain * swell
      }
    }
    // Windowed chirps, clock ticks, embers and distant resonances.
    function accent(time, duration, hz, sweep, level, noise = 0) {
      const start = Math.round(time * rate),
        samples = Math.round(duration * rate)
      for (let i = 0; i < samples; i++) {
        const u = i / samples
        const envelope = Math.sin(Math.PI * u) * (1 - u) ** 2
        const tone = Math.sin(((tau * i) / rate) * (hz + sweep * u * 0.5))
        data[(start + i) % length] += level * envelope * (tone + noise * (random() * 2 - 1))
      }
    }
    if (id === 'meadow') {
      for (const t of [1.2, 6.8, 14.1]) {
        const volume = channel ? 0.026 : 0.052
        accent(t, 0.24, 2100, 910, volume)
        accent(t + 0.2, 0.15, 2850, -740, volume)
        accent(t + 0.41, 0.21, 2300, 540, volume * 0.6)
      }
    } else if (id === 'caldera') {
      for (let i = 0; i < 94; i++)
        accent(random() * 18, 0.012 + random() * 0.064, 180 + random() * 1100, -130, random() * 0.145, 1.3)
    } else if (id === 'classic') {
      for (let i = 0; i < 18; i++) accent(i + 0.45, 0.095, i % 2 ? 762 : 980, -50, 0.038, 0.38)
      accent(1.5, 4, 982, 0, 0.019)
      accent(9.5, 5, 655, 0, 0.025)
    } else if (id === 'hollow') {
      for (const t of [0.3, 8, 12.6]) {
        accent(t, 6, 174.5 + channel * 0.42, -0.6, 0.037)
        accent(t, 5, 261.6, 0.7, 0.016)
      }
    } else if (id === 'frost') {
      accent(0.2, 7, 367 + channel, 36, 0.022)
      accent(10, 6, 440, -48, 0.014)
    }
    for (let i = 0; i < 256; i++) {
      data[i] *= i / 256
      data[length - i - 1] *= i / 256
    }
  }
  return loop
}

export function startAmbience(ctx, id) {
  const buffer = ambienceBuffer(ctx, id)
  if (!buffer) return null
  const source = ctx.createBufferSource(),
    gain = ctx.createGain()
  source.buffer = buffer
  source.loop = true
  gain.gain.value = 0
  source.connect(gain).connect(ctx.destination)
  source.start()
  return {
    id,
    volume(value) {
      gain.gain.setTargetAtTime(value, ctx.currentTime, 0.075)
    },
    stop() {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.025)
      source.stop(ctx.currentTime + 0.18)
    },
  }
}
