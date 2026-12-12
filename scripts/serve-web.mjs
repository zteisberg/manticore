import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { buildWeb } from './build-web.mjs'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
}

const root = await buildWeb('dist-web')
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT) || 3000
const profileLog = path.join(root, 'scryfall-profile.jsonl')
fs.writeFileSync(profileLog, '', 'utf8')

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
  if (req.method === 'POST' && urlPath === '/__profile') {
    let body = ''
    req.on('data', (chunk) => {
      if (body.length < 2 * 1024 * 1024) body += chunk
    })
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}')
        const events = Array.isArray(parsed.events) ? parsed.events : []
        if (events.length) {
          const lines = events.map((e) => JSON.stringify(e)).join('\n') + '\n'
          fs.appendFileSync(profileLog, lines, 'utf8')
          for (const e of events) {
            if (e.op === 'marker') {
              console.log(`[profile] === ${e.kind}: ${e.name} ===`)
            } else if (e.host !== 'local') {
              const kb = e.bytes ? ` ${(e.bytes / 1024).toFixed(1)}KB` : ''
              const extra = e.count ? ` n=${e.count}/${e.returned ?? 0}` : ''
              console.log(
                `[scryfall] ${e.kind} ${e.status} fetch=${e.fetchMs}ms wait=${e.queueWaitMs}ms act=${e.active}${kb}${extra} ${e.name || ''}`,
              )
            }
          }
        }
      } catch {}
      res.writeHead(204)
      res.end()
    })
    return
  }
  if (req.method === 'GET' && urlPath === '/__profile') {
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' })
    fs.createReadStream(profileLog).pipe(res)
    return
  }
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
  const filePath = path.resolve(root, rel)
  if (!filePath.startsWith(root + path.sep) && filePath !== root) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404)
    res.end('Not found')
    return
  }
  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  })
  fs.createReadStream(filePath).pipe(res)
})

server.listen(port, host, () => {
  console.log(`Manticore Web running at http://${host}:${port}`)
})
