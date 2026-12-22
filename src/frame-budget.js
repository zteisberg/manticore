// One sample per eight frames. Prefer actual GPU time to refresh cadence,
// especially on 30 Hz displays. Lower the cost of intermediate buffers first.
// Never shrink the native canvas below one sample per CSS pixel.
export function frameBudget(gl, post) {
  let ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    pending,
    active
  let level = 0,
    slow = 0,
    fast = 0,
    frames = 0,
    elapsed = 0,
    gpuMs
  const steps = post ? [1, 1, 0.92, 0.82, 0.72] : [1, 0.9, 0.8, 0.72]
  function sample(ms, gpu) {
    if (gpu) gpuMs = ms
    slow = ms > (gpu ? 15.5 : 21) ? slow + 1 : 0
    fast = ms < (gpu ? 10 : 17.6) ? fast + 1 : 0
    if (slow >= 8 || fast >= 40) {
      level = Math.max(0, Math.min(steps.length - 1, level + (slow ? 1 : -1)))
      fast = slow = 0
    }
  }
  function release() {
    if (pending) gl.deleteQuery(pending)
    pending = null
  }
  function begin(delta) {
    if (gl.isContextLost()) {
      pending = null
      ext = null
      return
    }
    if (delta <= 0 || delta > 100) {
      fast = slow = frames = elapsed = 0
      return
    }
    if (pending && gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT))
        sample(gl.getQueryParameter(pending, gl.QUERY_RESULT) * 1e-6, true)
      release()
    }
    elapsed += delta
    if (++frames < 8) return
    if (!ext) sample(elapsed / frames, false)
    else if (!pending) {
      pending = gl.createQuery()
      if (pending) {
        gl.beginQuery(ext.TIME_ELAPSED_EXT, pending)
        active = true
      } else ext = null
    }
    frames = elapsed = 0
  }
  function end() {
    if (active) gl.endQuery(ext.TIME_ELAPSED_EXT)
    active = false
  }
  return {
    begin,
    end,
    dispose: release,
    get gpuMs() {
      return gpuMs
    },
    get postScale() {
      return level === 0 ? 1 : level === 1 ? 0.75 : 0.625
    },
    scale(dpr) {
      const full = Math.min(2, dpr * 1.24)
      return Math.max(Math.min(1, full), full * steps[level])
    },
  }
}
