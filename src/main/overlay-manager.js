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
    this.mode = 'off'
    this.inkVisible = false
    this.state = null
    this.rebuilding = false
    this.laserTimer = null
    this.laserDisplay = null
    // Set by main: the palette must be re-raised whenever an overlay takes focus.
    this.onRaised = () => {}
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
    this.applyMode()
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
      this.applyMode()
    })
    // Clicking an overlay lifts it above the palette, which shares its level.
    win.on('focus', () => this.onRaised())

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

  /** @param {'off' | 'draw' | 'laser'} mode */
  setMode(mode, inkVisible) {
    this.mode = mode
    this.inkVisible = inkVisible
    this.applyMode()
  }

  applyMode() {
    const drawing = this.mode === 'draw'
    const active = drawing ? this.focused() : null

    for (const win of this.all) {
      // Only drawing captures the mouse; the laser and frozen ink never block a click.
      win.setIgnoreMouseEvents(!drawing)
      win.setFocusable(drawing)
      win.webContents.send('overlay:mode', { mode: this.mode, inkVisible: this.inkVisible })
    }

    if (active) active.focus()

    if (this.mode === 'laser') this.startLaser()
    else this.stopLaser()

    this.onRaised()
  }

  // --- laser -----------------------------------------------------------------

  /**
   * The overlay is click-through while the laser is on, so it gets no pointer
   * events of its own: main polls the cursor and feeds the display it is on.
   * The timer only exists while the laser does.
   */
  startLaser() {
    if (this.laserTimer) return
    this.laserTimer = setInterval(() => {
      const point = screen.getCursorScreenPoint()
      const display = screen.getDisplayNearestPoint(point)

      if (this.laserDisplay !== null && this.laserDisplay !== display.id) {
        this.sendTo(this.laserDisplay, 'overlay:laser', null)
      }
      this.laserDisplay = display.id
      this.sendTo(display.id, 'overlay:laser', {
        x: point.x - display.bounds.x,
        y: point.y - display.bounds.y
      })
    }, 1000 / 60)
  }

  stopLaser() {
    if (!this.laserTimer) return
    clearInterval(this.laserTimer)
    this.laserTimer = null
    this.laserDisplay = null
  }

  sendTo(displayId, channel, payload) {
    const win = this.windows.get(displayId)
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

module.exports = { OverlayManager }
