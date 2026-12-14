import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DRAWER_STORAGE_KEYS,
  DEFAULT_CHAT_SPLIT,
  MIN_CHAT_SPLIT,
  MAX_CHAT_SPLIT,
  clampChatSplit,
  loadDrawerState,
  saveDrawerState,
  toggleDrawerOpen,
  setDrawerMode,
  toggleDrawerChat,
  toggleDrawerChatOnly,
  setDrawerChatSplit,
  drawerView,
} from '../src/drawer.js'

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map),
  }
}

test('loadDrawerState uses safe defaults and clamps persisted split values', () => {
  assert.deepEqual(loadDrawerState(null), {
    open: false,
    mode: 'both',
    chat: false,
    chatOnly: false,
    chatSplit: DEFAULT_CHAT_SPLIT,
  })

  const brokenStorage = {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  }
  assert.deepEqual(loadDrawerState(brokenStorage), {
    open: false,
    mode: 'both',
    chat: false,
    chatOnly: false,
    chatSplit: DEFAULT_CHAT_SPLIT,
  })
  assert.doesNotThrow(() => saveDrawerState(loadDrawerState(null), brokenStorage))

  const loaded = loadDrawerState(
    memoryStorage({
      [DRAWER_STORAGE_KEYS.open]: '1',
      [DRAWER_STORAGE_KEYS.mode]: 'art',
      [DRAWER_STORAGE_KEYS.chat]: '0',
      [DRAWER_STORAGE_KEYS.chatOnly]: '1',
      [DRAWER_STORAGE_KEYS.chatSplit]: '0.99',
    }),
  )
  assert.equal(loaded.open, true)
  assert.equal(loaded.mode, 'art')
  assert.equal(loaded.chat, false)
  assert.equal(loaded.chatOnly, false)
  assert.equal(loaded.chatSplit, MAX_CHAT_SPLIT)
  assert.equal(clampChatSplit('0.05'), MIN_CHAT_SPLIT)
  assert.equal(clampChatSplit('not-a-number'), DEFAULT_CHAT_SPLIT)
})

test('saveDrawerState and loadDrawerState round-trip drawer preferences', () => {
  const store = memoryStorage()
  let state = loadDrawerState(store)
  state = toggleDrawerOpen(state, true)
  state = setDrawerMode(state, 'text')
  state = toggleDrawerChat(state, true)
  state = toggleDrawerChatOnly(state, true)
  state = setDrawerChatSplit(state, 0.62)
  saveDrawerState(state, store)

  const reloaded = loadDrawerState(store)
  assert.deepEqual(reloaded, {
    open: true,
    mode: 'text',
    chat: true,
    chatOnly: true,
    chatSplit: 0.62,
  })
})

test('switching card mode restores split view from chat-only and disabling chat clears chatOnly', () => {
  let state = loadDrawerState(null)
  state = toggleDrawerChatOnly(state, true)
  assert.equal(state.chat, true)
  assert.equal(state.chatOnly, true)

  state = setDrawerMode(state, 'art')
  assert.equal(state.mode, 'art')
  assert.equal(state.chat, true)
  assert.equal(state.chatOnly, false)

  state = toggleDrawerChatOnly(state, true)
  state = toggleDrawerChat(state, false)
  assert.equal(state.chat, false)
  assert.equal(state.chatOnly, false)
})

test('drawerView computes card-only, split, and chat-only layouts accurately', () => {
  const base = toggleDrawerOpen(loadDrawerState(null), true)

  const cardOnly = drawerView(base, { hasCard: true, interactive: true })
  assert.equal(cardOnly.title, 'Card preview')
  assert.equal(cardOnly.showCard, true)
  assert.equal(cardOnly.showArt, true)
  assert.equal(cardOnly.showText, true)
  assert.equal(cardOnly.showChat, false)
  assert.equal(cardOnly.showSplitter, false)
  assert.equal(cardOnly.activeMode, 'both')

  const splitEmpty = drawerView(toggleDrawerChat(base, true), { hasCard: false, interactive: false })
  assert.equal(splitEmpty.title, 'Card & chat')
  assert.equal(splitEmpty.showEmpty, true)
  assert.equal(splitEmpty.showContent, false)
  assert.equal(splitEmpty.showChat, true)
  assert.equal(splitEmpty.showSplitter, false)
  assert.equal(splitEmpty.canSendChat, false)

  const splitCard = drawerView(setDrawerMode(toggleDrawerChat(base, true), 'art'), {
    hasCard: true,
    interactive: true,
  })
  assert.equal(splitCard.title, 'Card & chat')
  assert.equal(splitCard.showArt, true)
  assert.equal(splitCard.showText, false)
  assert.equal(splitCard.showChat, true)
  assert.equal(splitCard.showSplitter, true)
  assert.equal(splitCard.canSendChat, true)
  assert.equal(splitCard.activeMode, 'art')

  const chatOnly = drawerView(toggleDrawerChatOnly(base, true), { hasCard: true, interactive: true })
  assert.equal(chatOnly.title, 'Table chat')
  assert.equal(chatOnly.showCard, false)
  assert.equal(chatOnly.showArt, false)
  assert.equal(chatOnly.showText, false)
  assert.equal(chatOnly.showEmpty, false)
  assert.equal(chatOnly.showContent, false)
  assert.equal(chatOnly.showChat, true)
  assert.equal(chatOnly.chatOnly, true)
  assert.equal(chatOnly.showSplitter, false)
  assert.equal(chatOnly.activeMode, null)
})
