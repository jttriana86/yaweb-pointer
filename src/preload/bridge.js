'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const on = (channel, handler) => ipcRenderer.on(channel, (_event, payload) => handler(payload))

contextBridge.exposeInMainWorld('yaweb', {
  onDrawMode: (handler) => on('overlay:draw-mode', handler),
  onSetPin: (handler) => on('overlay:set-pin', handler),
  onUndo: (handler) => on('overlay:undo', handler),
  onClear: (handler) => on('overlay:clear', handler),
  quit: () => ipcRenderer.send('overlay:quit')
})
