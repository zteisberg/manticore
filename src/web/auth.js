// Browser-native Cockatrice 3.1.2 auth crypto using Web Crypto + pure-JS RFC 7914 scrypt.

const enc = new TextEncoder()

export const PROTOCOL_VERSION = 14
export const CLIENT_VERSION = '3.1.2'
export const SCRYPT_N = 32768
export const SCRYPT_R = 8
export const SCRYPT_P = 1
export const SCRYPT_SALT_LENGTH = 16
export const SCRYPT_VERIFIER_LENGTH = 64

export const DEFAULT_FEATURES = [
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

export const WEB_PUBLIC_SERVERS = [
  {
    id: 'rooster-ranges',
    name: 'Rooster Ranges',
    location: 'USA (WSS)',
    host: 'server.cockatrice.us',
    port: 443,
    websocketPort: 443,
    regRequired: true,
  },
  {
    id: 'tetrarch',
    name: 'Tetrarch',
    location: 'USA (WSS)',
    host: 'mtg.tetrarch.co',
    port: 443,
    websocketPort: 443,
    regRequired: true,
  },
  {
    id: 'localhost-ws',
    name: 'Local Servatrice',
    location: 'Local (WS)',
    host: '127.0.0.1',
    port: 4748,
    websocketPort: 4748,
    regRequired: false,
  },
]

export function bytesToBase64(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

export function base64ToBytes(str) {
  const bin = atob(str)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToHex(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0')
  return out
}

export function randomBytes(len) {
  const out = new Uint8Array(len)
  globalThis.crypto.getRandomValues(out)
  return out
}

export function generateBaseClientId() {
  return bytesToHex(randomBytes(16))
}

export function generateRandomSalt(len = 16) {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  const bucketSize = Math.floor(65536 / chars.length)
  const limit = bucketSize * chars.length
  let out = ''
  while (out.length < len) {
    const buf = randomBytes((len - out.length) * 2)
    for (let i = 0; i + 1 < buf.length && out.length < len; i += 2) {
      const value = (buf[i] << 8) | buf[i + 1]
      if (value < limit) out += chars[Math.floor(value / bucketSize)]
    }
  }
  return out
}

export function costParamsAreSane(n, r, p) {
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

export async function computeLegacyHash(password, salt) {
  let hash = enc.encode(String(salt) + String(password))
  const subtle = globalThis.crypto.subtle
  for (let i = 0; i < 1000; i++) {
    hash = new Uint8Array(await subtle.digest('SHA-512', hash))
  }
  return String(salt) + bytesToBase64(hash)
}

export async function computeClientId(baseId, hostname) {
  const digest = new Uint8Array(
    await globalThis.crypto.subtle.digest('SHA-1', enc.encode(String(baseId) + String(hostname))),
  )
  return bytesToHex(digest).slice(-15)
}

export async function computeChallengeResponse(keyBytes, nonceBytes) {
  const subtle = globalThis.crypto.subtle
  const hmacKey = await subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await subtle.sign('HMAC', hmacKey, nonceBytes))
  return `$challenge$${bytesToBase64(nonceBytes)}$${bytesToBase64(mac)}`
}

// --- Pure-JS RFC 7914 scrypt (matches OpenSSL EVP_PBE_scrypt byte-for-byte) ---
async function pbkdf2Sha256(passwordBytes, saltBytes, dkLen) {
  const subtle = globalThis.crypto.subtle
  const key = await subtle.importKey('raw', passwordBytes, 'PBKDF2', false, ['deriveBits'])
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 1, hash: 'SHA-256' },
    key,
    dkLen * 8,
  )
  return new Uint8Array(bits)
}

function rotl(v, c) {
  return (v << c) | (v >>> (32 - c))
}

function salsa20_8(B) {
  let x0 = B[0],
    x1 = B[1],
    x2 = B[2],
    x3 = B[3],
    x4 = B[4],
    x5 = B[5],
    x6 = B[6],
    x7 = B[7],
    x8 = B[8],
    x9 = B[9],
    x10 = B[10],
    x11 = B[11],
    x12 = B[12],
    x13 = B[13],
    x14 = B[14],
    x15 = B[15]
  for (let i = 0; i < 8; i += 2) {
    x4 ^= rotl((x0 + x12) | 0, 7)
    x8 ^= rotl((x4 + x0) | 0, 9)
    x12 ^= rotl((x8 + x4) | 0, 13)
    x0 ^= rotl((x12 + x8) | 0, 18)
    x9 ^= rotl((x5 + x1) | 0, 7)
    x13 ^= rotl((x9 + x5) | 0, 9)
    x1 ^= rotl((x13 + x9) | 0, 13)
    x5 ^= rotl((x1 + x13) | 0, 18)
    x14 ^= rotl((x10 + x6) | 0, 7)
    x2 ^= rotl((x14 + x10) | 0, 9)
    x6 ^= rotl((x2 + x14) | 0, 13)
    x10 ^= rotl((x6 + x2) | 0, 18)
    x3 ^= rotl((x15 + x11) | 0, 7)
    x7 ^= rotl((x3 + x15) | 0, 9)
    x11 ^= rotl((x7 + x3) | 0, 13)
    x15 ^= rotl((x11 + x7) | 0, 18)

    x1 ^= rotl((x0 + x3) | 0, 7)
    x2 ^= rotl((x1 + x0) | 0, 9)
    x3 ^= rotl((x2 + x1) | 0, 13)
    x0 ^= rotl((x3 + x2) | 0, 18)
    x6 ^= rotl((x5 + x4) | 0, 7)
    x7 ^= rotl((x6 + x5) | 0, 9)
    x4 ^= rotl((x7 + x6) | 0, 13)
    x5 ^= rotl((x4 + x7) | 0, 18)
    x11 ^= rotl((x10 + x9) | 0, 7)
    x8 ^= rotl((x11 + x10) | 0, 9)
    x9 ^= rotl((x8 + x11) | 0, 13)
    x10 ^= rotl((x9 + x8) | 0, 18)
    x12 ^= rotl((x15 + x14) | 0, 7)
    x13 ^= rotl((x12 + x15) | 0, 9)
    x14 ^= rotl((x13 + x12) | 0, 13)
    x15 ^= rotl((x14 + x13) | 0, 18)
  }
  B[0] = (B[0] + x0) | 0
  B[1] = (B[1] + x1) | 0
  B[2] = (B[2] + x2) | 0
  B[3] = (B[3] + x3) | 0
  B[4] = (B[4] + x4) | 0
  B[5] = (B[5] + x5) | 0
  B[6] = (B[6] + x6) | 0
  B[7] = (B[7] + x7) | 0
  B[8] = (B[8] + x8) | 0
  B[9] = (B[9] + x9) | 0
  B[10] = (B[10] + x10) | 0
  B[11] = (B[11] + x11) | 0
  B[12] = (B[12] + x12) | 0
  B[13] = (B[13] + x13) | 0
  B[14] = (B[14] + x14) | 0
  B[15] = (B[15] + x15) | 0
}

function blockMix(B, Y, r, tmp) {
  const r2 = 2 * r
  let lastOff = (r2 - 1) * 16
  for (let i = 0; i < 16; i++) tmp[i] = B[lastOff + i]
  for (let i = 0; i < r2; i++) {
    const off = i * 16
    for (let j = 0; j < 16; j++) tmp[j] ^= B[off + j]
    salsa20_8(tmp)
    const dst = (i & 1 ? r + (i >> 1) : i >> 1) * 16
    for (let j = 0; j < 16; j++) Y[dst + j] = tmp[j]
  }
  B.set(Y)
}

async function roMix(B, r, N) {
  const words = 32 * r
  const V = new Uint32Array(words * N)
  const Y = new Uint32Array(words)
  const tmp = new Uint32Array(16)
  const mask = N - 1
  for (let i = 0; i < N; i++) {
    V.set(B, i * words)
    blockMix(B, Y, r, tmp)
    if ((i & 2047) === 2047) await new Promise((res) => setTimeout(res, 0))
  }
  for (let i = 0; i < N; i++) {
    const j = B[(2 * r - 1) * 16] & mask
    const vOff = j * words
    for (let k = 0; k < words; k++) B[k] ^= V[vOff + k]
    blockMix(B, Y, r, tmp)
    if ((i & 2047) === 2047) await new Promise((res) => setTimeout(res, 0))
  }
}

export async function deriveScryptKey(password, saltInput, n = SCRYPT_N, r = SCRYPT_R, p = SCRYPT_P) {
  if (!costParamsAreSane(n, r, p)) throw new Error('Unsafe scrypt parameters')
  const passBytes = enc.encode(String(password))
  const saltBytes = saltInput instanceof Uint8Array ? saltInput : base64ToBytes(String(saltInput))
  const blockSize = 128 * r
  const B = await pbkdf2Sha256(passBytes, saltBytes, p * blockSize)
  const B32 = new Uint32Array(B.buffer, B.byteOffset, B.byteLength / 4)
  const wordsPerBlock = 32 * r
  for (let i = 0; i < p; i++) {
    const slice = B32.subarray(i * wordsPerBlock, (i + 1) * wordsPerBlock)
    await roMix(slice, r, n)
  }
  return pbkdf2Sha256(passBytes, B, SCRYPT_VERIFIER_LENGTH)
}

export async function generatePasswordVerifier(password) {
  const salt = randomBytes(SCRYPT_SALT_LENGTH)
  const key = await deriveScryptKey(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P)
  return `$scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${bytesToBase64(salt)}$${bytesToBase64(key)}`
}

export function parsePasswordVerifier(stored) {
  if (typeof stored !== 'string') return { isValid: false }
  const parts = stored.split('$')
  if (parts.length !== 7 || parts[1] !== 'scrypt') return { isValid: false }
  const n = Number(parts[2])
  const r = Number(parts[3])
  const p = Number(parts[4])
  if (!costParamsAreSane(n, r, p)) return { isValid: false }
  try {
    const salt = base64ToBytes(parts[5])
    const verifier = base64ToBytes(parts[6])
    if (!salt.length || verifier.length !== SCRYPT_VERIFIER_LENGTH) return { isValid: false }
    return { isValid: true, n, r, p, salt, verifier }
  } catch {
    return { isValid: false }
  }
}
