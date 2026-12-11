const fs = require('node:fs')
const path = require('node:path')
const { parentPort, workerData } = require('node:worker_threads')
const sizes = new Map(['small', 'normal', 'large', 'display', 'png'].map((v, i) => [v, i + 1]))
const jpeg = Buffer.from([255, 216, 255]),
  png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const unescapeXml = (s) =>
  s
    .replaceAll('&apos;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
function mimeImage(data) {
  const starts = [
    [data.indexOf(jpeg), 'jpeg'],
    [data.indexOf(png), 'png'],
  ]
  const webp = data.indexOf('RIFF')
  if (webp >= 0 && data.toString('ascii', webp + 8, webp + 12) === 'WEBP') starts.push([webp, 'webp'])
  const start = starts.filter(([offset]) => offset >= 0).sort((a, b) => a[0] - b[0])[0]
  if (!start) return
  return 'data:image/' + start[1] + ';base64,' + data.subarray(start[0]).toString('base64')
}
class Cache {
  constructor(root, cacheRoot = path.join(root, 'cache'), indexFile) {
    this.folder = path.join(cacheRoot, 'downloaded')
    this.meta = new Map()
    this.files = new Map()
    this.indexFile = indexFile
    this.scan()
    for (const xml of ['cards.xml', 'tokens.xml']) {
      const file = path.join(root, xml)
      if (!fs.existsSync(file)) continue
      const data = fs.readFileSync(file, 'utf8')
      for (const [block] of data.matchAll(/<card>[\s\S]*?<\/card>/g)) {
        const raw = block.match(/<name>([^\n<]+)<\/name>/)?.[1]
        if (!raw) continue
        const name = unescapeXml(raw)
        const side = block.includes('<side>back</side>') ? 'back' : 'front'
        const ids = Array.from(block.matchAll(/<set [^>]*\buuid="([0-9a-f-]{36})"/gi), (m) =>
          m[1].toLowerCase(),
        )
        const info = {
          ids,
          side,
          type: block.match(/<maintype>([^<]+)</)?.[1] || '',
          pt: block.match(/<pt>([^<]+)</)?.[1] || '',
        }
        if (!this.meta.has(name)) this.meta.set(name, info)
      }
    }
  }
  index(file) {
    if (!file.endsWith('.d')) return
    const buf = Buffer.alloc(280)
    let fd
    try {
      fd = fs.openSync(file, 'r')
      const len = fs.readSync(fd, buf)
      const url = buf.toString('ascii', 0, len)
      const found = url.match(/cards\.scryfall\.io\/(\w+)\/(front|back)\/\w\/\w\/([\da-f-]{36})\./i)
      if (!found) return
      const key = found[3].toLowerCase() + '/' + found[2]
      const size = sizes.get(found[1]) || 0
      if ((this.files.get(key)?.size ?? -1) <= size) this.files.set(key, { file, size })
    } catch {
    } finally {
      if (fd != null) fs.closeSync(fd)
    }
  }
  scan() {
    if (!fs.existsSync(this.folder)) return
    const paths = new Set()
    for (const item of fs.readdirSync(this.folder, { recursive: true, withFileTypes: true })) {
      if (item.isFile() && item.name.endsWith('.d')) paths.add(path.join(item.parentPath, item.name))
    }
    const seen = Array.from(paths)
    if (this.indexFile && fs.existsSync(this.indexFile)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.indexFile, 'utf8'))
        for (const [id, info] of data.entries) if (paths.has(info.file)) this.files.set(id, info)
        for (const file of data.seen) paths.delete(file)
      } catch {}
    }
    for (const file of paths) this.index(file)
    if (this.indexFile) {
      // Remember non-image cache records too. New files arrive through the watcher.
      const entries = Array.from(this.files)
      try {
        fs.writeFileSync(this.indexFile, JSON.stringify({ entries, seen }))
      } catch {}
    }
  }
  picture(name, print) {
    const info = this.meta.get(name)
    const side = info?.side || 'front'
    const keys = [...(print ? [print.toLowerCase()] : []), ...(info?.ids || [])]
    for (const id of keys) {
      const file = this.files.get(id + '/' + side)?.file
      if (!file) continue
      try {
        if (fs.statSync(file).size > 8 * 1024 * 1024) continue
        const url = mimeImage(fs.readFileSync(file))
        if (url) return url
      } catch {}
    }
    return null
  }
}
if (parentPort) {
  const cache = new Cache(workerData.root, workerData.cache, workerData.indexFile)
  if (fs.existsSync(cache.folder)) {
    try {
      fs.watch(cache.folder, { recursive: true }, (_, name) => {
        if (name?.endsWith('.d'))
          setTimeout(() => {
            cache.index(path.join(cache.folder, name))
            parentPort.postMessage({ refresh: true })
          }, 500)
      })
    } catch {}
  }
  parentPort.on('message', ({ id, name, print }) => {
    parentPort.postMessage({ id, url: cache.picture(name, print) })
  })
}
module.exports = { Cache, mimeImage }
