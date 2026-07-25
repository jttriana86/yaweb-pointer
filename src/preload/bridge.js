'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const on = (channel, handler) => ipcRenderer.on(channel, (_event, payload) => handler(payload))

contextBridge.exposeInMainWorld('yaweb', {
  onDrawMode: (handler) => on('overlay:draw-mode', handler),
  onSetPin: (handler) => on('overlay:set-pin', handler),
  onUndo: (handler) => on('overlay:undo', handler),
  onClear: (handler) => on('overlay:clear', handler),

  togglePin: () => ipcRenderer.send('overlay:toggle-pin'),
  // While the text editor has focus the main process must release Esc and Ctrl+Z
  // so they reach the editor instead of wiping the board.
  setTyping: (typing) => ipcRenderer.send('overlay:typing', typing),
  quit: () => ipcRenderer.send('overlay:quit')
})
