const { app, BrowserWindow, ipcMain, nativeTheme, dialog, safeStorage, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const qa = !app.isPackaged && process.env.TRICE_QA
const check = process.argv.includes('--check-renderer')
if (fs.existsSync('D:/3dtrice')) {
  const data = 'D:/3dtrice/' + (qa ? 'qa/electron' : 'profile')
  fs.mkdirSync(data, { recursive: true })
  app.setPath('userData', data)
  const storage = path.join(data, 'session-' + app.getVersion())
  fs.mkdirSync(storage, { recursive: true })
  app.setPath('sessionData', storage)
}
app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark'
  const win = new BrowserWindow({
    title: 'Manticore',
    width: 1536,
    height: 900,
    minWidth: 840,
    minHeight: 555,
    useContentSize: true,
    show: !qa && !check,
    icon: path.join(__dirname, '../dist/icon.png'),
    backgroundColor: '#080e12',
    autoHideMenuBar: true,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required',
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: !qa,
    },
  })
  win.removeMenu()
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_, __, cb) => cb(false))
  require('./bridge.cjs').install(win, ipcMain, dialog, qa, app.getPath('userData'), safeStorage, shell)
  ipcMain.on('fullscreen', () => win.setFullScreen(!win.isFullScreen()))
  if (qa) {
    win.webContents.on('console-message', (details) => console.log(details.message))
    win.webContents.on('render-process-gone', (_, details) => console.log(details))
  }
  await win.loadFile(path.join(__dirname, '../dist/index.html'))
  if (check) {
    const ok = await win.webContents.executeJavaScript(`new Promise(resolve=>{
    let tries=0
    const timer=setInterval(()=>{
      if(document.getElementById('loading').hidden||tries++>60){
        clearInterval(timer)
        resolve(!document.getElementById('mainMenu').hidden && document.querySelector('#world').width>0)
      }
    },150)
   })`)
    console.log(ok ? 'Table ready' : 'Renderer failed')
    app.exit(ok ? 0 : 1)
    return
  }
  if (qa)
    try {
      await require('../scripts/check.cjs')(win, qa)
    } catch (err) {
      console.error(err)
      app.exit(1)
    }
})
app.on('window-all-closed', () => app.quit())
