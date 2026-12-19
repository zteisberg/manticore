const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('trice', {
  fullscreen: () => ipcRenderer.send('display-fullscreen'),
  picture: (name, print) => ipcRenderer.invoke('picture', name, print),
  onRefresh: (callback) => ipcRenderer.on('refresh', () => callback()),
})
