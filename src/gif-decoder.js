// Zero-dependency GIF87a/GIF89a decoder fallback for browsers without WebCodecs ImageDecoder.
const MAX_GIF_DIM = 4096
const MAX_GIF_FRAMES = 600
const INTERLACE_STARTS = [0, 4, 2, 1]
const INTERLACE_STEPS = [8, 8, 4, 2]

export function normalizeFrameDelay(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n < 20) return 100
  return Math.min(10000, Math.round(n))
}

function readSubBlocks(bytes, start) {
  let pos = start
  let total = 0
  const chunks = []
  while (pos < bytes.length) {
    const size = bytes[pos++]
    if (size === 0) break
    const end = Math.min(bytes.length, pos + size)
    chunks.push(bytes.subarray(pos, end))
    total += end - pos
    pos = end
  }
  const data = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.length
  }
  return { data, nextPos: pos }
}

function skipSubBlocks(bytes, start) {
  let pos = start
  while (pos < bytes.length) {
    const size = bytes[pos++]
    if (size === 0) break
    pos = Math.min(bytes.length, pos + size)
  }
  return pos
}

function decodeLzw(minCodeSize, data, pixelCount) {
  if (minCodeSize < 2 || minCodeSize > 11) {
    throw new Error('Invalid GIF LZW code size.')
  }
  const out = new Uint8Array(pixelCount)
  const clearCode = 1 << minCodeSize
  const eoiCode = clearCode + 1
  const prefix = new Int32Array(4096)
  const suffix = new Uint8Array(4096)
  const stack = new Uint8Array(4097)

  let codeSize = minCodeSize + 1
  let codeMask = (1 << codeSize) - 1
  let nextCode = eoiCode + 1
  let prevCode = -1
  let firstChar = 0
  let bitBuf = 0
  let bitCount = 0
  let bytePos = 0
  let outPos = 0

  for (let i = 0; i < clearCode; i++) {
    suffix[i] = i
  }

  while (outPos < pixelCount) {
    while (bitCount < codeSize) {
      if (bytePos >= data.length) return out
      bitBuf |= data[bytePos++] << bitCount
      bitCount += 8
    }
    const code = bitBuf & codeMask
    bitBuf >>= codeSize
    bitCount -= codeSize

    if (code === clearCode) {
      codeSize = minCodeSize + 1
      codeMask = (1 << codeSize) - 1
      nextCode = eoiCode + 1
      prevCode = -1
      continue
    }
    if (code === eoiCode) break

    if (prevCode === -1) {
      if (code >= clearCode) break
      out[outPos++] = suffix[code]
      prevCode = code
      firstChar = suffix[code]
      continue
    }

    let inCode = code
    let cur = code
    let stackTop = 0
    if (cur === nextCode) {
      stack[stackTop++] = firstChar
      cur = prevCode
    } else if (cur > nextCode) {
      break
    }

    while (cur >= clearCode) {
      if (stackTop >= 4096) break
      stack[stackTop++] = suffix[cur]
      cur = prefix[cur]
    }
    firstChar = suffix[cur]
    stack[stackTop++] = firstChar

    while (stackTop > 0 && outPos < pixelCount) {
      out[outPos++] = stack[--stackTop]
    }

    if (nextCode < 4096) {
      prefix[nextCode] = prevCode
      suffix[nextCode] = firstChar
      nextCode++
      if (nextCode > codeMask && codeSize < 12) {
        codeSize++
        codeMask = (1 << codeSize) - 1
      }
    }
    prevCode = inCode
  }
  return out
}

export function decodeGif(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (bytes.length < 14) throw new Error('GIF file is truncated.')
  const sig = String.fromCharCode(...bytes.subarray(0, 6))
  if (sig !== 'GIF87a' && sig !== 'GIF89a') throw new Error('Not a valid GIF image.')

  const width = bytes[6] | (bytes[7] << 8)
  const height = bytes[8] | (bytes[9] << 8)
  if (!width || !height || width > MAX_GIF_DIM || height > MAX_GIF_DIM) {
    throw new Error('GIF dimensions are invalid or too large.')
  }

  const lsdPacked = bytes[10]
  const hasGct = (lsdPacked & 0x80) !== 0
  const gctSize = hasGct ? 1 << ((lsdPacked & 0x07) + 1) : 0
  let pos = 13
  let gct = null
  if (hasGct) {
    if (pos + gctSize * 3 > bytes.length) throw new Error('GIF global color table is truncated.')
    gct = bytes.subarray(pos, pos + gctSize * 3)
    pos += gctSize * 3
  }

  const canvas = new Uint8ClampedArray(width * height * 4)
  const frames = []
  let gce = { disposal: 0, transparent: -1, delayMs: 100 }
  let prevDisposal = 0
  let prevRect = null
  let prevSnapshot = null

  while (pos < bytes.length && frames.length < MAX_GIF_FRAMES) {
    const introducer = bytes[pos++]
    if (introducer === 0x3b) break
    if (introducer === 0x21) {
      if (pos >= bytes.length) break
      const label = bytes[pos++]
      if (label === 0xf9 && pos + 5 <= bytes.length) {
        const blockSize = bytes[pos++]
        if (blockSize === 4 && pos + 4 <= bytes.length) {
          const packed = bytes[pos]
          const delayCs = bytes[pos + 1] | (bytes[pos + 2] << 8)
          const transIndex = bytes[pos + 3]
          gce = {
            disposal: (packed >> 2) & 0x07,
            transparent: packed & 0x01 ? transIndex : -1,
            delayMs: normalizeFrameDelay(delayCs * 10),
          }
        }
        pos += blockSize
        if (pos < bytes.length && bytes[pos] === 0) pos++
        else pos = skipSubBlocks(bytes, pos)
      } else {
        pos = skipSubBlocks(bytes, pos)
      }
      continue
    }
    if (introducer !== 0x2c) break
    if (pos + 9 > bytes.length) break

    const left = bytes[pos] | (bytes[pos + 1] << 8)
    const top = bytes[pos + 2] | (bytes[pos + 3] << 8)
    const frameW = bytes[pos + 4] | (bytes[pos + 5] << 8)
    const frameH = bytes[pos + 6] | (bytes[pos + 7] << 8)
    const imgPacked = bytes[pos + 8]
    pos += 9

    const hasLct = (imgPacked & 0x80) !== 0
    const interlaced = (imgPacked & 0x40) !== 0
    const lctSize = hasLct ? 1 << ((imgPacked & 0x07) + 1) : 0
    let palette = gct
    if (hasLct) {
      if (pos + lctSize * 3 > bytes.length) break
      palette = bytes.subarray(pos, pos + lctSize * 3)
      pos += lctSize * 3
    }
    if (pos >= bytes.length) break
    const minCodeSize = bytes[pos++]
    const { data, nextPos } = readSubBlocks(bytes, pos)
    pos = nextPos

    if (prevDisposal === 2 && prevRect) {
      const x0 = Math.max(0, prevRect.left)
      const y0 = Math.max(0, prevRect.top)
      const x1 = Math.min(width, prevRect.left + prevRect.w)
      const y1 = Math.min(height, prevRect.top + prevRect.h)
      for (let y = y0; y < y1; y++) {
        canvas.fill(0, (y * width + x0) * 4, (y * width + x1) * 4)
      }
    } else if (prevDisposal === 3 && prevSnapshot) {
      canvas.set(prevSnapshot)
    }

    const saveRestore = gce.disposal === 3 ? canvas.slice() : null
    if (palette && frameW > 0 && frameH > 0) {
      const pixels = decodeLzw(minCodeSize, data, frameW * frameH)
      let srcRow = 0
      const paintRow = (rowIdx, dstLocalY) => {
        const dstY = top + dstLocalY
        if (dstY < 0 || dstY >= height) return
        const rowBase = rowIdx * frameW
        for (let x = 0; x < frameW; x++) {
          const dstX = left + x
          if (dstX < 0 || dstX >= width) continue
          const colorIdx = pixels[rowBase + x]
          if (colorIdx === gce.transparent) continue
          const palOff = colorIdx * 3
          if (palOff + 2 >= palette.length) continue
          const dstOff = (dstY * width + dstX) * 4
          canvas[dstOff] = palette[palOff]
          canvas[dstOff + 1] = palette[palOff + 1]
          canvas[dstOff + 2] = palette[palOff + 2]
          canvas[dstOff + 3] = 255
        }
      }
      if (interlaced) {
        for (let pass = 0; pass < 4; pass++) {
          for (let y = INTERLACE_STARTS[pass]; y < frameH; y += INTERLACE_STEPS[pass]) {
            paintRow(srcRow++, y)
          }
        }
      } else {
        for (let y = 0; y < frameH; y++) {
          paintRow(y, y)
        }
      }
    }

    frames.push({
      rgba: canvas.slice(),
      delayMs: gce.delayMs,
    })

    prevDisposal = gce.disposal
    prevRect = { left, top, w: frameW, h: frameH }
    prevSnapshot = saveRestore
    gce = { disposal: 0, transparent: -1, delayMs: 100 }
  }

  if (!frames.length) throw new Error('GIF contains no image frames.')
  return { width, height, frames }
}
