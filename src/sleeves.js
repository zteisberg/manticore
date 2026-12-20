import * as T from 'three'
import sleeveCore from '../app/sleeve.cjs'
import { decodeGif, normalizeFrameDelay } from './gif-decoder.js'
import { cardBack, surface, texture as makeTexture } from './paint.js'

export const {
  MAX_SLEEVE_BYTES,
  RECOMMENDED_SLEEVE,
  ALLOWED_SLEEVE_MIMES,
  sniffImageMime,
  normalizeSleeveScope,
  validateSleeveUrl,
} = sleeveCore

export const SLEEVE_CHANNEL = 'manticore:sleeve'
const SCOPE_KEY = 'manticore:sleeveScope'
const IDB_NAME = 'manticore-sleeves'
const IDB_STORE = 'sleeves'
const IDB_KEY = 'current'
const SLEEVE_BG = '#080d12'
const MIME_LABELS = {
  'image/gif': 'GIF',
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'image/avif': 'AVIF',
}

export function formatMimeLabel(mime) {
  return MIME_LABELS[mime] || 'Image'
}

export function coverRect(srcW, srcH, dstW, dstH) {
  const sw0 = Math.max(1, Number(srcW) || 1)
  const sh0 = Math.max(1, Number(srcH) || 1)
  const dw = Math.max(1, Number(dstW) || 500)
  const dh = Math.max(1, Number(dstH) || 700)
  const srcRatio = sw0 / sh0
  const dstRatio = dw / dh
  if (Math.abs(srcRatio - dstRatio) < 1e-4) {
    return { sx: 0, sy: 0, sw: sw0, sh: sh0 }
  }
  if (srcRatio > dstRatio) {
    const sw = sh0 * dstRatio
    return { sx: (sw0 - sw) / 2, sy: 0, sw, sh: sh0 }
  }
  const sh = sw0 / dstRatio
  return { sx: 0, sy: (sh0 - sh) / 2, sw: sw0, sh }
}

export function chooseSleeveCanvasSize(srcW, srcH, animated = false) {
  const minW = RECOMMENDED_SLEEVE.minWidth
  const minH = RECOMMENDED_SLEEVE.minHeight
  if (animated) return { width: minW, height: minH }
  const { sw } = coverRect(srcW, srcH, minW, minH)
  const width = Math.max(minW, Math.min(1000, Math.round(sw)))
  const height = Math.round((width * 7) / 5)
  return { width, height }
}

export function shouldUseCustomSleeve(card, game, scope = 'mine') {
  if (!card) return false
  if (normalizeSleeveScope(scope) === 'all') return true
  if (game?.spectating) return false
  if (game?.meId != null && card.ownerId != null) {
    return card.ownerId === game.meId
  }
  return card.side === 0 || card.side == null
}

export function describeSleeveQuality(width, height) {
  const w = Number(width) || 0
  const h = Number(height) || 0
  if (!w || !h) return ''
  const notes = []
  if (w < RECOMMENDED_SLEEVE.minWidth || h < RECOMMENDED_SLEEVE.minHeight) {
    notes.push(`Low resolution — ${RECOMMENDED_SLEEVE.width} × ${RECOMMENDED_SLEEVE.height} px recommended`)
  }
  const ratio = w / h
  if (Math.abs(ratio - RECOMMENDED_SLEEVE.aspect) > 0.08) {
    notes.push('Center-cropped to 5:7')
  }
  return notes.join(' · ')
}

export function describeSleeveMeta(info) {
  if (!info) return 'Default Manticore back'
  const parts = []
  if (info.width && info.height) parts.push(`${info.width} × ${info.height}`)
  parts.push(formatMimeLabel(info.mime))
  if (info.animated && info.frameCount > 1) parts.push(`${info.frameCount} frames`)
  return parts.join(' · ')
}

export function loadSleeveScope(storage) {
  try {
    return normalizeSleeveScope((storage ?? localStorage).getItem(SCOPE_KEY))
  } catch {
    return 'mine'
  }
}

export function saveSleeveScope(scope, storage) {
  const clean = normalizeSleeveScope(scope)
  try {
    ;(storage ?? localStorage).setItem(SCOPE_KEY, clean)
    return true
  } catch {
    return false
  }
}

function openSleeveDb(indexedDBRef = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!indexedDBRef) return reject(new Error('IndexedDB unavailable'))
    const req = indexedDBRef.open(IDB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('Could not open sleeve storage'))
  })
}

async function idbGet(indexedDBRef) {
  const db = await openSleeveDb(indexedDBRef)
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly')
    const req = tx.objectStore(IDB_STORE).get(IDB_KEY)
    req.onsuccess = () => resolve(req.result || null)
    req.onerror = () => reject(req.error || new Error('Could not read sleeve storage'))
    tx.oncomplete = () => db.close()
    tx.onabort = () => db.close()
  })
}

async function idbSet(record, indexedDBRef) {
  const db = await openSleeveDb(indexedDBRef)
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    tx.objectStore(IDB_STORE).put(record, IDB_KEY)
    tx.oncomplete = () => {
      db.close()
      resolve(true)
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error || new Error('Could not save sleeve'))
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error || new Error('Could not save sleeve'))
    }
  })
}

async function idbDelete(indexedDBRef) {
  const db = await openSleeveDb(indexedDBRef)
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    tx.objectStore(IDB_STORE).delete(IDB_KEY)
    tx.oncomplete = () => {
      db.close()
      resolve(true)
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error || new Error('Could not clear sleeve'))
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error || new Error('Could not clear sleeve'))
    }
  })
}

export async function loadStoredSleeveRecord(deps = {}) {
  const api = deps.api ?? (typeof window !== 'undefined' ? window.trice?.sleeve : null)
  const storage = deps.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  if (api?.load) {
    try {
      const rec = await api.load()
      if (rec?.bytes?.byteLength) {
        return {
          ...rec,
          bytes: rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes),
          scope: normalizeSleeveScope(rec.scope || loadSleeveScope(storage)),
        }
      }
      if (rec?.scope) saveSleeveScope(rec.scope, storage)
      return null
    } catch {
      return null
    }
  }
  try {
    const rec = await idbGet(deps.indexedDB)
    if (!rec?.bytes) return null
    const bytes = rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes)
    if (!bytes.byteLength) return null
    return {
      ...rec,
      bytes,
      scope: normalizeSleeveScope(rec.scope || loadSleeveScope(storage)),
    }
  } catch {
    return null
  }
}

export async function saveStoredSleeveRecord(record, deps = {}) {
  const api = deps.api ?? (typeof window !== 'undefined' ? window.trice?.sleeve : null)
  const storage = deps.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  const clean = {
    bytes: record.bytes instanceof Uint8Array ? record.bytes : new Uint8Array(record.bytes),
    mime: record.mime,
    source: record.source || 'file',
    url: record.url || '',
    name: record.name || '',
    scope: normalizeSleeveScope(record.scope || loadSleeveScope(storage)),
    width: Number(record.width) || 0,
    height: Number(record.height) || 0,
    animated: Boolean(record.animated),
    frameCount: Number(record.frameCount) || 1,
    updatedAt: Date.now(),
  }
  saveSleeveScope(clean.scope, storage)
  if (api?.save) {
    try {
      const res = await api.save(clean)
      return Boolean(res?.ok ?? res)
    } catch {
      return false
    }
  }
  try {
    await idbSet(clean, deps.indexedDB)
    return true
  } catch {
    return false
  }
}

export async function updateStoredSleeveScope(scope, deps = {}) {
  const clean = normalizeSleeveScope(scope)
  const api = deps.api ?? (typeof window !== 'undefined' ? window.trice?.sleeve : null)
  const storage = deps.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
  const localOk = saveSleeveScope(clean, storage)
  if (api?.setScope) {
    try {
      await api.setScope(clean)
      return true
    } catch {
      return localOk
    }
  }
  try {
    const existing = await idbGet(deps.indexedDB)
    if (existing?.bytes) {
      await idbSet({ ...existing, scope: clean, updatedAt: Date.now() }, deps.indexedDB)
    }
    return true
  } catch {
    return localOk
  }
}

export async function clearStoredSleeveRecord(deps = {}) {
  const api = deps.api ?? (typeof window !== 'undefined' ? window.trice?.sleeve : null)
  if (api?.clear) {
    try {
      await api.clear()
      return true
    } catch {
      return false
    }
  }
  try {
    await idbDelete(deps.indexedDB)
    return true
  } catch {
    return false
  }
}

export function notifySleeveChanged() {
  if (typeof BroadcastChannel !== 'function') return
  try {
    const ch = new BroadcastChannel(SLEEVE_CHANNEL)
    ch.postMessage({ type: 'sleeve-updated', at: Date.now() })
    ch.close()
  } catch {}
}

export function onSleeveChanged(callback) {
  if (typeof BroadcastChannel !== 'function') return () => {}
  try {
    const ch = new BroadcastChannel(SLEEVE_CHANNEL)
    ch.onmessage = () => callback()
    return () => ch.close()
  } catch {
    return () => {}
  }
}

function drawCover(ctx, source, srcW, srcH, dstW, dstH) {
  const { sx, sy, sw, sh } = coverRect(srcW, srcH, dstW, dstH)
  ctx.fillStyle = SLEEVE_BG
  ctx.fillRect(0, 0, dstW, dstH)
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dstW, dstH)
}

function loadStaticImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode that image.'))
    img.src = url
  })
}

function createCanvasContext(w, h, createCanvas) {
  if (createCanvas) return createCanvas(w, h)
  return surface(w, h)
}

function makeCanvasTexture(ctx, createTexture) {
  if (createTexture) return createTexture(ctx)
  const tex = makeTexture(ctx)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

export async function createSleeveTexture(record, deps = {}) {
  const bytes = record?.bytes instanceof Uint8Array ? record.bytes : new Uint8Array(record?.bytes || [])
  if (!bytes.byteLength) throw new Error('Image data is empty.')
  if (bytes.byteLength > MAX_SLEEVE_BYTES) {
    throw new Error(`Image is too large (max ${Math.round(MAX_SLEEVE_BYTES / (1024 * 1024))} MB).`)
  }
  const mime = sniffImageMime(bytes)
  if (!mime || !ALLOWED_SLEEVE_MIMES.has(mime)) {
    throw new Error('Unsupported image format. Use PNG, JPEG, WebP, GIF, or AVIF.')
  }

  const urlApi = deps.URL ?? globalThis.URL
  const previewUrl =
    urlApi?.createObjectURL && typeof Blob !== 'undefined'
      ? urlApi.createObjectURL(new Blob([bytes], { type: mime }))
      : ''

  const ImageDecoderCtor = 'ImageDecoder' in deps ? deps.ImageDecoder : globalThis.ImageDecoder
  let decoder = null
  let gifData = null
  let width = 0
  let height = 0
  let animated = false
  let frameCount = 1
  let ctx = null
  let tex = null
  let currentFrame = 0
  let frameDelayMs = 100
  let elapsedMs = 0
  let decoding = false
  let disposed = false
  let stageCtx = null
  let stageData = null

  const cleanupOnError = () => {
    try {
      decoder?.close?.()
    } catch {}
    if (previewUrl && urlApi?.revokeObjectURL) urlApi.revokeObjectURL(previewUrl)
  }

  try {
    let usedDecoder = false
    if (typeof ImageDecoderCtor === 'function') {
      const supported =
        typeof ImageDecoderCtor.isTypeSupported === 'function'
          ? await ImageDecoderCtor.isTypeSupported(mime).catch(() => false)
          : true
      if (supported) {
        decoder = new ImageDecoderCtor({ data: bytes.slice(), type: mime })
        await decoder.tracks.ready
        const track = decoder.tracks.selectedTrack
        frameCount = Math.max(1, Number(track?.frameCount) || 1)
        animated = Boolean(track?.animated && frameCount > 1)
        const first = await decoder.decode({ frameIndex: 0 })
        const frame = first.image
        width = frame.displayWidth || frame.codedWidth || 0
        height = frame.displayHeight || frame.codedHeight || 0
        if (!width || !height) {
          frame.close?.()
          throw new Error('Image has invalid dimensions.')
        }
        const size = chooseSleeveCanvasSize(width, height, animated)
        ctx = createCanvasContext(size.width, size.height, deps.createCanvas)
        drawCover(ctx, frame, width, height, size.width, size.height)
        frameDelayMs = normalizeFrameDelay((frame.duration || 0) / 1000)
        frame.close?.()
        tex = makeCanvasTexture(ctx, deps.createTexture)
        tex.needsUpdate = true
        if (!animated) {
          decoder.close?.()
          decoder = null
        }
        usedDecoder = true
      }
    }

    if (!usedDecoder && mime === 'image/gif') {
      gifData = decodeGif(bytes)
      width = gifData.width
      height = gifData.height
      frameCount = gifData.frames.length
      animated = frameCount > 1
      const size = chooseSleeveCanvasSize(width, height, animated)
      ctx = createCanvasContext(size.width, size.height, deps.createCanvas)
      stageCtx = createCanvasContext(width, height, deps.createCanvas)
      stageData = stageCtx.createImageData(width, height)
      stageData.data.set(gifData.frames[0].rgba)
      stageCtx.putImageData(stageData, 0, 0)
      drawCover(ctx, stageCtx.canvas, width, height, size.width, size.height)
      frameDelayMs = gifData.frames[0].delayMs
      tex = makeCanvasTexture(ctx, deps.createTexture)
      tex.needsUpdate = true
      if (!animated) {
        gifData = null
        stageCtx = null
        stageData = null
      }
    } else if (!usedDecoder) {
      const loader = deps.loadImage ?? loadStaticImage
      const img = await loader(previewUrl, bytes, mime)
      width = img.naturalWidth || img.width || 0
      height = img.naturalHeight || img.height || 0
      if (!width || !height) throw new Error('Image has invalid dimensions.')
      const size = chooseSleeveCanvasSize(width, height, false)
      ctx = createCanvasContext(size.width, size.height, deps.createCanvas)
      drawCover(ctx, img, width, height, size.width, size.height)
      tex = makeCanvasTexture(ctx, deps.createTexture)
      tex.needsUpdate = true
    }
  } catch (err) {
    cleanupOnError()
    throw err
  }

  const drawDecoderFrame = (index) => {
    if (!decoder || decoding || disposed) return
    decoding = true
    decoder
      .decode({ frameIndex: index })
      .then(({ image: frame }) => {
        if (disposed) {
          frame.close?.()
          return
        }
        const cw = ctx.canvas.width
        const ch = ctx.canvas.height
        drawCover(ctx, frame, width, height, cw, ch)
        frameDelayMs = normalizeFrameDelay((frame.duration || 0) / 1000)
        currentFrame = index
        frame.close?.()
        tex.needsUpdate = true
      })
      .catch(() => {
        // Stop animating if a malformed GIF stream fails mid-playback; keep the last valid frame.
        animated = false
        try {
          decoder?.close?.()
        } catch {}
        decoder = null
      })
      .finally(() => {
        decoding = false
      })
  }

  const drawGifFrame = (index) => {
    if (!gifData || !stageCtx || !stageData || disposed) return
    const frame = gifData.frames[index]
    if (!frame) return
    stageData.data.set(frame.rgba)
    stageCtx.putImageData(stageData, 0, 0)
    drawCover(ctx, stageCtx.canvas, width, height, ctx.canvas.width, ctx.canvas.height)
    frameDelayMs = frame.delayMs
    currentFrame = index
    tex.needsUpdate = true
  }

  function tick(dtMs, reducedMotion = false) {
    if (disposed || !animated) return
    if (reducedMotion) {
      elapsedMs = 0
      if (currentFrame !== 0) {
        if (decoder) drawDecoderFrame(0)
        else if (gifData) drawGifFrame(0)
      }
      return
    }
    const step = Math.max(0, Number(dtMs) || 0)
    if (!step) return
    elapsedMs += step
    if (elapsedMs < frameDelayMs) return
    elapsedMs = elapsedMs % frameDelayMs
    const nextIndex = (currentFrame + 1) % frameCount
    if (decoder) drawDecoderFrame(nextIndex)
    else if (gifData) drawGifFrame(nextIndex)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    animated = false
    try {
      decoder?.close?.()
    } catch {}
    decoder = null
    gifData = null
    stageCtx = null
    stageData = null
    tex?.dispose?.()
    if (previewUrl && urlApi?.revokeObjectURL) urlApi.revokeObjectURL(previewUrl)
  }

  return {
    texture: tex,
    canvas: ctx.canvas,
    previewUrl,
    width,
    height,
    mime,
    get animated() {
      return animated
    },
    frameCount,
    source: record.source || 'file',
    url: record.url || '',
    name: record.name || '',
    tick,
    dispose,
  }
}

export function extractPastedSleeve(clipboardData) {
  if (!clipboardData) return null
  const files = [...(clipboardData.files || [])]
  const fileImg = files.find((f) => f && (!f.type || f.type.startsWith('image/')))
  if (fileImg) return { kind: 'file', file: fileImg }
  for (const item of [...(clipboardData.items || [])]) {
    if (item.kind === 'file' && (!item.type || item.type.startsWith('image/'))) {
      const f = item.getAsFile?.()
      if (f) return { kind: 'file', file: f }
    }
  }
  const text = String(clipboardData.getData?.('text/plain') || '').trim()
  if (/^https?:\/\/\S+$/i.test(text)) {
    return { kind: 'url', url: text }
  }
  return null
}

async function readClipboardButtonImage() {
  const clip = navigator.clipboard
  if (!clip) return null
  if (typeof clip.read === 'function') {
    const items = await clip.read()
    for (const item of items) {
      const preferred = ['image/gif', 'image/webp', 'image/png', 'image/jpeg', 'image/avif']
      const imgType =
        preferred.find((t) => item.types.includes(t)) || item.types.find((t) => t.startsWith('image/'))
      if (imgType) {
        const blob = await item.getType(imgType)
        return { kind: 'blob', blob, mime: imgType }
      }
    }
    for (const item of items) {
      if (item.types.includes('text/plain')) {
        const blob = await item.getType('text/plain')
        const text = (await blob.text()).trim()
        if (/^https?:\/\/\S+$/i.test(text)) return { kind: 'url', url: text }
      }
    }
  }
  if (typeof clip.readText === 'function') {
    const text = (await clip.readText()).trim()
    if (/^https?:\/\/\S+$/i.test(text)) return { kind: 'url', url: text }
  }
  return null
}

export function setupSleeveSettings(dom, callbacks) {
  const {
    dialog,
    dropzone,
    preview,
    animBadge,
    meta,
    quality,
    uploadBtn,
    pasteBtn,
    resetBtn,
    fileInput,
    urlForm,
    urlInput,
    urlApplyBtn,
    allSeatsToggle,
    status,
  } = dom

  const defaultPreviewUrl = cardBack().toDataURL()
  let busy = false
  let currentHandle = null
  let currentScope = loadSleeveScope()

  function setStatus(text, isError = false) {
    status.textContent = text || ''
    status.classList.toggle('error', Boolean(isError && text))
  }

  function setBusy(next) {
    busy = next
    uploadBtn.disabled = next
    pasteBtn.disabled = next
    urlApplyBtn.disabled = next
    resetBtn.disabled = next
  }

  function syncUi() {
    allSeatsToggle.checked = currentScope === 'all'
    if (currentHandle) {
      preview.src = currentHandle.previewUrl || currentHandle.canvas.toDataURL()
      animBadge.hidden = !currentHandle.animated
      meta.textContent = describeSleeveMeta(currentHandle)
      const q = describeSleeveQuality(currentHandle.width, currentHandle.height)
      quality.textContent = q
      quality.hidden = !q
      resetBtn.hidden = false
      if (currentHandle.source === 'url' && currentHandle.url && !urlInput.value) {
        urlInput.value = currentHandle.url
      }
    } else {
      preview.src = defaultPreviewUrl
      animBadge.hidden = true
      meta.textContent = 'Default Manticore back'
      quality.textContent = ''
      quality.hidden = true
      resetBtn.hidden = true
    }
  }

  async function applyBytes(bytes, info = {}) {
    if (busy) return
    if (bytes.byteLength > MAX_SLEEVE_BYTES) {
      setStatus(`Image is too large (max ${Math.round(MAX_SLEEVE_BYTES / (1024 * 1024))} MB).`, true)
      return
    }
    const mime = sniffImageMime(bytes)
    if (!mime || !ALLOWED_SLEEVE_MIMES.has(mime)) {
      setStatus('Unsupported image format. Use PNG, JPEG, WebP, GIF, or AVIF.', true)
      return
    }
    setBusy(true)
    setStatus('Loading card sleeve…')
    try {
      const handle = await createSleeveTexture({
        bytes,
        mime,
        source: info.source || 'file',
        url: info.url || '',
        name: info.name || '',
      })
      const saved = await saveStoredSleeveRecord({
        bytes,
        mime,
        source: info.source || 'file',
        url: info.url || '',
        name: info.name || '',
        scope: currentScope,
        width: handle.width,
        height: handle.height,
        animated: handle.animated,
        frameCount: handle.frameCount,
      })
      const prev = currentHandle
      currentHandle = handle
      callbacks.onApply(handle, currentScope)
      prev?.dispose?.()
      notifySleeveChanged()
      syncUi()
      setStatus(saved ? '' : 'Storage unavailable. Card sleeve applied for this session only.', false)
      callbacks.toast?.(handle.animated ? 'Animated card sleeve applied' : 'Card sleeve applied')
    } catch (err) {
      setStatus(err?.message || 'Could not load that image.', true)
    } finally {
      setBusy(false)
    }
  }

  async function applyFile(file, source = 'file') {
    if (!file) return
    if (file.size > MAX_SLEEVE_BYTES) {
      setStatus(`Image is too large (max ${Math.round(MAX_SLEEVE_BYTES / (1024 * 1024))} MB).`, true)
      return
    }
    try {
      const buf = await file.arrayBuffer()
      await applyBytes(new Uint8Array(buf), { source, name: file.name || '' })
    } catch {
      setStatus('Could not read that image file.', true)
    }
  }

  async function applyUrl(rawUrl) {
    if (busy) return
    let normalized
    try {
      normalized = validateSleeveUrl(rawUrl)
    } catch (err) {
      setStatus(err.message, true)
      return
    }
    setBusy(true)
    setStatus('Downloading sleeve image…')
    try {
      const fetcher = window.trice?.sleeve?.fetch
      const res = fetcher
        ? await fetcher(normalized)
        : await sleeveCore.fetchSleeveUrl(normalized, fetch, { isWeb: true })
      if (!res?.ok && res?.error) throw new Error(res.error)
      const bytes = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes || [])
      setBusy(false)
      urlInput.value = normalized
      await applyBytes(bytes, { source: 'url', url: res.url || normalized })
    } catch (err) {
      setBusy(false)
      setStatus(err?.message || 'Could not load that image link.', true)
    }
  }

  uploadBtn.onclick = () => {
    fileInput.value = ''
    fileInput.click()
  }

  fileInput.onchange = () => {
    const file = fileInput.files?.[0]
    if (file) applyFile(file, 'file')
  }

  pasteBtn.onclick = async () => {
    if (busy) return
    try {
      if (window.trice?.sleeve?.readClipboard) {
        const clip = await window.trice.sleeve.readClipboard()
        if (clip?.ok && clip.kind === 'bytes' && clip.bytes?.byteLength) {
          const bytes = clip.bytes instanceof Uint8Array ? clip.bytes : new Uint8Array(clip.bytes)
          await applyBytes(bytes, { source: 'paste', name: clip.name || '' })
          return
        }
        if (clip?.ok && clip.kind === 'url' && clip.url) {
          urlInput.value = clip.url
          await applyUrl(clip.url)
          return
        }
        setStatus('No image or image link found on the clipboard. You can also press Ctrl+V here.', true)
        return
      }
      const pasted = await readClipboardButtonImage()
      if (!pasted) {
        setStatus('No image or image link found on the clipboard. You can also press Ctrl+V here.', true)
        return
      }
      if (pasted.kind === 'url') {
        urlInput.value = pasted.url
        await applyUrl(pasted.url)
      } else {
        const buf = await pasted.blob.arrayBuffer()
        await applyBytes(new Uint8Array(buf), { source: 'paste' })
      }
    } catch {
      setStatus('Clipboard access blocked. Click the preview and press Ctrl+V to paste.', true)
    }
  }

  urlForm.onsubmit = (e) => {
    e.preventDefault()
    applyUrl(urlInput.value)
  }

  resetBtn.onclick = async () => {
    if (busy) return
    setBusy(true)
    try {
      await clearStoredSleeveRecord()
      const prev = currentHandle
      currentHandle = null
      urlInput.value = ''
      callbacks.onApply(null, currentScope)
      prev?.dispose?.()
      notifySleeveChanged()
      syncUi()
      setStatus('')
      callbacks.toast?.('Restored default card sleeve')
    } finally {
      setBusy(false)
    }
  }

  allSeatsToggle.onchange = async () => {
    currentScope = allSeatsToggle.checked ? 'all' : 'mine'
    callbacks.onScope(currentScope)
    await updateStoredSleeveScope(currentScope)
    notifySleeveChanged()
  }

  dropzone.onclick = () => {
    fileInput.value = ''
    fileInput.click()
  }

  dropzone.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      fileInput.value = ''
      fileInput.click()
    }
  }

  dropzone.ondragover = (e) => {
    e.preventDefault()
    dropzone.classList.add('drag-over')
  }
  dropzone.ondragleave = () => dropzone.classList.remove('drag-over')
  dropzone.ondrop = (e) => {
    e.preventDefault()
    dropzone.classList.remove('drag-over')
    const file = e.dataTransfer?.files?.[0]
    if (file) {
      applyFile(file, 'file')
      return
    }
    const uri = String(
      e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '',
    )
      .split(/\r?\n/)
      .find((line) => /^https?:\/\//i.test(line.trim()))
    if (uri) {
      urlInput.value = uri.trim()
      applyUrl(uri.trim())
    }
  }

  window.addEventListener('paste', (e) => {
    if (!dialog.open) return
    const target = e.target
    const inTextInput =
      target instanceof Element &&
      target.matches('input:not([type="checkbox"]):not([type="radio"]), textarea')
    const pasted = extractPastedSleeve(e.clipboardData)
    if (!pasted) return
    if (pasted.kind === 'file') {
      e.preventDefault()
      applyFile(pasted.file, 'paste')
    } else if (pasted.kind === 'url' && !inTextInput) {
      e.preventDefault()
      urlInput.value = pasted.url
      applyUrl(pasted.url)
    }
  })

  syncUi()

  return {
    setInitial(handle, scope) {
      currentHandle = handle || null
      currentScope = normalizeSleeveScope(scope || currentScope)
      if (handle?.source === 'url' && handle.url) urlInput.value = handle.url
      syncUi()
    },
    sync: syncUi,
  }
}
