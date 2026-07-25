'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('settings', {
  get: () => ipcRenderer.invoke('settings:get'),
  patch: (changes) => ipcRenderer.send('settings:patch', changes),
  openFolder: () => ipcRenderer.send('settings:open-folder')
})
