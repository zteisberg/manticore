const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('trice', {
  fullscreen: () => ipcRenderer.send('display-fullscreen'),
  picture: (name, print) => ipcRenderer.invoke('picture', name, print),
  sleeve: {
    load: () => ipcRenderer.invoke('sleeve:load'),
  },
  onRefresh: (callback) => ipcRenderer.on('refresh', () => callback()),
})
