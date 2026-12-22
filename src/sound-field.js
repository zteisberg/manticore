import { startAmbience } from './ambience.js'
// Share one audio graph between pooled voices. Only attach a media element
// after a user gesture has started the context. Blocked audio and browsers
// without stereo panners retain normal HTMLAudioElement playback.
export function soundField(createContext = () => new AudioContext(), start = startAmbience) {
  let context, active, theme, volume
  function sync() {
    if (!context) return
    if (active?.id !== theme) {
      active?.stop()
      active = null
      if (theme) active = start(context, theme)
    }
    active?.volume(volume)
  }
  function ambience(id, level) {
    theme = id
    volume = level
    sync()
  }
  const channels = new WeakMap()
  function unlock() {
    try {
      if (!context) {
        context = createContext()
        sync()
      }
      if (context.state === 'suspended') context.resume().catch(() => {})
    } catch {}
  }
  function position(voice, pan) {
    if (context?.state !== 'running' || !context.createStereoPanner) return
    let channel = channels.get(voice)
    if (!channel) {
      if (!pan) return
      try {
        channel = context.createStereoPanner()
        channel.connect(context.destination)
        context.createMediaElementSource(voice).connect(channel)
        channels.set(voice, channel)
      } catch {
        channel?.disconnect()
        return
      }
    }
    channel.pan.value = Number.isFinite(pan) ? Math.max(-0.68, Math.min(0.68, pan)) : 0
  }
  return { unlock, position, ambience }
}
