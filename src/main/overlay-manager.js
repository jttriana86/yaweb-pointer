'use strict'

const { BrowserWindow, screen } = require('electron')
const path = require('node:path')

const PRELOAD = path.join(__dirname, '..', 'preload', 'bridge.js')
const PAGE = path.join(__dirname, '..', 'renderer', 'overlay', 'index.html')

/**
 * One transparent window per display. Each keeps its own canvas, so you draw on
 * the monitor your cursor is on, but they share tool state through the main
 * process — changing the colour on one applies everywhere.
 */
class OverlayManager {
  constructor() {
    /** @type {Map<number, BrowserWindow>} displayId -> window */
    this.windows = new Map()
    this.drawMode = false
    this.state = null
    this.rebuilding = false
  }

  init(state) {
    this.state = state
    this.syncDisplays()

    // Monitors can appear, vanish or be rearranged at any time.
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
      screen.on(event, () => this.syncDisplays())
    }
  }

  syncDisplays() {
    if (this.rebuilding) return
    this.rebuilding = true

    const displays = screen.getAllDisplays()
    const live = new Set(displays.map((d) => d.id))

    for (const [id, win] of this.windows) {
      if (!live.has(id)) {
        if (!win.isDestroyed()) win.destroy()
        this.windows.delete(id)
      }
    }

    for (const display of displays) {
      const existing = this.windows.get(display.id)
      if (existing && !existing.isDestroyed()) {
        existing.setBounds(display.bounds)
      } else {
        this.windows.set(display.id, this.createWindow(display))
      }
    }

    this.rebuilding = false
    this.applyDrawMode()
  }

  createWindow(display) {
    const { x, y, width, height } = display.bounds

    const win = new BrowserWindow({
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
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false,
        // Windows throttles background windows; the fade animation must not stall.
        backgroundThrottling: false
      }
    })

    // 'screen-saver' is the highest level Electron exposes — needed to sit above
    // the taskbar and most fullscreen apps.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.loadFile(PAGE)
    win.once('ready-to-show', () => {
      win.showInactive() // never steal focus from whatever is in front
      win.webContents.send('overlay:state', this.state)
      this.applyDrawMode()
    })

    return win
  }

  get all() {
    return [...this.windows.values()].filter((w) => !w.isDestroyed())
  }

  send(channel, payload) {
    for (const win of this.all) win.webContents.send(channel, payload)
  }

  /** The window on the display the cursor is currently on. */
  focused() {
    const point = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(point)
    return this.windows.get(display.id) ?? this.all[0]
  }

  setState(state) {
    this.state = state
    this.send('overlay:state', state)
  }

  setDrawMode(enabled) {
    this.drawMode = enabled
    this.applyDrawMode()
  }

  applyDrawMode() {
    // Only the display under the cursor gets the toolbar — several copies of it
    // across monitors would be noise.
    const active = this.drawMode ? this.focused() : null

    for (const win of this.all) {
      // forward:true keeps move events flowing while clicks pass through.
      win.setIgnoreMouseEvents(!this.drawMode, { forward: true })
      win.setFocusable(this.drawMode)
      win.webContents.send('overlay:draw-mode', {
        enabled: this.drawMode,
        toolbar: win === active
      })
    }

    if (active) active.focus()
  }
}

module.exports = { OverlayManager }
