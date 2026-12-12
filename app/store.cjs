// Persists standalone client ID and saved server profiles under the app profile directory.
// Credentials are encrypted with Electron safeStorage (DPAPI on Windows) when available.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const auth = require('./auth.cjs')

class ServerStore {
  constructor(filePath, safeStorage = null) {
    this.filePath = filePath
    this.safeStorage = safeStorage
    this.data = this.load()
  }

  canEncrypt() {
    try {
      return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable())
    } catch {
      return false
    }
  }

  encrypt(value) {
    if (!value || !this.canEncrypt()) return ''
    try {
      return this.safeStorage.encryptString(String(value)).toString('base64')
    } catch {
      return ''
    }
  }

  decrypt(encoded) {
    if (!encoded || !this.canEncrypt()) return ''
    try {
      return this.safeStorage.decryptString(Buffer.from(encoded, 'base64'))
    } catch {
      return ''
    }
  }

  load() {
    let parsed = null
    try {
      if (fs.existsSync(this.filePath)) {
        parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'))
      }
    } catch {}
    const data = {
      baseClientId:
        typeof parsed?.baseClientId === 'string' && parsed.baseClientId
          ? parsed.baseClientId
          : auth.generateBaseClientId(),
      lastProfileId: typeof parsed?.lastProfileId === 'string' ? parsed.lastProfileId : 'rooster-ranges',
      profiles: Array.isArray(parsed?.profiles) ? parsed.profiles : [],
    }
    if (!parsed?.baseClientId) this.persist(data)
    return data
  }

  persist(data = this.data) {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8')
    } catch {}
  }

  baseClientId() {
    return this.data.baseClientId
  }

  list() {
    const saved = this.data.profiles.map((p) => ({
      id: p.id,
      name: p.name || p.host,
      host: p.host,
      port: p.port,
      transport: p.transport || 'auto',
      username: p.username || '',
      rememberSecret: Boolean(p.secret || p.verifier),
      hasSecret: Boolean(p.secret || p.verifier),
      saved: true,
    }))
    return {
      presets: auth.PUBLIC_SERVERS,
      saved,
      lastProfileId: this.data.lastProfileId,
      canSaveSecrets: this.canEncrypt(),
    }
  }

  findProfile(id) {
    return this.data.profiles.find((p) => p.id === id) || null
  }

  getSecret(id) {
    const p = this.findProfile(id)
    if (!p) return { password: '', storedVerifier: '' }
    return {
      password: this.decrypt(p.secret),
      storedVerifier: this.decrypt(p.verifier),
    }
  }

  saveProfile(input = {}) {
    const host = String(input.host || '').trim()
    const port = Number(input.port) || 4747
    const transport = ['auto', 'tcp', 'ws', 'wss'].includes(input.transport) ? input.transport : 'auto'
    const username = String(input.username || '').trim()
    const name = String(input.name || host || 'Custom server').trim()
    if (!host) throw new Error('Server host is required.')

    let existing = input.id ? this.findProfile(input.id) : null
    if (!existing) {
      existing = this.data.profiles.find(
        (p) => p.host.toLowerCase() === host.toLowerCase() && p.port === port && p.username === username,
      )
    }

    const remember = Boolean(input.rememberSecret)
    const entry = existing || { id: 'srv-' + crypto.randomBytes(6).toString('hex') }
    entry.name = name
    entry.host = host
    entry.port = port
    entry.transport = transport
    entry.username = username

    if (!remember) {
      delete entry.secret
      delete entry.verifier
    } else if (input.password) {
      const enc = this.encrypt(input.password)
      if (enc) entry.secret = enc
      delete entry.verifier
    }

    if (!existing) this.data.profiles.push(entry)
    this.data.lastProfileId = entry.id
    this.persist()
    return { id: entry.id, ...this.list() }
  }

  saveVerifier(host, port, username, verifier) {
    if (!verifier || !this.canEncrypt()) return
    const match = this.data.profiles.find(
      (p) =>
        p.host.toLowerCase() === String(host).toLowerCase() &&
        p.port === Number(port) &&
        p.username === username &&
        (p.secret || p.verifier),
    )
    if (!match) return
    const enc = this.encrypt(verifier)
    if (enc) {
      match.verifier = enc
      delete match.secret
      this.persist()
    }
  }

  deleteProfile(id) {
    const before = this.data.profiles.length
    this.data.profiles = this.data.profiles.filter((p) => p.id !== id)
    if (this.data.lastProfileId === id) {
      this.data.lastProfileId = this.data.profiles[0]?.id || 'rooster-ranges'
    }
    if (this.data.profiles.length !== before) this.persist()
    return this.list()
  }
}

module.exports = { ServerStore }
