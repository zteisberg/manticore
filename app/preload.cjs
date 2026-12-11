const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('trice', {
  fullscreen: () => ipcRenderer.send('fullscreen'),
  status: () => ipcRenderer.invoke('status'),
  launch: (online) => ipcRenderer.invoke('launch', online),
  choose: (key) => ipcRenderer.invoke('choose', key),
  deck: () => ipcRenderer.invoke('deck'),
  picture: (name, print) => ipcRenderer.invoke('picture', name, print),
  onFeed: (callback) => ipcRenderer.on('feed', (_, data) => callback(data)),
  onRefresh: (callback) => ipcRenderer.on('refresh', () => callback()),
})
