import test from 'node:test'
import assert from 'node:assert/strict'
import { bindSeatControls } from '../src/life-controls.js'

function seat(editable) {
  const children = []
  const actions = []
  const portrait = {
    ownerDocument: { createElement: (tag) => ({ tag, setAttribute() {} }) },
    append: (node) => children.push(node),
  }
  bindSeatControls({
    portrait,
    player: { name: 'Rin', life: 40 },
    seatIndex: 1,
    editable,
    onFocus: () => actions.push('focus'),
    onAdjustLife: (delta) => actions.push(delta),
    onModifyLife: () => actions.push('modify'),
  })

  function dispatch(target, type, button = 0, shiftKey = false) {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'target', { value: target })
    Object.assign(event, { button, shiftKey })
    target['on' + type]?.(event)
    if (target !== portrait && !event.cancelBubble) portrait['on' + type]?.(event)
    return event
  }

  const [life, minus, plus] = children
  return { actions, portrait, life, minus, plus, dispatch }
}

test('left and right clicks change life by one or five without focusing the seat', () => {
  const { actions, portrait, life, dispatch } = seat(true)
  assert.equal(life.tag, 'button')
  assert.equal(life.textContent, 40)
  dispatch(life, 'click')
  assert.ok(dispatch(life, 'contextmenu', 2).defaultPrevented)
  dispatch(life, 'auxclick', 2)
  dispatch(life, 'click', 0, true)
  dispatch(life, 'contextmenu', 2, true)
  dispatch(portrait, 'click')
  assert.deepEqual(actions, [1, -1, 5, -5, 'focus'])
})

test('step buttons and middle-click still work independently of camera focus', () => {
  const { actions, life, minus, plus, dispatch } = seat(true)
  dispatch(minus, 'click')
  dispatch(plus, 'click', 0, true)
  assert.ok(dispatch(life, 'mousedown', 1).defaultPrevented)
  assert.ok(dispatch(life, 'auxclick', 1).defaultPrevented)
  assert.deepEqual(actions, [-1, 5, 'modify'])
})

test('read-only life ignores clicks while the avatar still focuses the seat', () => {
  const { actions, portrait, life, minus, plus, dispatch } = seat(false)
  assert.equal(life.tag, 'div')
  assert.equal(minus, undefined)
  assert.equal(plus, undefined)
  dispatch(life, 'click')
  dispatch(life, 'contextmenu', 2)
  dispatch(life, 'auxclick', 1)
  assert.deepEqual(actions, [])
  dispatch(portrait, 'click')
  assert.deepEqual(actions, ['focus'])
})
