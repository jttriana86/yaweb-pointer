'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const on = (channel, handler) => ipcRenderer.on(channel, (_event, payload) => handler(payload))

contextBridge.exposeInMainWorld('yaweb', {
  onState: (handler) => on('palette:state', handler),
  onMode: (handler) => on('palette:mode', handler),
  onLayout: (handler) => on('palette:layout', handler),
  onExpand: (handler) => on('palette:expand', handler),

  patchState: (changes) => ipcRenderer.send('palette:patch-state', changes),
  setMode: (mode) => ipcRenderer.send('palette:set-mode', mode),
  toggleFreeze: () => ipcRenderer.send('palette:toggle-freeze'),
  undo: () => ipcRenderer.send('palette:undo'),
  redo: () => ipcRenderer.send('palette:redo'),
  clear: () => ipcRenderer.send('palette:clear'),

  // The page owns its layout; the window is resized to fit whatever it measures.
  resize: (size) => ipcRenderer.send('palette:resize', size),
  dragStart: () => ipcRenderer.send('palette:drag-start'),
  dragEnd: () => ipcRenderer.send('palette:drag-end')
})
