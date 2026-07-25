'use strict'

const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, screen, nativeImage } = require('electron')
const path = require('node:path')

const ICONS = path.join(__dirname, '..', '..', 'assets', 'icons')

/** @type {BrowserWindow | null} */
let overlay = null
/** @type {Tray | null} */
let tray = null

// When false the overlay is click-through and the desktop below receives every event.
let drawMode = false
// Main owns this so the tray menu and the overlay never disagree.
let pinMode = false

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
  // the taskbar and most fullscreen apps.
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

// --- modes -----------------------------------------------------------------

/**
 * Esc and Ctrl+Z are bound only while drawing. Registering them globally at all
 * times would hijack both keys system-wide and break every other app.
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

function applyDrawMode() {
  if (!overlay) return
  // forward:true keeps move events flowing to the renderer while clicks pass
  // through, which the toolbar hover states will need. Windows + macOS only.
  overlay.setIgnoreMouseEvents(!drawMode, { forward: true })
  overlay.setFocusable(drawMode)
  if (drawMode) overlay.focus()
  send('overlay:draw-mode', drawMode)
}

function setDrawMode(enabled) {
  if (drawMode === enabled) return
  drawMode = enabled
  applyDrawMode()
  if (enabled) bindDrawShortcuts()
  else unbindDrawShortcuts()
  refreshTrayMenu()
}

function setPinMode(enabled) {
  pinMode = enabled
  send('overlay:set-pin', pinMode)
  refreshTrayMenu()
}

function clearBoard() {
  send('overlay:clear')
}

// --- tray ------------------------------------------------------------------

function refreshTrayMenu() {
  if (!tray) return

  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: 'Dibujar',
      type: 'checkbox',
      checked: drawMode,
      accelerator: 'Alt+D',
      click: () => setDrawMode(!drawMode)
    },
    {
      label: 'Fijar trazos (no se borran)',
      type: 'checkbox',
      checked: pinMode,
      accelerator: 'Alt+P',
      click: () => setPinMode(!pinMode)
    },
    { label: 'Limpiar pantalla', accelerator: 'Esc', click: clearBoard },
    { type: 'separator' },
    {
      label: 'Iniciar con Windows',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked })
        refreshTrayMenu()
      }
    },
    { type: 'separator' },
    { label: 'Salir', accelerator: 'Alt+Q', click: () => app.quit() }
  ]))

  tray.setToolTip(drawMode ? 'YaWeb Pointer — dibujando' : 'YaWeb Pointer')
}

function createTray() {
  // 32px source lets Windows pick a crisp size on HiDPI displays.
  tray = new Tray(nativeImage.createFromPath(path.join(ICONS, 'icon-32.png')))
  tray.on('double-click', () => setDrawMode(!drawMode))
  refreshTrayMenu()
}

// --- lifecycle -------------------------------------------------------------

app.whenReady().then(() => {
  createOverlay()
  createTray()

  globalShortcut.register('Alt+D', () => setDrawMode(!drawMode))
  globalShortcut.register('Alt+P', () => setPinMode(!pinMode))
  globalShortcut.register('Alt+Q', () => app.quit())
})

ipcMain.on('overlay:toggle-pin', () => setPinMode(!pinMode))

// The text editor needs Esc and Ctrl+Z for itself while it has focus.
ipcMain.on('overlay:typing', (_event, typing) => {
  if (typing) unbindDrawShortcuts()
  else if (drawMode) bindDrawShortcuts()
})

ipcMain.on('overlay:quit', () => app.quit())

app.on('will-quit', () => globalShortcut.unregisterAll())
// Tray-resident app: the overlay window closing must not end the process.
app.on('window-all-closed', () => {})
