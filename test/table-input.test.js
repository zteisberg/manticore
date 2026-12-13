import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bindTableInput } from '../src/table-input.js'

function setup(t, selectingByTouch = () => false) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const canvas = new EventTarget()
  const view = new EventTarget()
  canvas.ownerDocument = { defaultView: view }
  canvas.setPointerCapture = () => {}
  const log = []
  bindTableInput(canvas, {
    selectingByTouch,
    start: (e) => {
      log.push('start')
      return e.clientX > 0
    },
    move: (_, moved) => log.push(moved ? 'drag' : 'move'),
    finish: (e) => log.push(e.button === 2 ? 'right-click' : 'finish'),
    hold: () => log.push('menu'),
    cancel: () => log.push('cancel'),
    navigate: (a, b) => log.push([a, b]),
  })
  function send(type, pointerId = 1, clientX = 20, pointerType = 'touch', button = 0) {
    if (type === 'blur') return view.dispatchEvent(new Event(type))
    canvas.dispatchEvent(
      Object.assign(new Event(type), { pointerId, pointerType, clientX, clientY: 10, button }),
    )
  }
  return { send, log, tick: (ms) => t.mock.timers.tick(ms) }
}

test('empty touch drags pan by default, while empty taps and mouse drags stay on the table', (t) => {
  const { send, log } = setup(t)
  send('pointerdown', 1, 0)
  send('pointermove', 1, 5)
  send('pointerup', 1, 5)
  assert.deepEqual(log.splice(0), ['start', 'move', 'finish'])

  send('pointerdown', 1, 0)
  send('pointermove', 1, 25)
  send('pointermove', 1, 2)
  send('pointerup', 1, 2)
  assert.deepEqual(log.splice(0, 2), ['start', 'cancel'])
  assert.deepEqual(
    log.splice(0).map((pair) => pair.map((p) => p.clientX)),
    [
      [0, 25],
      [25, 2],
    ],
  )

  send('pointerdown', 1, 0, 'mouse')
  send('pointermove', 1, 25, 'mouse')
  send('pointerup', 1, 25, 'mouse')
  assert.deepEqual(log, ['start', 'drag', 'finish'])
})

test('Select enables touch box drags until toggled off and still lets a pinch take over', (t) => {
  let enabled = true
  const { send, log } = setup(t, () => enabled)
  send('pointerdown', 1, 0)
  send('pointermove', 1, 30)
  send('pointerup', 1, 30)
  assert.deepEqual(log.splice(0), ['start', 'drag', 'finish'])

  send('pointerdown', 1, 0)
  send('pointermove', 1, 20)
  send('pointerdown', 2, 60)
  send('pointermove', 2, 80)
  send('pointerup', 2)
  send('pointerup', 1)
  assert.deepEqual(log.splice(0, 3), ['start', 'drag', 'cancel'])
  assert.deepEqual(
    log.pop().map((p) => p.distance),
    [40, 60],
  )

  enabled = false
  send('pointerdown', 1, 0)
  send('pointermove', 1, 30)
  send('pointerup', 1, 30)
  assert.deepEqual(log.slice(0, 2), ['start', 'cancel'])
  assert.equal(log.length, 3)
})

test('a steady touch opens one menu with no release action, quick taps still finish', (t) => {
  const { send, tick, log } = setup(t)
  send('pointerdown')
  send('pointermove', 1, 24)
  tick(499)
  assert.deepEqual(log, ['start', 'move'])
  tick(1)
  send('pointermove', 1, 40)
  send('pointerup')
  send('lostpointercapture')
  for (let i = 0; i < 2; i++) {
    send('pointerdown')
    tick(55)
    send('pointerup')
  }
  tick(600)
  assert.deepEqual(log, ['start', 'move', 'menu', 'start', 'finish', 'start', 'finish'])
})

test('a drag, empty board press or mouse right-click never triggers the touch menu', (t) => {
  const { send, tick, log } = setup(t)
  send('pointerdown')
  send('pointermove', 1, 32)
  tick(700)
  send('pointerup')
  send('pointerdown', 2, 0)
  tick(700)
  send('pointerup', 2)
  send('pointerdown', 3, 20, 'mouse', 2)
  tick(700)
  send('pointerup', 3, 20, 'mouse', 2)
  assert.deepEqual(log, ['start', 'drag', 'finish', 'start', 'finish', 'start', 'right-click'])
})

test('pinch cancels a drag and consumes every finger until the last release', (t) => {
  const { send, tick, log } = setup(t)
  send('pointerdown')
  send('pointermove', 1, 40)
  send('pointerdown', 2, 100)
  send('pointermove', 2, 120)
  send('pointerup', 1)
  send('pointermove', 2, 170)
  tick(700)
  send('pointerup', 2)
  assert.deepEqual(log, [
    'start',
    'drag',
    'cancel',
    [
      { clientX: 70, clientY: 10, distance: 60 },
      { clientX: 80, clientY: 10, distance: 80 },
    ],
  ])
})

test('a second finger, cancellation, capture loss and blur disarm a pending hold', (t) => {
  const { send, tick, log } = setup(t)
  for (const type of ['pointerdown', 'pointercancel', 'lostpointercapture', 'blur']) {
    send('pointerdown')
    send(type, type === 'pointerdown' ? 2 : 1)
    tick(600)
    send('pointerup', 2)
    send('pointerup', 1)
    assert.deepEqual(log.splice(0), ['start', 'cancel'])
  }
})

test('global stylesheet disables double-tap zoom while keeping direct touch control on table and board editor', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
  assert.match(css, /\*\s*\{[^}]*touch-action:\s*manipulation\s*;/s)
  assert.match(css, /::backdrop\s*\{[^}]*touch-action:\s*manipulation\s*;/s)
  assert.match(css, /#world\s*\{[^}]*touch-action:\s*none\s*;/s)
  assert.match(css, /#boardGrid\s*\{[^}]*touch-action:\s*none\s*;/s)
  assert.match(css, /#boardGrid\s+\*\s*\{[^}]*touch-action:\s*none\s*;/s)
})
