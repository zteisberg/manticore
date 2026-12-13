import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { placeTooltip, readTooltipText, installTooltips } from '../src/tooltips.js'
import { button } from '../src/brew.js'

function createFakeDom() {
  const listeners = new Map()
  const winListeners = new Map()
  const dialogs = []
  let pointStack = []

  function makeNode(tag = 'div') {
    const attrs = new Map()
    const classes = new Set()
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      hidden: false,
      disabled: false,
      open: false,
      isConnected: true,
      parentElement: null,
      children: [],
      dataset: {},
      style: {},
      textContent: '',
      offsetWidth: 120,
      offsetHeight: 28,
      popoverShown: false,
      focusVisible: false,
      rect: { left: 100, top: 100, right: 140, bottom: 132, width: 40, height: 32 },
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        contains: (c) => classes.has(c),
      },
      setAttribute(k, v) {
        attrs.set(k, String(v))
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null
      },
      hasAttribute(k) {
        return attrs.has(k)
      },
      removeAttribute(k) {
        attrs.delete(k)
      },
      append(...items) {
        for (const item of items) {
          if (item.parentElement) {
            item.parentElement.children = item.parentElement.children.filter((c) => c !== item)
          }
          item.parentElement = this
          this.children.push(item)
        }
      },
      remove() {
        if (this.parentElement) {
          this.parentElement.children = this.parentElement.children.filter((c) => c !== this)
          this.parentElement = null
        }
        this.isConnected = false
      },
      contains(other) {
        let cur = other
        while (cur) {
          if (cur === this) return true
          cur = cur.parentElement
        }
        return false
      },
      matches(sel) {
        if (sel === ':focus-visible') return Boolean(this.focusVisible)
        return sel
          .split(',')
          .map((s) => s.trim())
          .some((part) => {
            if (part === '[title]') return this.hasAttribute('title')
            if (part === '[data-tooltip]') return this.hasAttribute('data-tooltip')
            if (part === '[data-tooltip-stashed]') return this.hasAttribute('data-tooltip-stashed')
            return false
          })
      },
      closest(sel) {
        let cur = this
        while (cur) {
          if (cur.matches(sel)) return cur
          cur = cur.parentElement
        }
        return null
      },
      querySelector(sel) {
        if (sel === 'button:disabled') {
          const walk = (n) => {
            for (const c of n.children) {
              if (c.tagName === 'BUTTON' && c.disabled) return c
              const hit = walk(c)
              if (hit) return hit
            }
            return null
          }
          return walk(this)
        }
        return null
      },
      getBoundingClientRect() {
        return this.rect
      },
      showPopover() {
        this.popoverShown = true
      },
      hidePopover() {
        this.popoverShown = false
      },
    }
    return node
  }

  const body = makeNode('body')
  const doc = {
    body,
    createElement: (tag) => makeNode(tag),
    querySelectorAll: (sel) => (sel === 'dialog[open]' ? dialogs.filter((d) => d.open) : []),
    elementsFromPoint: () => pointStack,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(fn)
    },
    removeEventListener(type, fn) {
      if (!listeners.has(type)) return
      listeners.set(
        type,
        listeners.get(type).filter((x) => x !== fn),
      )
    },
    dispatch(type, event) {
      for (const fn of listeners.get(type) || []) fn(event)
    },
  }

  const win = {
    innerWidth: 1280,
    innerHeight: 720,
    setTimeout,
    clearTimeout,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, [])
      winListeners.get(type).push(fn)
    },
    removeEventListener(type, fn) {
      if (!winListeners.has(type)) return
      winListeners.set(
        type,
        winListeners.get(type).filter((x) => x !== fn),
      )
    },
    dispatch(type, event = {}) {
      for (const fn of winListeners.get(type) || []) fn(event)
    },
  }

  return {
    doc,
    win,
    body,
    makeNode,
    dialogs,
    setPointStack: (stack) => {
      pointStack = stack
    },
  }
}

test('placeTooltip places top-bar buttons below, bottom-bar buttons above, and clamps to viewport', () => {
  const headerPos = placeTooltip(
    { left: 1220, top: 8, right: 1264, bottom: 44, width: 44, height: 36 },
    { width: 200, height: 30 },
    { width: 1280, height: 720 },
  )
  assert.equal(headerPos.placement, 'bottom')
  assert.equal(headerPos.top, 52)
  assert.equal(headerPos.left, 1072) // clamped 8px from right edge

  const footerPos = placeTooltip(
    { left: 10, top: 676, right: 54, bottom: 712, width: 44, height: 36 },
    { width: 180, height: 32 },
    { width: 1280, height: 720 },
  )
  assert.equal(footerPos.placement, 'top')
  assert.equal(footerPos.top, 636)
  assert.equal(footerPos.left, 8) // clamped 8px from left edge
})

test('installTooltips stashes ancestor titles, shows custom popover, suppresses touch, and restores cleanly', async () => {
  const { doc, win, body, makeNode, dialogs, setPointStack } = createFakeDom()
  const ctl = installTooltips({ doc, win, delay: 5, warmDelay: 5, focusDelay: 5 })
  const tip = body.children.find((n) => n.id === 'uiTooltip')
  assert.ok(tip, 'tooltip element mounted')

  const parent = makeNode('section')
  parent.setAttribute('title', 'Seat 1')
  const btn = makeNode('button')
  btn.setAttribute('title', 'Browse player zones (G)')
  btn.rect = { left: 200, top: 12, right: 236, bottom: 48, width: 36, height: 36 }
  parent.append(btn)
  body.append(parent)

  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse' })
  // Immediately stashed on both target and ancestor so native OS tooltips cannot leak.
  assert.equal(btn.getAttribute('title'), null)
  assert.equal(parent.getAttribute('title'), null)
  assert.equal(readTooltipText(btn), 'Browse player zones (G)')

  await new Promise((r) => setTimeout(r, 20))
  assert.equal(tip.hidden, false)
  assert.equal(tip.popoverShown, true)
  assert.equal(tip.textContent, 'Browse player zones (G)')
  assert.equal(btn.getAttribute('aria-describedby'), 'uiTooltip')

  // Clicking hides the popup but keeps title stashed until pointer leaves.
  doc.dispatch('pointerdown', { target: btn, pointerType: 'mouse' })
  assert.equal(tip.hidden, true)
  assert.equal(btn.getAttribute('title'), null)

  // Moving away restores both target and ancestor title attributes.
  doc.dispatch('pointerout', { target: btn, relatedTarget: body })
  assert.equal(btn.getAttribute('title'), 'Browse player zones (G)')
  assert.equal(parent.getAttribute('title'), 'Seat 1')

  // Touch pointers never trigger hover tooltips.
  doc.dispatch('pointerover', { target: btn, pointerType: 'touch' })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(tip.hidden, true)

  // Disabled buttons inside containers are resolved via elementsFromPoint.
  const bar = makeNode('div')
  const disabledBtn = makeNode('button')
  disabledBtn.disabled = true
  disabledBtn.setAttribute('title', 'Add cards to the main deck to practice')
  bar.append(disabledBtn)
  body.append(bar)
  setPointStack([disabledBtn, bar])
  doc.dispatch('pointermove', { target: bar, pointerType: 'mouse', clientX: 120, clientY: 110 })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(tip.hidden, false)
  assert.equal(tip.textContent, 'Add cards to the main deck to practice')

  // Open modal dialogs become the tooltip host so tooltips stay above the modal.
  const modal = makeNode('dialog')
  modal.open = true
  const closeBtn = makeNode('button')
  closeBtn.setAttribute('title', 'Close (Esc)')
  closeBtn.focusVisible = true
  modal.append(closeBtn)
  body.append(modal)
  dialogs.push(modal)

  doc.dispatch('focusin', { target: closeBtn })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(tip.parentElement, modal)
  assert.equal(tip.textContent, 'Close (Esc)')

  doc.dispatch('keydown', { key: 'Escape' })
  assert.equal(tip.hidden, true)

  ctl.destroy()
})

test('brew button() helper does not auto-replicate its own label as a tooltip', () => {
  const prevDoc = globalThis.document
  globalThis.document = {
    createElement: (tag) => ({
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      type: '',
      title: '',
      onclick: null,
    }),
  }
  try {
    const plain = button('Apply', () => {})
    assert.equal(plain.title, '')
    const described = button('Run again', () => {}, 'Run another 500 simulated opening hands')
    assert.equal(described.title, 'Run another 500 simulated opening hands')
  } finally {
    globalThis.document = prevDoc
  }
})

test('index.html gives every icon-only button a tooltip and avoids label-duplicating button titles', () => {
  const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8')
  const buttonMatches = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)]
  assert.ok(buttonMatches.length > 40, 'expected to audit all buttons in index.html')

  for (const [, attrs, inner] of buttonMatches) {
    const id = attrs.match(/\bid="([^"]+)"/i)?.[1] || ''
    const title = attrs.match(/\btitle="([^"]*)"/i)?.[1]?.trim() || ''
    const visibleText = inner
      .replace(/<kbd\b[^>]*>[\s\S]*?<\/kbd>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim()

    if (!visibleText) {
      assert.ok(title.length > 0, `icon-only button "${id || attrs.trim()}" must have a title tooltip`)
    } else if (title) {
      assert.notEqual(
        title.toLowerCase(),
        visibleText.toLowerCase(),
        `button "${id || visibleText}" title should add helpful info rather than duplicating its label`,
      )
    }
  }
})
