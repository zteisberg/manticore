// Keep one player so coming back to the menu resumes the same performance.
export function createMenuMusic(track, onChange) {
  let active = false
  let state
  let request = 0

  function setState(next) {
    if (state === next) return
    state = next
    onChange(state)
  }

  function play() {
    const id = ++request
    setState('on')
    track.play().catch((err) => {
      // A quick mute or game launch can interrupt a pending play().
      if (id !== request) return
      if (err.name === 'NotAllowedError') setState('blocked')
      else {
        console.warn('Menu music unavailable', err)
        setState('unavailable')
      }
    })
  }

  function sync(visible, { music, volume }) {
    track.volume = volume * 0.45
    const shouldPlay = visible && music && volume > 0
    if (shouldPlay && !active) play()
    if (!shouldPlay) {
      if (active) {
        request++
        track.pause()
      }
      setState(music ? 'on' : 'muted')
    }
    active = shouldPlay
  }

  // Browser autoplay policy can require a gesture even with music enabled.
  function retry() {
    if (state !== 'blocked') return false
    play()
    return true
  }

  return { sync, retry }
}
