// Standalone Cockatrice v14 client (TCP + WebSocket) for auth, lobby, and two-way games.
const net = require('node:net')
const { EventEmitter } = require('node:events')
const { encode, decode, Enums, ResponseCodeNames } = require('./proto.cjs')
const auth = require('./auth.cjs')

const { MessageType, ResponseCode } = Enums
const MAX_FRAME_BYTES = 32 * 1024 * 1024
const WS_PORTS = new Set([80, 443, 4748, 8080])

const RESPONSE_ERRORS = {
  [ResponseCode.RespNotConnected]: 'Not connected to the server.',
  [ResponseCode.RespNotInRoom]: 'You are not in that room.',
  [ResponseCode.RespInternalError]: 'The server encountered an internal error.',
  [ResponseCode.RespInvalidCommand]: 'Command not supported by this server.',
  [ResponseCode.RespInvalidData]: 'The server rejected the submitted data.',
  [ResponseCode.RespNameNotFound]: 'User or target not found.',
  [ResponseCode.RespLoginNeeded]: 'This server requires you to log in.',
  [ResponseCode.RespFunctionNotAllowed]: 'Action not allowed on this server.',
  [ResponseCode.RespGameNotStarted]: 'The game has not started yet.',
  [ResponseCode.RespGameFull]: 'That game is already full.',
  [ResponseCode.RespContextError]: 'Game or room context mismatch.',
  [ResponseCode.RespWrongPassword]: 'Incorrect password.',
  [ResponseCode.RespSpectatorsNotAllowed]: 'Spectators are not allowed in this game.',
  [ResponseCode.RespOnlyBuddies]: 'Only buddies of the host can join this game.',
  [ResponseCode.RespUserLevelTooLow]: 'Your account level is too low for this action.',
  [ResponseCode.RespInIgnoreList]: 'You are on that user’s ignore list.',
  [ResponseCode.RespWouldOverwriteOldSession]: 'This account is already logged in elsewhere.',
  [ResponseCode.RespChatFlood]: 'Sending messages too quickly. Slow down a moment.',
  [ResponseCode.RespUserIsBanned]: 'This account is banned on this server.',
  [ResponseCode.RespAccessDenied]: 'Access denied.',
  [ResponseCode.RespUsernameInvalid]: 'Username is invalid.',
  [ResponseCode.RespRegistrationRequired]: 'This server requires a registered account.',
  [ResponseCode.RespUserAlreadyExists]: 'That username is already registered.',
  [ResponseCode.RespEmailRequiredToRegister]: 'An email address is required to register here.',
  [ResponseCode.RespTooManyRequests]: 'Too many requests. Please wait a moment.',
  [ResponseCode.RespPasswordTooShort]: 'Password is too short for this server.',
  [ResponseCode.RespAccountNotActivated]: 'Account is not activated yet. Enter your activation token.',
  [ResponseCode.RespRegistrationDisabled]: 'Account registration is disabled on this server.',
  [ResponseCode.RespRegistrationFailed]: 'Account registration failed.',
  [ResponseCode.RespActivationFailed]: 'Invalid activation token.',
  [ResponseCode.RespClientIdRequired]: 'Server requires a client ID.',
  [ResponseCode.RespClientUpdateRequired]: 'Server rejected client capabilities or authentication.',
  [ResponseCode.RespServerFull]: 'This server is currently full.',
  [ResponseCode.RespEmailBlackListed]: 'That email address is not accepted by this server.',
  [ResponseCode.RespPasswordChangeRequired]: 'This server requires a password change before logging in.',
}

function describeResponseError(code, reasonStr = '', missingFeatures = []) {
  if (reasonStr) return reasonStr
  if (code === ResponseCode.RespClientUpdateRequired && missingFeatures.length) {
    return 'Server requires unsupported features: ' + missingFeatures.join(', ')
  }
  return RESPONSE_ERRORS[code] || `Server error (${ResponseCodeNames[code] || code}).`
}

function resolveTransport(port, transport = 'auto') {
  if (transport === 'tcp' || transport === 'ws' || transport === 'wss') return transport
  if (port === 443) return 'wss'
  if (WS_PORTS.has(port)) return 'ws'
  return 'tcp'
}

class StandaloneClient extends EventEmitter {
  constructor(options = {}) {
    super()
    this.baseClientId = options.baseClientId || auth.generateBaseClientId()
    this.pingIntervalMs = options.pingIntervalMs ?? 15000
    this.commandTimeoutMs = options.commandTimeoutMs ?? 15000
    this.resetSessionState()
  }

  resetSessionState() {
    this.status = 'disconnected'
    this.mode = null
    this.credentials = null
    this.transport = null
    this.socket = null
    this.ws = null
    this.buffer = Buffer.alloc(0)
    this.handshakeStarted = false
    this.skipBytes = 0
    this.nextCmdId = 1
    this.pending = new Map()
    this.pingTimer = null
    this.latencyMs = null
    this.server = null
    this.user = null
    this.rooms = new Map()
    this.activeRoomId = null
    this.games = new Map()
    this.lastError = ''
    this.needsActivation = null
    this.derivedVerifier = ''
    this.passwordNeedsMigration = false
  }

  snapshot() {
    const rooms = [...this.rooms.values()]
      .sort((a, b) => a.id - b.id)
      .map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        gameCount: r.joined ? r.games.size : r.gameCount,
        playerCount: r.joined ? r.users.size : r.playerCount,
        autoJoin: r.autoJoin,
        joined: r.joined,
        gameTypes: r.gameTypes,
        users: r.joined ? [...r.users.values()].map((u) => ({ name: u.name, level: u.user_level || 0 })) : [],
        games: r.joined
          ? [...r.games.values()]
              .filter((g) => !g.closed)
              .sort((a, b) => Number(!!a.started) - Number(!!b.started) || b.game_id - a.game_id)
              .map((g) => ({
                id: g.game_id,
                roomId: g.room_id ?? r.id,
                description: g.description || '',
                creator: g.creator_info?.name || g.host_info?.name || '',
                host: g.host_info?.name || g.creator_info?.name || '',
                playerCount: g.player_count || 0,
                maxPlayers: g.max_players || 2,
                spectatorsCount: g.spectators_count || 0,
                withPassword: !!g.with_password,
                spectatorsAllowed: !!g.spectators_allowed,
                spectatorsNeedPassword: !!g.spectators_need_password,
                onlyRegistered: !!g.only_registered,
                onlyBuddies: !!g.only_buddies,
                started: !!g.started,
                gameTypes: g.game_types || [],
              }))
          : [],
        chat: r.chat.slice(-120),
      }))
    const joinedGames = [...this.games.values()].map((g) => ({ ...g }))
    return {
      status: this.status,
      connected: this.status === 'connected',
      server: this.server ? { ...this.server } : null,
      user: this.user ? { ...this.user } : null,
      latencyMs: this.latencyMs,
      activeRoomId: this.activeRoomId,
      rooms,
      joinedGames,
      error: this.lastError,
      needsActivation: this.needsActivation ? { ...this.needsActivation } : null,
    }
  }

  emitState() {
    this.emit('state', this.snapshot())
  }

  setStatus(status, error = '') {
    this.status = status
    if (error !== undefined) this.lastError = error
    this.emitState()
  }

  openConnection({ host, port, transport = 'auto', mode, credentials }) {
    this.disconnect('', false)
    const cleanHost = String(host || '').trim()
    const cleanPort = Number(port) || 4747
    if (!cleanHost) {
      this.setStatus('disconnected', 'Enter a server host.')
      return Promise.reject(new Error('Enter a server host.'))
    }
    if (!Number.isInteger(cleanPort) || cleanPort < 1 || cleanPort > 65535) {
      this.setStatus('disconnected', 'Port must be between 1 and 65535.')
      return Promise.reject(new Error('Port must be between 1 and 65535.'))
    }

    this.mode = mode
    this.credentials = { ...credentials, host: cleanHost, port: cleanPort, transport }
    this.transport = resolveTransport(cleanPort, transport)
    this.server = {
      host: cleanHost,
      port: cleanPort,
      transport: this.transport,
      name: cleanHost,
      version: '',
      protocolVersion: null,
      supportsPasswordHash: false,
      supportsChallengeResponse: false,
      message: '',
    }
    this.lastError = ''
    this.needsActivation = null
    this.setStatus('connecting', '')

    return new Promise((resolve, reject) => {
      this._authResolve = resolve
      this._authReject = reject
      if (this.transport === 'tcp') this.openTcp(cleanHost, cleanPort)
      else this.openWebSocket(cleanHost, cleanPort, this.transport)
    })
  }

  settleAuth(ok, payload) {
    const resolve = this._authResolve
    const reject = this._authReject
    this._authResolve = null
    this._authReject = null
    if (ok) resolve?.(payload)
    else reject?.(payload instanceof Error ? payload : new Error(String(payload || 'Connection failed')))
  }

  connect({ host, port = 4747, username, password = '', storedVerifier = '', transport = 'auto' }) {
    const cleanUser = String(username || '').trim()
    if (!cleanUser) {
      this.setStatus('disconnected', 'Enter a player name.')
      return Promise.reject(new Error('Enter a player name.'))
    }
    return this.openConnection({
      host,
      port,
      transport,
      mode: 'login',
      credentials: {
        username: cleanUser,
        password: String(password || ''),
        storedVerifier: String(storedVerifier || ''),
      },
    })
  }

  register({
    host,
    port = 4747,
    username,
    password = '',
    email = '',
    country = '',
    realName = '',
    transport = 'auto',
  }) {
    const cleanUser = String(username || '').trim()
    if (!cleanUser) {
      this.setStatus('disconnected', 'Enter a username to register.')
      return Promise.reject(new Error('Enter a username to register.'))
    }
    return this.openConnection({
      host,
      port,
      transport,
      mode: 'register',
      credentials: {
        username: cleanUser,
        password: String(password || ''),
        email: String(email || '').trim(),
        country: String(country || '').trim(),
        realName: String(realName || '').trim(),
      },
    })
  }

  activate({ host, port = 4747, username, password = '', token = '', transport = 'auto' }) {
    const cleanToken = String(token || '').trim()
    if (!cleanToken) {
      this.setStatus('disconnected', 'Enter the activation token.')
      return Promise.reject(new Error('Enter the activation token.'))
    }
    return this.openConnection({
      host,
      port,
      transport,
      mode: 'activate',
      credentials: {
        username: String(username || '').trim(),
        password: String(password || ''),
        token: cleanToken,
      },
    })
  }

  openTcp(host, port) {
    const socket = net.createConnection({ host, port })
    socket.setNoDelay(true)
    this.socket = socket

    socket.on('connect', () => {
      if (this.socket !== socket) return
      // Cockatrice v14 TCP handshake quirk: send empty CommandContainer (0-byte payload)
      // and consume cmd_id 0 before real commands.
      this.nextCmdId = 1
      this.writeRaw(Buffer.alloc(0))
      this.setStatus('identifying', '')
    })

    socket.on('data', (chunk) => {
      if (this.socket !== socket) return
      this.onTcpData(chunk)
    })

    socket.on('error', (err) => {
      if (this.socket !== socket) return
      const msg = `Connection error: ${err.message || err.code || 'unknown error'}`
      this.disconnect(msg)
      this.settleAuth(false, new Error(msg))
    })

    socket.on('close', () => {
      if (this.socket !== socket) return
      const wasActive = this.status !== 'disconnected'
      const msg = this.lastError || (wasActive ? 'Disconnected from server.' : '')
      this.disconnect(msg)
      this.settleAuth(false, new Error(msg || 'Connection closed.'))
    })
  }

  openWebSocket(host, port, scheme) {
    const url = `${scheme}://${host}:${port}/servatrice`
    const WS = globalThis.WebSocket
    if (!WS) {
      const msg = 'WebSocket client is unavailable in this runtime.'
      this.disconnect(msg)
      this.settleAuth(false, new Error(msg))
      return
    }
    let ws
    try {
      ws = new WS(url)
    } catch (err) {
      const msg = `WebSocket error: ${err.message}`
      this.disconnect(msg)
      this.settleAuth(false, new Error(msg))
      return
    }
    ws.binaryType = 'arraybuffer'
    this.ws = ws

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return
      this.nextCmdId = 1
      this.setStatus('identifying', '')
    })

    ws.addEventListener('message', (event) => {
      if (this.ws !== ws) return
      const data = event.data
      const buf = Buffer.isBuffer(data)
        ? data
        : data instanceof ArrayBuffer
          ? Buffer.from(data)
          : ArrayBuffer.isView(data)
            ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
            : null
      if (buf) this.handleServerBytes(buf)
    })

    ws.addEventListener('error', () => {
      if (this.ws !== ws) return
      const msg = `Unable to connect to ${url}.`
      this.disconnect(msg)
      this.settleAuth(false, new Error(msg))
    })

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return
      const wasActive = this.status !== 'disconnected'
      const msg = this.lastError || (wasActive ? 'Server closed the WebSocket connection.' : '')
      this.disconnect(msg)
      this.settleAuth(false, new Error(msg || 'Connection closed.'))
    })
  }

  onTcpData(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : Buffer.from(chunk)
    let offset = 0

    while (offset < this.buffer.length) {
      if (this.skipBytes > 0) {
        const take = Math.min(this.skipBytes, this.buffer.length - offset)
        this.skipBytes -= take
        offset += take
        continue
      }
      if (!this.handshakeStarted) {
        if (this.buffer.length - offset < 4) break
        this.handshakeStarted = true
        if (this.buffer.toString('ascii', offset, offset + 4) === '<?xm') {
          this.skipBytes = 60
          continue
        }
      }
      if (this.buffer.length - offset < 4) break
      const length = this.buffer.readUInt32BE(offset)
      if (length > MAX_FRAME_BYTES) {
        const msg = 'Server sent an oversized frame.'
        this.disconnect(msg)
        this.settleAuth(false, new Error(msg))
        return
      }
      if (this.buffer.length - offset < 4 + length) break
      const payload = this.buffer.subarray(offset + 4, offset + 4 + length)
      offset += 4 + length
      this.handleServerBytes(payload)
      if (!this.socket) return
    }

    if (offset > 0) {
      this.buffer = offset >= this.buffer.length ? Buffer.alloc(0) : Buffer.from(this.buffer.subarray(offset))
    }
  }

  writeRaw(payload) {
    if (this.socket && !this.socket.destroyed) {
      const header = Buffer.allocUnsafe(4)
      header.writeUInt32BE(payload.length, 0)
      this.socket.write(payload.length ? Buffer.concat([header, payload]) : header)
      return true
    }
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(payload)
      return true
    }
    return false
  }

  sendContainer(container) {
    const cmdId = this.nextCmdId++
    const bytes = encode('CommandContainer', { cmd_id: cmdId, ...container })
    return new Promise((resolve, reject) => {
      if (!this.writeRaw(bytes)) {
        reject(new Error('Not connected to the server.'))
        return
      }
      const startedAt = Date.now()
      const timer = setTimeout(() => {
        this.pending.delete(cmdId)
        reject(new Error('Server command timed out.'))
      }, this.commandTimeoutMs)
      this.pending.set(cmdId, { resolve, reject, timer, startedAt })
    })
  }

  sendSessionCommand(cmd) {
    return this.sendContainer({ session_command: [cmd] })
  }

  sendRoomCommand(roomId, cmd) {
    return this.sendContainer({ room_id: roomId, room_command: [cmd] })
  }

  sendGameCommand(gameId, cmd) {
    return this.sendContainer({ game_id: gameId, game_command: [cmd] })
  }

  handleServerBytes(payload) {
    let msg
    try {
      msg = decode('ServerMessage', payload)
    } catch {
      return
    }
    switch (msg.message_type) {
      case MessageType.RESPONSE:
        if (msg.response) this.handleResponse(msg.response)
        break
      case MessageType.SESSION_EVENT:
        if (msg.session_event) this.handleSessionEvent(msg.session_event)
        break
      case MessageType.ROOM_EVENT:
        if (msg.room_event) this.handleRoomEvent(msg.room_event)
        break
      case MessageType.GAME_EVENT_CONTAINER:
        if (msg.game_event_container) this.handleGameEventContainer(msg.game_event_container)
        break
    }
  }

  handleResponse(response) {
    const cmdId = Number(response.cmd_id)
    const entry = this.pending.get(cmdId)
    if (!entry) return
    this.pending.delete(cmdId)
    clearTimeout(entry.timer)
    this.latencyMs = Math.max(0, Date.now() - entry.startedAt)
    entry.resolve(response)
  }

  handleSessionEvent(ev) {
    if (ev.server_identification) {
      this.onServerIdentification(ev.server_identification)
    }
    if (ev.server_message) {
      if (this.server) this.server.message = ev.server_message.message || ''
      this.emitState()
    }
    if (ev.connection_closed) {
      const reason =
        ev.connection_closed.reason_str || ev.connection_closed.reason || 'Connection closed by server.'
      this.disconnect(String(reason))
      this.settleAuth(false, new Error(String(reason)))
    }
    if (ev.list_rooms) {
      this.onListRooms(ev.list_rooms)
    }
    if (ev.game_joined) {
      this.onGameJoined(ev.game_joined)
    }
  }

  async onServerIdentification(info) {
    if (!this.server) return
    this.server.name = info.server_name || this.server.host
    this.server.version = info.server_version || ''
    this.server.protocolVersion = info.protocol_version ?? 0
    this.server.supportsPasswordHash = Boolean((info.server_options || 0) & 1)
    this.server.supportsChallengeResponse = Boolean(info.supports_challenge_response)

    if (this.server.protocolVersion !== auth.PROTOCOL_VERSION) {
      const msg = `Incompatible server protocol v${this.server.protocolVersion} (expected v${auth.PROTOCOL_VERSION}).`
      this.disconnect(msg)
      this.settleAuth(false, new Error(msg))
      return
    }

    try {
      if (this.mode === 'register') await this.performRegister()
      else if (this.mode === 'activate') await this.performActivate()
      else await this.performLogin()
    } catch (err) {
      const msg = err?.message || 'Authentication failed.'
      if (this.status !== 'disconnected') this.disconnect(msg)
      this.settleAuth(false, new Error(msg))
    }
  }

  clientIdForHost() {
    return auth.computeClientId(this.baseClientId, this.server?.host || '')
  }

  buildLoginCommand(extra = {}) {
    return {
      login: {
        user_name: this.credentials.username,
        clientid: this.clientIdForHost(),
        clientver: auth.CLIENT_VERSION,
        clientfeatures: auth.DEFAULT_FEATURES,
        ...extra,
      },
    }
  }

  async performRegister() {
    this.setStatus('registering', '')
    const { username, password, email, country, realName } = this.credentials
    const cmd = {
      user_name: username,
      email,
      country,
      real_name: realName,
      clientid: this.clientIdForHost(),
    }
    if (password && this.server.supportsChallengeResponse) {
      const verifier = auth.generatePasswordVerifier(password)
      this.derivedVerifier = verifier
      cmd.hashed_password = verifier
    } else if (password && this.server.supportsPasswordHash) {
      const salt = auth.generateRandomSalt(16)
      cmd.hashed_password = auth.computeLegacyHash(password, salt)
    } else if (password) {
      cmd.password = password
    }

    const resp = await this.sendSessionCommand({ register: cmd })
    const reg = resp.register || {}
    if (resp.response_code === ResponseCode.RespRegistrationAccepted) {
      await this.performLogin()
      return
    }
    if (resp.response_code === ResponseCode.RespRegistrationAcceptedNeedsActivation) {
      const pending = {
        username,
        host: this.credentials.host,
        port: this.credentials.port,
        transport: this.credentials.transport,
      }
      this.disconnect('Registration accepted. Check your email for the activation token.', false)
      this.needsActivation = pending
      this.emitState()
      this.settleAuth(true, { needsActivation: true, state: this.snapshot() })
      return
    }
    throw new Error(describeResponseError(resp.response_code, reg.denied_reason_str))
  }

  async performActivate() {
    this.setStatus('activating', '')
    const resp = await this.sendSessionCommand({
      activate: {
        user_name: this.credentials.username,
        token: this.credentials.token,
        clientid: this.clientIdForHost(),
      },
    })
    if (resp.response_code !== ResponseCode.RespActivationAccepted) {
      throw new Error(describeResponseError(resp.response_code))
    }
    await this.performLogin()
  }

  async performLogin() {
    this.setStatus('authenticating', '')
    const { username, password, storedVerifier } = this.credentials
    let loginExtra = {}
    this.passwordNeedsMigration = false
    this.derivedVerifier = ''

    const hasSecret = Boolean(password || storedVerifier)
    if (hasSecret && (this.server.supportsChallengeResponse || this.server.supportsPasswordHash)) {
      const saltResp = await this.sendSessionCommand({
        request_password_salt: { user_name: username },
      })
      if (saltResp.response_code !== ResponseCode.RespOk) {
        throw new Error(describeResponseError(saltResp.response_code))
      }
      const s = saltResp.password_salt || {}
      const passwordSalt = s.password_salt || ''
      if (!passwordSalt) {
        // Unregistered/guest entry allowed by server without password.
        loginExtra = {}
      } else if (this.server.supportsChallengeResponse && s.nonce && s.nonce.length) {
        const parsedStored = auth.parsePasswordVerifier(storedVerifier)
        if (s.needs_migration && parsedStored.isValid) {
          throw new Error(
            'Server requested a legacy password downgrade while a saved scrypt login exists. Re-enter your password.',
          )
        }
        let key
        if (s.needs_migration) {
          if (!password)
            throw new Error('Account uses a legacy hash. Enter your password to upgrade and log in.')
          key = Buffer.from(auth.computeLegacyHash(password, passwordSalt), 'utf8')
        } else if (password) {
          const n = s.n || auth.SCRYPT_N
          const r = s.r || auth.SCRYPT_R
          const p = s.p || auth.SCRYPT_P
          if (!auth.costParamsAreSane(n, r, p)) {
            throw new Error('Server sent unsafe scrypt parameters; login aborted.')
          }
          const scryptSalt = s.scrypt_salt || passwordSalt
          key = auth.deriveScryptKey(password, Buffer.from(scryptSalt, 'base64'), n, r, p)
          this.derivedVerifier = `$scrypt$${n}$${r}$${p}$${scryptSalt}$${key.toString('base64')}`
        } else if (parsedStored.isValid) {
          key = parsedStored.verifier
        } else {
          throw new Error('Saved login verifier is unusable. Enter your password to sign in.')
        }
        this.passwordNeedsMigration = Boolean(s.needs_migration)
        loginExtra = { hashed_password: auth.computeChallengeResponse(key, s.nonce) }
      } else {
        if (!password) throw new Error('Enter your password to log in to this server.')
        loginExtra = { hashed_password: auth.computeLegacyHash(password, passwordSalt) }
      }
    } else if (password) {
      loginExtra = { password }
    }

    const resp = await this.sendSessionCommand(this.buildLoginCommand(loginExtra))
    const body = resp.login || {}
    if (resp.response_code !== ResponseCode.RespOk) {
      if (resp.response_code === ResponseCode.RespAccountNotActivated) {
        const pending = {
          username,
          host: this.credentials.host,
          port: this.credentials.port,
          transport: this.credentials.transport,
        }
        const msg = describeResponseError(resp.response_code, body.denied_reason_str)
        this.disconnect(msg, false)
        this.needsActivation = pending
        this.emitState()
        this.settleAuth(false, new Error(msg))
        return
      }
      if (
        resp.response_code === ResponseCode.RespClientUpdateRequired &&
        body.missing_features?.length === 1 &&
        body.missing_features[0] === 'challenge_response_auth' &&
        !password &&
        !storedVerifier
      ) {
        throw new Error('This server requires a password to log in.')
      }
      throw new Error(
        describeResponseError(resp.response_code, body.denied_reason_str, body.missing_features || []),
      )
    }

    const u = body.user_info || {}
    this.user = {
      name: u.name || username,
      userLevel: u.user_level || 0,
      id: u.id ?? -1,
      country: u.country || '',
      realName: u.real_name || '',
    }

    if (this.passwordNeedsMigration && password) {
      const upgraded = auth.generatePasswordVerifier(password)
      this.sendSessionCommand({ submit_password_verifier: { password_verifier: upgraded } })
        .then((r) => {
          if (r.response_code === ResponseCode.RespOk) {
            this.emit('verifier', {
              host: this.server.host,
              port: this.server.port,
              username: this.user.name,
              verifier: upgraded,
            })
          }
        })
        .catch(() => {})
    } else if (this.derivedVerifier) {
      this.emit('verifier', {
        host: this.server.host,
        port: this.server.port,
        username: this.user.name,
        verifier: this.derivedVerifier,
      })
      this.derivedVerifier = ''
    }

    this.startPing()
    this.setStatus('connected', '')
    this.settleAuth(true, { state: this.snapshot() })

    // Fetch rooms list right after login, matching Cockatrice client behavior.
    this.listRooms().catch(() => {})
  }

  startPing() {
    this.stopPing()
    if (!this.pingIntervalMs) return
    this.pingTimer = setInterval(() => {
      if (this.status !== 'connected') return
      this.sendSessionCommand({ ping: {} }).catch(() => {
        if (this.status === 'connected') this.disconnect('Server connection timed out.')
      })
    }, this.pingIntervalMs)
    if (this.pingTimer.unref) this.pingTimer.unref()
  }

  stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
  }

  ensureRoom(info) {
    const id = info.room_id
    let room = this.rooms.get(id)
    if (!room) {
      room = {
        id,
        name: info.name || `Room ${id}`,
        description: info.description || '',
        gameCount: info.game_count || 0,
        playerCount: info.player_count || 0,
        autoJoin: Boolean(info.auto_join),
        joined: false,
        users: new Map(),
        games: new Map(),
        gameTypes: [],
        chat: [],
      }
      this.rooms.set(id, room)
    } else {
      if (info.name) room.name = info.name
      if (info.description != null) room.description = info.description
      if (info.game_count != null) room.gameCount = info.game_count
      if (info.player_count != null) room.playerCount = info.player_count
      if (info.auto_join != null) room.autoJoin = Boolean(info.auto_join)
    }
    if (info.gametype_list) {
      room.gameTypes = info.gametype_list.map((t) => ({ id: t.game_type_id, name: t.description || '' }))
    }
    if (info.user_list) {
      room.users.clear()
      for (const u of info.user_list) if (u.name) room.users.set(u.name, u)
    }
    if (info.game_list) {
      room.games.clear()
      for (const g of info.game_list) {
        if (g.closed) continue
        room.games.set(g.game_id, g)
      }
    }
    return room
  }

  onListRooms(ev) {
    const autoJoinIds = []
    for (const info of ev.room_list || []) {
      const room = this.ensureRoom(info)
      if (room.autoJoin && !room.joined) autoJoinIds.push(room.id)
    }
    this.emitState()
    for (const roomId of autoJoinIds) {
      this.joinRoom(roomId).catch(() => {})
    }
  }

  handleRoomEvent(ev) {
    const room = this.rooms.get(ev.room_id)
    if (!room) return
    if (ev.list_games) {
      for (const g of ev.list_games.game_list || []) {
        if (g.closed) room.games.delete(g.game_id)
        else room.games.set(g.game_id, g)
      }
      room.gameCount = room.games.size
    }
    if (ev.join_room?.user_info?.name) {
      room.users.set(ev.join_room.user_info.name, ev.join_room.user_info)
      room.playerCount = room.users.size
    }
    if (ev.leave_room?.name) {
      room.users.delete(ev.leave_room.name)
      room.playerCount = room.users.size
    }
    if (ev.room_say) {
      room.chat.push({
        name: ev.room_say.name || '',
        message: ev.room_say.message || '',
        type: ev.room_say.message_type || 'UserMessage',
        time: ev.room_say.time_of || Date.now(),
      })
      if (room.chat.length > 200) room.chat.splice(0, room.chat.length - 200)
    }
    this.emitState()
  }

  onGameJoined(join) {
    const info = join.game_info || {}
    const id = info.game_id
    if (id == null) return
    const key = 'standalone-' + id
    const roomId = info.room_id ?? this.activeRoomId ?? -1
    const room = this.rooms.get(roomId)
    const typeIds = new Set((info.game_types || []).map(Number))
    const allTypes = [
      ...(room?.gameTypes || []),
      ...(join.game_types || []).map((t) => ({ id: t.game_type_id, name: t.description || '' })),
    ]
    const gameTypeNames = [...new Set(allTypes.filter((t) => typeIds.has(Number(t.id))).map((t) => t.name))]
    this.games.set(id, {
      id,
      key,
      roomId,
      description: info.description || `Game #${id}`,
      maxPlayers: info.max_players || 2,
      hostId: join.host_id ?? -1,
      playerId: join.player_id ?? -1,
      spectator: Boolean(join.spectator),
      judge: Boolean(join.judge),
      ready: false,
      deckLoaded: false,
      gameTypeNames,
    })
    this.emit('game-packet', { key, client: 'standalone', id, join, gameTypeNames, event: null })
    this.emitState()
  }

  handleGameEventContainer(event) {
    const id = event.game_id
    if (id == null) return
    const key = 'standalone-' + id
    const tracked = this.games.get(id)
    for (const ev of event.event_list || []) {
      if (ev['[Event_GameClosed.ext]'] || ev['[Event_Kicked.ext]']) {
        this.games.delete(id)
      } else if (ev['[Event_Leave.ext]'] && tracked && ev.player_id === tracked.playerId) {
        if (ev['[Event_Leave.ext]'].reason !== 'USER_DISCONNECTED') this.games.delete(id)
      } else if (ev['[Event_PlayerPropertiesChanged.ext]'] && tracked) {
        const props = ev['[Event_PlayerPropertiesChanged.ext]'].player_properties || {}
        const pid = props.player_id ?? ev.player_id
        if (pid === tracked.playerId) {
          if (props.ready_start != null) tracked.ready = Boolean(props.ready_start)
          if (props.deck_hash) tracked.deckLoaded = true
        }
      } else if (ev['[Event_GameStateChanged.ext]'] && tracked) {
        const st = ev['[Event_GameStateChanged.ext]']
        if (st.game_started) tracked.ready = false
        for (const item of st.player_list || []) {
          const props = item.properties || {}
          if (props.player_id === tracked.playerId) {
            if (props.ready_start != null) tracked.ready = Boolean(props.ready_start)
            if (props.deck_hash) tracked.deckLoaded = true
          }
        }
      }
    }
    this.emit('game-packet', { key, client: 'standalone', id, join: null, event })
    if (tracked !== this.games.get(id) || tracked) this.emitState()
  }

  async listRooms() {
    const resp = await this.sendSessionCommand({ list_rooms: {} })
    if (resp.response_code && resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    return this.snapshot()
  }

  async joinRoom(roomId) {
    const id = Number(roomId)
    const existing = this.rooms.get(id)
    if (existing?.joined) {
      this.activeRoomId = id
      this.emitState()
      return this.snapshot()
    }
    const resp = await this.sendSessionCommand({ join_room: { room_id: id } })
    if (resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    const info = resp.join_room?.room_info || { room_id: id }
    const room = this.ensureRoom(info)
    room.joined = true
    this.activeRoomId = room.id
    this.emitState()
    return this.snapshot()
  }

  async leaveRoom(roomId) {
    const id = Number(roomId)
    const resp = await this.sendRoomCommand(id, { leave_room: {} })
    if (resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    const room = this.rooms.get(id)
    if (room) {
      room.joined = false
      room.games.clear()
      room.users.clear()
    }
    if (this.activeRoomId === id) {
      const next = [...this.rooms.values()].find((r) => r.joined)
      this.activeRoomId = next ? next.id : null
    }
    this.emitState()
    return this.snapshot()
  }

  async sayRoom(roomId, message) {
    const text = String(message || '').trim()
    if (!text) return this.snapshot()
    const resp = await this.sendRoomCommand(Number(roomId), { room_say: { message: text } })
    if (resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    return this.snapshot()
  }

  async createGame(roomId, options = {}) {
    const resp = await this.sendRoomCommand(Number(roomId), {
      create_game: {
        description: String(options.description || '').trim(),
        password: String(options.password || ''),
        max_players: Math.min(8, Math.max(1, Number(options.maxPlayers) || 2)),
        only_buddies: Boolean(options.onlyBuddies),
        only_registered: Boolean(options.onlyRegistered),
        spectators_allowed: options.spectatorsAllowed !== false,
        spectators_need_password: Boolean(options.spectatorsNeedPassword),
        spectators_can_talk: options.spectatorsCanTalk !== false,
        spectators_see_everything: Boolean(options.spectatorsSeeEverything),
        game_type_ids: Array.isArray(options.gameTypeIds) ? options.gameTypeIds.map(Number) : [],
        starting_life_total: Math.max(1, Number(options.startingLife) || 40),
        share_decklists_on_load: Boolean(options.shareDecklists),
      },
    })
    if (resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    return this.snapshot()
  }

  async joinGame(roomId, gameId, options = {}) {
    const resp = await this.sendRoomCommand(Number(roomId), {
      join_game: {
        game_id: Number(gameId),
        password: String(options.password || ''),
        spectator: Boolean(options.spectator),
        override_restrictions: false,
        join_as_judge: false,
      },
    })
    if (resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    return this.snapshot()
  }

  async leaveGame(gameId) {
    const id = Number(gameId)
    const resp = await this.sendGameCommand(id, { leave_game: {} })
    if (resp.response_code !== ResponseCode.RespOk && resp.response_code !== ResponseCode.RespNotConnected) {
      throw new Error(describeResponseError(resp.response_code))
    }
    this.games.delete(id)
    this.emitState()
    return this.snapshot()
  }

  async selectDeck(gameId, deckXml) {
    const id = Number(gameId)
    const resp = await this.sendGameCommand(id, { deck_select: { deck: String(deckXml || '') } })
    if (resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    const g = this.games.get(id)
    if (g) g.deckLoaded = true
    this.emitState()
    return this.snapshot()
  }

  async readyStart(gameId, ready = true, forceStart = false) {
    const id = Number(gameId)
    const payload = { ready: Boolean(ready) }
    if (forceStart) payload.force_start = true
    const resp = await this.sendGameCommand(id, { ready_start: payload })
    if (resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    const g = this.games.get(id)
    if (g) g.ready = Boolean(ready)
    this.emitState()
    return this.snapshot()
  }

  async execGameCommand(gameId, cmd) {
    const resp = await this.sendGameCommand(Number(gameId), cmd)
    if (resp.response_code !== ResponseCode.RespOk) {
      if (resp.response_code === ResponseCode.RespContextError && (cmd?.set_active_phase || cmd?.next_turn)) {
        throw new Error('It’s not your turn.')
      }
      throw new Error(describeResponseError(resp.response_code))
    }
    return this.snapshot()
  }

  async sayGame(gameId, message) {
    const text = String(message || '').trim()
    if (!text) return this.snapshot()
    return this.execGameCommand(gameId, { game_say: { message: text } })
  }

  drawCards(gameId, number = 1) {
    return this.execGameCommand(gameId, {
      draw_cards: { number: Math.max(1, Math.min(99, Number(number) || 1)) },
    })
  }

  undoDraw(gameId) {
    return this.execGameCommand(gameId, { undo_draw: {} })
  }

  shuffle(gameId) {
    return this.execGameCommand(gameId, { shuffle: { zone_name: 'deck' } })
  }

  mulligan(gameId, number = 7) {
    return this.execGameCommand(gameId, {
      mulligan: { number: Math.max(0, Math.min(99, Number(number) ?? 7)) },
    })
  }

  rollDie(gameId, sides = 20, count = 1) {
    return this.execGameCommand(gameId, {
      roll_die: {
        sides: Math.max(2, Math.min(1000, Number(sides) || 20)),
        count: Math.max(1, Math.min(20, Number(count) || 1)),
      },
    })
  }

  moveCard(gameId, opts = {}) {
    const cardEntry = { card_id: Number(opts.cardId) }
    if (opts.faceDown !== undefined) cardEntry.face_down = Boolean(opts.faceDown)
    if (opts.tapped !== undefined) cardEntry.tapped = Boolean(opts.tapped)
    if (opts.pt) cardEntry.pt = String(opts.pt)
    const payload = {
      start_player_id: Number(opts.startPlayerId),
      start_zone: String(opts.startZone || 'hand'),
      cards_to_move: { card: [cardEntry] },
      target_player_id: Number(opts.targetPlayerId ?? opts.startPlayerId),
      target_zone: String(opts.targetZone || 'table'),
      x: Number(opts.x ?? -1),
      y: Number(opts.y ?? 0),
    }
    if (opts.isReversed) payload.is_reversed = true
    return this.execGameCommand(gameId, { move_card: payload })
  }

  setCardAttr(gameId, opts = {}) {
    const payload = {
      zone: String(opts.zone || 'table'),
      attribute: opts.attribute,
      attr_value: String(opts.value ?? ''),
    }
    if (opts.cardId != null) payload.card_id = Number(opts.cardId)
    return this.execGameCommand(gameId, { set_card_attr: payload })
  }

  flipCard(gameId, opts = {}) {
    return this.execGameCommand(gameId, {
      flip_card: {
        zone: String(opts.zone || 'table'),
        card_id: Number(opts.cardId),
        face_down: Boolean(opts.faceDown),
      },
    })
  }

  incCardCounter(gameId, opts = {}) {
    return this.execGameCommand(gameId, {
      inc_card_counter: {
        zone: String(opts.zone || 'table'),
        card_id: Number(opts.cardId),
        counter_id: Number(opts.counterId ?? 0),
        counter_delta: Number(opts.delta || 0),
      },
    })
  }

  setCardCounter(gameId, opts = {}) {
    return this.execGameCommand(gameId, {
      set_card_counter: {
        zone: String(opts.zone || 'table'),
        card_id: Number(opts.cardId),
        counter_id: Number(opts.counterId ?? 0),
        counter_value: Math.max(0, Number(opts.value || 0)),
      },
    })
  }

  attachCard(gameId, opts = {}) {
    const payload = {
      start_zone: String(opts.startZone || 'table'),
      card_id: Number(opts.cardId),
    }
    if (opts.targetCardId != null) {
      payload.target_player_id = Number(opts.targetPlayerId)
      payload.target_zone = String(opts.targetZone || 'table')
      payload.target_card_id = Number(opts.targetCardId)
    }
    return this.execGameCommand(gameId, { attach_card: payload })
  }

  createToken(gameId, opts = {}) {
    const wire = typeof opts.wireName === 'string' && opts.wireName.trim() ? opts.wireName : ''
    const payload = {
      zone: String(opts.zone || 'table'),
      card_name: wire || String(opts.name || 'Token').trim() || 'Token',
      color: String(opts.color || ''),
      pt: String(opts.pt || ''),
      annotation: String(opts.annotation || ''),
      destroy_on_zone_change: opts.destroyOnZoneChange !== false,
      x: Number(opts.x ?? -1),
      y: Number(opts.y ?? 0),
    }
    if (opts.providerId) payload.card_provider_id = String(opts.providerId)
    if (opts.targetCardId != null) {
      payload.target_zone = String(opts.targetZone || 'table')
      payload.target_card_id = Number(opts.targetCardId)
      if (opts.targetMode != null) payload.target_mode = Number(opts.targetMode)
    }
    return this.execGameCommand(gameId, { create_token: payload })
  }

  async dumpZone(gameId, opts = {}) {
    const payload = {
      player_id: Number(opts.playerId),
      zone_name: String(opts.zoneName || 'deck'),
      number_cards: Number(opts.numberCards ?? -1),
    }
    if (opts.isReversed) payload.is_reversed = true
    const resp = await this.sendGameCommand(Number(gameId), { dump_zone: payload })
    if (resp.response_code !== ResponseCode.RespOk) {
      throw new Error(describeResponseError(resp.response_code))
    }
    const z = resp.dump_zone?.zone_info || {}
    const zoneName = z.name || payload.zone_name
    if (zoneName === 'sb' || zoneName === 'hand') {
      const id = Number(gameId)
      this.emit('game-packet', {
        key: 'standalone-' + id,
        client: 'standalone',
        id,
        join: null,
        event: null,
        dump: { playerId: payload.player_id, zoneName, cards: z.card_list || [] },
      })
    }
    const cards = (z.card_list || []).map((c, idx) => ({
      id: c.id ?? idx,
      name: c.name || '',
      print: c.provider_id || '',
      pt: c.pt || '',
      faceDown: !!c.face_down,
    }))
    return {
      zone: {
        name: z.name || payload.zone_name,
        cardCount: z.card_count ?? cards.length,
        cards,
      },
    }
  }

  changeZoneProperties(gameId, opts = {}) {
    const payload = {
      zone_name: String(opts.zoneName || 'deck'),
    }
    if (opts.alwaysRevealTopCard !== undefined) {
      payload.always_reveal_top_card = Boolean(opts.alwaysRevealTopCard)
    }
    if (opts.alwaysLookAtTopCard !== undefined) {
      payload.always_look_at_top_card = Boolean(opts.alwaysLookAtTopCard)
    }
    return this.execGameCommand(gameId, { change_zone_properties: payload })
  }

  revealCards(gameId, opts = {}) {
    const payload = {
      zone_name: String(opts.zoneName || 'hand'),
    }
    if (Array.isArray(opts.cardIds)) {
      payload.card_id = opts.cardIds.map((id) => Number(id))
    } else if (opts.cardId != null) {
      payload.card_id = [Number(opts.cardId)]
    }
    if (opts.playerId != null && Number(opts.playerId) >= 0) {
      payload.player_id = Number(opts.playerId)
    }
    if (opts.grantWriteAccess) {
      payload.grant_write_access = true
    }
    if (opts.topCards != null && Number(opts.topCards) >= 0) {
      payload.top_cards = Number(opts.topCards)
      if (!payload.card_id?.length) payload.card_id = [0]
    }
    return this.execGameCommand(gameId, { reveal_cards: payload })
  }

  revealRandomCards(gameId, opts = {}) {
    const payload = {
      zone_name: String(opts.zoneName || 'hand'),
      number_of_cards: Math.max(1, Math.min(99, Number(opts.numberOfCards) || 1)),
    }
    if (opts.playerId != null && Number(opts.playerId) >= 0) {
      payload.player_id = Number(opts.playerId)
    }
    return this.execGameCommand(gameId, { reveal_random_cards: payload })
  }

  createArrow(gameId, opts = {}) {
    const payload = {
      start_player_id: Number(opts.startPlayerId),
      start_zone: String(opts.startZone || 'table'),
      start_card_id: Number(opts.startCardId),
      target_player_id: Number(opts.targetPlayerId),
      arrow_color: opts.color || { r: 86, g: 234, b: 255 },
    }
    if (opts.targetZone && opts.targetCardId != null) {
      payload.target_zone = String(opts.targetZone)
      payload.target_card_id = Number(opts.targetCardId)
    }
    return this.execGameCommand(gameId, { create_arrow: payload })
  }

  deleteArrow(gameId, arrowId) {
    return this.execGameCommand(gameId, { delete_arrow: { arrow_id: Number(arrowId) } })
  }

  incCounter(gameId, counterId, delta) {
    return this.execGameCommand(gameId, {
      inc_counter: { counter_id: Number(counterId ?? 0), delta: Number(delta || 0) },
    })
  }

  setCounter(gameId, counterId, value) {
    return this.execGameCommand(gameId, {
      set_counter: { counter_id: Number(counterId ?? 0), value: Number(value || 0) },
    })
  }

  setActivePhase(gameId, phase) {
    return this.execGameCommand(gameId, {
      set_active_phase: { phase: Math.max(0, Math.min(10, Number(phase) || 0)) },
    })
  }

  nextTurn(gameId) {
    return this.execGameCommand(gameId, { next_turn: {} })
  }

  concede(gameId, unconcede = false) {
    return this.execGameCommand(gameId, unconcede ? { unconcede: {} } : { concede: {} })
  }

  disconnect(reason = '', emit = true) {
    this.stopPing()
    const socket = this.socket
    const ws = this.ws
    this.socket = null
    this.ws = null
    if (socket && !socket.destroyed) socket.destroy()
    if (ws && ws.readyState < 2) {
      try {
        ws.close()
      } catch {}
    }
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error(reason || 'Disconnected from server.'))
    }
    this.pending.clear()
    this.buffer = Buffer.alloc(0)
    this.handshakeStarted = false
    this.skipBytes = 0
    this.rooms.clear()
    this.games.clear()
    this.activeRoomId = null
    this.user = null
    this.latencyMs = null
    this.status = 'disconnected'
    this.lastError = reason || ''
    if (emit) this.emitState()
  }
}

module.exports = {
  StandaloneClient,
  describeResponseError,
  resolveTransport,
}
