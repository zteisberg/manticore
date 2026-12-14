// Browser-native Cockatrice 3.1.2 auth crypto using pure-JS SHA-1, SHA-256, HMAC-SHA256,
// and RFC 7914 scrypt (avoiding browser-specific WebCrypto PBKDF2/HMAC limits in Firefox/Safari).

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

function rotl(v, c) {
  return (v << c) | (v >>> (32 - c))
}

function rotr(v, c) {
  return (v >>> c) | (v << (32 - c))
}

function sha1(input) {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input)
  const len = data.length
  const paddedLen = (len + 9 + 63) & ~63
  const padded = new Uint8Array(paddedLen)
  padded.set(data)
  padded[len] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(paddedLen - 8, Math.floor(len / 0x20000000), false)
  view.setUint32(paddedLen - 4, (len << 3) >>> 0, false)

  let h0 = 0x67452301
  let h1 = 0xefcdab89
  let h2 = 0x98badcfe
  let h3 = 0x10325476
  let h4 = 0xc3d2e1f0
  const W = new Uint32Array(80)

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false)
    for (let i = 16; i < 80; i++) W[i] = rotl(W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16], 1)

    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4

    for (let i = 0; i < 80; i++) {
      let f
      let k
      if (i < 20) {
        f = (b & c) | (~b & d)
        k = 0x5a827999
      } else if (i < 40) {
        f = b ^ c ^ d
        k = 0x6ed9eba1
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d)
        k = 0x8f1bbcdc
      } else {
        f = b ^ c ^ d
        k = 0xca62c1d6
      }
      const temp = (rotl(a, 5) + f + e + k + W[i]) | 0
      e = d
      d = c
      c = rotl(b, 30)
      b = a
      a = temp
    }

    h0 = (h0 + a) | 0
    h1 = (h1 + b) | 0
    h2 = (h2 + c) | 0
    h3 = (h3 + d) | 0
    h4 = (h4 + e) | 0
  }

  const out = new Uint8Array(20)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, h0, false)
  outView.setUint32(4, h1, false)
  outView.setUint32(8, h2, false)
  outView.setUint32(12, h3, false)
  outView.setUint32(16, h4, false)
  return out
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
])

function sha256(input) {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input)
  const len = data.length
  const paddedLen = (len + 9 + 63) & ~63
  const padded = new Uint8Array(paddedLen)
  padded.set(data)
  padded[len] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(paddedLen - 8, Math.floor(len / 0x20000000), false)
  view.setUint32(paddedLen - 4, (len << 3) >>> 0, false)

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19
  const W = new Uint32Array(64)

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false)
    for (let i = 16; i < 64; i++) {
      const w15 = W[i - 15]
      const w2 = W[i - 2]
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3)
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10)
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0
    }

    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + SHA256_K[i] + W[i]) | 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) | 0

      h = g
      g = f
      f = e
      e = (d + temp1) | 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) | 0
    }

    h0 = (h0 + a) | 0
    h1 = (h1 + b) | 0
    h2 = (h2 + c) | 0
    h3 = (h3 + d) | 0
    h4 = (h4 + e) | 0
    h5 = (h5 + f) | 0
    h6 = (h6 + g) | 0
    h7 = (h7 + h) | 0
  }

  const out = new Uint8Array(32)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, h0, false)
  outView.setUint32(4, h1, false)
  outView.setUint32(8, h2, false)
  outView.setUint32(12, h3, false)
  outView.setUint32(16, h4, false)
  outView.setUint32(20, h5, false)
  outView.setUint32(24, h6, false)
  outView.setUint32(28, h7, false)
  return out
}

function hmacSha256(keyBytes, msgBytes) {
  const key = keyBytes instanceof Uint8Array ? keyBytes : new Uint8Array(keyBytes)
  const msg = msgBytes instanceof Uint8Array ? msgBytes : new Uint8Array(msgBytes)
  const k = key.length > 64 ? sha256(key) : key
  const ipad = new Uint8Array(64 + msg.length)
  const opad = new Uint8Array(64 + 32)
  ipad.fill(0x36, 0, 64)
  opad.fill(0x5c, 0, 64)
  for (let i = 0; i < k.length; i++) {
    ipad[i] ^= k[i]
    opad[i] ^= k[i]
  }
  ipad.set(msg, 64)
  opad.set(sha256(ipad), 64)
  return sha256(opad)
}

// Single-iteration PBKDF2-HMAC-SHA256 (RFC 8018 §5.2, c = 1) as required by RFC 7914 scrypt.
// Implemented directly over HMAC-SHA256 so Firefox/NSS and WebKit PBKDF2 output/salt size limits
// never throw OperationError ("The operation failed for an operation-specific reason").
function pbkdf2Sha256(passwordBytes, saltBytes, dkLen) {
  const salt = saltBytes instanceof Uint8Array ? saltBytes : new Uint8Array(saltBytes)
  const out = new Uint8Array(dkLen)
  const blockInput = new Uint8Array(salt.length + 4)
  blockInput.set(salt, 0)
  const blocks = Math.ceil(dkLen / 32)
  for (let i = 1; i <= blocks; i++) {
    const off = salt.length
    blockInput[off] = (i >>> 24) & 0xff
    blockInput[off + 1] = (i >>> 16) & 0xff
    blockInput[off + 2] = (i >>> 8) & 0xff
    blockInput[off + 3] = i & 0xff
    const digest = hmacSha256(passwordBytes, blockInput)
    const dst = (i - 1) * 32
    const copyLen = Math.min(32, dkLen - dst)
    out.set(copyLen === 32 ? digest : digest.subarray(0, copyLen), dst)
  }
  return out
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
  const digest = sha1(enc.encode(String(baseId) + String(hostname)))
  return bytesToHex(digest).slice(-15)
}

export async function computeChallengeResponse(keyBytes, nonceBytes) {
  const nonce = nonceBytes instanceof Uint8Array ? nonceBytes : new Uint8Array(nonceBytes)
  const mac = hmacSha256(keyBytes, nonce)
  return `$challenge$${bytesToBase64(nonce)}$${bytesToBase64(mac)}`
}

// --- Pure-JS RFC 7914 scrypt (matches OpenSSL EVP_PBE_scrypt byte-for-byte) ---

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
  const B = pbkdf2Sha256(passBytes, saltBytes, p * blockSize)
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
