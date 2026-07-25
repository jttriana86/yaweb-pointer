'use strict'

const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, shell } = require('electron')
const path = require('node:path')

const settings = require('./settings')
const { OverlayManager } = require('./overlay-manager')

const ICONS = path.join(__dirname, '..', '..', 'assets', 'icons')

const overlays = new OverlayManager()

/** @type {Tray | null} */
let tray = null
/** @type {BrowserWindow | null} */
let settingsWindow = null

let drawMode = false
// Main owns pin state so the tray menu and every overlay always agree.
let pinMode = false

// Only one instance may own the global shortcuts.
if (!app.requestSingleInstanceLock()) app.quit()

// --- modes -----------------------------------------------------------------

/**
 * Esc and Ctrl+Z are bound only while drawing. Registering them globally at all
 * times would hijack both keys system-wide and break every other app.
 */
function bindDrawShortcuts() {
  globalShortcut.register('Escape', () => {
    overlays.send('overlay:clear')
    setDrawMode(false)
  })
  globalShortcut.register('CommandOrControl+Z', () => overlays.send('overlay:undo'))
}

function unbindDrawShortcuts() {
  globalShortcut.unregister('Escape')
  globalShortcut.unregister('CommandOrControl+Z')
}

function setDrawMode(enabled) {
  if (drawMode === enabled) return
  drawMode = enabled
  overlays.setDrawMode(enabled)
  if (enabled) bindDrawShortcuts()
  else unbindDrawShortcuts()
  refreshTrayMenu()
}

function setPinMode(enabled) {
  pinMode = enabled
  overlays.send('overlay:set-pin', pinMode)
  refreshTrayMenu()
}

// --- settings window -------------------------------------------------------

function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus()
    return
  }

  settingsWindow = new BrowserWindow({
    width: 460,
    height: 430,
    resizable: false,
    maximizable: false,
    minimizable: false,
    title: 'YaWeb Pointer',
    icon: path.join(ICONS, 'icon-256.png'),
    backgroundColor: '#141417',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'settings-bridge.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  settingsWindow.loadFile(path.join(__dirname, '..', 'renderer', 'settings', 'index.html'))
  settingsWindow.on('closed', () => { settingsWindow = null })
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
    { label: 'Limpiar pantalla', accelerator: 'Esc', click: () => overlays.send('overlay:clear') },
    { type: 'separator' },
    { label: 'Ajustes…', click: openSettings },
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
  overlays.init(settings.get())
  createTray()

  globalShortcut.register('Alt+D', () => setDrawMode(!drawMode))
  globalShortcut.register('Alt+P', () => setPinMode(!pinMode))
  globalShortcut.register('Alt+Q', () => app.quit())
})

app.on('second-instance', openSettings)

// --- ipc -------------------------------------------------------------------

ipcMain.on('overlay:toggle-pin', () => setPinMode(!pinMode))

// Tool, colour and width changes made on one monitor apply to all of them.
ipcMain.on('overlay:patch-state', (_event, changes) => {
  overlays.setState(settings.patch(changes))
})

// The text editor needs Esc and Ctrl+Z for itself while it has focus.
ipcMain.on('overlay:typing', (_event, typing) => {
  if (typing) unbindDrawShortcuts()
  else if (drawMode) bindDrawShortcuts()
})

ipcMain.handle('settings:get', () => ({
  ...settings.get(),
  openAtLogin: app.getLoginItemSettings().openAtLogin
}))

ipcMain.on('settings:patch', (_event, changes) => {
  if ('openAtLogin' in changes) {
    app.setLoginItemSettings({ openAtLogin: changes.openAtLogin })
    delete changes.openAtLogin
    refreshTrayMenu()
  }
  if (Object.keys(changes).length > 0) overlays.setState(settings.patch(changes))
})

ipcMain.on('settings:open-folder', () => shell.showItemInFolder(settings.FILE))

app.on('will-quit', () => globalShortcut.unregisterAll())
// Tray-resident app: overlay windows closing must not end the process.
app.on('window-all-closed', () => {})
