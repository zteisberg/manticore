import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CREATE_GAME_STORAGE_KEY,
  DEFAULT_CREATE_GAME_PREFS,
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
      this.children.push(...items)
    },
    replaceChildren(...items) {
      this.children = [...items]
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
