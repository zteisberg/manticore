import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  MAX_SLEEVE_BYTES,
  RECOMMENDED_SLEEVE,
  sniffImageMime,
  validateSleeveUrl,
  coverRect,
  chooseSleeveCanvasSize,
  shouldUseCustomSleeve,
  describeSleeveMeta,
  describeSleeveQuality,
  loadSleeveScope,
  saveSleeveScope,
  createSleeveTexture,
  extractPastedSleeve,
} from '../src/sleeves.js'
import { decodeGif, normalizeFrameDelay } from '../src/gif-decoder.js'
import { createWebBridge } from '../src/web/bridge.js'

const require = createRequire(import.meta.url)
const { fetchSleeveUrl } = require('../app/sleeve.cjs')
const bridge = require('../app/bridge.cjs')

// Minimal valid 2x2 3-frame animated GIF89a with transparency and disposal=2.
// Palette: 0 = Red (255,0,0), 1 = Green (0,255,0), 2 = Blue (0,0,255), 3 = Black (0,0,0).
// minCodeSize = 2 => clear=4, eoi=5, codes are 3 bits LSB-first.
function pack3BitLzw(codes) {
  let bitBuf = 0
  let bitCount = 0
  const out = []
  for (const code of codes) {
    bitBuf |= code << bitCount
    bitCount += 3
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff)
      bitBuf >>= 8
      bitCount -= 8
    }
  }
  if (bitCount > 0) out.push(bitBuf & 0xff)
  return out
}

function makeAnimatedTestGif() {
  const bytes = []
  const pushStr = (s) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i))
  }
  const pushU16 = (n) => bytes.push(n & 0xff, (n >> 8) & 0xff)

  pushStr('GIF89a')
  pushU16(2)
  pushU16(2)
  bytes.push(0x91, 0, 0) // GCT flag=1, size=4 colors (2^(1+1))
  // Global color table (4 * 3 bytes)
  bytes.push(255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0)

  const addFrame = ({ left, top, w, h, delayCs, disposal = 0, transparent = -1, pixels }) => {
    const packed = ((disposal & 7) << 2) | (transparent >= 0 ? 1 : 0)
    bytes.push(0x21, 0xf9, 4, packed)
    pushU16(delayCs)
    bytes.push(transparent >= 0 ? transparent : 0, 0)
    bytes.push(0x2c)
    pushU16(left)
    pushU16(top)
    pushU16(w)
    pushU16(h)
    bytes.push(0) // no LCT, not interlaced
    bytes.push(2) // LZW minCodeSize = 2
    const lzw = pack3BitLzw([4, ...pixels, 5])
    bytes.push(lzw.length, ...lzw, 0)
  }

  // Frame 0: full 2x2 red, 80ms delay, keep (disposal=1)
  addFrame({ left: 0, top: 0, w: 2, h: 2, delayCs: 8, disposal: 1, pixels: [0, 0, 0, 0] })
  // Frame 1: 2x2 with green top-left, transparent elsewhere, 120ms delay, restore-bg (disposal=2)
  addFrame({ left: 0, top: 0, w: 2, h: 2, delayCs: 12, disposal: 2, transparent: 3, pixels: [1, 3, 3, 3] })
  // Frame 2: 1x1 blue at (1,1) with 0cs delay (normalizes to 100ms); previous frame cleared canvas!
  addFrame({ left: 1, top: 1, w: 1, h: 1, delayCs: 0, disposal: 0, pixels: [2] })

  bytes.push(0x3b) // Trailer
  return new Uint8Array(bytes)
}

function makeFakePngBytes() {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
}

function makeFakeCanvasFactory() {
  const created = []
  return {
    created,
    createCanvas(w, h) {
      const draws = []
      const canvas = {
        width: w,
        height: h,
        toDataURL: () => `data:image/png;base64,${w}x${h}`,
      }
      const ctx = {
        canvas,
        fillStyle: '',
        draws,
        fillRect() {},
        drawImage(...args) {
          draws.push(args)
        },
        createImageData: (iw, ih) => ({ width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }),
        putImageData(imgData) {
          ctx.lastImageData = imgData.data.slice()
        },
      }
      created.push(ctx)
      return ctx
    },
  }
}

test('sniffImageMime detects PNG, JPEG, WebP, GIF, and AVIF and rejects non-images', () => {
  assert.equal(sniffImageMime(makeFakePngBytes()), 'image/png')
  assert.equal(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assert.equal(sniffImageMime(new TextEncoder().encode('GIF87a1234')), 'image/gif')
  assert.equal(sniffImageMime(new TextEncoder().encode('GIF89a1234')), 'image/gif')
  assert.equal(sniffImageMime(new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBP')), 'image/webp')
  const avif = new Uint8Array([
    0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31, 0, 0, 0, 0, 0x61, 0x76, 0x69, 0x66,
  ])
  assert.equal(sniffImageMime(avif), 'image/avif')
  assert.equal(sniffImageMime(new TextEncoder().encode('<!doctype html><html>')), '')
  assert.equal(sniffImageMime(new Uint8Array([1, 2])), '')
})

test('validateSleeveUrl allows http/https and blocks unsafe schemes or embedded credentials', () => {
  assert.equal(
    validateSleeveUrl('  https://cdn.example.com/sleeve.gif  '),
    'https://cdn.example.com/sleeve.gif',
  )
  assert.equal(validateSleeveUrl('http://127.0.0.1:8080/back.png'), 'http://127.0.0.1:8080/back.png')
  assert.throws(() => validateSleeveUrl(''), /Enter an image URL/)
  assert.throws(() => validateSleeveUrl('file:///C:/secret.png'), /http:\/\/ and https:\/\//)
  assert.throws(() => validateSleeveUrl('javascript:alert(1)'), /http:\/\/ and https:\/\//)
  assert.throws(() => validateSleeveUrl('data:image/png;base64,AAAA'), /http:\/\/ and https:\/\//)
  assert.throws(() => validateSleeveUrl('https://user:pass@example.com/a.png'), /credentials/)
})

test('fetchSleeveUrl validates image magic bytes, caps size, and reports HTML/CORS errors cleanly', async () => {
  const gif = makeAnimatedTestGif()
  const okRes = await fetchSleeveUrl('https://example.com/sleeve.gif', async () => ({
    ok: true,
    status: 200,
    url: 'https://cdn.example.com/sleeve.gif',
    headers: new Headers({ 'content-type': 'image/gif', 'content-length': String(gif.byteLength) }),
    body: (async function* () {
      yield gif.subarray(0, 12)
      yield gif.subarray(12)
    })(),
  }))
  assert.equal(okRes.mime, 'image/gif')
  assert.equal(okRes.url, 'https://cdn.example.com/sleeve.gif')
  assert.deepEqual(okRes.bytes, gif)

  await assert.rejects(
    fetchSleeveUrl('https://example.com/gallery', async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      arrayBuffer: async () => new TextEncoder().encode('<html>not an image</html>').buffer,
    })),
    /webpage instead of an image/,
  )

  await assert.rejects(
    fetchSleeveUrl(
      'https://example.com/huge.gif',
      async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': String(MAX_SLEEVE_BYTES + 1) }),
        arrayBuffer: async () => new ArrayBuffer(0),
      }),
      {},
    ),
    /too large/,
  )

  await assert.rejects(
    fetchSleeveUrl(
      'https://blocked.example.com/a.png',
      async () => {
        throw new TypeError('Failed to fetch')
      },
      { isWeb: true },
    ),
    /CORS/,
  )

  const web = createWebBridge({
    fetch: async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'image/png' }),
      arrayBuffer: async () => makeFakePngBytes().buffer,
    }),
  })
  const webFetch = await web.sleeve.fetch('https://cdn.example.com/a.png')
  assert.equal(webFetch.ok, true)
  assert.equal(webFetch.mime, 'image/png')
})

test('decodeGif decodes multi-frame GIF89a with transparency, disposal, and delay normalization', () => {
  assert.equal(normalizeFrameDelay(0), 100)
  assert.equal(normalizeFrameDelay(10), 100)
  assert.equal(normalizeFrameDelay(50), 50)

  const decoded = decodeGif(makeAnimatedTestGif())
  assert.equal(decoded.width, 2)
  assert.equal(decoded.height, 2)
  assert.equal(decoded.frames.length, 3)

  // Frame 0: all red, 80ms
  assert.equal(decoded.frames[0].delayMs, 80)
  assert.deepEqual([...decoded.frames[0].rgba.subarray(0, 8)], [255, 0, 0, 255, 255, 0, 0, 255])

  // Frame 1: pixel (0,0) green, pixel (1,0) stays red via transparency, 120ms
  assert.equal(decoded.frames[1].delayMs, 120)
  assert.deepEqual([...decoded.frames[1].rgba.subarray(0, 8)], [0, 255, 0, 255, 255, 0, 0, 255])

  // Frame 2: disposal=2 from frame 1 cleared canvas to transparent, then drew blue at (1,1), delay 0->100ms
  assert.equal(decoded.frames[2].delayMs, 100)
  assert.deepEqual([...decoded.frames[2].rgba.subarray(0, 4)], [0, 0, 0, 0])
  assert.deepEqual([...decoded.frames[2].rgba.subarray(12, 16)], [0, 0, 255, 255])

  assert.throws(() => decodeGif(new TextEncoder().encode('not a gif file')), /Not a valid GIF/)
})

test('coverRect, canvas sizing, quality labels, and scope rules match card geometry', () => {
  assert.equal(RECOMMENDED_SLEEVE.width, 750)
  assert.equal(RECOMMENDED_SLEEVE.height, 1050)

  // Exact 5:7 needs no crop
  assert.deepEqual(coverRect(750, 1050, 500, 700), { sx: 0, sy: 0, sw: 750, sh: 1050 })
  // Square image crops horizontally
  const sq = coverRect(700, 700, 500, 700)
  assert.equal(sq.sy, 0)
  assert.equal(sq.sh, 700)
  assert.equal(Math.round(sq.sw), 500)
  assert.equal(Math.round(sq.sx), 100)
  // Tall image crops vertically
  const tall = coverRect(500, 1000, 500, 700)
  assert.equal(tall.sx, 0)
  assert.equal(tall.sw, 500)
  assert.equal(Math.round(tall.sh), 700)
  assert.equal(Math.round(tall.sy), 150)

  assert.deepEqual(chooseSleeveCanvasSize(750, 1050, false), { width: 750, height: 1050 })
  assert.deepEqual(chooseSleeveCanvasSize(2000, 2800, false), { width: 1000, height: 1400 })
  assert.deepEqual(chooseSleeveCanvasSize(1500, 2100, true), { width: 500, height: 700 })

  assert.equal(describeSleeveQuality(750, 1050), '')
  assert.match(describeSleeveQuality(320, 448), /Low resolution/)
  assert.match(describeSleeveQuality(1200, 800), /Center-cropped to 5:7/)
  assert.equal(
    describeSleeveMeta({ width: 750, height: 1050, mime: 'image/gif', animated: true, frameCount: 24 }),
    '750 × 1050 · GIF · 24 frames',
  )

  const liveGame = { meId: 7, spectating: false }
  assert.equal(shouldUseCustomSleeve({ side: 0, zone: 'deck', hidden: true }, liveGame, 'mine'), true)
  assert.equal(shouldUseCustomSleeve({ side: 1, zone: 'deck', hidden: true }, liveGame, 'mine'), false)
  // Owner's face-down card keeps owner's sleeve even under another controller
  assert.equal(shouldUseCustomSleeve({ side: 2, ownerId: 7, hidden: true }, liveGame, 'mine'), true)
  assert.equal(shouldUseCustomSleeve({ side: 0, ownerId: 3, hidden: true }, liveGame, 'mine'), false)
  assert.equal(shouldUseCustomSleeve({ side: 0, hidden: true }, { spectating: true }, 'mine'), false)
  assert.equal(shouldUseCustomSleeve({ side: 2, hidden: true }, { spectating: true }, 'all'), true)

  const store = new Map()
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  }
  assert.equal(loadSleeveScope(storage), 'mine')
  assert.equal(saveSleeveScope('all', storage), true)
  assert.equal(loadSleeveScope(storage), 'all')
})

test('createSleeveTexture animates via ImageDecoder and pure-JS GIF fallback, respects reduced motion, and disposes', async () => {
  // 1. WebCodecs ImageDecoder path
  let closed = false
  let revoked = ''
  let disposed = 0
  let decodedIndices = []
  class FakeDecoder {
    static async isTypeSupported() {
      return true
    }
    constructor() {
      this.tracks = {
        ready: Promise.resolve(),
        selectedTrack: { animated: true, frameCount: 3 },
      }
    }
    async decode({ frameIndex }) {
      decodedIndices.push(frameIndex)
      return {
        image: {
          displayWidth: 750,
          displayHeight: 1050,
          duration: 80000,
          close() {},
        },
      }
    }
    close() {
      closed = true
    }
  }
  const canvases1 = makeFakeCanvasFactory()
  const handle1 = await createSleeveTexture(
    { bytes: makeAnimatedTestGif(), mime: 'image/gif', source: 'file' },
    {
      ImageDecoder: FakeDecoder,
      createCanvas: canvases1.createCanvas,
      createTexture: (ctx) => ({
        image: ctx.canvas,
        needsUpdate: false,
        dispose() {
          disposed++
        },
      }),
      URL: {
        createObjectURL: () => 'blob:fake-1',
        revokeObjectURL: (u) => {
          revoked = u
        },
      },
    },
  )
  assert.equal(handle1.animated, true)
  assert.equal(handle1.frameCount, 3)
  assert.equal(handle1.width, 750)
  assert.equal(handle1.height, 1050)
  assert.deepEqual(decodedIndices, [0])

  handle1.tick(90, false)
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(decodedIndices, [0, 1])

  // Toggling reduced motion returns to frame 0 and freezes
  handle1.tick(90, true)
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(decodedIndices, [0, 1, 0])
  handle1.tick(250, true)
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(decodedIndices, [0, 1, 0])

  handle1.dispose()
  assert.equal(closed, true)
  assert.equal(disposed, 1)
  assert.equal(revoked, 'blob:fake-1')

  // 2. Pure-JS GIF fallback path (Safari / no ImageDecoder)
  const canvases2 = makeFakeCanvasFactory()
  const handle2 = await createSleeveTexture(
    { bytes: makeAnimatedTestGif(), mime: 'image/gif', source: 'paste' },
    {
      ImageDecoder: undefined,
      createCanvas: canvases2.createCanvas,
      createTexture: (ctx) => ({ image: ctx.canvas, needsUpdate: false, dispose() {} }),
      URL: { createObjectURL: () => 'blob:fake-2', revokeObjectURL() {} },
    },
  )
  assert.equal(handle2.animated, true)
  assert.equal(handle2.frameCount, 3)
  const stageCtx = canvases2.created[1]
  // Frame 0 is red
  assert.deepEqual([...stageCtx.lastImageData.subarray(0, 4)], [255, 0, 0, 255])
  handle2.texture.needsUpdate = false
  handle2.tick(85, false)
  assert.equal(handle2.texture.needsUpdate, true)
  // Frame 1 is green at (0,0)
  assert.deepEqual([...stageCtx.lastImageData.subarray(0, 4)], [0, 255, 0, 255])
  // Reduced motion snaps back to frame 0
  handle2.tick(150, true)
  assert.deepEqual([...stageCtx.lastImageData.subarray(0, 4)], [255, 0, 0, 255])
  handle2.dispose()
})

test('extractPastedSleeve extracts clipboard image files and direct image URLs', () => {
  const fakeFile = { name: 'sleeve.gif', type: 'image/gif' }
  assert.deepEqual(extractPastedSleeve({ files: [fakeFile] }), { kind: 'file', file: fakeFile })
  assert.deepEqual(
    extractPastedSleeve({
      files: [],
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => fakeFile }],
    }),
    { kind: 'file', file: fakeFile },
  )
  assert.deepEqual(
    extractPastedSleeve({
      files: [],
      items: [],
      getData: () => 'https://cdn.example.com/my-sleeve.webp',
    }),
    { kind: 'url', url: 'https://cdn.example.com/my-sleeve.webp' },
  )
  assert.equal(
    extractPastedSleeve({
      files: [],
      items: [],
      getData: () => 'just some plain text',
    }),
    null,
  )
})

test('Electron bridge persists, scopes, and clears custom sleeves on disk', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manticore-sleeve-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const handlers = new Map()
  const win = {
    isDestroyed: () => false,
    webContents: { send() {} },
    on() {},
  }
  const ipcMain = {
    handle(name, fn) {
      handlers.set(name, fn)
    },
  }
  bridge.install(win, ipcMain, {}, true, dir)

  const initial = await handlers.get('sleeve:load')({})
  assert.equal(initial.bytes, undefined)
  assert.equal(initial.scope, 'mine')

  const gif = makeAnimatedTestGif()
  const saved = await handlers.get('sleeve:save')(
    {},
    {
      bytes: gif,
      source: 'file',
      name: 'sparkle.gif',
      scope: 'all',
      width: 750,
      height: 1050,
      animated: true,
      frameCount: 3,
    },
  )
  assert.equal(saved.ok, true)

  const loaded = await handlers.get('sleeve:load')({})
  assert.equal(loaded.mime, 'image/gif')
  assert.equal(loaded.scope, 'all')
  assert.equal(loaded.animated, true)
  assert.equal(loaded.frameCount, 3)
  assert.deepEqual(loaded.bytes, gif)

  await handlers.get('sleeve:setScope')({}, 'mine')
  assert.equal((await handlers.get('sleeve:load')({})).scope, 'mine')

  await handlers.get('sleeve:clear')({})
  const cleared = await handlers.get('sleeve:load')({})
  assert.equal(cleared.bytes, undefined)
  assert.equal(fs.existsSync(path.join(dir, 'sleeve.bin')), false)
})

test('Electron bridge sleeve:readClipboard reads copied GIF files, bitmap images, and image URLs', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manticore-clip-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const gifPath = path.join(dir, 'anim.gif')
  const gif = makeAnimatedTestGif()
  fs.writeFileSync(gifPath, gif)

  let clipMode = 'file'
  const fakeClipboard = {
    readBuffer: (fmt) =>
      clipMode === 'file' && fmt === 'FileNameW' ? Buffer.from(gifPath + '\0', 'utf16le') : Buffer.alloc(0),
    readImage: () => ({
      isEmpty: () => clipMode !== 'image',
      toPNG: () => Buffer.from(makeFakePngBytes()),
    }),
    readText: () => (clipMode === 'url' ? 'https://cdn.example.com/back.gif' : 'not a link'),
  }
  const handlers = new Map()
  const win = { isDestroyed: () => false, webContents: { send() {} }, on() {} }
  const ipcMain = { handle: (name, fn) => handlers.set(name, fn) }
  bridge.install(win, ipcMain, {}, true, dir, null, null, fakeClipboard)

  const fromFile = await handlers.get('sleeve:readClipboard')({})
  assert.equal(fromFile.ok, true)
  assert.equal(fromFile.kind, 'bytes')
  assert.equal(fromFile.mime, 'image/gif')
  assert.equal(fromFile.name, 'anim.gif')
  assert.deepEqual(fromFile.bytes, gif)

  clipMode = 'image'
  const fromImg = await handlers.get('sleeve:readClipboard')({})
  assert.equal(fromImg.ok, true)
  assert.equal(fromImg.mime, 'image/png')

  clipMode = 'url'
  const fromUrl = await handlers.get('sleeve:readClipboard')({})
  assert.equal(fromUrl.ok, true)
  assert.equal(fromUrl.kind, 'url')
  assert.equal(fromUrl.url, 'https://cdn.example.com/back.gif')

  clipMode = 'empty'
  const empty = await handlers.get('sleeve:readClipboard')({})
  assert.equal(empty.ok, false)
})
