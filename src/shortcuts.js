export function isTokenKey(e) {
  const key = typeof e?.key === 'string' ? e.key.toLowerCase() : ''
  if (key === 't') return true
  return e?.code === 'KeyT' && !/^[a-z]$/.test(key)
}

export function isCtrlTokenShortcut(e) {
  return !!(e?.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && isTokenKey(e))
}

export function isAltTokenShortcut(e) {
  return !!(e?.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && isTokenKey(e))
}

export function isConcedeShortcut(e) {
  const key = typeof e?.key === 'string' ? e.key.toLowerCase() : ''
  return !!(key === 'f2' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey)
}

export function concedeDialogCopy(conceded = false) {
  if (conceded) {
    return {
      warning: false,
      meta: 'Confirm action',
      title: 'Unconcede game?',
      message: 'Are you sure you want to unconcede and rejoin this match?',
      confirmLabel: 'Unconcede',
    }
  }
  return {
    warning: true,
    meta: 'Warning',
    title: 'Concede game?',
    message:
      'Are you sure you want to concede this match? You will be marked out of the game, though you can still spectate or unconcede.',
    confirmLabel: 'Concede game',
  }
}

export function supportsKeyboardLock(nav = typeof navigator !== 'undefined' ? navigator : null) {
  return !!(nav?.keyboard && typeof nav.keyboard.lock === 'function')
}

export async function resolveTokenLockCode(keyboard) {
  if (keyboard && typeof keyboard.getLayoutMap === 'function') {
    try {
      const map = await keyboard.getLayoutMap()
      if (map && typeof map.entries === 'function') {
        for (const [code, value] of map.entries()) {
          if (typeof value === 'string' && value.toLowerCase() === 't') return code
        }
      }
    } catch {
      // Fall back to standard physical KeyT
    }
  }
  return 'KeyT'
}

export function createTokenKeyboardLock({
  getDocument = () => (typeof document !== 'undefined' ? document : null),
  getNavigator = () => (typeof navigator !== 'undefined' ? navigator : null),
  onChange,
} = {}) {
  let locked = false
  let lockedCode = null
  let seq = 0

  const isFullscreen = () => {
    const doc = getDocument()
    return !!(doc?.fullscreenElement || doc?.webkitFullscreenElement)
  }

  const setLocked = (next, code = null) => {
    const changed = locked !== next || lockedCode !== code
    locked = next
    lockedCode = next ? code : null
    if (changed) onChange?.(locked, lockedCode)
  }

  const unlock = () => {
    seq += 1
    const kb = getNavigator()?.keyboard
    if (kb && typeof kb.unlock === 'function') {
      try {
        kb.unlock()
      } catch {
        // Ignore unlock errors on unsupported or inactive locks
      }
    }
    setLocked(false, null)
  }

  const sync = async () => {
    const token = ++seq
    const nav = getNavigator()
    const kb = nav?.keyboard
    if (!isFullscreen() || !supportsKeyboardLock(nav)) {
      if (kb && typeof kb.unlock === 'function') {
        try {
          kb.unlock()
        } catch {
          // Ignore unlock errors
        }
      }
      setLocked(false, null)
      return false
    }
    if (locked) return true
    const code = await resolveTokenLockCode(kb)
    if (token !== seq || !isFullscreen()) return locked
    try {
      await kb.lock([code])
    } catch {
      if (token === seq) setLocked(false, null)
      return false
    }
    if (token !== seq || !isFullscreen()) {
      if (typeof kb.unlock === 'function') {
        try {
          kb.unlock()
        } catch {
          // Ignore unlock errors
        }
      }
      if (token === seq) setLocked(false, null)
      return false
    }
    setLocked(true, code)
    return true
  }

  return {
    supported: () => supportsKeyboardLock(getNavigator()),
    isLocked: () => locked,
    lockedCode: () => lockedCode,
    sync,
    unlock,
  }
}

export function tokenButtonShortcut({ isWeb, keyboardLockActive, keyboardLockSupported } = {}) {
  if (!isWeb) {
    return { kbd: 'Ctrl T', title: 'Create token (Ctrl+T)' }
  }
  if (keyboardLockActive) {
    return { kbd: 'Ctrl T', title: 'Create token (Ctrl+T or Alt+T)' }
  }
  if (keyboardLockSupported) {
    return { kbd: 'Alt T', title: 'Create token (Alt+T · Ctrl+T in fullscreen)' }
  }
  return { kbd: 'Alt T', title: 'Create token (Alt+T)' }
}
