import test from 'node:test'
import assert from 'node:assert/strict'
import {
  concedeDialogCopy,
  createTokenKeyboardLock,
  isAltTokenShortcut,
  isConcedeShortcut,
  isCtrlTokenShortcut,
  isTokenKey,
  resolveTokenLockCode,
  tokenButtonShortcut,
} from '../src/shortcuts.js'

test('isTokenKey, isCtrlTokenShortcut, and isAltTokenShortcut handle QWERTY, macOS Option+T, and Dvorak', () => {
  assert.equal(isTokenKey({ key: 't', code: 'KeyT' }), true)
  assert.equal(isTokenKey({ key: 'T', code: 'KeyT' }), true)
  assert.equal(isTokenKey({ key: '†', code: 'KeyT' }), true)
  assert.equal(isTokenKey({ key: 'е', code: 'KeyT' }), true)
  assert.equal(isTokenKey({ key: 't', code: 'KeyK' }), true)
  assert.equal(isTokenKey({ key: 'y', code: 'KeyT' }), false)
  assert.equal(isTokenKey({ key: 'r', code: 'KeyR' }), false)

  assert.equal(isCtrlTokenShortcut({ ctrlKey: true, key: 't', code: 'KeyT' }), true)
  assert.equal(isCtrlTokenShortcut({ ctrlKey: true, shiftKey: true, key: 'T', code: 'KeyT' }), false)
  assert.equal(isCtrlTokenShortcut({ ctrlKey: true, altKey: true, key: 't', code: 'KeyT' }), false)
  assert.equal(isCtrlTokenShortcut({ metaKey: true, key: 't', code: 'KeyT' }), false)

  assert.equal(isAltTokenShortcut({ altKey: true, key: 't', code: 'KeyT' }), true)
  assert.equal(isAltTokenShortcut({ altKey: true, key: '†', code: 'KeyT' }), true)
  assert.equal(isAltTokenShortcut({ altKey: true, ctrlKey: true, key: 't', code: 'KeyT' }), false)
  assert.equal(isAltTokenShortcut({ altKey: true, shiftKey: true, key: 'T', code: 'KeyT' }), false)
})

test('resolveTokenLockCode uses layout map when available and falls back to KeyT', async () => {
  assert.equal(await resolveTokenLockCode(null), 'KeyT')
  assert.equal(
    await resolveTokenLockCode({
      getLayoutMap: async () =>
        new Map([
          ['KeyK', 't'],
          ['KeyT', 'y'],
        ]),
    }),
    'KeyK',
  )
  assert.equal(
    await resolveTokenLockCode({
      getLayoutMap: async () => {
        throw new Error('blocked')
      },
    }),
    'KeyT',
  )
})

test('createTokenKeyboardLock acquires KeyT in fullscreen, deduplicates, and unlocks on exit or race', async () => {
  const doc = { fullscreenElement: null }
  const calls = []
  let resolveLock = null
  const nav = {
    keyboard: {
      getLayoutMap: async () => new Map([['KeyT', 't']]),
      lock: (codes) => {
        calls.push(['lock', codes])
        return new Promise((resolve) => {
          resolveLock = resolve
        })
      },
      unlock: () => {
        calls.push(['unlock'])
      },
    },
  }
  const states = []
  const ctl = createTokenKeyboardLock({
    getDocument: () => doc,
    getNavigator: () => nav,
    onChange: (active, code) => states.push([active, code]),
  })

  assert.equal(ctl.supported(), true)
  assert.equal(await ctl.sync(), false)
  assert.equal(ctl.isLocked(), false)

  // Enter fullscreen and complete lock
  doc.fullscreenElement = {}
  const pending = ctl.sync()
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(calls.at(-1), ['lock', ['KeyT']])
  resolveLock()
  assert.equal(await pending, true)
  assert.equal(ctl.isLocked(), true)
  assert.equal(ctl.lockedCode(), 'KeyT')

  // Repeated sync while locked does not re-lock
  const lockCount = calls.filter(([op]) => op === 'lock').length
  assert.equal(await ctl.sync(), true)
  assert.equal(calls.filter(([op]) => op === 'lock').length, lockCount)

  // Exiting fullscreen unlocks via sync()
  doc.fullscreenElement = null
  assert.equal(await ctl.sync(), false)
  assert.equal(ctl.isLocked(), false)
  assert.deepEqual(calls.at(-1), ['unlock'])

  // Race: fullscreen exited while lock() is still pending
  doc.fullscreenElement = {}
  const raced = ctl.sync()
  await new Promise((r) => setImmediate(r))
  doc.fullscreenElement = null
  resolveLock()
  assert.equal(await raced, false)
  assert.equal(ctl.isLocked(), false)
  assert.deepEqual(calls.at(-1), ['unlock'])
  assert.deepEqual(states, [
    [true, 'KeyT'],
    [false, null],
  ])
})

test('createTokenKeyboardLock ignores rejected lock() calls cleanly', async () => {
  const doc = { fullscreenElement: {} }
  const nav = {
    keyboard: {
      lock: async () => {
        throw new Error('NotAllowedError')
      },
      unlock: () => {},
    },
  }
  const ctl = createTokenKeyboardLock({ getDocument: () => doc, getNavigator: () => nav })
  assert.equal(await ctl.sync(), false)
  assert.equal(ctl.isLocked(), false)
})

test('tokenButtonShortcut picks accurate desktop and web labels', () => {
  assert.deepEqual(tokenButtonShortcut({ isWeb: false }), {
    kbd: 'Ctrl T',
    title: 'Create token (Ctrl+T)',
  })
  assert.deepEqual(
    tokenButtonShortcut({ isWeb: true, keyboardLockActive: true, keyboardLockSupported: true }),
    {
      kbd: 'Ctrl T',
      title: 'Create token (Ctrl+T or Alt+T)',
    },
  )
  assert.deepEqual(
    tokenButtonShortcut({ isWeb: true, keyboardLockActive: false, keyboardLockSupported: true }),
    {
      kbd: 'Alt T',
      title: 'Create token (Alt+T · Ctrl+T in fullscreen)',
    },
  )
  assert.deepEqual(
    tokenButtonShortcut({ isWeb: true, keyboardLockActive: false, keyboardLockSupported: false }),
    {
      kbd: 'Alt T',
      title: 'Create token (Alt+T)',
    },
  )
})

test('isConcedeShortcut matches plain F2 only', () => {
  assert.equal(isConcedeShortcut({ key: 'F2' }), true)
  assert.equal(isConcedeShortcut({ key: 'f2' }), true)
  assert.equal(isConcedeShortcut({ key: 'F2', ctrlKey: true }), false)
  assert.equal(isConcedeShortcut({ key: 'F2', altKey: true }), false)
  assert.equal(isConcedeShortcut({ key: 'F2', metaKey: true }), false)
  assert.equal(isConcedeShortcut({ key: 'F2', shiftKey: true }), false)
  assert.equal(isConcedeShortcut({ key: 'F3' }), false)
  assert.equal(isConcedeShortcut({ key: '2' }), false)
})

test('concedeDialogCopy returns warning copy for concede and confirmation copy for unconcede', () => {
  const concede = concedeDialogCopy(false)
  assert.equal(concede.warning, true)
  assert.equal(concede.meta, 'Warning')
  assert.equal(concede.title, 'Concede game?')
  assert.equal(concede.confirmLabel, 'Concede game')
  assert.match(concede.message, /concede/i)

  const unconcede = concedeDialogCopy(true)
  assert.equal(unconcede.warning, false)
  assert.equal(unconcede.meta, 'Confirm action')
  assert.equal(unconcede.title, 'Unconcede game?')
  assert.equal(unconcede.confirmLabel, 'Unconcede')
  assert.match(unconcede.message, /rejoin/i)
})
