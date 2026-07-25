'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const on = (channel, handler) => ipcRenderer.on(channel, (_event, payload) => handler(payload))

contextBridge.exposeInMainWorld('yaweb', {
  onDrawMode: (handler) => on('overlay:draw-mode', handler),
  onState: (handler) => on('overlay:state', handler),
  onSetPin: (handler) => on('overlay:set-pin', handler),
  onUndo: (handler) => on('overlay:undo', handler),
  onClear: (handler) => on('overlay:clear', handler),

  // Tool/colour/width changes go through main so every monitor stays in sync.
  patchState: (changes) => ipcRenderer.send('overlay:patch-state', changes),
  togglePin: () => ipcRenderer.send('overlay:toggle-pin'),
  // While the text editor has focus, main releases Esc and Ctrl+Z so they reach
  // the editor instead of wiping the board.
  setTyping: (typing) => ipcRenderer.send('overlay:typing', typing)
})
