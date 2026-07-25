'use strict'

const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron')
const path = require('node:path')

/** @type {BrowserWindow | null} */
let overlay = null

// When false the overlay is click-through and the desktop below receives every event.
let drawMode = false

function createOverlay() {
  const display = screen.getPrimaryDisplay()
  const { x, y, width, height } = display.bounds

  overlay = new BrowserWindow({
    x,
    y,
    width,
    height,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'bridge.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // 'screen-saver' is the highest level Electron exposes — needed to sit above
  // taskbar and most fullscreen apps.
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.loadFile(path.join(__dirname, '..', 'renderer', 'overlay', 'index.html'))
  overlay.once('ready-to-show', () => {
    overlay.showInactive() // show without stealing focus from whatever is in front
    applyDrawMode()
  })
}

function send(channel, payload) {
  if (overlay && !overlay.isDestroyed()) overlay.webContents.send(channel, payload)
}

/**
 * Shortcuts that only make sense while drawing. Registering these globally at all
 * times would hijack Esc and Ctrl+Z system-wide, breaking every other app.
 */
function bindDrawShortcuts() {
  globalShortcut.register('Escape', () => {
    send('overlay:clear')
    setDrawMode(false)
  })
  globalShortcut.register('CommandOrControl+Z', () => send('overlay:undo'))
}

function unbindDrawShortcuts() {
  globalShortcut.unregister('Escape')
  globalShortcut.unregister('CommandOrControl+Z')
}

function setDrawMode(enabled) {
  if (drawMode === enabled) return
  drawMode = enabled
  applyDrawMode()
  if (enabled) bindDrawShortcuts()
  else unbindDrawShortcuts()
}

function applyDrawMode() {
  if (!overlay) return
  // forward:true keeps sending move events to the renderer while clicks pass through,
  // which we need later for toolbar hover states. Windows + macOS only.
  overlay.setIgnoreMouseEvents(!drawMode, { forward: true })
  overlay.setFocusable(drawMode)
  if (drawMode) overlay.focus()
  send('overlay:draw-mode', drawMode)
}

app.whenReady().then(() => {
  createOverlay()

  globalShortcut.register('Alt+D', () => setDrawMode(!drawMode))
  globalShortcut.register('Alt+P', () => send('overlay:toggle-pin'))
  // No tray icon yet (phase 3), so we still need a way out.
  globalShortcut.register('Alt+Q', () => app.quit())
})

ipcMain.on('overlay:quit', () => app.quit())

app.on('will-quit', () => globalShortcut.unregisterAll())
app.on('window-all-closed', () => app.quit())
