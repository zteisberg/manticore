// Standalone Cockatrice auth menus and server lobby controller.

export const CREATE_GAME_STORAGE_KEY = 'manticore:createGameDefaults'
export const LOBBY_PANES = Object.freeze(['games', 'rooms', 'chat', 'players', 'info'])

export const DEFAULT_CREATE_GAME_PREFS = Object.freeze({
  maxPlayers: 4,
  startingLife: 40,
  password: '',
  spectatorsAllowed: true,
  spectatorsCanTalk: true,
  spectatorsSeeEverything: false,
  onlyRegistered: false,
  gameTypeNames: [],
  gameTypeIds: [],
})

export function sanitizeCreateGamePrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const maxPlayers = Number(src.maxPlayers)
  const startingLife = Number(src.startingLife)
  const gameTypeNames = Array.isArray(src.gameTypeNames)
    ? [...new Set(src.gameTypeNames.map((n) => String(n || '').trim()).filter(Boolean))]
    : []
  const gameTypeIds = Array.isArray(src.gameTypeIds)
    ? [...new Set(src.gameTypeIds.map((id) => Number(id)).filter((id) => Number.isFinite(id)))]
    : []
  return {
    maxPlayers:
      Number.isFinite(maxPlayers) && maxPlayers >= 1
        ? Math.min(8, Math.max(1, Math.round(maxPlayers)))
        : DEFAULT_CREATE_GAME_PREFS.maxPlayers,
    startingLife:
      Number.isFinite(startingLife) && startingLife >= 1
        ? Math.min(999, Math.max(1, Math.round(startingLife)))
        : DEFAULT_CREATE_GAME_PREFS.startingLife,
    password: typeof src.password === 'string' ? src.password : DEFAULT_CREATE_GAME_PREFS.password,
    spectatorsAllowed:
      typeof src.spectatorsAllowed === 'boolean'
        ? src.spectatorsAllowed
        : DEFAULT_CREATE_GAME_PREFS.spectatorsAllowed,
    spectatorsCanTalk:
      typeof src.spectatorsCanTalk === 'boolean'
        ? src.spectatorsCanTalk
        : DEFAULT_CREATE_GAME_PREFS.spectatorsCanTalk,
    spectatorsSeeEverything:
      typeof src.spectatorsSeeEverything === 'boolean'
        ? src.spectatorsSeeEverything
        : DEFAULT_CREATE_GAME_PREFS.spectatorsSeeEverything,
    onlyRegistered:
      typeof src.onlyRegistered === 'boolean' ? src.onlyRegistered : DEFAULT_CREATE_GAME_PREFS.onlyRegistered,
    gameTypeNames,
    gameTypeIds,
  }
}

function readStoredCreateGamePrefs(storage) {
  if (!storage) return null
  try {
    const raw = storage.getItem(CREATE_GAME_STORAGE_KEY)
    if (!raw) return null
    return sanitizeCreateGamePrefs(JSON.parse(raw))
  } catch {
    return null
  }
}

export function loadCreateGamePrefs(storage) {
  return readStoredCreateGamePrefs(storage) || sanitizeCreateGamePrefs(DEFAULT_CREATE_GAME_PREFS)
}

export function saveCreateGamePrefs(storage, prefs) {
  const clean = sanitizeCreateGamePrefs(prefs)
  if (storage) {
    try {
      storage.setItem(CREATE_GAME_STORAGE_KEY, JSON.stringify(clean))
    } catch {}
  }
  return clean
}

export function selectedGameTypeIds(roomTypes, prefs) {
  const types = Array.isArray(roomTypes) ? roomTypes : []
  const clean = sanitizeCreateGamePrefs(prefs)
  if (clean.gameTypeNames.length) {
    const wantedNames = new Set(clean.gameTypeNames.map((n) => n.toLowerCase()))
    return new Set(
      types
        .filter((t) =>
          wantedNames.has(
            String(t?.name || '')
              .trim()
              .toLowerCase(),
          ),
        )
        .map((t) => Number(t.id)),
    )
  }
  if (clean.gameTypeIds.length) {
    const wantedIds = new Set(clean.gameTypeIds)
    return new Set(types.filter((t) => wantedIds.has(Number(t?.id))).map((t) => Number(t.id)))
  }
  return new Set()
}

export function createLobby({
  el,
  toast,
  onEnterGame,
  onLeaveLive,
  onStateChange,
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
}) {
  const api = globalThis.window?.trice?.server
  if (!api) return { openConnect: () => {}, openLobby: () => {}, state: () => ({}), refreshPreGame: () => {} }
  const isWeb = Boolean(globalThis.window?.trice?.isWeb)

  if (isWeb) {
    const tabBar = el('tabStandalone')?.closest('.segmented')
    if (tabBar) tabBar.hidden = true
    el('paneCompanion').hidden = true
    const tcpOpt = el('serverTransport')?.querySelector('option[value="tcp"]')
    if (tcpOpt) tcpOpt.remove()
    el('rememberSecretWrap').title =
      'Store a secure login verifier in this browser and stay signed in across page loads (never saves your plaintext password)'
  }

  let serverState = {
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
  let profileData = {
    presets: [],
    saved: [],
    lastProfileId: 'rooster-ranges',
    autoReconnectProfileId: '',
    canSaveSecrets: false,
  }
  let authMode = 'login' // 'login' | 'register' | 'activate'
  let activeTab = 'standalone' // 'standalone' | 'companion'
  let pendingJoin = null // { roomId, gameId, spectator, title }
  let lastChatCount = 0
  let lastMotdRaw = ''
  let lastUsersKey = ''
  let lastUsersRoomId = null
  let activePane = 'games'
  const seenChatCounts = new Map()
  let lastCreateGamePrefs = loadCreateGamePrefs(storage)
  let formInitialized = false
  let connectGeneration = 0
  let silentAutoReconnect = false

  const LOBBY_TAB_IDS = {
    games: 'lobbyTabGames',
    rooms: 'lobbyTabRooms',
    chat: 'lobbyTabChat',
    players: 'lobbyTabPlayers',
    info: 'lobbyTabInfo',
  }

  function isCompactViewport() {
    return Boolean(globalThis.window?.matchMedia?.('(max-width: 860px), (max-height: 560px)')?.matches)
  }

  function updateConnectAdvanced({ autoCollapse = false } = {}) {
    const details = el('connectAdvanced')
    const summary = el('connectAdvancedSummary')
    const host = String(el('serverHost').value || '').trim()
    const port = String(el('serverPort').value || '').trim()
    const transport = String(el('serverTransport').value || 'auto')
    if (host) {
      const suffix = transport !== 'auto' ? ` · ${transport.toUpperCase()}` : ''
      summary.textContent = `Connection details · ${host}${port ? ':' + port : ''}${suffix}`
    } else {
      summary.textContent = 'Connection details'
    }
    if (autoCollapse) {
      const isCustom = el('serverPreset').value === '__custom__' || !host
      details.open = isCustom || !isCompactViewport()
    }
  }

  function setLobbyPane(pane) {
    const next = LOBBY_PANES.includes(pane) ? pane : 'games'
    activePane = next
    el('lobby').dataset.pane = next
    for (const key of LOBBY_PANES) {
      el(LOBBY_TAB_IDS[key]).setAttribute('aria-selected', String(key === next))
    }
    if (next === 'chat') {
      const active = currentRoom()
      if (active?.joined) {
        seenChatCounts.set(active.id, (active.chat || []).length)
      }
      el('lobbyChatUnread').hidden = true
      el('lobbyChatUnread').textContent = ''
      const log = el('chatLog')
      log.scrollTop = log.scrollHeight
    }
  }

  const MOTD_TAGS = new Set([
    'B',
    'STRONG',
    'I',
    'EM',
    'U',
    'BR',
    'P',
    'DIV',
    'CENTER',
    'SPAN',
    'UL',
    'OL',
    'LI',
    'HR',
    'SMALL',
    'H1',
    'H2',
    'H3',
    'H4',
    'A',
  ])
  const DROP_SUBTREE = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE'])

  function sanitizeMotd(raw) {
    const frag = document.createDocumentFragment()
    if (!raw) return frag
    const hasMarkup = /<[a-z!/][^>]*>/i.test(raw)
    if (!hasMarkup) {
      const lines = raw.split(/\r?\n/)
      lines.forEach((line, i) => {
        if (i) frag.append(document.createElement('br'))
        frag.append(document.createTextNode(line))
      })
      return frag
    }
    const doc = new DOMParser().parseFromString(raw, 'text/html')
    const walk = (node, out) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          out.append(document.createTextNode(child.textContent))
          continue
        }
        if (child.nodeType !== Node.ELEMENT_NODE) continue
        const tag = child.tagName.toUpperCase()
        if (DROP_SUBTREE.has(tag)) continue
        if (!MOTD_TAGS.has(tag)) {
          walk(child, out)
          continue
        }
        if (tag === 'A') {
          const href = child.getAttribute('href') || ''
          let validUrl = null
          try {
            const parsed = new URL(href)
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') validUrl = parsed.toString()
          } catch {}
          if (validUrl) {
            const a = document.createElement('a')
            a.href = validUrl
            a.title = validUrl
            a.rel = 'noopener noreferrer'
            a.onclick = (e) => {
              e.preventDefault()
              window.trice?.openExternal?.(validUrl)
            }
            walk(child, a)
            out.append(a)
          } else {
            walk(child, out)
          }
          continue
        }
        const clean = document.createElement(tag.toLowerCase())
        walk(child, clean)
        out.append(clean)
      }
    }
    walk(doc.body, frag)
    return frag
  }

  function setTab(tab) {
    const next = isWeb ? 'standalone' : tab
    activeTab = next
    el('tabStandalone').setAttribute('aria-selected', String(next === 'standalone'))
    el('tabCompanion').setAttribute('aria-selected', String(next === 'companion'))
    el('paneStandalone').hidden = next !== 'standalone'
    el('paneCompanion').hidden = next !== 'companion'
  }

  function setAuthMode(mode) {
    authMode = mode
    el('registerFields').hidden = mode !== 'register'
    el('activateFields').hidden = mode !== 'activate'
    el('passwordField').hidden = mode === 'activate'
    el('rememberRow').hidden = mode !== 'login'
    el('modeLogin').hidden = mode === 'login'
    el('modeRegister').hidden = mode === 'register'
    el('modeActivate').hidden = mode === 'activate'
    el('serverPass').setAttribute(
      'autocomplete',
      mode === 'register' ? 'new-password' : mode === 'activate' ? 'off' : 'current-password',
    )
    el('serverSubmit').textContent =
      mode === 'register'
        ? 'Create account & sign in'
        : mode === 'activate'
          ? 'Activate & sign in'
          : 'Sign in to server'
    el('serverError').textContent = ''
  }

  function findMatchingSavedProfile(host, port, username) {
    const cleanHost = String(host || '')
      .trim()
      .toLowerCase()
    const cleanPort = Number(port) || (isWeb ? 443 : 4747)
    const cleanUser = String(username || '')
      .trim()
      .toLowerCase()
    if (!cleanHost) return null
    return (
      profileData.saved.find(
        (p) =>
          String(p.host || '').toLowerCase() === cleanHost &&
          Number(p.port) === cleanPort &&
          String(p.username || '')
            .trim()
            .toLowerCase() === cleanUser,
      ) || null
    )
  }

  function updatePasswordPlaceholder() {
    const matched = findMatchingSavedProfile(
      el('serverHost').value,
      el('serverPort').value,
      el('serverUser').value,
    )
    el('serverPass').placeholder = matched?.hasSecret
      ? 'Saved login stored (leave blank to reuse)'
      : 'Blank for guest'
    return matched
  }

  function populatePresets(selectId = null, { preserveInputs = false, forceClearPassword = false } = {}) {
    const select = el('serverPreset')
    const current = selectId ?? select.value ?? profileData.lastProfileId
    const frag = document.createDocumentFragment()

    if (profileData.saved.length) {
      const grp = document.createElement('optgroup')
      grp.label = 'Saved profiles'
      for (const p of profileData.saved) {
        const label = p.username ? `${p.name} (${p.username})` : p.name
        grp.append(new Option(label, p.id))
      }
      frag.append(grp)
    }

    const pub = document.createElement('optgroup')
    pub.label = 'Public servers'
    for (const p of profileData.presets) {
      pub.append(new Option(`${p.name} · ${p.location}`, p.id))
    }
    frag.append(pub)

    frag.append(new Option('Custom server…', '__custom__'))
    select.replaceChildren(frag)

    const allIds = [
      ...profileData.saved.map((p) => p.id),
      ...profileData.presets.map((p) => p.id),
      '__custom__',
    ]
    select.value = allIds.includes(current) ? current : allIds[0]
    applyPresetSelection(select.value, { preserveInputs, forceClearPassword })
  }

  function applyPresetSelection(id, { preserveInputs = false, forceClearPassword = false } = {}) {
    const saved = profileData.saved.find((p) => p.id === id)
    const preset = profileData.presets.find((p) => p.id === id)
    el('deleteProfile').hidden = !saved

    const currentHost = String(el('serverHost').value || '').trim()
    const currentPort = Number(el('serverPort').value) || 0
    const currentUser = String(el('serverUser').value || '').trim()
    const defaultRemember = Boolean(profileData.canSaveSecrets)

    if (preserveInputs) {
      if (saved) {
        if (!currentHost) {
          el('serverHost').value = saved.host
          el('serverPort').value = saved.port
          el('serverTransport').value = saved.transport || 'auto'
        }
        if (!currentUser && saved.username) el('serverUser').value = saved.username
        if (!formInitialized) el('rememberSecret').checked = Boolean(saved.rememberSecret)
      } else if (preset) {
        if (!currentHost) {
          el('serverHost').value = preset.host
          el('serverPort').value = preset.port
          el('serverTransport').value = 'auto'
        }
        if (!formInitialized) el('rememberSecret').checked = defaultRemember
      } else if (!formInitialized) {
        if (!currentHost) {
          el('serverHost').value = ''
          el('serverPort').value = isWeb ? 443 : 4747
          el('serverTransport').value = 'auto'
        }
        el('rememberSecret').checked = defaultRemember
      }
      formInitialized = true
      updatePasswordPlaceholder()
      updateConnectAdvanced({ autoCollapse: true })
      return
    }

    if (saved) {
      const sameTarget =
        currentHost.toLowerCase() === String(saved.host || '').toLowerCase() &&
        currentPort === Number(saved.port) &&
        currentUser.toLowerCase() === String(saved.username || '').toLowerCase()
      el('serverHost').value = saved.host
      el('serverPort').value = saved.port
      el('serverTransport').value = saved.transport || 'auto'
      el('serverUser').value = saved.username || ''
      if (forceClearPassword || !sameTarget) el('serverPass').value = ''
      el('rememberSecret').checked = Boolean(saved.rememberSecret)
      formInitialized = true
      updatePasswordPlaceholder()
      updateConnectAdvanced({ autoCollapse: true })
      return
    }
    if (preset) {
      const sameTarget =
        currentHost.toLowerCase() === String(preset.host || '').toLowerCase() &&
        currentPort === Number(preset.port)
      el('serverHost').value = preset.host
      el('serverPort').value = preset.port
      el('serverTransport').value = 'auto'
      if (forceClearPassword || !sameTarget) el('serverPass').value = ''
      el('rememberSecret').checked = defaultRemember
    } else {
      el('serverHost').value = ''
      el('serverPort').value = isWeb ? 443 : 4747
      el('serverTransport').value = 'auto'
      if (forceClearPassword || currentHost) el('serverPass').value = ''
      el('rememberSecret').checked = defaultRemember
    }
    formInitialized = true
    updatePasswordPlaceholder()
    updateConnectAdvanced({ autoCollapse: true })
  }

  async function storeBrowserCredential({ username, password, host }) {
    if (!isWeb || !username || !password) return
    const creds = globalThis.navigator?.credentials
    const PasswordCred = globalThis.window?.PasswordCredential || globalThis.PasswordCredential
    if (!creds?.store || typeof PasswordCred !== 'function') return
    try {
      const cred = new PasswordCred({
        id: username,
        password,
        name: host ? `${username} (${host})` : username,
      })
      await creds.store(cred)
    } catch {}
  }

  async function trySilentBrowserCredential() {
    if (!isWeb || serverState.connected || authMode !== 'login') return
    if (el('serverPass').value) return
    if (updatePasswordPlaceholder()?.hasSecret) return
    const creds = globalThis.navigator?.credentials
    if (!creds?.get) return
    try {
      const cred = await creds.get({ password: true, mediation: 'silent' })
      if (!cred || cred.type !== 'password' || !cred.password) return
      if (!el('connect').open || serverState.connected || authMode !== 'login' || el('serverPass').value)
        return
      const currentUser = el('serverUser').value.trim()
      if (currentUser && cred.id && currentUser.toLowerCase() !== String(cred.id).toLowerCase()) return
      if (!currentUser && cred.id) el('serverUser').value = cred.id
      el('serverPass').value = cred.password
      updatePasswordPlaceholder()
    } catch {}
  }

  async function tryAutoReconnect(target) {
    if (!target || serverState.connected) return
    const gen = ++connectGeneration
    silentAutoReconnect = true
    try {
      const res = await api.connect({
        host: target.host,
        port: target.port,
        transport: target.transport,
        username: target.username,
        password: '',
        profileId: target.id,
        name: target.name,
        saveProfile: true,
        rememberSecret: true,
        autoReconnect: true,
      })
      if (gen !== connectGeneration) return
      if (res.profiles) {
        profileData = res.profiles
        populatePresets(profileData.lastProfileId, { preserveInputs: true })
      }
      if (res.state) onServerState(res.state)
      if (res.ok) {
        toast(`Reconnected to ${res.state?.server?.name || target.host}`)
      } else if (!el('connect').open) {
        el('serverError').textContent = ''
      }
    } finally {
      if (gen === connectGeneration) silentAutoReconnect = false
    }
  }

  function currentRoom() {
    return (
      serverState.rooms.find((r) => r.id === serverState.activeRoomId) ||
      serverState.rooms.find((r) => r.joined) ||
      null
    )
  }

  function renderConnect() {
    const connected = serverState.connected
    const busy = ['connecting', 'identifying', 'authenticating', 'registering', 'activating'].includes(
      serverState.status,
    )
    el('serverConnectedCard').hidden = !connected
    el('authForm').hidden = connected
    el('rememberSecretWrap').hidden = !profileData.canSaveSecrets

    if (connected) {
      const s = serverState.server || {}
      el('connectedServerTitle').textContent = s.name || s.host || 'Cockatrice Server'
      el('connectedUserNote').textContent =
        `Signed in as ${serverState.user?.name || 'Player'} via ${(s.transport || 'tcp').toUpperCase()} (${s.host}:${s.port})`
    } else {
      el('serverSubmit').disabled = busy
      el('serverSubmit').textContent = busy
        ? {
            connecting: 'Connecting…',
            identifying: 'Negotiating protocol…',
            authenticating: 'Signing in…',
            registering: 'Registering…',
            activating: 'Activating…',
          }[serverState.status]
        : authMode === 'register'
          ? 'Create account & sign in'
          : authMode === 'activate'
            ? 'Activate & sign in'
            : 'Sign in to server'
      if (serverState.error && !(silentAutoReconnect && !el('connect').open)) {
        el('serverError').textContent = serverState.error
      }
    }

    if (serverState.needsActivation && !connected && authMode !== 'activate') {
      const a = serverState.needsActivation
      el('serverHost').value = a.host || el('serverHost').value
      el('serverPort').value = a.port || el('serverPort').value
      el('serverUser').value = a.username || el('serverUser').value
      setAuthMode('activate')
      if (serverState.error && !(silentAutoReconnect && !el('connect').open)) {
        el('serverError').textContent = serverState.error
      }
    }
  }

  function renderNav() {
    const btn = el('lobbyBtn')
    btn.hidden = !serverState.connected
    if (serverState.connected) {
      const count = serverState.joinedGames.length
      el('lobbyBtnText').textContent = count ? `Lobby · ${count}` : 'Lobby'
      const host = serverState.server?.name || serverState.server?.host || 'server'
      btn.title = count
        ? `Server lobby (${host} · ${count} active ${count === 1 ? 'table' : 'tables'})`
        : `Server lobby (${host}) — rooms, tables, and chat`
    }
  }

  function renderLobby() {
    if (!serverState.connected) {
      lastUsersKey = ''
      lastUsersRoomId = null
      seenChatCounts.clear()
      setLobbyPane('games')
      if (el('lobby').open) el('lobby').close()
      if (el('createGameDialog').open) el('createGameDialog').close()
      if (el('joinPassDialog').open) el('joinPassDialog').close()
      return
    }
    const s = serverState.server || {}
    const metaText = `${s.host}:${s.port} · ${(s.transport || 'tcp').toUpperCase()}${s.version ? ' · ' + s.version : ''}`
    const titleText = s.name || s.host || 'Cockatrice Server'
    const userText = serverState.user?.name || 'Player'
    const pingText = serverState.latencyMs != null ? `${serverState.latencyMs} ms` : ''
    el('lobbyMeta').textContent = metaText
    el('lobbyTitle').textContent = titleText
    el('lobbyUserPill').textContent = userText
    el('lobbyPingPill').hidden = serverState.latencyMs == null
    if (pingText) el('lobbyPingPill').textContent = pingText

    el('lobbyInfoTitle').textContent = titleText
    el('lobbyInfoMeta').textContent = metaText
    el('lobbyInfoUser').textContent = userText
    el('lobbyInfoPing').hidden = serverState.latencyMs == null
    if (pingText) el('lobbyInfoPing').textContent = pingText

    const motdRaw = s.message || ''
    el('lobbyMotd').hidden = !motdRaw
    if (motdRaw !== lastMotdRaw) {
      lastMotdRaw = motdRaw
      el('lobbyMotd').replaceChildren(sanitizeMotd(motdRaw))
    }

    // Active joined games bar
    const joinedBar = el('joinedGamesBar')
    joinedBar.hidden = !serverState.joinedGames.length
    if (serverState.joinedGames.length) {
      joinedBar.replaceChildren()
      const label = document.createElement('span')
      const g = serverState.joinedGames[serverState.joinedGames.length - 1]
      label.textContent = `Seated in ${g.description}${g.spectator ? ' (Spectating)' : ''}`
      const goBtn = document.createElement('button')
      goBtn.type = 'button'
      goBtn.className = 'action primary small-btn'
      goBtn.textContent = 'Go to 3D table'
      goBtn.onclick = () => {
        el('lobby').close()
        onEnterGame(g.key)
      }
      const leaveBtn = document.createElement('button')
      leaveBtn.type = 'button'
      leaveBtn.className = 'action danger'
      leaveBtn.textContent = 'Leave game'
      leaveBtn.onclick = () => leaveGame(g.id)
      joinedBar.append(label, goBtn, leaveBtn)
    }

    // Rooms sidebar
    const roomList = el('roomList')
    roomList.replaceChildren()
    el('lobbyRoomsCount').hidden = !serverState.rooms.length
    el('lobbyRoomsCount').textContent = serverState.rooms.length ? String(serverState.rooms.length) : ''
    if (!serverState.rooms.length) {
      const empty = document.createElement('div')
      empty.className = 'empty-state'
      empty.textContent = 'Loading rooms…'
      roomList.append(empty)
    }
    for (const room of serverState.rooms) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'room-btn'
      btn.setAttribute('aria-current', String(room.id === serverState.activeRoomId))
      const title = document.createElement('strong')
      if (room.joined) {
        const dot = document.createElement('i')
        dot.className = 'dot'
        title.append(dot)
      }
      title.append(document.createTextNode(room.name))
      const meta = document.createElement('span')
      meta.textContent = `${room.playerCount} players · ${room.gameCount} games`
      btn.append(title, meta)
      btn.onclick = () => {
        if (room.id === serverState.activeRoomId && room.joined) {
          if (activePane === 'rooms') setLobbyPane('games')
          return
        }
        selectRoom(room.id)
      }
      roomList.append(btn)
    }

    const active = currentRoom()
    const roomChip = el('lobbyRoomChip')
    if (active) {
      roomChip.hidden = false
      roomChip.textContent = `${active.name} ▾`
    } else if (serverState.rooms.length) {
      roomChip.hidden = false
      roomChip.textContent = 'Rooms ▾'
    } else {
      roomChip.hidden = true
      roomChip.textContent = ''
    }
    el('openCreateGame').disabled = !active?.joined
    el('openCreateGame').title = active?.joined
      ? `Host a new table in ${active.name}`
      : 'Select a room first to create a game'

    // Users list
    const usersEl = el('roomUsers')
    const roomUsers = active?.joined ? active.users || [] : []
    el('roomUsersTitle').textContent = active?.joined ? `Players (${roomUsers.length})` : 'Players'
    el('lobbyPlayersCount').hidden = !active?.joined || !roomUsers.length
    el('lobbyPlayersCount').textContent = active?.joined && roomUsers.length ? String(roomUsers.length) : ''
    if (active?.joined) {
      const sorted = roomUsers
        .filter((u) => u?.name)
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.name.localeCompare(b.name),
        )
      const selfLower = String(serverState.user?.name || '').toLowerCase()
      const usersKey = `${active.id}\0${selfLower}\0${sorted.map((u) => u.name).join('\0')}`
      if (usersKey !== lastUsersKey) {
        const sameRoom = active.id === lastUsersRoomId
        const prevScrollTop = sameRoom ? usersEl.scrollTop : 0
        lastUsersKey = usersKey
        lastUsersRoomId = active.id
        const frag = document.createDocumentFragment()
        for (const u of sorted) {
          const row = document.createElement('div')
          row.className = selfLower && u.name.toLowerCase() === selfLower ? 'user-row self' : 'user-row'
          row.textContent = u.name
          frag.append(row)
        }
        usersEl.replaceChildren(frag)
        usersEl.scrollTop = prevScrollTop
      }
    } else if (lastUsersKey !== '') {
      lastUsersKey = ''
      lastUsersRoomId = null
      usersEl.replaceChildren()
      usersEl.scrollTop = 0
    }

    // Games list
    renderGames(active)

    // Room chat
    el('chatTitle').textContent = active?.joined ? `${active.name} chat` : 'Room chat'
    el('chatInput').disabled = !active?.joined
    const log = el('chatLog')
    const messages = active?.chat || []
    if (active?.joined) {
      if (
        !seenChatCounts.has(active.id) ||
        activePane === 'chat' ||
        messages.length < seenChatCounts.get(active.id)
      ) {
        seenChatCounts.set(active.id, messages.length)
      }
      const unread = Math.max(0, messages.length - (seenChatCounts.get(active.id) || 0))
      el('lobbyChatUnread').hidden = unread === 0
      el('lobbyChatUnread').textContent = unread > 99 ? '99+' : unread ? String(unread) : ''
    } else {
      el('lobbyChatUnread').hidden = true
      el('lobbyChatUnread').textContent = ''
    }
    const shouldScroll =
      log.scrollHeight - log.scrollTop - log.clientHeight < 48 || messages.length !== lastChatCount
    lastChatCount = messages.length
    log.replaceChildren()
    for (const m of messages) {
      const line = document.createElement('div')
      line.className = 'chat-line' + (m.type === 'Welcome' ? ' welcome' : '')
      if (m.name) {
        const who = document.createElement('strong')
        who.textContent = m.name
        line.append(who)
      }
      line.append(document.createTextNode(m.message))
      log.append(line)
    }
    if (shouldScroll) log.scrollTop = log.scrollHeight
  }

  function renderGames(active = currentRoom()) {
    const list = el('gameList')
    list.replaceChildren()
    if (!active || !active.joined) {
      el('lobbyGamesCount').hidden = true
      el('lobbyGamesCount').textContent = ''
      el('lobbyGamesSummary').textContent = ''
      const empty = document.createElement('div')
      empty.className = 'empty-state'
      const msg = document.createElement('p')
      msg.textContent = 'Select a room to view open games.'
      const pickBtn = document.createElement('button')
      pickBtn.type = 'button'
      pickBtn.className = 'action lobby-empty-rooms-btn'
      pickBtn.textContent = 'Browse rooms'
      pickBtn.onclick = () => setLobbyPane('rooms')
      empty.append(msg, pickBtn)
      list.append(empty)
      return
    }
    const query = el('gameFilter').value.trim().toLowerCase()
    const openOnly = el('openGamesOnly').checked
    const typeNames = new Map((active.gameTypes || []).map((t) => [t.id, t.name]))

    const openTotal = active.games.filter((g) => !g.started && g.playerCount < g.maxPlayers).length
    const games = active.games.filter((g) => {
      if (openOnly && (g.started || g.playerCount >= g.maxPlayers)) return false
      if (!query) return true
      return (
        g.description.toLowerCase().includes(query) ||
        g.creator.toLowerCase().includes(query) ||
        g.host.toLowerCase().includes(query)
      )
    })

    el('lobbyGamesCount').hidden = !active.games.length
    el('lobbyGamesCount').textContent = active.games.length ? String(games.length) : ''
    el('lobbyGamesSummary').textContent = !active.games.length
      ? 'No games yet'
      : query || openOnly
        ? `${games.length} of ${active.games.length} games`
        : `${openTotal} open · ${active.games.length} total`

    if (!games.length) {
      const empty = document.createElement('div')
      empty.className = 'empty-state'
      empty.textContent = active.games.length
        ? 'No games match your filter.'
        : 'No active games in this room yet. Click Create game to start one.'
      list.append(empty)
      return
    }

    for (const g of games) {
      const row = document.createElement('div')
      row.className = 'game-row'
      const meta = document.createElement('div')
      meta.className = 'game-meta'

      const title = document.createElement('div')
      title.className = 'game-title'
      title.textContent = g.description || `Game #${g.id}`

      const sub = document.createElement('div')
      sub.className = 'game-sub'
      const seats = document.createElement('span')
      seats.textContent = `${g.playerCount}/${g.maxPlayers} players · Host: ${g.host || 'Unknown'}`
      sub.append(seats)

      const stateBadge = document.createElement('span')
      stateBadge.className = 'badge' + (!g.started && g.playerCount < g.maxPlayers ? ' open' : '')
      stateBadge.textContent = g.started ? 'In play' : g.playerCount >= g.maxPlayers ? 'Full' : 'Open'
      sub.append(stateBadge)

      if (g.withPassword) {
        const lock = document.createElement('span')
        lock.className = 'badge lock'
        lock.textContent = 'Password'
        sub.append(lock)
      }
      for (const tid of g.gameTypes.slice(0, 3)) {
        const name = typeNames.get(tid)
        if (!name) continue
        const b = document.createElement('span')
        b.className = 'badge'
        b.textContent = name
        sub.append(b)
      }
      meta.append(title, sub)

      const actions = document.createElement('div')
      actions.className = 'game-actions'
      const alreadyIn = serverState.joinedGames.some((j) => j.id === g.id)

      if (alreadyIn) {
        const go = document.createElement('button')
        go.type = 'button'
        go.className = 'action primary small-btn'
        go.textContent = 'Open table'
        go.onclick = () => {
          el('lobby').close()
          onEnterGame('standalone-' + g.id)
        }
        actions.append(go)
      } else {
        if (!g.started && g.playerCount < g.maxPlayers) {
          const joinBtn = document.createElement('button')
          joinBtn.type = 'button'
          joinBtn.className = 'action primary small-btn'
          joinBtn.textContent = 'Join'
          if (g.withPassword) joinBtn.title = 'Password required to join this table'
          joinBtn.onclick = () => requestJoinGame(active.id, g, false)
          actions.append(joinBtn)
        }
        if (g.spectatorsAllowed) {
          const watchBtn = document.createElement('button')
          watchBtn.type = 'button'
          watchBtn.className = 'action'
          watchBtn.textContent = 'Spectate'
          watchBtn.title =
            g.withPassword && g.spectatorsNeedPassword
              ? 'Password required to spectate'
              : 'Watch this table in read-only mode'
          watchBtn.onclick = () => requestJoinGame(active.id, g, true)
          actions.append(watchBtn)
        }
      }
      row.append(meta, actions)
      list.append(row)
    }
  }

  async function selectRoom(roomId) {
    el('lobbyNotice').textContent = ''
    const res = await api.joinRoom(roomId)
    if (!res.ok) el('lobbyNotice').textContent = res.error
    else {
      onServerState(res.state)
      if (activePane === 'rooms') setLobbyPane('games')
    }
  }

  async function requestJoinGame(roomId, g, spectator) {
    el('lobbyNotice').textContent = ''
    const needsPass = g.withPassword && (!spectator || g.spectatorsNeedPassword)
    if (needsPass) {
      pendingJoin = { roomId, gameId: g.id, spectator, title: g.description || `Game #${g.id}` }
      el('jpTitle').textContent = spectator
        ? `Spectate · ${pendingJoin.title}`
        : `Join · ${pendingJoin.title}`
      el('jpPassword').value = ''
      el('jpError').textContent = ''
      el('joinPassDialog').showModal()
      el('jpPassword').focus()
      return
    }
    const res = await api.joinGame(roomId, g.id, { spectator })
    if (!res.ok) {
      el('lobbyNotice').textContent = res.error
      return
    }
    onServerState(res.state)
    el('lobby').close()
    onEnterGame('standalone-' + g.id)
  }

  async function leaveGame(gameId) {
    const res = await api.leaveGame(gameId)
    if (!res.ok) toast(res.error)
    else {
      onServerState(res.state)
      toast('Left server game')
      if (!res.state.joinedGames.length) onLeaveLive()
    }
  }

  function onServerState(next) {
    const wasConnected = serverState.connected
    const prevCount = serverState.joinedGames.length
    serverState = next
    renderNav()
    renderConnect()
    renderLobby()
    onStateChange?.(next)
    if (wasConnected && !next.connected) {
      toast(next.error || 'Disconnected from server')
      onLeaveLive()
    } else if (next.joinedGames.length > prevCount) {
      const latest = next.joinedGames[next.joinedGames.length - 1]
      if (latest) onEnterGame(latest.key)
    }
  }

  // --- Wire DOM events ---
  el('tabStandalone').onclick = () => setTab('standalone')
  el('tabCompanion').onclick = () => setTab('companion')
  el('modeLogin').onclick = () => setAuthMode('login')
  el('modeRegister').onclick = () => setAuthMode('register')
  el('modeActivate').onclick = () => setAuthMode('activate')

  el('serverPreset').onchange = () => applyPresetSelection(el('serverPreset').value)
  el('serverHost').oninput = el('serverPort').oninput = () => {
    updatePasswordPlaceholder()
    updateConnectAdvanced()
  }
  el('serverTransport').onchange = () => updateConnectAdvanced()
  el('serverUser').oninput = () => updatePasswordPlaceholder()
  el('serverHost').oninvalid = el('serverPort').oninvalid = () => {
    el('connectAdvanced').open = true
  }
  el('saveProfile').onchange = () => {
    if (!el('saveProfile').checked) el('rememberSecret').checked = false
  }
  el('rememberSecret').onchange = () => {
    if (el('rememberSecret').checked) el('saveProfile').checked = true
  }

  el('deleteProfile').onclick = async () => {
    const id = el('serverPreset').value
    const res = await api.deleteProfile(id)
    if (res.ok && res.profiles) {
      profileData = res.profiles
      populatePresets(null, { forceClearPassword: true })
      toast('Saved profile removed')
    }
  }

  el('authForm').onsubmit = async (e) => {
    e.preventDefault()
    connectGeneration++
    silentAutoReconnect = false
    el('serverError').textContent = ''
    const host = el('serverHost').value.trim()
    const port = Number(el('serverPort').value) || (isWeb ? 443 : 4747)
    const transport = el('serverTransport').value
    const username = el('serverUser').value.trim()
    const password = el('serverPass').value
    const selectedId = el('serverPreset').value
    const selectedSaved = profileData.saved.find((p) => p.id === selectedId)
    const matchedSaved =
      (selectedSaved &&
      String(selectedSaved.host || '').toLowerCase() === host.toLowerCase() &&
      Number(selectedSaved.port) === port &&
      String(selectedSaved.username || '')
        .trim()
        .toLowerCase() === username.toLowerCase()
        ? selectedSaved
        : findMatchingSavedProfile(host, port, username)) || null
    const preset = profileData.presets.find((p) => p.id === selectedId)

    let res
    if (authMode === 'register') {
      res = await api.register({
        host,
        port,
        transport,
        username,
        password,
        email: el('serverEmail').value.trim(),
        realName: el('serverRealName').value.trim(),
        country: el('serverCountry').value.trim(),
      })
    } else if (authMode === 'activate') {
      res = await api.activate({
        host,
        port,
        transport,
        username,
        password,
        token: el('serverToken').value.trim(),
      })
    } else {
      res = await api.connect({
        host,
        port,
        transport,
        username,
        password,
        profileId: matchedSaved ? matchedSaved.id : null,
        name: matchedSaved?.name || preset?.name || host,
        saveProfile: el('saveProfile').checked,
        rememberSecret: el('rememberSecret').checked,
      })
    }

    if (res.profiles) {
      profileData = res.profiles
      populatePresets(profileData.lastProfileId, { preserveInputs: true })
    }
    if (res.state) onServerState(res.state)
    if (!res.ok) {
      el('serverError').textContent = res.error || 'Could not connect.'
      return
    }
    if (res.needsActivation) {
      setAuthMode('activate')
      el('serverError').textContent = 'Account created. Enter the activation token sent to your email.'
      return
    }
    void storeBrowserCredential({ username, password, host })
    el('connect').close()
    setLobbyPane('games')
    el('lobby').showModal()
    toast(`Connected to ${res.state?.server?.name || host}`)
  }

  function showLobby() {
    setLobbyPane('games')
    renderLobby()
    el('lobby').showModal()
  }

  el('openLobbyFromConnect').onclick = () => {
    el('connect').close()
    showLobby()
  }
  async function disconnect() {
    connectGeneration++
    silentAutoReconnect = false
    if (isWeb) {
      try {
        await globalThis.navigator?.credentials?.preventSilentAccess?.()
      } catch {}
    }
    const res = await api.disconnect()
    if (res.profiles) {
      profileData = res.profiles
      populatePresets(profileData.lastProfileId, { preserveInputs: true })
    }
    if (res.state) onServerState(res.state)
    if (el('lobby').open) el('lobby').close()
  }
  async function refreshRooms() {
    el('lobbyNotice').textContent = ''
    const res = await api.listRooms()
    if (!res.ok) el('lobbyNotice').textContent = res.error
    else onServerState(res.state)
  }
  el('disconnectFromConnect').onclick =
    el('lobbyDisconnect').onclick =
    el('lobbyInfoDisconnect').onclick =
      disconnect
  el('lobbyBtn').onclick = showLobby
  el('lobbyRefresh').onclick = el('lobbyInfoRefresh').onclick = refreshRooms
  el('lobbyRoomChip').onclick = () => setLobbyPane(activePane === 'rooms' ? 'games' : 'rooms')
  for (const pane of LOBBY_PANES) {
    const tabBtn = el(LOBBY_TAB_IDS[pane])
    tabBtn.onclick = () => setLobbyPane(pane)
    tabBtn.onkeydown = (e) => {
      const idx = LOBBY_PANES.indexOf(pane)
      let nextIdx = -1
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % LOBBY_PANES.length
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
        nextIdx = (idx - 1 + LOBBY_PANES.length) % LOBBY_PANES.length
      else if (e.key === 'Home') nextIdx = 0
      else if (e.key === 'End') nextIdx = LOBBY_PANES.length - 1
      if (nextIdx < 0) return
      e.preventDefault?.()
      const nextPane = LOBBY_PANES[nextIdx]
      setLobbyPane(nextPane)
      el(LOBBY_TAB_IDS[nextPane]).focus()
    }
  }

  el('gameFilter').oninput = () => renderGames()
  el('openGamesOnly').onchange = () => renderGames()

  el('chatForm').onsubmit = async (e) => {
    e.preventDefault()
    const active = currentRoom()
    const msg = el('chatInput').value.trim()
    if (!active?.joined || !msg) return
    el('chatInput').value = ''
    const res = await api.sayRoom(active.id, msg)
    if (!res.ok) el('lobbyNotice').textContent = res.error
  }

  el('openCreateGame').onclick = () => {
    const active = currentRoom()
    if (!active?.joined) return
    const stored = readStoredCreateGamePrefs(storage)
    if (stored) lastCreateGamePrefs = stored
    const prefs = lastCreateGamePrefs
    el('createGameError').textContent = ''
    el('cgDesc').value = ''
    el('cgMaxPlayers').value = String(prefs.maxPlayers)
    el('cgLife').value = String(prefs.startingLife)
    el('cgPassword').value = prefs.password
    el('cgSpectators').checked = prefs.spectatorsAllowed
    el('cgSpecChat').checked = prefs.spectatorsCanTalk
    el('cgSpecSee').checked = prefs.spectatorsSeeEverything
    el('cgOnlyReg').checked = prefs.onlyRegistered
    const types = active.gameTypes || []
    const checkedTypes = selectedGameTypeIds(types, prefs)
    if (!stored && !checkedTypes.size) {
      const commander = types.find((t) => /^(commander|edh|commander\s*\/\s*edh)$/i.test(t.name.trim()))
      if (commander) checkedTypes.add(Number(commander.id))
    }
    el('cgTypesWrap').hidden = !types.length
    el('cgTypes').replaceChildren(
      ...types.map((t) => {
        const label = document.createElement('label')
        label.className = 'check'
        const cb = document.createElement('input')
        cb.type = 'checkbox'
        cb.value = String(t.id)
        cb.dataset.name = t.name || ''
        cb.checked = checkedTypes.has(Number(t.id))
        label.append(cb, document.createTextNode(t.name))
        return label
      }),
    )
    el('createGameDialog').showModal()
    el('cgDesc').focus()
  }

  el('createGameForm').onsubmit = async (e) => {
    e.preventDefault()
    const active = currentRoom()
    if (!active?.joined) return
    el('createGameError').textContent = ''
    el('cgSubmit').disabled = true
    try {
      const checkedInputs = [...el('cgTypes').querySelectorAll('input:checked')]
      const gameTypeIds = checkedInputs.map((i) => Number(i.value))
      const maxPlayers = Number(el('cgMaxPlayers').value) || 4
      const startingLife = Number(el('cgLife').value) || 40
      const password = el('cgPassword').value
      const spectatorsAllowed = el('cgSpectators').checked
      const spectatorsCanTalk = el('cgSpecChat').checked
      const spectatorsSeeEverything = el('cgSpecSee').checked
      const onlyRegistered = el('cgOnlyReg').checked
      const res = await api.createGame(active.id, {
        description: el('cgDesc').value.trim(),
        maxPlayers,
        startingLife,
        password,
        spectatorsAllowed,
        spectatorsCanTalk,
        spectatorsSeeEverything,
        onlyRegistered,
        gameTypeIds,
      })
      if (!res.ok) {
        el('createGameError').textContent = res.error
        return
      }
      const hasRoomTypes = (active.gameTypes || []).length > 0
      lastCreateGamePrefs = saveCreateGamePrefs(storage, {
        maxPlayers,
        startingLife,
        password,
        spectatorsAllowed,
        spectatorsCanTalk,
        spectatorsSeeEverything,
        onlyRegistered,
        gameTypeNames: hasRoomTypes
          ? checkedInputs.map((i) => i.dataset.name || '').filter(Boolean)
          : lastCreateGamePrefs.gameTypeNames,
        gameTypeIds: hasRoomTypes ? gameTypeIds : lastCreateGamePrefs.gameTypeIds,
      })
      onServerState(res.state)
      el('createGameDialog').close()
      el('lobby').close()
      toast('Game created')
    } finally {
      el('cgSubmit').disabled = false
    }
  }

  el('joinPassForm').onsubmit = async (e) => {
    e.preventDefault()
    if (!pendingJoin) return
    el('jpError').textContent = ''
    el('jpSubmit').disabled = true
    try {
      const res = await api.joinGame(pendingJoin.roomId, pendingJoin.gameId, {
        password: el('jpPassword').value,
        spectator: pendingJoin.spectator,
      })
      if (!res.ok) {
        el('jpError').textContent = res.error
        return
      }
      onServerState(res.state)
      el('joinPassDialog').close()
      el('lobby').close()
      onEnterGame('standalone-' + pendingJoin.gameId)
      pendingJoin = null
    } finally {
      el('jpSubmit').disabled = false
    }
  }

  api.onState((state) => onServerState(state))

  async function init() {
    const [profiles, state] = await Promise.all([api.profiles(), api.state()])
    profileData = profiles
    populatePresets(profiles.lastProfileId, { preserveInputs: true })
    onServerState(state)
    if (!state.connected && state.status === 'disconnected' && profiles.autoReconnectProfileId) {
      const target = profiles.saved.find((p) => p.id === profiles.autoReconnectProfileId)
      if (target && target.rememberSecret && (target.hasSecret || target.guest)) {
        void tryAutoReconnect(target)
      }
    }
  }

  return {
    init,
    state: () => serverState,
    openConnect: async (tab = 'standalone') => {
      const [profiles, state] = await Promise.all([api.profiles(), api.state()])
      profileData = profiles
      const selectId = formInitialized
        ? el('serverPreset').value || profiles.lastProfileId
        : profiles.lastProfileId
      populatePresets(selectId, { preserveInputs: true })
      onServerState(state)
      if (!state.error) el('serverError').textContent = ''
      setTab(tab)
      updateConnectAdvanced({ autoCollapse: true })
      el('connect').showModal()
      if (!state.connected && activeTab === 'standalone' && authMode === 'login') {
        void trySilentBrowserCredential()
        const matched = updatePasswordPlaceholder()
        if (!el('serverUser').value.trim()) el('serverUser').focus()
        else if (!el('serverPass').value && !matched?.hasSecret) el('serverPass').focus()
      }
    },
    openLobby: showLobby,
    setLobbyPane,
    activePane: () => activePane,
    leaveGame,
    disconnect,
    selectDeck: (gameId, xml) => api.selectDeck(gameId, xml),
    readyStart: (gameId, ready, forceStart = false) => api.readyStart(gameId, ready, forceStart),
  }
}
