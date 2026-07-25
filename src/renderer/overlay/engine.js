'use strict'

export const TOOLS = ['pen', 'highlighter', 'arrow', 'rect', 'ellipse', 'text']

export const COLORS = [
  '#E63950', // YaWeb red
  '#F5A623', // amber
  '#2ECC71', // green
  '#3B82F6', // blue
  '#FFFFFF', // white
  '#111111'  // black
]

export const WIDTHS = [2, 4, 6, 10, 16]

// Timings live here until the settings window exists (phase 6).
export const config = {
  fadeDelay: 5000, // ms a shape stays fully visible after you finish it
  fadeDuration: 600, // ms the fade-out animation takes
  tool: 'pen',
  colorIndex: 0,
  widthIndex: 1
}

export const currentColor = () => COLORS[config.colorIndex]
export const currentWidth = () => WIDTHS[config.widthIndex]
// Text scales with the width setting so one control drives both.
export const fontSizeFor = (width) => 14 + width * 3.5

const HIGHLIGHTER_ALPHA = 0.35
const HIGHLIGHTER_SCALE = 3.5

/**
 * Every drawing is a "shape": pen and highlighter keep a point list, the geometric
 * tools keep an origin and a moving end point, text keeps a string. Fading is
 * derived from `finishedAt` on each frame, so there are no per-shape timers.
 */
export class Engine {
  constructor(baseCanvas, liveCanvas) {
    this.baseCanvas = baseCanvas
    this.liveCanvas = liveCanvas
    this.base = baseCanvas.getContext('2d')
    this.live = liveCanvas.getContext('2d')

    this.shapes = []
    this.current = null
    this.pinMode = false

    this.frame = null
    this.baseDirty = true

    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  resize() {
    const dpr = window.devicePixelRatio || 1
    const w = window.innerWidth
    const h = window.innerHeight

    for (const [canvas, ctx] of [[this.baseCanvas, this.base], [this.liveCanvas, this.live]]) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
    }

    this.baseDirty = true
    this.tick()
  }

  // --- input ---------------------------------------------------------------

  begin(x, y) {
    this.current = {
      type: config.tool,
      color: currentColor(),
      width: currentWidth(),
      pinned: this.pinMode,
      finishedAt: null,
      points: [{ x, y }],
      from: { x, y },
      to: { x, y }
    }
    this.start()
  }

  extend(x, y, constrain = false) {
    const shape = this.current
    if (!shape) return

    if (shape.type === 'pen' || shape.type === 'highlighter') {
      const last = shape.points[shape.points.length - 1]
      // Skip sub-pixel jitter: fewer points means a cheaper redraw every frame.
      if (Math.hypot(x - last.x, y - last.y) < 1.2) return
      shape.points.push({ x, y })
    } else {
      shape.to = constrain ? constrainTo(shape.from, { x, y }, shape.type) : { x, y }
    }

    this.drawLive()
  }

  end() {
    const shape = this.current
    if (!shape) return
    this.current = null
    this.clearLive()

    // Discard accidental clicks that produced nothing.
    const isDot = shape.type === 'pen' || shape.type === 'highlighter'
      ? shape.points.length < 2
      : Math.hypot(shape.to.x - shape.from.x, shape.to.y - shape.from.y) < 4

    if (isDot) {
      this.start()
      return
    }

    this.commit(shape)
  }

  /** Adds a finished shape and starts its fade clock. */
  commit(shape) {
    // The clock starts when you finish, not when you start — otherwise a slow,
    // careful drawing would begin vanishing while you are still making it.
    shape.finishedAt = performance.now()
    shape.pinned = this.pinMode
    this.shapes.push(shape)
    this.baseDirty = true
    this.start()
  }

  addText(x, y, text) {
    if (!text.trim()) return
    this.commit({
      type: 'text',
      color: currentColor(),
      width: currentWidth(),
      pinned: this.pinMode,
      finishedAt: null,
      at: { x, y },
      text,
      fontSize: fontSizeFor(currentWidth())
    })
  }

  cancel() {
    this.current = null
    this.clearLive()
  }

  // --- commands ------------------------------------------------------------

  /**
   * Turning pin on also rescues whatever is still on screen, so you can save a
   * drawing that was about to fade instead of redrawing it.
   */
  setPin(enabled) {
    this.pinMode = enabled
    if (enabled) {
      for (const shape of this.shapes) shape.pinned = true
      this.baseDirty = true
      this.start()
    }
  }

  undo() {
    if (this.shapes.length === 0) return
    this.shapes.pop()
    this.baseDirty = true
    this.start()
  }

  clear() {
    this.shapes = []
    this.current = null
    this.clearLive()
    this.baseDirty = true
    this.start()
  }

  // --- rendering -----------------------------------------------------------

  clearLive() {
    this.live.clearRect(0, 0, this.liveCanvas.width, this.liveCanvas.height)
  }

  opacityOf(shape, now) {
    // fadeDelay 0 means "never fade" (the slider's last step).
    if (shape.pinned || shape.finishedAt === null || config.fadeDelay === 0) return 1
    const age = now - shape.finishedAt
    if (age < config.fadeDelay) return 1
    return 1 - (age - config.fadeDelay) / config.fadeDuration
  }

  paint(ctx, shape, alpha) {
    const highlighter = shape.type === 'highlighter'

    ctx.save()
    ctx.globalAlpha = alpha * (highlighter ? HIGHLIGHTER_ALPHA : 1)
    ctx.strokeStyle = shape.color
    ctx.fillStyle = shape.color
    ctx.lineWidth = highlighter ? shape.width * HIGHLIGHTER_SCALE : shape.width

    switch (shape.type) {
      case 'pen':
      case 'highlighter':
        paintFreehand(ctx, shape.points)
        break
      case 'arrow':
        paintArrow(ctx, shape.from, shape.to, ctx.lineWidth)
        break
      case 'rect':
        ctx.strokeRect(
          Math.min(shape.from.x, shape.to.x),
          Math.min(shape.from.y, shape.to.y),
          Math.abs(shape.to.x - shape.from.x),
          Math.abs(shape.to.y - shape.from.y)
        )
        break
      case 'ellipse':
        ctx.beginPath()
        ctx.ellipse(
          (shape.from.x + shape.to.x) / 2,
          (shape.from.y + shape.to.y) / 2,
          Math.abs(shape.to.x - shape.from.x) / 2,
          Math.abs(shape.to.y - shape.from.y) / 2,
          0, 0, Math.PI * 2
        )
        ctx.stroke()
        break
      case 'text':
        paintText(ctx, shape)
        break
    }

    ctx.restore()
  }

  drawLive() {
    if (!this.current) return
    this.clearLive()
    this.paint(this.live, this.current, 1)
  }

  drawBase(now) {
    this.base.clearRect(0, 0, this.baseCanvas.width, this.baseCanvas.height)

    for (let i = this.shapes.length - 1; i >= 0; i--) {
      if (this.opacityOf(this.shapes[i], now) <= 0) this.shapes.splice(i, 1)
    }
    for (const shape of this.shapes) {
      this.paint(this.base, shape, this.opacityOf(shape, now))
    }
  }

  /**
   * The loop only runs while something can still change. Once everything is
   * pinned it stops entirely, so an idle overlay costs no CPU.
   */
  needsFrames(now) {
    if (config.fadeDelay === 0) return false
    return this.shapes.some((s) => !s.pinned && this.opacityOf(s, now) > 0)
  }

  tick() {
    const now = performance.now()
    if (this.baseDirty || this.needsFrames(now)) {
      this.drawBase(now)
      this.baseDirty = false
    }
    this.frame = this.needsFrames(now) ? requestAnimationFrame(() => this.tick()) : null
  }

  start() {
    if (this.frame === null) this.tick()
  }
}

// --- painters ---------------------------------------------------------------

function paintFreehand(ctx, points) {
  ctx.beginPath()
  if (points.length < 3) {
    const a = points[0]
    const b = points[points.length - 1]
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
  } else {
    // Quadratic curves through the midpoints smooth out mouse jitter.
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) / 2
      const my = (points[i].y + points[i + 1].y) / 2
      ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my)
    }
    const last = points[points.length - 1]
    ctx.lineTo(last.x, last.y)
  }
  ctx.stroke()
}

function paintArrow(ctx, from, to, width) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  const head = Math.max(12, width * 3.2)

  // Stop the shaft short of the tip so the head has a clean point.
  const shaftX = to.x - Math.cos(angle) * head * 0.6
  const shaftY = to.y - Math.sin(angle) * head * 0.6

  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(shaftX, shaftY)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(to.x, to.y)
  ctx.lineTo(to.x - Math.cos(angle - 0.42) * head, to.y - Math.sin(angle - 0.42) * head)
  ctx.lineTo(to.x - Math.cos(angle + 0.42) * head, to.y - Math.sin(angle + 0.42) * head)
  ctx.closePath()
  ctx.fill()
}

function paintText(ctx, shape) {
  ctx.font = `600 ${shape.fontSize}px "Segoe UI", system-ui, sans-serif`
  ctx.textBaseline = 'top'
  // A dark halo keeps light text readable over light backgrounds.
  ctx.lineWidth = Math.max(2, shape.fontSize / 8)
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.lineJoin = 'round'

  const lines = shape.text.split('\n')
  const lineHeight = shape.fontSize * 1.25

  lines.forEach((line, i) => {
    const y = shape.at.y + i * lineHeight
    ctx.strokeText(line, shape.at.x, y)
    ctx.fillStyle = shape.color
    ctx.fillText(line, shape.at.x, y)
  })
}

/** Shift-drag: perfect squares and circles, arrows snapped to 45°. */
function constrainTo(from, to, type) {
  const dx = to.x - from.x
  const dy = to.y - from.y

  if (type === 'arrow') {
    const step = Math.PI / 4
    const angle = Math.round(Math.atan2(dy, dx) / step) * step
    const len = Math.hypot(dx, dy)
    return { x: from.x + Math.cos(angle) * len, y: from.y + Math.sin(angle) * len }
  }

  const size = Math.max(Math.abs(dx), Math.abs(dy))
  return { x: from.x + Math.sign(dx) * size, y: from.y + Math.sign(dy) * size }
}
