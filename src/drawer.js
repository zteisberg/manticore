export const DRAWER_STORAGE_KEYS = {
  open: '3dtrice:drawerOpen',
  mode: '3dtrice:drawerMode',
  chat: '3dtrice:drawerChat',
  chatOnly: '3dtrice:drawerChatOnly',
  chatSplit: '3dtrice:drawerChatSplit',
}

export const DEFAULT_CHAT_SPLIT = 0.45
export const MIN_CHAT_SPLIT = 0.25
export const MAX_CHAT_SPLIT = 0.78

export function normalizeDrawerMode(mode) {
  return mode === 'art' || mode === 'text' ? mode : 'both'
}

export function clampChatSplit(ratio) {
  if (ratio == null || ratio === '') return DEFAULT_CHAT_SPLIT
  const num = Number(ratio)
  if (!Number.isFinite(num)) return DEFAULT_CHAT_SPLIT
  return Math.min(MAX_CHAT_SPLIT, Math.max(MIN_CHAT_SPLIT, num))
}

export function loadDrawerState(storage) {
  const read = (key) => {
    try {
      return storage?.getItem?.(key) ?? null
    } catch {
      return null
    }
  }
  const chat = read(DRAWER_STORAGE_KEYS.chat) === '1'
  return {
    open: read(DRAWER_STORAGE_KEYS.open) === '1',
    mode: normalizeDrawerMode(read(DRAWER_STORAGE_KEYS.mode)),
    chat,
    chatOnly: chat && read(DRAWER_STORAGE_KEYS.chatOnly) === '1',
    chatSplit: clampChatSplit(read(DRAWER_STORAGE_KEYS.chatSplit)),
  }
}

export function saveDrawerState(state, storage) {
  const write = (key, value) => {
    try {
      storage?.setItem?.(key, value)
    } catch {}
  }
  write(DRAWER_STORAGE_KEYS.open, state.open ? '1' : '0')
  write(DRAWER_STORAGE_KEYS.mode, normalizeDrawerMode(state.mode))
  write(DRAWER_STORAGE_KEYS.chat, state.chat ? '1' : '0')
  write(DRAWER_STORAGE_KEYS.chatOnly, state.chat && state.chatOnly ? '1' : '0')
  write(DRAWER_STORAGE_KEYS.chatSplit, clampChatSplit(state.chatSplit).toFixed(3))
}

export function toggleDrawerOpen(state, force) {
  return { ...state, open: force == null ? !state.open : Boolean(force) }
}

export function setDrawerMode(state, mode) {
  return {
    ...state,
    mode: normalizeDrawerMode(mode),
    chatOnly: false,
  }
}

export function toggleDrawerChat(state, force) {
  const chat = force == null ? !state.chat : Boolean(force)
  return {
    ...state,
    chat,
    chatOnly: chat ? state.chatOnly : false,
  }
}

export function toggleDrawerChatOnly(state, force) {
  const nextOnly = force == null ? !state.chatOnly : Boolean(force)
  if (!nextOnly) return { ...state, chatOnly: false }
  return { ...state, chat: true, chatOnly: true }
}

export function setDrawerChatSplit(state, ratio) {
  return { ...state, chatSplit: clampChatSplit(ratio) }
}

export function drawerView(state, { hasCard = false, interactive = false } = {}) {
  const showChat = Boolean(state.chat)
  const chatOnly = showChat && Boolean(state.chatOnly)
  const showCard = !chatOnly
  const mode = normalizeDrawerMode(state.mode)
  const showEmpty = showCard && !hasCard
  const showContent = showCard && hasCard
  return {
    open: Boolean(state.open),
    showCard,
    showArt: showCard && mode !== 'text',
    showText: showCard && mode !== 'art',
    showEmpty,
    showContent,
    showChat,
    chatOnly,
    showSplitter: showCard && showChat && hasCard,
    canSendChat: Boolean(interactive),
    activeMode: showCard ? mode : null,
    title: chatOnly ? 'Table chat' : showChat ? 'Card & chat' : 'Card preview',
    chatSplit: clampChatSplit(state.chatSplit),
  }
}
