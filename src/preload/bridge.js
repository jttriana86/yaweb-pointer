'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const on = (channel, handler) => ipcRenderer.on(channel, (_event, payload) => handler(payload))

contextBridge.exposeInMainWorld('yaweb', {
  onMode: (handler) => on('overlay:mode', handler),
  onState: (handler) => on('overlay:state', handler),
  onLaser: (handler) => on('overlay:laser', handler),
  onUndo: (handler) => on('overlay:undo', handler),
  onRedo: (handler) => on('overlay:redo', handler),
  onClear: (handler) => on('overlay:clear', handler),

  // Tool/colour/width changes go through main so every monitor and the palette stay in sync.
  patchState: (changes) => ipcRenderer.send('overlay:patch-state', changes),
  // Tells main which monitor undo and redo should act on.
  activity: () => ipcRenderer.send('overlay:activity'),
  togglePalette: () => ipcRenderer.send('overlay:toggle-palette'),
  // While the text editor has focus, main releases Esc and Ctrl+Z so they reach
  // the editor instead of leaving draw mode.
  setTyping: (typing) => ipcRenderer.send('overlay:typing', typing)
})
