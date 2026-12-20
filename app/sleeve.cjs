// Shared sleeve validation, magic-byte sniffing, and URL fetching for Electron and Web.
const MAX_SLEEVE_BYTES = 15 * 1024 * 1024
const RECOMMENDED_SLEEVE = Object.freeze({
  width: 750,
  height: 1050,
  minWidth: 500,
  minHeight: 700,
  aspect: 5 / 7,
  maxBytes: MAX_SLEEVE_BYTES,
})
const ALLOWED_SLEEVE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'])
const ALLOWED_SCOPES = new Set(['mine', 'all'])

function toBytes(input) {
  if (!input) return null
  if (input instanceof Uint8Array) return input
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  return null
}

function asciiAt(bytes, offset, text) {
  if (bytes.length < offset + text.length) return false
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false
  }
  return true
}

function sniffImageMime(input) {
  const b = toBytes(input)
  if (!b || b.length < 4) return ''
  if (b.length >= 6 && (asciiAt(b, 0, 'GIF87a') || asciiAt(b, 0, 'GIF89a'))) return 'image/gif'
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 12 && asciiAt(b, 0, 'RIFF') && asciiAt(b, 8, 'WEBP')) return 'image/webp'
  if (b.length >= 12 && asciiAt(b, 4, 'ftyp')) {
    const boxSize = Math.min(b.length, (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3])
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11])
    if (brand === 'avif' || brand === 'avis') return 'image/avif'
    for (let pos = 16; pos + 4 <= boxSize; pos += 4) {
      const compat = String.fromCharCode(b[pos], b[pos + 1], b[pos + 2], b[pos + 3])
      if (compat === 'avif' || compat === 'avis') return 'image/avif'
    }
  }
  return ''
}

function normalizeSleeveScope(scope) {
  return ALLOWED_SCOPES.has(scope) ? scope : 'mine'
}

function validateSleeveUrl(raw) {
  const text = String(raw || '').trim()
  if (!text) throw new Error('Enter an image URL.')
  let parsed
  try {
    parsed = new URL(text)
  } catch {
    throw new Error('Enter a valid http:// or https:// image URL.')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// image links are supported.')
  }
  if (parsed.username || parsed.password) {
    throw new Error('Image links with embedded credentials are not allowed.')
  }
  return parsed.href
}

async function readBoundedBytes(res, maxBytes = MAX_SLEEVE_BYTES) {
  const lenHeader = res.headers?.get?.('content-length')
  if (lenHeader) {
    const declared = Number(lenHeader)
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error(`Image is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB).`)
    }
  }
  if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
    const chunks = []
    let total = 0
    for await (const chunk of res.body) {
      const part = toBytes(chunk)
      if (!part || !part.byteLength) continue
      total += part.byteLength
      if (total > maxBytes) {
        throw new Error(`Image is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB).`)
      }
      chunks.push(part)
    }
    const out = new Uint8Array(total)
    let offset = 0
    for (const part of chunks) {
      out.set(part, offset)
      offset += part.byteLength
    }
    return out
  }
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.byteLength > maxBytes) {
    throw new Error(`Image is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB).`)
  }
  return buf
}

async function fetchSleeveUrl(rawUrl, request = fetch, opts = {}) {
  const url = validateSleeveUrl(rawUrl)
  const maxBytes = opts.maxBytes || MAX_SLEEVE_BYTES
  let res
  try {
    res = await request(url, {
      credentials: 'omit',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      mode: opts.isWeb ? 'cors' : undefined,
      signal:
        typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
    })
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new Error('Timed out loading that image link.')
    }
    if (opts.isWeb) {
      throw new Error(
        'Could not download that link in the browser (the host may block CORS). Save the image and load it from a file or paste it instead.',
      )
    }
    throw new Error('Could not reach that image link.')
  }
  if (!res || !res.ok) {
    throw new Error(`Could not load image (HTTP ${res?.status || 'error'}).`)
  }
  const bytes = await readBoundedBytes(res, maxBytes)
  const mime = sniffImageMime(bytes)
  if (!mime || !ALLOWED_SLEEVE_MIMES.has(mime)) {
    const ct = String(res.headers?.get?.('content-type') || '').toLowerCase()
    if (ct.includes('text/html')) {
      throw new Error(
        'That link opened a webpage instead of an image. Copy the direct image address (.png, .jpg, .webp, or .gif).',
      )
    }
    throw new Error('Unsupported image format. Use PNG, JPEG, WebP, GIF, or AVIF.')
  }
  return { bytes, mime, url: res.url || url }
}

module.exports = {
  MAX_SLEEVE_BYTES,
  RECOMMENDED_SLEEVE,
  ALLOWED_SLEEVE_MIMES,
  sniffImageMime,
  normalizeSleeveScope,
  validateSleeveUrl,
  fetchSleeveUrl,
}
