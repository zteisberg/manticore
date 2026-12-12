// Cockatrice 3.1.2 compatible password hashing, scrypt challenge-response auth,
// client ID derivation, and server preset definitions.
const crypto = require('node:crypto')

const PROTOCOL_VERSION = 14
const CLIENT_VERSION = '3.1.2'
const SCRYPT_N = 32768
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_SALT_LENGTH = 16
const SCRYPT_VERIFIER_LENGTH = 64

// Exact default feature list from libcockatrice_protocol/featureset.cpp
const DEFAULT_FEATURES = [
  'client_id',
  'client_ver',
  'feature_set',
  'user_ban_history',
  'room_chat_history',
  'client_warnings',
  'mod_log_lookup',
  'idle_client',
  'forgot_password',
  'websocket',
  'hashed_password_login',
  'challenge_response_auth',
  '2.7.0_min_version',
  '2.8.0_min_version',
]

const PUBLIC_SERVERS = [
  {
    id: 'rooster-ranges',
    name: 'Rooster Ranges',
    location: 'USA',
    host: 'server.cockatrice.us',
    port: 443,
    websocketPort: 443,
    regRequired: true,
  },
  {
    id: 'tetrarch',
    name: 'Tetrarch',
    location: 'USA',
    host: 'mtg.tetrarch.co',
    port: 4747,
    websocketPort: 443,
    regRequired: true,
  },
  {
    id: 'chickatrice',
    name: 'Chickatrice',
    location: 'Australia',
    host: 'mtg.chickatrice.net',
    port: 4747,
    websocketPort: 4748,
    regRequired: false,
  },
  {
    id: 'localhost',
    name: 'Local Servatrice',
    location: 'Local',
    host: '127.0.0.1',
    port: 4747,
    websocketPort: 4748,
    regRequired: false,
  },
]

function computeLegacyHash(password, salt) {
  let hash = Buffer.from(String(salt) + String(password), 'utf8')
  for (let i = 0; i < 1000; i++) {
    hash = crypto.createHash('sha512').update(hash).digest()
  }
  return String(salt) + hash.toString('base64')
}

function generateRandomSalt(len = 16) {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  const bucketSize = Math.floor(65536 / chars.length)
  const limit = bucketSize * chars.length
  let out = ''
  while (out.length < len) {
    const buf = crypto.randomBytes((len - out.length) * 2)
    for (let i = 0; i + 1 < buf.length && out.length < len; i += 2) {
      const value = (buf[i] << 8) | buf[i + 1]
      if (value < limit) out += chars[Math.floor(value / bucketSize)]
    }
  }
  return out
}

function costParamsAreSane(n, r, p) {
  return (
    Number.isInteger(n) &&
    n >= 1024 &&
    n <= 1 << 20 &&
    (n & (n - 1)) === 0 &&
    Number.isInteger(r) &&
    r >= 1 &&
    r <= 32 &&
    Number.isInteger(p) &&
    p >= 1 &&
    p <= 16
  )
}

function deriveScryptKey(password, saltBuf, n = SCRYPT_N, r = SCRYPT_R, p = SCRYPT_P) {
  if (!costParamsAreSane(n, r, p)) throw new Error('Unsafe scrypt parameters')
  const salt = Buffer.isBuffer(saltBuf) ? saltBuf : Buffer.from(saltBuf, 'base64')
  const maxmem = 128 * n * r + 128 * r * p + 1024 * 1024
  return crypto.scryptSync(Buffer.from(String(password), 'utf8'), salt, SCRYPT_VERIFIER_LENGTH, {
    N: n,
    r,
    p,
    maxmem,
  })
}

function generatePasswordVerifier(password) {
  const salt = crypto.randomBytes(SCRYPT_SALT_LENGTH)
  const key = deriveScryptKey(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P)
  return `$scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${key.toString('base64')}`
}

function parsePasswordVerifier(stored) {
  if (typeof stored !== 'string') return { isValid: false }
  const parts = stored.split('$')
  if (parts.length !== 7 || parts[1] !== 'scrypt') return { isValid: false }
  const n = Number(parts[2])
  const r = Number(parts[3])
  const p = Number(parts[4])
  if (!costParamsAreSane(n, r, p)) return { isValid: false }
  const salt = Buffer.from(parts[5], 'base64')
  const verifier = Buffer.from(parts[6], 'base64')
  if (!salt.length || verifier.length !== SCRYPT_VERIFIER_LENGTH) return { isValid: false }
  return { isValid: true, n, r, p, salt, verifier }
}

function computeChallengeResponse(keyBuf, nonceBuf) {
  const key = Buffer.isBuffer(keyBuf) ? keyBuf : Buffer.from(keyBuf)
  const nonce = Buffer.isBuffer(nonceBuf) ? nonceBuf : Buffer.from(nonceBuf)
  const mac = crypto.createHmac('sha256', key).update(nonce).digest()
  return `$challenge$${nonce.toString('base64')}$${mac.toString('base64')}`
}

function computeClientId(baseId, hostname) {
  return crypto
    .createHash('sha1')
    .update(String(baseId) + String(hostname), 'utf8')
    .digest('hex')
    .slice(-15)
}

function generateBaseClientId() {
  return crypto.randomBytes(16).toString('hex')
}

module.exports = {
  PROTOCOL_VERSION,
  CLIENT_VERSION,
  SCRYPT_N,
  SCRYPT_R,
  SCRYPT_P,
  SCRYPT_SALT_LENGTH,
  SCRYPT_VERIFIER_LENGTH,
  DEFAULT_FEATURES,
  PUBLIC_SERVERS,
  computeLegacyHash,
  generateRandomSalt,
  costParamsAreSane,
  deriveScryptKey,
  generatePasswordVerifier,
  parsePasswordVerifier,
  computeChallengeResponse,
  computeClientId,
  generateBaseClientId,
}
