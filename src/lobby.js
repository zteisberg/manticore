// Standalone Cockatrice auth menus and server lobby controller.

export const CREATE_GAME_STORAGE_KEY = 'manticore:createGameDefaults'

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
  let profileData = { presets: [], saved: [], lastProfileId: 'rooster-ranges', canSaveSecrets: false }
  let authMode = 'login' // 'login' | 'register' | 'activate'
  let activeTab = 'standalone' // 'standalone' | 'companion'
  let pendingJoin = null // { roomId, gameId, spectator, title }
  let lastChatCount = 0
  let lastMotdRaw = ''
  let lastCreateGamePrefs = loadCreateGamePrefs(storage)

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
    el('serverSubmit').textContent =
      mode === 'register'
        ? 'Create account & sign in'
        : mode === 'activate'
          ? 'Activate & sign in'
          : 'Sign in to server'
    el('serverError').textContent = ''
  }

  function populatePresets(selectId = null) {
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
    applyPresetSelection(select.value)
  }

  function applyPresetSelection(id) {
    const saved = profileData.saved.find((p) => p.id === id)
    const preset = profileData.presets.find((p) => p.id === id)
    el('deleteProfile').hidden = !saved
    if (saved) {
      el('serverHost').value = saved.host
      el('serverPort').value = saved.port
      el('serverTransport').value = saved.transport || 'auto'
      el('serverUser').value = saved.username || ''
      el('serverPass').value = ''
      el('serverPass').placeholder = saved.hasSecret
        ? 'Saved login stored (leave blank to reuse)'
        : 'Blank for guest'
      el('rememberSecret').checked = Boolean(saved.rememberSecret)
      return
    }
    el('serverPass').placeholder = 'Blank for guest'
    if (preset) {
      el('serverHost').value = preset.host
      el('serverPort').value = preset.port
      el('serverTransport').value = 'auto'
      el('rememberSecret').checked = false
    } else {
      el('serverHost').value = ''
      el('serverPort').value = isWeb ? 443 : 4747
      el('serverTransport').value = 'auto'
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
      if (serverState.error) el('serverError').textContent = serverState.error
    }

    if (serverState.needsActivation && !connected && authMode !== 'activate') {
      const a = serverState.needsActivation
      el('serverHost').value = a.host || el('serverHost').value
      el('serverPort').value = a.port || el('serverPort').value
      el('serverUser').value = a.username || el('serverUser').value
      setAuthMode('activate')
      if (serverState.error) el('serverError').textContent = serverState.error
    }
  }

  function renderNav() {
    const btn = el('lobbyBtn')
    btn.hidden = !serverState.connected
    if (serverState.connected) {
      const count = serverState.joinedGames.length
      el('lobbyBtnText').textContent = count ? `Lobby · ${count}` : 'Lobby'
    }
  }

  function renderLobby() {
    if (!serverState.connected) {
      if (el('lobby').open) el('lobby').close()
      if (el('createGameDialog').open) el('createGameDialog').close()
      if (el('joinPassDialog').open) el('joinPassDialog').close()
      return
    }
    const s = serverState.server || {}
    el('lobbyMeta').textContent =
      `${s.host}:${s.port} · ${(s.transport || 'tcp').toUpperCase()}${s.version ? ' · ' + s.version : ''}`
    el('lobbyTitle').textContent = s.name || s.host || 'Cockatrice Server'
    el('lobbyUserPill').textContent = serverState.user?.name || 'Player'
    el('lobbyPingPill').hidden = serverState.latencyMs == null
    if (serverState.latencyMs != null) el('lobbyPingPill').textContent = `${serverState.latencyMs} ms`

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
      btn.onclick = () => selectRoom(room.id)
      roomList.append(btn)
    }

    const active = currentRoom()
    el('openCreateGame').disabled = !active?.joined

    // Users list
    const usersEl = el('roomUsers')
    usersEl.replaceChildren()
    el('roomUsersTitle').textContent = active?.joined ? `Players (${active.users.length})` : 'Players'
    if (active?.joined) {
      const sorted = active.users.slice().sort((a, b) => a.name.localeCompare(b.name))
      for (const u of sorted.slice(0, 200)) {
        const row = document.createElement('div')
        row.className = 'user-row'
        row.textContent = u.name
        usersEl.append(row)
      }
    }

    // Games list
    renderGames(active)

    // Room chat
    el('chatTitle').textContent = active?.joined ? `${active.name} chat` : 'Room chat'
    el('chatInput').disabled = !active?.joined
    const log = el('chatLog')
    const messages = active?.chat || []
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
      const empty = document.createElement('div')
      empty.className = 'empty-state'
      empty.textContent = 'Select a room on the left to view open games.'
      list.append(empty)
      return
    }
    const query = el('gameFilter').value.trim().toLowerCase()
    const openOnly = el('openGamesOnly').checked
    const typeNames = new Map((active.gameTypes || []).map((t) => [t.id, t.name]))

    const games = active.games.filter((g) => {
      if (openOnly && (g.started || g.playerCount >= g.maxPlayers)) return false
      if (!query) return true
      return (
        g.description.toLowerCase().includes(query) ||
        g.creator.toLowerCase().includes(query) ||
        g.host.toLowerCase().includes(query)
      )
    })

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
          joinBtn.onclick = () => requestJoinGame(active.id, g, false)
          actions.append(joinBtn)
        }
        if (g.spectatorsAllowed) {
          const watchBtn = document.createElement('button')
          watchBtn.type = 'button'
          watchBtn.className = 'action'
          watchBtn.textContent = 'Spectate'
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
    else onServerState(res.state)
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

  el('deleteProfile').onclick = async () => {
    const id = el('serverPreset').value
    const res = await api.deleteProfile(id)
    if (res.ok && res.profiles) {
      profileData = res.profiles
      populatePresets()
      toast('Saved profile removed')
    }
  }

  el('authForm').onsubmit = async (e) => {
    e.preventDefault()
    el('serverError').textContent = ''
    const host = el('serverHost').value.trim()
    const port = Number(el('serverPort').value) || 4747
    const transport = el('serverTransport').value
    const username = el('serverUser').value.trim()
    const password = el('serverPass').value
    const selectedId = el('serverPreset').value
    const savedProfile = profileData.saved.find((p) => p.id === selectedId)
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
        profileId: savedProfile ? savedProfile.id : null,
        name: savedProfile?.name || preset?.name || host,
        saveProfile: el('saveProfile').checked,
        rememberSecret: el('rememberSecret').checked,
      })
    }

    if (res.profiles) {
      profileData = res.profiles
      populatePresets(profileData.lastProfileId)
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
    el('connect').close()
    el('lobby').showModal()
    toast(`Connected to ${res.state?.server?.name || host}`)
  }

  el('openLobbyFromConnect').onclick = () => {
    el('connect').close()
    renderLobby()
    el('lobby').showModal()
  }
  el('disconnectFromConnect').onclick = el('lobbyDisconnect').onclick = async () => {
    const res = await api.disconnect()
    if (res.state) onServerState(res.state)
    if (el('lobby').open) el('lobby').close()
  }
  el('lobbyBtn').onclick = () => {
    renderLobby()
    el('lobby').showModal()
  }
  el('lobbyRefresh').onclick = async () => {
    el('lobbyNotice').textContent = ''
    const res = await api.listRooms()
    if (!res.ok) el('lobbyNotice').textContent = res.error
    else onServerState(res.state)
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
    populatePresets(profiles.lastProfileId)
    onServerState(state)
  }

  return {
    init,
    state: () => serverState,
    openConnect: async (tab = 'standalone') => {
      const [profiles, state] = await Promise.all([api.profiles(), api.state()])
      profileData = profiles
      populatePresets(profiles.lastProfileId)
      onServerState(state)
      setTab(tab)
      el('connect').showModal()
    },
    openLobby: () => {
      renderLobby()
      el('lobby').showModal()
    },
    leaveGame,
    disconnect: async () => {
      const res = await api.disconnect()
      if (res.state) onServerState(res.state)
      if (el('lobby').open) el('lobby').close()
    },
    selectDeck: (gameId, xml) => api.selectDeck(gameId, xml),
    readyStart: (gameId, ready, forceStart = false) => api.readyStart(gameId, ready, forceStart),
  }
}
