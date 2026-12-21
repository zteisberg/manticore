import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CREATE_GAME_STORAGE_KEY,
  DEFAULT_CREATE_GAME_PREFS,
  LOBBY_PANES,
  createLobby,
  loadCreateGamePrefs,
  sanitizeCreateGamePrefs,
  saveCreateGamePrefs,
  selectedGameTypeIds,
} from '../src/lobby.js'

function mockStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map),
  }
}

function makeFakeElement(tag = 'div') {
  const node = {
    tagName: tag.toUpperCase(),
    id: '',
    className: '',
    type: '',
    value: '',
    checked: false,
    hidden: false,
    disabled: false,
    open: false,
    textContent: '',
    placeholder: '',
    dataset: {},
    children: [],
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 0,
    attrs: new Map(),
    setAttribute(k, v) {
      this.attrs.set(k, String(v))
    },
    getAttribute(k) {
      return this.attrs.get(k) ?? null
    },
    append(...items) {
      for (const item of items) {
        if (item?.tagName === 'FRAGMENT') this.children.push(...item.children)
        else this.children.push(item)
      }
    },
    replaceChildren(...items) {
      this.children = []
      this.append(...items)
    },
    closest() {
      return null
    },
    querySelector() {
      return null
    },
    querySelectorAll(sel) {
      const out = []
      const walk = (n) => {
        if (!n || typeof n !== 'object') return
        if (sel === 'input:checked' && n.tagName === 'INPUT' && n.checked) out.push(n)
        if (sel === 'input' && n.tagName === 'INPUT') out.push(n)
        for (const c of n.children || []) walk(c)
      }
      walk(this)
      return out
    },
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
    focus() {},
    remove() {},
  }
  return node
}

function installFakeDom() {
  const prevDoc = globalThis.document
  const prevWin = globalThis.window
  const prevOpt = globalThis.Option
  const elements = new Map()
  const el = (id) => {
    if (!elements.has(id)) {
      const node = makeFakeElement('div')
      node.id = id
      elements.set(id, node)
    }
    return elements.get(id)
  }

  globalThis.document = {
    createElement: (tag) => makeFakeElement(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
    createDocumentFragment: () => makeFakeElement('fragment'),
  }
  globalThis.Option = function Option(text, value) {
    const opt = makeFakeElement('option')
    opt.textContent = text
    opt.value = value
    return opt
  }

  return {
    el,
    restore() {
      globalThis.document = prevDoc
      globalThis.window = prevWin
      globalThis.Option = prevOpt
    },
  }
}

test('create-game prefs sanitize, clamp, omit description, and recover from corrupt storage', () => {
  const clean = sanitizeCreateGamePrefs({
    description: 'Should never be stored',
    maxPlayers: 99,
    startingLife: 0,
    password: 'pod',
    spectatorsAllowed: false,
    spectatorsCanTalk: false,
    spectatorsSeeEverything: true,
    onlyRegistered: true,
    gameTypeNames: [' Commander ', 'Commander', '', 'Casual'],
    gameTypeIds: ['5', 5, NaN, 12],
  })
  assert.deepEqual(clean, {
    maxPlayers: 8,
    startingLife: 40,
    password: 'pod',
    spectatorsAllowed: false,
    spectatorsCanTalk: false,
    spectatorsSeeEverything: true,
    onlyRegistered: true,
    gameTypeNames: ['Commander', 'Casual'],
    gameTypeIds: [5, 12],
  })
  assert.equal('description' in clean, false)

  const storage = mockStorage()
  saveCreateGamePrefs(storage, { ...clean, description: 'Secret title' })
  assert.equal(storage.getItem(CREATE_GAME_STORAGE_KEY).includes('Secret title'), false)
  assert.deepEqual(loadCreateGamePrefs(storage), clean)

  const corrupt = mockStorage({ [CREATE_GAME_STORAGE_KEY]: '{not valid json' })
  assert.deepEqual(loadCreateGamePrefs(corrupt), {
    ...DEFAULT_CREATE_GAME_PREFS,
    gameTypeNames: [],
    gameTypeIds: [],
  })
})

test('selectedGameTypeIds matches by name across rooms/servers and falls back to IDs only without names', () => {
  const roomBTypes = [
    { id: 1, name: 'Modern' },
    { id: 2, name: 'Commander' },
    { id: 5, name: 'Draft' },
  ]
  // Server A had Commander as id=5; Server B has Commander as id=2 and Draft as id=5.
  // Name matching checks id=2 (Commander) and does NOT mistakenly check id=5 (Draft).
  const matched = selectedGameTypeIds(roomBTypes, {
    gameTypeNames: ['commander'],
    gameTypeIds: [5],
  })
  assert.deepEqual([...matched], [2])

  // If saved prefs only have IDs (no names), fall back to matching IDs.
  const idFallback = selectedGameTypeIds(roomBTypes, {
    gameTypeNames: [],
    gameTypeIds: [1, 5],
  })
  assert.deepEqual([...idFallback], [1, 5])
})

test('createLobby persists last created game settings across sessions while resetting name field', async () => {
  const dom = installFakeDom()
  try {
    const storage = mockStorage()
    let onStateCb = null
    const createdCalls = []
    let nextCreateResult = { ok: true }

    const makeRoomState = (gameTypes) => ({
      status: 'connected',
      connected: true,
      server: { name: 'Test Server', host: 'example.com', port: 443, transport: 'wss' },
      user: { name: 'Tester' },
      latencyMs: 25,
      activeRoomId: 1,
      rooms: [
        {
          id: 1,
          name: 'Magic',
          joined: true,
          playerCount: 10,
          gameCount: 2,
          users: [],
          games: [],
          chat: [],
          gameTypes,
        },
      ],
      joinedGames: [],
      error: '',
      needsActivation: null,
    })

    let currentState = makeRoomState([
      { id: 1, name: 'Standard' },
      { id: 5, name: 'Commander' },
      { id: 9, name: 'Casual' },
    ])

    const installMockApi = () => {
      globalThis.window = {
        trice: {
          isWeb: true,
          server: {
            onState: (cb) => {
              onStateCb = cb
            },
            profiles: async () => ({
              presets: [{ id: 'rooster', name: 'Rooster', location: 'US', host: 'x', port: 443 }],
              saved: [],
              lastProfileId: 'rooster',
              canSaveSecrets: false,
            }),
            state: async () => currentState,
            createGame: async (roomId, opts) => {
              createdCalls.push({ roomId, opts })
              return nextCreateResult.ok ? { ok: true, state: currentState } : nextCreateResult
            },
          },
        },
      }
    }

    installMockApi()
    const lobby1 = createLobby({
      el: dom.el,
      toast: () => {},
      onEnterGame: () => {},
      onLeaveLive: () => {},
      onStateChange: () => {},
      storage,
    })
    await lobby1.init()

    // 1) First open: default values, blank description
    dom.el('openCreateGame').onclick()
    assert.equal(dom.el('cgDesc').value, '')
    assert.equal(dom.el('cgMaxPlayers').value, '4')
    assert.equal(dom.el('cgLife').value, '40')
    assert.equal(dom.el('cgPassword').value, '')
    assert.equal(dom.el('cgSpectators').checked, true)
    assert.equal(dom.el('cgSpecChat').checked, true)
    assert.equal(dom.el('cgSpecSee').checked, false)
    assert.equal(dom.el('cgOnlyReg').checked, false)
    assert.deepEqual(
      dom
        .el('cgTypes')
        .querySelectorAll('input:checked')
        .map((i) => Number(i.value)),
      [5],
    )

    // 2) Failed submit must NOT overwrite defaults
    dom.el('cgDesc').value = 'Failed Game'
    dom.el('cgMaxPlayers').value = '2'
    dom.el('cgLife').value = '20'
    nextCreateResult = { ok: false, error: 'Rejected' }
    await dom.el('createGameForm').onsubmit({ preventDefault() {} })
    assert.equal(storage.getItem(CREATE_GAME_STORAGE_KEY), null)

    // Reopening after failed/cancelled attempt restores original defaults and clears name
    dom.el('openCreateGame').onclick()
    assert.equal(dom.el('cgDesc').value, '')
    assert.equal(dom.el('cgMaxPlayers').value, '4')
    assert.equal(dom.el('cgLife').value, '40')

    // 3) Successful submit saves everything except description
    dom.el('cgDesc').value = 'Friday Pod #1'
    dom.el('cgMaxPlayers').value = '3'
    dom.el('cgLife').value = '30'
    dom.el('cgPassword').value = 'table42'
    dom.el('cgSpectators').checked = false
    dom.el('cgSpecChat').checked = false
    dom.el('cgSpecSee').checked = true
    dom.el('cgOnlyReg').checked = true
    const typeInputs = dom.el('cgTypes').querySelectorAll('input')
    typeInputs[1].checked = true // Commander (id 5)
    typeInputs[2].checked = true // Casual (id 9)

    nextCreateResult = { ok: true }
    await dom.el('createGameForm').onsubmit({ preventDefault() {} })

    assert.equal(createdCalls.at(-1).opts.description, 'Friday Pod #1')
    assert.equal(createdCalls.at(-1).opts.maxPlayers, 3)
    assert.equal(createdCalls.at(-1).opts.startingLife, 30)
    assert.equal(createdCalls.at(-1).opts.password, 'table42')
    assert.deepEqual(createdCalls.at(-1).opts.gameTypeIds, [5, 9])

    // 4) Simulate browser reload / new session on a different server where Commander=2, Casual=7
    currentState = makeRoomState([
      { id: 1, name: 'Modern' },
      { id: 2, name: 'Commander' },
      { id: 5, name: 'Draft' },
      { id: 7, name: 'Casual' },
    ])
    installMockApi()
    const lobby2 = createLobby({
      el: dom.el,
      toast: () => {},
      onEnterGame: () => {},
      onLeaveLive: () => {},
      onStateChange: () => {},
      storage,
    })
    await lobby2.init()

    dom.el('openCreateGame').onclick()
    assert.equal(dom.el('cgDesc').value, '', 'name/description field must reset to blank')
    assert.equal(dom.el('cgMaxPlayers').value, '3')
    assert.equal(dom.el('cgLife').value, '30')
    assert.equal(dom.el('cgPassword').value, 'table42')
    assert.equal(dom.el('cgSpectators').checked, false)
    assert.equal(dom.el('cgSpecChat').checked, false)
    assert.equal(dom.el('cgSpecSee').checked, true)
    assert.equal(dom.el('cgOnlyReg').checked, true)
    assert.deepEqual(
      dom
        .el('cgTypes')
        .querySelectorAll('input:checked')
        .map((i) => Number(i.value)),
      [2, 7],
    )

    // 5) Creating a game in a typeless room preserves saved game types
    currentState = makeRoomState([])
    onStateCb(currentState)
    dom.el('openCreateGame').onclick()
    dom.el('cgDesc').value = 'Typeless Room Game'
    dom.el('cgMaxPlayers').value = '2'
    dom.el('cgLife').value = '20'
    await dom.el('createGameForm').onsubmit({ preventDefault() {} })

    const persisted = loadCreateGamePrefs(storage)
    assert.equal(persisted.maxPlayers, 2)
    assert.equal(persisted.startingLife, 20)
    assert.deepEqual(persisted.gameTypeNames, ['Commander', 'Casual'])
  } finally {
    dom.restore()
  }
})

test('createLobby falls back to in-memory defaults when localStorage throws', async () => {
  const dom = installFakeDom()
  try {
    const brokenStorage = {
      getItem() {
        throw new Error('SecurityError')
      },
      setItem() {
        throw new Error('QuotaExceededError')
      },
    }
    const roomState = {
      status: 'connected',
      connected: true,
      server: { name: 'S', host: 'h', port: 443, transport: 'wss' },
      user: { name: 'U' },
      latencyMs: 10,
      activeRoomId: 1,
      rooms: [
        {
          id: 1,
          name: 'Magic',
          joined: true,
          playerCount: 1,
          gameCount: 0,
          users: [],
          games: [],
          chat: [],
          gameTypes: [{ id: 3, name: 'Pauper' }],
        },
      ],
      joinedGames: [],
      error: '',
      needsActivation: null,
    }
    globalThis.window = {
      trice: {
        isWeb: true,
        server: {
          onState: () => {},
          profiles: async () => ({ presets: [], saved: [], lastProfileId: '', canSaveSecrets: false }),
          state: async () => roomState,
          createGame: async () => ({ ok: true, state: roomState }),
        },
      },
    }
    const lobby = createLobby({
      el: dom.el,
      toast: () => {},
      onEnterGame: () => {},
      onLeaveLive: () => {},
      onStateChange: () => {},
      storage: brokenStorage,
    })
    await lobby.init()

    dom.el('openCreateGame').onclick()
    dom.el('cgDesc').value = 'Pauper Bo3'
    dom.el('cgMaxPlayers').value = '2'
    dom.el('cgLife').value = '20'
    dom.el('cgTypes').querySelectorAll('input')[0].checked = true
    await dom.el('createGameForm').onsubmit({ preventDefault() {} })

    dom.el('openCreateGame').onclick()
    assert.equal(dom.el('cgDesc').value, '')
    assert.equal(dom.el('cgMaxPlayers').value, '2')
    assert.equal(dom.el('cgLife').value, '20')
    assert.deepEqual(
      dom
        .el('cgTypes')
        .querySelectorAll('input:checked')
        .map((i) => Number(i.value)),
      [3],
    )
  } finally {
    dom.restore()
  }
})

test('createLobby preserves autofilled/typed credentials, integrates PasswordCredential, and clears only on target switch', async () => {
  const dom = installFakeDom()
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const storedCreds = []
  let preventedSilent = 0
  let silentCred = null
  const connectCalls = []
  let nextConnectResult = null

  const disconnectedState = {
    status: 'disconnected',
    connected: false,
    server: null,
    user: null,
    latencyMs: null,
    activeRoomId: null,
    rooms: [],
    joinedGames: [],
    error: '',
    needsActivation: null,
  }
  const connectedState = {
    ...disconnectedState,
    status: 'connected',
    connected: true,
    server: { name: 'Rooster Ranges', host: 'server.cockatrice.us', port: 443, transport: 'wss' },
    user: { name: 'Alice' },
  }
  let currentProfiles = {
    presets: [
      {
        id: 'rooster-ranges',
        name: 'Rooster Ranges',
        location: 'USA (WSS)',
        host: 'server.cockatrice.us',
        port: 443,
      },
      { id: 'tetrarch', name: 'Tetrarch', location: 'USA (WSS)', host: 'mtg.tetrarch.co', port: 443 },
    ],
    saved: [
      {
        id: 'srv-1',
        name: 'Rooster Ranges',
        host: 'server.cockatrice.us',
        port: 443,
        transport: 'auto',
        username: 'Alice',
        rememberSecret: true,
        hasSecret: false,
        saved: true,
      },
    ],
    lastProfileId: 'srv-1',
    autoReconnectProfileId: '',
    canSaveSecrets: true,
  }

  class FakePasswordCredential {
    constructor(data) {
      this.type = 'password'
      Object.assign(this, data)
    }
  }

  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        credentials: {
          async store(cred) {
            storedCreds.push(cred)
          },
          async get() {
            return silentCred
          },
          async preventSilentAccess() {
            preventedSilent++
          },
        },
      },
    })
    globalThis.window = {
      PasswordCredential: FakePasswordCredential,
      trice: {
        isWeb: true,
        server: {
          onState: () => {},
          profiles: async () => currentProfiles,
          state: async () => disconnectedState,
          connect: async (params) => {
            connectCalls.push(params)
            return nextConnectResult
          },
          disconnect: async () => ({ ok: true, state: disconnectedState, profiles: currentProfiles }),
        },
      },
    }

    // Simulate browser autofilling credentials BEFORE lobby.init() finishes
    dom.el('serverUser').value = 'Alice'
    dom.el('serverPass').value = 'autofilled-pass'
    dom.el('saveProfile').checked = true

    const lobby = createLobby({
      el: dom.el,
      toast: () => {},
      onEnterGame: () => {},
      onLeaveLive: () => {},
      onStateChange: () => {},
      storage: mockStorage(),
    })
    await lobby.init()

    // init() and openConnect() must NOT wipe browser-autofilled password
    assert.equal(dom.el('serverHost').value, 'server.cockatrice.us')
    assert.equal(dom.el('serverUser').value, 'Alice')
    assert.equal(dom.el('serverPass').value, 'autofilled-pass')

    await lobby.openConnect('standalone')
    assert.equal(dom.el('serverPass').value, 'autofilled-pass')

    // Failed login must NOT clear the password field
    nextConnectResult = {
      ok: false,
      error: 'Temporary timeout',
      state: disconnectedState,
      profiles: currentProfiles,
    }
    await dom.el('authForm').onsubmit({ preventDefault() {} })
    assert.equal(dom.el('serverPass').value, 'autofilled-pass')
    assert.equal(dom.el('serverError').textContent, 'Temporary timeout')

    // Closing & reopening Connect must still preserve typed/autofilled password
    dom.el('connect').close()
    await lobby.openConnect('standalone')
    assert.equal(dom.el('serverPass').value, 'autofilled-pass')

    // Successful login must keep password intact during submit and call navigator.credentials.store
    currentProfiles = {
      ...currentProfiles,
      saved: [{ ...currentProfiles.saved[0], hasSecret: true }],
      autoReconnectProfileId: 'srv-1',
    }
    nextConnectResult = { ok: true, state: connectedState, profiles: currentProfiles }
    await dom.el('authForm').onsubmit({ preventDefault() {} })
    assert.equal(dom.el('serverPass').value, 'autofilled-pass')
    assert.equal(storedCreds.length, 1)
    assert.equal(storedCreds[0].id, 'Alice')
    assert.equal(storedCreds[0].password, 'autofilled-pass')
    assert.equal(dom.el('connect').open, false)
    assert.equal(dom.el('lobby').open, true)

    // Explicit disconnect calls preventSilentAccess
    await lobby.disconnect()
    assert.equal(preventedSilent, 1)

    // Switching to a different server clears password so credentials don't bleed across servers
    dom.el('serverPreset').value = 'tetrarch'
    dom.el('serverPreset').onchange()
    assert.equal(dom.el('serverHost').value, 'mtg.tetrarch.co')
    assert.equal(dom.el('serverPass').value, '')

    // Silent Credential Management retrieval fills empty password on openConnect when no saved verifier
    silentCred = { type: 'password', id: 'Alice', password: 'silent-cred-password' }
    await lobby.openConnect('standalone')
    await new Promise((r) => setTimeout(r, 0))
    assert.equal(dom.el('serverPass').value, 'silent-cred-password')

    // Register mode updates autocomplete to new-password; login mode restores current-password
    dom.el('modeRegister').onclick()
    assert.equal(dom.el('serverPass').getAttribute('autocomplete'), 'new-password')
    dom.el('modeLogin').onclick()
    assert.equal(dom.el('serverPass').getAttribute('autocomplete'), 'current-password')

    // Editing username away from saved profile does not reuse the old profileId
    dom.el('serverPreset').value = 'srv-1'
    dom.el('serverPreset').onchange()
    dom.el('serverUser').value = 'Bob'
    dom.el('serverUser').oninput()
    assert.equal(dom.el('serverPass').placeholder, 'Blank for guest')
    nextConnectResult = {
      ok: false,
      error: 'Need password',
      state: disconnectedState,
      profiles: currentProfiles,
    }
    await dom.el('authForm').onsubmit({ preventDefault() {} })
    assert.equal(connectCalls.at(-1).profileId, null)
  } finally {
    if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc)
    else delete globalThis.navigator
    dom.restore()
  }
})

test('createLobby auto-reconnects remembered login on reload without blocking init or showing offline errors', async () => {
  const dom = installFakeDom()
  const toasts = []
  const connectCalls = []
  let resolveConnect

  const disconnectedState = {
    status: 'disconnected',
    connected: false,
    server: null,
    user: null,
    latencyMs: null,
    activeRoomId: null,
    rooms: [],
    joinedGames: [],
    error: '',
    needsActivation: null,
  }
  const connectedState = {
    ...disconnectedState,
    status: 'connected',
    connected: true,
    server: { name: 'Rooster Ranges', host: 'server.cockatrice.us', port: 443, transport: 'wss' },
    user: { name: 'Alice' },
  }
  const profiles = {
    presets: [
      {
        id: 'rooster-ranges',
        name: 'Rooster Ranges',
        location: 'USA',
        host: 'server.cockatrice.us',
        port: 443,
      },
    ],
    saved: [
      {
        id: 'srv-1',
        name: 'Rooster Ranges',
        host: 'server.cockatrice.us',
        port: 443,
        transport: 'auto',
        username: 'Alice',
        rememberSecret: true,
        hasSecret: true,
        saved: true,
      },
    ],
    lastProfileId: 'srv-1',
    autoReconnectProfileId: 'srv-1',
    canSaveSecrets: true,
  }

  try {
    globalThis.window = {
      trice: {
        isWeb: true,
        server: {
          onState: () => {},
          profiles: async () => profiles,
          state: async () => disconnectedState,
          connect: (params) => {
            connectCalls.push(params)
            return new Promise((resolve) => {
              resolveConnect = resolve
            })
          },
          disconnect: async () => ({ ok: true, state: disconnectedState, profiles }),
        },
      },
    }

    const lobby = createLobby({
      el: dom.el,
      toast: (msg) => toasts.push(msg),
      onEnterGame: () => {},
      onLeaveLive: () => {},
      onStateChange: () => {},
      storage: mockStorage(),
    })

    // init() finishes immediately without blocking on the background reconnect
    await lobby.init()
    assert.equal(connectCalls.length, 1)
    assert.equal(connectCalls[0].profileId, 'srv-1')
    assert.equal(connectCalls[0].password, '')
    assert.equal(connectCalls[0].autoReconnect, true)
    assert.equal(dom.el('lobby').open, false)

    resolveConnect({ ok: true, state: connectedState, profiles })
    await new Promise((r) => setTimeout(r, 0))
    assert.equal(lobby.state().connected, true)
    assert.equal(dom.el('lobby').open, false)
    assert.deepEqual(toasts, ['Reconnected to Rooster Ranges'])
  } finally {
    dom.restore()
  }
})

test('createLobby renders all room players without 200-row cap, highlights self, and preserves scroll on unrelated updates', async () => {
  const dom = installFakeDom()
  let onStateCb = null

  const manyUsers = Array.from({ length: 340 }, (_, i) => ({
    name: `Player_${String(340 - i).padStart(3, '0')}`,
    level: 3,
  }))
  manyUsers.push({ name: 'OsmoDad', level: 3 })

  const makeState = ({ activeRoomId = 1, users = manyUsers, chat = [] } = {}) => ({
    status: 'connected',
    connected: true,
    server: { name: 'Rooster Ranges', host: 'server.cockatrice.us', port: 443, transport: 'wss' },
    user: { name: 'Osmodad' },
    latencyMs: 95,
    activeRoomId,
    rooms: [
      {
        id: 1,
        name: 'Magic',
        joined: true,
        playerCount: users.length,
        gameCount: 1,
        users,
        games: [],
        chat,
        gameTypes: [],
      },
      {
        id: 2,
        name: 'CompEDH',
        joined: true,
        playerCount: 2,
        gameCount: 0,
        users: [{ name: 'Zeta' }, { name: 'Alpha' }],
        games: [],
        chat: [],
        gameTypes: [],
      },
    ],
    joinedGames: [],
    error: '',
    needsActivation: null,
  })

  try {
    globalThis.window = {
      trice: {
        isWeb: true,
        server: {
          onState: (cb) => {
            onStateCb = cb
          },
          profiles: async () => ({ presets: [], saved: [], lastProfileId: '', canSaveSecrets: false }),
          state: async () => makeState(),
        },
      },
    }

    const lobby = createLobby({
      el: dom.el,
      toast: () => {},
      onEnterGame: () => {},
      onLeaveLive: () => {},
      onStateChange: () => {},
      storage: mockStorage(),
    })
    await lobby.init()

    const usersEl = dom.el('roomUsers')
    assert.equal(dom.el('roomUsersTitle').textContent, 'Players (341)')
    assert.equal(usersEl.children.length, 341)
    assert.equal(usersEl.children[0].textContent, 'OsmoDad')
    assert.equal(usersEl.children[0].className, 'user-row self')
    assert.equal(usersEl.children[1].textContent, 'Player_001')
    assert.equal(usersEl.children[1].className, 'user-row')
    assert.equal(usersEl.children.at(-1).textContent, 'Player_340')

    // Unrelated room updates (chat, ping, games) must not replace DOM rows or disturb scrollTop.
    const firstRowRef = usersEl.children[0]
    usersEl.scrollTop = 420
    onStateCb(makeState({ chat: [{ name: 'Someone', message: 'gl hf', type: 'UserMessage' }] }))
    assert.equal(usersEl.children[0], firstRowRef)
    assert.equal(usersEl.scrollTop, 420)

    // Same-room roster updates preserve scrollTop.
    onStateCb(makeState({ users: [...manyUsers, { name: 'ZzNewPlayer', level: 3 }] }))
    assert.equal(dom.el('roomUsersTitle').textContent, 'Players (342)')
    assert.equal(usersEl.children.length, 342)
    assert.equal(usersEl.children.at(-1).textContent, 'ZzNewPlayer')
    assert.equal(usersEl.scrollTop, 420)

    // Switching rooms resets scrollTop and renders the new room's sorted roster.
    onStateCb(makeState({ activeRoomId: 2 }))
    assert.equal(dom.el('roomUsersTitle').textContent, 'Players (2)')
    assert.deepEqual(
      usersEl.children.map((c) => c.textContent),
      ['Alpha', 'Zeta'],
    )
    assert.equal(usersEl.scrollTop, 0)
  } finally {
    dom.restore()
  }
})

test('lobby user rows cannot collapse vertically inside the flex-column user list', () => {
  const cssPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/style.css')
  const css = fs.readFileSync(cssPath, 'utf8')
  const match = css.match(/\.user-row\s*\{([^}]*)\}/)
  assert.ok(match, 'expected .user-row rule in src/style.css')
  assert.match(
    match[1],
    /\bflex\s*:\s*0\s+0\s+auto\b|\bflex-shrink\s*:\s*0\b/,
    '.user-row has overflow: hidden inside a column flex container and must disable flex-shrink',
  )
})

test('mobile lobby defaults to games, switches panes, tracks unread chat, and returns to games after picking a room', async () => {
  const dom = installFakeDom()
  let onStateCb = null
  const joinRoomCalls = []
  let listRoomsCalls = 0
  let disconnectCalls = 0

  const makeState = ({ activeRoomId = 1, room1Joined = true, room2Joined = false, chat = null } = {}) => ({
    status: 'connected',
    connected: true,
    server: {
      name: 'Rooster Ranges',
      host: 'server.cockatrice.us',
      port: 443,
      transport: 'wss',
      version: '2.10',
      message: 'Welcome!',
    },
    user: { name: 'Alice' },
    latencyMs: 42,
    activeRoomId,
    rooms: [
      {
        id: 1,
        name: 'Magic',
        joined: room1Joined,
        playerCount: 12,
        gameCount: 2,
        users: [{ name: 'Alice' }, { name: 'Bob' }],
        games: [
          {
            id: 10,
            description: 'Casual Commander',
            creator: 'Bob',
            host: 'Bob',
            playerCount: 2,
            maxPlayers: 4,
            started: false,
            withPassword: false,
            spectatorsAllowed: true,
            spectatorsNeedPassword: false,
            gameTypes: [],
          },
          {
            id: 11,
            description: 'Full Pod',
            creator: 'Cara',
            host: 'Cara',
            playerCount: 4,
            maxPlayers: 4,
            started: true,
            withPassword: false,
            spectatorsAllowed: true,
            spectatorsNeedPassword: false,
            gameTypes: [],
          },
        ],
        chat: chat ?? [{ name: '', message: 'Welcome', type: 'Welcome' }],
        gameTypes: [],
      },
      {
        id: 2,
        name: 'CompEDH',
        joined: room2Joined,
        playerCount: 5,
        gameCount: 1,
        users: [{ name: 'Alice' }],
        games: [],
        chat: [],
        gameTypes: [],
      },
    ],
    joinedGames: [],
    error: '',
    needsActivation: null,
  })

  let currentState = makeState()

  try {
    globalThis.window = {
      trice: {
        isWeb: true,
        server: {
          onState: (cb) => {
            onStateCb = cb
          },
          profiles: async () => ({ presets: [], saved: [], lastProfileId: '', canSaveSecrets: false }),
          state: async () => currentState,
          joinRoom: async (roomId) => {
            joinRoomCalls.push(roomId)
            currentState = makeState({ activeRoomId: roomId, room1Joined: true, room2Joined: roomId === 2 })
            return { ok: true, state: currentState }
          },
          listRooms: async () => {
            listRoomsCalls++
            return { ok: true, state: currentState }
          },
          disconnect: async () => {
            disconnectCalls++
            return {
              ok: true,
              state: { ...currentState, connected: false, status: 'disconnected' },
              profiles: { presets: [], saved: [], lastProfileId: '', canSaveSecrets: false },
            }
          },
        },
      },
    }

    const lobby = createLobby({
      el: dom.el,
      toast: () => {},
      onEnterGame: () => {},
      onLeaveLive: () => {},
      onStateChange: () => {},
      storage: mockStorage(),
    })
    await lobby.init()
    lobby.openLobby()

    // Defaults to games pane with synced counts, room chip, and Server Info fields
    assert.deepEqual(LOBBY_PANES, ['games', 'rooms', 'chat', 'players', 'info'])
    assert.equal(lobby.activePane(), 'games')
    assert.equal(dom.el('lobby').dataset.pane, 'games')
    assert.equal(dom.el('lobbyTabGames').getAttribute('aria-selected'), 'true')
    assert.equal(dom.el('lobbyTabRooms').getAttribute('aria-selected'), 'false')
    assert.equal(dom.el('lobbyGamesCount').textContent, '2')
    assert.equal(dom.el('lobbyGamesSummary').textContent, '1 open · 2 total')
    assert.equal(dom.el('lobbyRoomsCount').textContent, '2')
    assert.equal(dom.el('lobbyPlayersCount').textContent, '2')
    assert.equal(dom.el('lobbyRoomChip').textContent, 'Magic ▾')
    assert.equal(dom.el('lobbyInfoTitle').textContent, 'Rooster Ranges')
    assert.equal(dom.el('lobbyInfoUser').textContent, 'Alice')
    assert.equal(dom.el('lobbyInfoPing').textContent, '42 ms')
    assert.equal(dom.el('lobbyChatUnread').hidden, true)

    // Filtering games updates count & summary
    dom.el('openGamesOnly').checked = true
    dom.el('openGamesOnly').onchange()
    assert.equal(dom.el('lobbyGamesCount').textContent, '1')
    assert.equal(dom.el('lobbyGamesSummary').textContent, '1 of 2 games')
    dom.el('openGamesOnly').checked = false
    dom.el('openGamesOnly').onchange()

    // Incoming chat while on Games increments unread badge; opening Chat clears it
    currentState = makeState({
      chat: [
        { name: '', message: 'Welcome', type: 'Welcome' },
        { name: 'Bob', message: 'Hey!', type: 'UserMessage' },
        { name: 'Cara', message: 'Ready?', type: 'UserMessage' },
      ],
    })
    onStateCb(currentState)
    assert.equal(dom.el('lobbyChatUnread').hidden, false)
    assert.equal(dom.el('lobbyChatUnread').textContent, '2')

    dom.el('chatLog').scrollHeight = 500
    dom.el('lobbyTabChat').onclick()
    assert.equal(lobby.activePane(), 'chat')
    assert.equal(dom.el('lobby').dataset.pane, 'chat')
    assert.equal(dom.el('lobbyChatUnread').hidden, true)
    assert.equal(dom.el('chatLog').scrollTop, 500)

    // Keyboard tab navigation cycles cleanly
    dom.el('lobbyTabChat').onkeydown({ key: 'ArrowRight', preventDefault() {} })
    assert.equal(lobby.activePane(), 'players')
    dom.el('lobbyTabPlayers').onkeydown({ key: 'End', preventDefault() {} })
    assert.equal(lobby.activePane(), 'info')
    dom.el('lobbyTabInfo').onkeydown({ key: 'Home', preventDefault() {} })
    assert.equal(lobby.activePane(), 'games')

    // Room chip opens Rooms; tapping already-active room returns straight to Games
    dom.el('lobbyRoomChip').onclick()
    assert.equal(lobby.activePane(), 'rooms')
    dom.el('roomList').children[0].onclick()
    assert.equal(lobby.activePane(), 'games')
    assert.deepEqual(joinRoomCalls, [])

    // Picking a different room from Rooms joins it and switches back to Games
    dom.el('lobbyTabRooms').onclick()
    await dom.el('roomList').children[1].onclick()
    assert.deepEqual(joinRoomCalls, [2])
    assert.equal(lobby.activePane(), 'games')
    assert.equal(dom.el('lobbyRoomChip').textContent, 'CompEDH ▾')

    // Reopening lobby always resets back to Games
    dom.el('lobbyTabInfo').onclick()
    assert.equal(lobby.activePane(), 'info')
    await dom.el('lobbyInfoRefresh').onclick()
    assert.equal(listRoomsCalls, 1)
    lobby.openLobby()
    assert.equal(lobby.activePane(), 'games')

    // Server Info disconnect works and resets state
    await dom.el('lobbyInfoDisconnect').onclick()
    assert.equal(disconnectCalls, 1)
    assert.equal(lobby.activePane(), 'games')
  } finally {
    dom.restore()
  }
})

test('connect dialog collapses connection details on compact viewports unless custom server is selected', async () => {
  const dom = installFakeDom()
  let compact = true
  try {
    globalThis.window = {
      matchMedia: () => ({ matches: compact }),
      trice: {
        isWeb: true,
        server: {
          onState: () => {},
          profiles: async () => ({
            presets: [
              {
                id: 'rooster-ranges',
                name: 'Rooster Ranges',
                location: 'USA (WSS)',
                host: 'server.cockatrice.us',
                port: 443,
              },
            ],
            saved: [],
            lastProfileId: 'rooster-ranges',
            canSaveSecrets: true,
          }),
          state: async () => ({
            status: 'disconnected',
            connected: false,
            server: null,
            user: null,
            latencyMs: null,
            activeRoomId: null,
            rooms: [],
            joinedGames: [],
            error: '',
            needsActivation: null,
          }),
        },
      },
    }

    const lobby = createLobby({
      el: dom.el,
      toast: () => {},
      onEnterGame: () => {},
      onLeaveLive: () => {},
      onStateChange: () => {},
      storage: mockStorage(),
    })
    await lobby.init()
    await lobby.openConnect('standalone')

    assert.equal(dom.el('connectAdvanced').open, false)
    assert.equal(
      dom.el('connectAdvancedSummary').textContent,
      'Connection details · server.cockatrice.us:443',
    )

    // Switching to Custom server opens connection details automatically
    dom.el('serverPreset').value = '__custom__'
    dom.el('serverPreset').onchange()
    assert.equal(dom.el('connectAdvanced').open, true)

    // On desktop viewport, preset keeps connection details open
    compact = false
    dom.el('serverPreset').value = 'rooster-ranges'
    dom.el('serverPreset').onchange()
    assert.equal(dom.el('connectAdvanced').open, true)
  } finally {
    dom.restore()
  }
})
