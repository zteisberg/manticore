const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const { createInterface } = require('node:readline')
const { Worker } = require('node:worker_threads')
const { Feed } = require('./feed.cjs')
const logging = {
  QT_LOGGING_RULES: '*.debug=false;local_client.debug=true;remote_client.debug=true',
  QT_MESSAGE_PATTERN: '3Dtrice|%{category}|%{message}',
}
function follow(exe, feed, change, done, env = {}) {
  const child = spawn(exe, [], {
    cwd: path.dirname(exe),
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, ...logging, ...env },
  })
  const lines = createInterface({ input: child.stderr, crlfDelay: Infinity })
  lines.on('line', (line) => {
    if (feed.line(line)) change()
  })
  let failed = false
  child.on('error', () => {
    failed = true
  })
  child.once('close', () => done(failed))
  return child
}
function install(win, ipcMain, dialog, qa, profile) {
  const root = path.join(process.env.LOCALAPPDATA || '', 'Cockatrice', 'Cockatrice')
  const installed = path.join(process.env.ProgramFiles || 'C:/Program Files', 'Cockatrice', 'cockatrice.exe')
  const exe = qa && process.env.TRICE_CLIENT ? process.env.TRICE_CLIENT : installed
  let client,
    feed = new Feed(),
    notice = '',
    timer,
    worker,
    index = 0,
    refreshTimer
  const pending = new Map()
  const snapshot = () => ({ ...feed.state(), running: !!client, notice, found: fs.existsSync(exe) })
  const send = (type, msg) => {
    if (!win.isDestroyed()) win.webContents.send(type, msg)
  }
  function publish() {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      send('feed', snapshot())
    }, 35)
  }
  ipcMain.handle('status', snapshot)
  ipcMain.handle('launch', (_, online) => {
    if (client || !fs.existsSync(exe)) return snapshot()
    notice = ''
    feed = new Feed()
    client = follow(
      exe,
      feed,
      publish,
      (failed) => {
        notice = failed
          ? 'Cockatrice could not start.'
          : 'Cockatrice closed. If another copy was already running, close it before launching from here.'
        client = null
        feed = new Feed()
        publish()
      },
      {
        ...(qa ? { QT_QPA_PLATFORM: 'offscreen' } : {}),
        QT_LOGGING_RULES:
          online === true ? logging.QT_LOGGING_RULES : '*.debug=false;local_client.debug=true',
      },
    )
    return snapshot()
  })
  ipcMain.handle('choose', (_, key) => {
    if (feed.matches.has(key)) feed.selected = key
    return snapshot()
  })
  ipcMain.handle('deck', async () => {
    const file =
      qa && process.env.TRICE_DECK
        ? process.env.TRICE_DECK
        : (
            await dialog.showOpenDialog(win, {
              title: 'Choose a Cockatrice deck',
              filters: [{ name: 'Cockatrice deck', extensions: ['cod'] }],
              defaultPath: path.join(root, 'decks'),
              properties: ['openFile'],
            })
          ).filePaths[0]
    if (!file || !file.toLowerCase().endsWith('.cod') || fs.statSync(file).size > 4 * 1024 * 1024) return null
    return fs.promises.readFile(file, 'utf8')
  })
  ipcMain.handle('picture', (_, name, print) => {
    if (typeof name !== 'string' || typeof print !== 'string' || name.length > 512 || print.length > 128)
      return null
    if (!worker) {
      worker = new Worker(path.join(__dirname, 'cache.cjs'), {
        workerData: { root, indexFile: path.join(profile, 'image-index.json') },
      })
      worker.on('message', ({ id, url, refresh }) => {
        if (refresh) {
          clearTimeout(refreshTimer)
          refreshTimer = setTimeout(() => send('refresh'), 600)
        } else {
          pending.get(id)?.(url)
          pending.delete(id)
        }
      })
      worker.on('error', () => {
        for (const resolve of pending.values()) resolve(null)
        pending.clear()
        worker = null
      })
    }
    const id = ++index
    return new Promise((resolve) => {
      pending.set(id, resolve)
      worker.postMessage({ id, name, print })
    })
  })
  win.on('closed', () => {
    worker?.terminate()
    // The real client belongs to the player and must outlive the viewer.
    if (qa && client && exe !== installed) client.kill()
  })
}
module.exports = { install, follow, logging }
