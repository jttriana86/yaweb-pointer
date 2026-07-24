'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('yaweb', {
  onDrawMode: (handler) => {
    ipcRenderer.on('overlay:draw-mode', (_event, enabled) => handler(enabled))
  },
  quit: () => ipcRenderer.send('overlay:quit')
})
