// Astrolabe-styled floating tooltip controller that replaces sluggish native `title` popups.
// Preserves `title` attributes when not hovered, suppresses ancestor native tooltips while
// hovered, supports disabled buttons, keyboard :focus-visible, live updates, and modal dialogs.

const TOOLTIP_SELECTOR = '[title], [data-tooltip], [data-tooltip-stashed]'

export function placeTooltip(anchorRect, tipSize, viewport, { gap = 8, margin = 8 } = {}) {
  const vw = Math.max(0, Number(viewport?.width) || 0)
  const vh = Math.max(0, Number(viewport?.height) || 0)
  const w = Math.max(0, Number(tipSize?.width) || 0)
  const h = Math.max(0, Number(tipSize?.height) || 0)
  const topSpace = anchorRect.top - margin
  const bottomSpace = vh - anchorRect.bottom - margin
  const preferBottom = anchorRect.top < vh * 0.35

  let placement = preferBottom ? 'bottom' : 'top'
  if (placement === 'bottom' && bottomSpace < h + gap && topSpace > bottomSpace) {
    placement = 'top'
  } else if (placement === 'top' && topSpace < h + gap && bottomSpace > topSpace) {
    placement = 'bottom'
  }

  let top = placement === 'bottom' ? anchorRect.bottom + gap : anchorRect.top - h - gap
  top = Math.max(margin, Math.min(top, Math.max(margin, vh - h - margin)))

  const centerX = anchorRect.left + anchorRect.width / 2
  const left = Math.max(margin, Math.min(centerX - w / 2, Math.max(margin, vw - w - margin)))

  return {
    left: Math.round(left),
    top: Math.round(top),
    placement,
  }
}

export function readTooltipText(node) {
  if (!node || node.nodeType !== 1) return ''
  const raw =
    node.getAttribute('data-tooltip') ||
    node.getAttribute('title') ||
    node.getAttribute('data-tooltip-stashed') ||
    ''
  return String(raw).trim()
}

export function installTooltips({
  doc = document,
  win = window,
  delay = 260,
  warmDelay = 40,
  warmWindow = 420,
  focusDelay = 140,
} = {}) {
  const tip = doc.createElement('div')
  tip.id = 'uiTooltip'
  tip.className = 'ui-tooltip'
  tip.setAttribute('role', 'tooltip')
  tip.setAttribute('popover', 'manual')
  tip.hidden = true
  doc.body.append(tip)

  let activeTarget = null
  let visibleTarget = null
  let showTimer = 0
  let lastHiddenAt = 0
  let suppressedByClick = null
  const stashed = new Map() // Element -> original title string

  const MutationObs = win.MutationObserver || globalThis.MutationObserver
  const observer = MutationObs
    ? new MutationObs(() => {
        if (!activeTarget || !activeTarget.isConnected) {
          clearActive()
          return
        }
        const liveTitle = activeTarget.getAttribute('title')
        if (liveTitle != null) {
          if (liveTitle.trim()) {
            stashed.set(activeTarget, liveTitle)
            activeTarget.setAttribute('data-tooltip-stashed', liveTitle)
          } else {
            stashed.delete(activeTarget)
            activeTarget.removeAttribute('data-tooltip-stashed')
          }
          activeTarget.removeAttribute('title')
        }
        const nextText = readTooltipText(activeTarget)
        if (!nextText) {
          hidePopup()
          return
        }
        if (visibleTarget === activeTarget) {
          tip.textContent = nextText
          reposition(activeTarget)
        }
      })
    : null

  function stashChain(el) {
    restoreAll()
    let cur = el
    while (cur && cur.nodeType === 1) {
      const t = cur.getAttribute('title')
      if (t != null) {
        stashed.set(cur, t)
        cur.setAttribute('data-tooltip-stashed', t)
        cur.removeAttribute('title')
      }
      cur = cur.parentElement
    }
  }

  function restoreAll() {
    for (const [node, original] of stashed) {
      if (node.isConnected && !node.hasAttribute('title')) {
        node.setAttribute('title', original)
      }
      node.removeAttribute('data-tooltip-stashed')
    }
    stashed.clear()
  }

  function mountInTopHost() {
    const dialogs = doc.querySelectorAll ? [...doc.querySelectorAll('dialog[open]')] : []
    const host = dialogs.at(-1) || doc.body
    if (tip.parentElement !== host) host.append(tip)
  }

  function reposition(target) {
    if (!target || !target.isConnected) return
    const rect = target.getBoundingClientRect()
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hidePopup()
      return
    }
    const tipRect = tip.getBoundingClientRect()
    const pos = placeTooltip(
      rect,
      { width: tipRect.width || tip.offsetWidth || 0, height: tipRect.height || tip.offsetHeight || 0 },
      { width: win.innerWidth, height: win.innerHeight },
    )
    tip.dataset.placement = pos.placement
    tip.style.left = `${pos.left}px`
    tip.style.top = `${pos.top}px`
  }

  function showFor(target) {
    if (!target || !target.isConnected) {
      clearActive()
      return
    }
    const text = readTooltipText(target)
    if (!text) {
      hidePopup()
      return
    }
    mountInTopHost()
    tip.textContent = text
    tip.hidden = false
    tip.style.left = '-9999px'
    tip.style.top = '-9999px'
    try {
      tip.showPopover?.()
    } catch {}
    reposition(target)
    tip.classList.add('visible')
    if (visibleTarget && visibleTarget !== target) {
      if (visibleTarget.getAttribute('aria-describedby') === tip.id) {
        visibleTarget.removeAttribute('aria-describedby')
      }
    }
    visibleTarget = target
    if (!target.hasAttribute('aria-describedby')) {
      target.setAttribute('aria-describedby', tip.id)
    }
  }

  function hidePopup({ markWarm = true } = {}) {
    clearTimeout(showTimer)
    showTimer = 0
    if (visibleTarget) {
      if (visibleTarget.getAttribute('aria-describedby') === tip.id) {
        visibleTarget.removeAttribute('aria-describedby')
      }
      visibleTarget = null
      if (markWarm) lastHiddenAt = Date.now()
    }
    tip.classList.remove('visible')
    try {
      tip.hidePopover?.()
    } catch {}
    tip.hidden = true
  }

  function clearActive({ markWarm = true } = {}) {
    observer?.disconnect()
    hidePopup({ markWarm })
    restoreAll()
    activeTarget = null
  }

  function activate(target, mode = 'pointer') {
    if (!target || !readTooltipText(target)) {
      clearActive()
      return
    }
    if (target === suppressedByClick && mode === 'pointer') return
    if (target === activeTarget && visibleTarget === target) return

    const wasWarm = Boolean(visibleTarget) || Date.now() - lastHiddenAt <= warmWindow
    clearActive({ markWarm: false })
    activeTarget = target
    stashChain(target)
    observer?.observe(target, { attributes: true, attributeFilter: ['title', 'data-tooltip'] })

    const wait = mode === 'focus' ? focusDelay : wasWarm ? warmDelay : delay
    showTimer = win.setTimeout(() => {
      if (activeTarget === target) showFor(target)
    }, wait)
  }

  function findTooltipTarget(e) {
    const raw = e.target
    if (!raw || raw.nodeType !== 1) return null
    // Catch disabled buttons directly under the pointer when events fall through to their container.
    if (
      typeof e.clientX === 'number' &&
      typeof e.clientY === 'number' &&
      typeof doc.elementsFromPoint === 'function' &&
      raw.tagName !== 'BUTTON' &&
      raw.querySelector?.('button:disabled')
    ) {
      const stack = doc.elementsFromPoint(e.clientX, e.clientY) || []
      for (const hit of stack) {
        if (hit === tip) continue
        if (hit.tagName === 'BUTTON' && hit.disabled) {
          return readTooltipText(hit) ? hit : null
        }
        break
      }
    }
    const found = raw.closest?.(TOOLTIP_SELECTOR) || null
    return found && readTooltipText(found) ? found : null
  }

  function onPointerOver(e) {
    if (e.pointerType === 'touch') {
      clearActive({ markWarm: false })
      return
    }
    const target = findTooltipTarget(e)
    if (target !== suppressedByClick) suppressedByClick = null
    if (target) activate(target, 'pointer')
    else if (activeTarget) clearActive()
  }

  function onPointerMove(e) {
    if (e.pointerType === 'touch') return
    const target = findTooltipTarget(e)
    if (target === activeTarget) return
    if (target !== suppressedByClick) suppressedByClick = null
    if (target) activate(target, 'pointer')
    else if (activeTarget) clearActive()
  }

  function onPointerOut(e) {
    if (!activeTarget) return
    const next = e.relatedTarget
    if (
      next &&
      next.nodeType === 1 &&
      (activeTarget.contains(next) || (activeTarget.disabled && next.contains(activeTarget)))
    )
      return
    if (!next || next.nodeType === 1) {
      suppressedByClick = null
      clearActive()
    }
  }

  function onPointerDown(e) {
    const target = activeTarget || findTooltipTarget(e)
    if (activeTarget && target !== activeTarget) clearActive({ markWarm: false })
    suppressedByClick = target
    hidePopup({ markWarm: false })
  }

  function onFocusIn(e) {
    const raw = e.target
    if (!raw || raw.nodeType !== 1) return
    let focusVisible = false
    try {
      focusVisible = raw.matches(':focus-visible')
    } catch {
      focusVisible = false
    }
    if (!focusVisible) return
    const target = raw.closest?.(TOOLTIP_SELECTOR)
    if (target && readTooltipText(target)) activate(target, 'focus')
  }

  function onFocusOut() {
    if (activeTarget) clearActive({ markWarm: false })
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      clearActive({ markWarm: false })
    }
  }

  function onDismiss() {
    clearActive({ markWarm: false })
  }

  doc.addEventListener('pointerover', onPointerOver, true)
  doc.addEventListener('pointermove', onPointerMove, true)
  doc.addEventListener('pointerout', onPointerOut, true)
  doc.addEventListener('pointerdown', onPointerDown, true)
  doc.addEventListener('focusin', onFocusIn, true)
  doc.addEventListener('focusout', onFocusOut, true)
  doc.addEventListener('keydown', onKeyDown, true)
  doc.addEventListener('scroll', onDismiss, true)
  win.addEventListener('wheel', onDismiss, { capture: true, passive: true })
  win.addEventListener('blur', onDismiss)
  win.addEventListener('resize', onDismiss)

  return {
    hide: () => clearActive({ markWarm: false }),
    destroy() {
      clearActive({ markWarm: false })
      doc.removeEventListener('pointerover', onPointerOver, true)
      doc.removeEventListener('pointermove', onPointerMove, true)
      doc.removeEventListener('pointerout', onPointerOut, true)
      doc.removeEventListener('pointerdown', onPointerDown, true)
      doc.removeEventListener('focusin', onFocusIn, true)
      doc.removeEventListener('focusout', onFocusOut, true)
      doc.removeEventListener('keydown', onKeyDown, true)
      doc.removeEventListener('scroll', onDismiss, true)
      win.removeEventListener('wheel', onDismiss, { capture: true })
      win.removeEventListener('blur', onDismiss)
      win.removeEventListener('resize', onDismiss)
      tip.remove()
    },
  }
}
