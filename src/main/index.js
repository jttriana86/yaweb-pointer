'use strict'

const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron')
const path = require('node:path')

// Phase 1 probe: set to true if the transparent window renders black or flickers.
// Known Windows issue with GPU compositing on some drivers.
const DISABLE_GPU = false

if (DISABLE_GPU) app.disableHardwareAcceleration()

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

function applyDrawMode() {
  if (!overlay) return
  // forward:true keeps sending move events to the renderer while clicks pass through,
  // which we will need later for hover states. Windows + macOS only.
  overlay.setIgnoreMouseEvents(!drawMode, { forward: true })
  overlay.setFocusable(drawMode)
  if (drawMode) overlay.focus()
  overlay.webContents.send('overlay:draw-mode', drawMode)
}

function toggleDrawMode() {
  drawMode = !drawMode
  applyDrawMode()
}

app.whenReady().then(() => {
  createOverlay()

  globalShortcut.register('Alt+D', toggleDrawMode)
  globalShortcut.register('Escape', () => {
    if (drawMode) toggleDrawMode()
  })
  // No tray icon yet (phase 3), so we need a way out.
  globalShortcut.register('Alt+Q', () => app.quit())
})

ipcMain.on('overlay:quit', () => app.quit())

app.on('will-quit', () => globalShortcut.unregisterAll())

// Overlay-only app: closing every window must not kill it on macOS semantics,
// but on Windows there is nothing left to keep alive.
app.on('window-all-closed', () => app.quit())
