'use strict'

const { BrowserWindow, screen } = require('electron')
const path = require('node:path')

const PRELOAD = path.join(__dirname, '..', 'preload', 'palette-bridge.js')
const PAGE = path.join(__dirname, '..', 'renderer', 'palette', 'index.html')

// Size of the collapsed window: the 56px button plus room for its shadow.
// Must match --cell in the palette page.
const CELL = 76
const EDGE_MARGIN = 24
const DRAG_INTERVAL = 8

/**
 * The floating button. It lives in its own window above the overlays, so a
 * click on it can never leave a scribble on the canvas underneath.
 *
 * `anchor` is where the button itself sits. The window grows away from the
 * nearest screen edges when the palette opens, so the button never jumps.
 */
class PaletteWindow {
  constructor({ anchor, onMoved }) {
    this.anchor = anchor
    this.onMoved = onMoved
    this.size = { width: CELL, height: CELL }
    this.layout = { side: 'left', vside: 'top' }
    this.dragTimer = null
    /** @type {BrowserWindow | null} */
    this.win = null
  }

  create(onReady) {
    if (!this.anchor || !this.isOnScreen(this.anchor)) this.anchor = this.defaultAnchor()

    this.win = new BrowserWindow({
      ...this.bounds(),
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
      // Never focusable: the overlay keeps the keyboard while you click here.
      focusable: false,
      show: false,
      webPreferences: {
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    this.win.setAlwaysOnTop(true, 'screen-saver')
    this.win.loadFile(PAGE)
    this.win.webContents.once('did-finish-load', () => {
      this.updateLayout()
      onReady()
    })
  }

  get alive() {
    return this.win !== null && !this.win.isDestroyed()
  }

  get visible() {
    return this.alive && this.win.isVisible()
  }

  send(channel, payload) {
    if (this.alive) this.win.webContents.send(channel, payload)
  }

  show() {
    if (!this.alive) return
    if (!this.isOnScreen(this.anchor)) this.anchor = this.defaultAnchor()
    this.updateLayout()
    this.win.showInactive()
    this.raise()
  }

  hide() {
    if (this.alive) this.win.hide()
  }

  /** Overlays share our always-on-top level; whoever was raised last wins. */
  raise() {
    if (this.visible) this.win.moveTop()
  }

  // --- geometry --------------------------------------------------------------

  defaultAnchor() {
    const area = screen.getPrimaryDisplay().workArea
    return {
      x: area.x + area.width - CELL - EDGE_MARGIN,
      y: area.y + area.height - CELL - EDGE_MARGIN
    }
  }

  isOnScreen(point) {
    return screen.getAllDisplays().some(({ workArea: a }) =>
      point.x >= a.x - CELL / 2 && point.x <= a.x + a.width - CELL / 2 &&
      point.y >= a.y - CELL / 2 && point.y <= a.y + a.height - CELL / 2)
  }

  display() {
    return screen.getDisplayNearestPoint({
      x: Math.round(this.anchor.x + CELL / 2),
      y: Math.round(this.anchor.y + CELL / 2)
    })
  }

  bounds() {
    const { width, height } = this.size
    const area = this.display().workArea
    const clamp = (value, min, max) => Math.round(Math.max(min, Math.min(value, max)))

    const x = this.layout.side === 'left' ? this.anchor.x : this.anchor.x + CELL - width
    const y = this.layout.vside === 'top' ? this.anchor.y : this.anchor.y + CELL - height

    return {
      x: clamp(x, area.x, area.x + area.width - width),
      y: clamp(y, area.y, area.y + area.height - height),
      width,
      height
    }
  }

  applyBounds() {
    // Always pass the size too: position-only moves drift on fractional DPI.
    if (this.alive) this.win.setBounds(this.bounds())
  }

  /** Which half of the screen the button is in decides where the palette opens. */
  updateLayout() {
    const area = this.display().workArea
    const layout = {
      side: this.anchor.x + CELL / 2 < area.x + area.width / 2 ? 'left' : 'right',
      vside: this.anchor.y + CELL / 2 < area.y + area.height / 2 ? 'top' : 'bottom'
    }
    this.layout = layout
    this.send('palette:layout', layout)
    this.applyBounds()
  }

  /** The page measures its own content; the window just follows. */
  setSize({ width, height }) {
    this.size = {
      width: Math.max(CELL, Math.ceil(width)),
      height: Math.max(CELL, Math.ceil(height))
    }
    this.applyBounds()
  }

  // --- dragging --------------------------------------------------------------

  /**
   * The button must be both clickable and draggable, which rules out
   * -webkit-app-region. The page tells us when a drag starts and ends; we follow
   * the cursor from here because the window moves under the pointer.
   */
  startDrag() {
    if (this.dragTimer) return
    const start = screen.getCursorScreenPoint()
    const offset = { x: start.x - this.anchor.x, y: start.y - this.anchor.y }

    this.dragTimer = setInterval(() => {
      const point = screen.getCursorScreenPoint()
      this.anchor = { x: point.x - offset.x, y: point.y - offset.y }
      this.applyBounds()
    }, DRAG_INTERVAL)
  }

  endDrag() {
    if (!this.dragTimer) return
    clearInterval(this.dragTimer)
    this.dragTimer = null

    // Snap back inside the screen if it was dropped past an edge.
    const area = this.display().workArea
    this.anchor = {
      x: Math.round(Math.max(area.x, Math.min(this.anchor.x, area.x + area.width - CELL))),
      y: Math.round(Math.max(area.y, Math.min(this.anchor.y, area.y + area.height - CELL)))
    }
    this.updateLayout()
    this.onMoved(this.anchor)
  }
}

module.exports = { PaletteWindow }
