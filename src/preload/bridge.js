'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const on = (channel, handler) => ipcRenderer.on(channel, (_event, payload) => handler(payload))

contextBridge.exposeInMainWorld('yaweb', {
  onDrawMode: (handler) => on('overlay:draw-mode', handler),
  onTogglePin: (handler) => on('overlay:toggle-pin', handler),
  onUndo: (handler) => on('overlay:undo', handler),
  onClear: (handler) => on('overlay:clear', handler),
  quit: () => ipcRenderer.send('overlay:quit')
})
