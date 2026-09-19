'use strict'

const { app, Menu, Tray, globalShortcut, ipcMain, nativeImage } = require('electron')
const path = require('node:path')

const settings = require('./settings')
const { OverlayManager } = require('./overlay-manager')
const { PaletteWindow } = require('./palette-window')

const ICONS = path.join(__dirname, '..', '..', 'assets', 'icons')

const overlays = new OverlayManager()
const palette = new PaletteWindow({
  anchor: settings.get().palette,
  onMoved: (anchor) => settings.patch({ palette: anchor })
})

/** @type {Tray | null} */
let tray = null

// Main owns the mode so the tray, the palette and every overlay always agree.
/** @type {'off' | 'draw' | 'laser'} */
let mode = 'off'
// Frozen ink stays on screen while clicks go back to the apps underneath.
let frozen = false
/** @type {Electron.WebContents | null} the overlay that last changed its ink */
let lastCanvas = null

// Only one instance may own the global shortcuts.
if (!app.requestSingleInstanceLock()) app.quit()

// --- modes -----------------------------------------------------------------

/**
 * Esc and undo/redo are bound only while drawing. Registering them globally at
 * all times would hijack those keys system-wide and break every other app.
 */
function bindDrawShortcuts() {
  // Leaving is not erasing: the ink waits until you come back or clear it.
  globalShortcut.register('Escape', () => setMode('off'))
  globalShortcut.register('CommandOrControl+Z', () => sendToFocused('overlay:undo'))
  globalShortcut.register('CommandOrControl+Y', () => sendToFocused('overlay:redo'))
  globalShortcut.register('CommandOrControl+Shift+Z', () => sendToFocused('overlay:redo'))
}

function unbindDrawShortcuts() {
  for (const key of ['Escape', 'CommandOrControl+Z', 'CommandOrControl+Y', 'CommandOrControl+Shift+Z']) {
    globalShortcut.unregister(key)
  }
}

/**
 * Each monitor keeps its own history, so undo goes to the one you last drew on —
 * not the one under the cursor, which is wherever the palette happens to be.
 */
function sendToFocused(channel) {
  const target = lastCanvas && !lastCanvas.isDestroyed() ? lastCanvas : overlays.focused()?.webContents
  if (target) target.send(channel)
}

function applyModes() {
  unbindDrawShortcuts()
  if (mode === 'draw') bindDrawShortcuts()

  overlays.setMode(mode, mode === 'draw' || frozen)
  palette.send('palette:mode', { mode, frozen })
  refreshTrayMenu()
}

function setMode(next) {
  if (mode === next) return
  mode = next
  if (mode === 'draw') frozen = false
  applyModes()
}

const toggleMode = (target) => setMode(mode === target ? 'off' : target)

/** Freeze keeps the ink visible and hands the mouse back; unfreezing resumes drawing. */
function toggleFreeze() {
  frozen = !frozen
  if (frozen && mode === 'draw') mode = 'off'
  else if (!frozen) mode = 'draw'
  applyModes()
}

function patchState(changes) {
  const state = settings.patch(changes)
  overlays.setState(state)
  palette.send('palette:state', state)
  refreshTrayMenu()
}

function setPaletteVisible(visible) {
  if (visible) palette.show()
  else palette.hide()
  settings.patch({ paletteVisible: visible })
  refreshTrayMenu()
}

// --- tray ------------------------------------------------------------------

function refreshTrayMenu() {
  if (!tray) return

  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: 'Dibujar',
      type: 'checkbox',
      checked: mode === 'draw',
      accelerator: 'Alt+D',
      click: () => toggleMode('draw')
    },
    {
      label: 'Láser',
      type: 'checkbox',
      checked: mode === 'laser',
      accelerator: 'Alt+L',
      click: () => toggleMode('laser')
    },
    {
      label: 'Congelar tinta',
      type: 'checkbox',
      checked: frozen,
      accelerator: 'Alt+Shift+D',
      click: toggleFreeze
    },
    {
      label: 'Desvanecer trazos',
      type: 'checkbox',
      checked: settings.get().fade,
      accelerator: 'Alt+P',
      click: () => patchState({ fade: !settings.get().fade })
    },
    { label: 'Limpiar pantalla', click: () => overlays.send('overlay:clear') },
    { type: 'separator' },
    {
      label: 'Mostrar botón flotante',
      type: 'checkbox',
      checked: palette.visible,
      click: (item) => setPaletteVisible(item.checked)
    },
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

  const status = { off: '', draw: ' — dibujando', laser: ' — láser' }[mode]
  tray.setToolTip(`YaWeb Pointer${status}`)
}

function createTray() {
  // 32px source lets Windows pick a crisp size on HiDPI displays.
  tray = new Tray(nativeImage.createFromPath(path.join(ICONS, 'icon-32.png')))
  tray.on('double-click', () => toggleMode('draw'))
  refreshTrayMenu()
}

// --- lifecycle -------------------------------------------------------------

app.whenReady().then(() => {
  overlays.onRaised = () => palette.raise()
  overlays.init(settings.get())

  palette.create(() => {
    palette.send('palette:state', settings.get())
    palette.send('palette:mode', { mode, frozen })
    if (settings.get().paletteVisible) palette.show()
    refreshTrayMenu()
  })

  createTray()

  globalShortcut.register('Alt+D', () => toggleMode('draw'))
  globalShortcut.register('Alt+L', () => toggleMode('laser'))
  globalShortcut.register('Alt+Shift+D', toggleFreeze)
  globalShortcut.register('Alt+P', () => patchState({ fade: !settings.get().fade }))
  globalShortcut.register('Alt+Q', () => app.quit())
})

// Launching the app again is how you get the button back if you hid it.
app.on('second-instance', () => {
  setPaletteVisible(true)
  palette.send('palette:expand')
})

// --- ipc -------------------------------------------------------------------

// Tool, colour and width changes made anywhere apply everywhere.
ipcMain.on('overlay:patch-state', (_event, changes) => patchState(changes))
ipcMain.on('palette:patch-state', (_event, changes) => patchState(changes))

// The text editor needs Esc and Ctrl+Z for itself while it has focus.
ipcMain.on('overlay:typing', (_event, typing) => {
  if (typing) unbindDrawShortcuts()
  else if (mode === 'draw') bindDrawShortcuts()
})

ipcMain.on('overlay:activity', (event) => { lastCanvas = event.sender })

// H hides the button while drawing, to record without it in frame.
ipcMain.on('overlay:toggle-palette', () => setPaletteVisible(!palette.visible))

ipcMain.on('palette:set-mode', (_event, next) => {
  if (['off', 'draw', 'laser'].includes(next)) setMode(next)
})
ipcMain.on('palette:toggle-freeze', toggleFreeze)
ipcMain.on('palette:undo', () => sendToFocused('overlay:undo'))
ipcMain.on('palette:redo', () => sendToFocused('overlay:redo'))
ipcMain.on('palette:clear', () => overlays.send('overlay:clear'))
ipcMain.on('palette:resize', (_event, size) => palette.setSize(size))
ipcMain.on('palette:drag-start', () => palette.startDrag())
ipcMain.on('palette:drag-end', () => palette.endDrag())

app.on('will-quit', () => globalShortcut.unregisterAll())
// Tray-resident app: overlay windows closing must not end the process.
app.on('window-all-closed', () => {})
