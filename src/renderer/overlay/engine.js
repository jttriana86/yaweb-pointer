'use strict'

export const TOOLS = ['pen', 'highlighter', 'eraser', 'arrow', 'rect', 'ellipse', 'text']

export const COLORS = [
  '#E63950', // YaWeb red
  '#F5A623', // amber
  '#2ECC71', // green
  '#3B82F6', // blue
  '#FFFFFF', // white
  '#111111'  // black
]

export const WIDTHS = [2, 4, 6, 10, 16]

// Mirrors the settings owned by the main process; see main/settings.js.
export const config = {
  fade: false, // off: ink stays until cleared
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
// The ring you see is exactly the area that erases.
export const eraserRadius = () => 6 + currentWidth() * 2

const HIGHLIGHTER_ALPHA = 0.35
const HIGHLIGHTER_SCALE = 3.5

const LASER_TRAIL_MS = 260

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
    this.pinMode = true

    // History holds operations, not snapshots: { kind: 'add', shape } or
    // { kind: 'remove', items: [{ shape, index }] } for erasing and clearing.
    this.undoStack = []
    this.redoStack = []
    this.onActivity = () => {}

    this.erasing = null
    this.pointer = null

    this.laserOn = false
    this.laserPoint = null
    this.laserTrail = []
    this.laserFrame = null
    this.laserDirtyRect = null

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
    if (config.tool === 'eraser') {
      this.erasing = { items: [], last: { x, y } }
      this.eraseAt(x, y)
      return
    }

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
    this.pointer = { x, y }

    if (this.erasing) {
      this.sweepEraser(x, y)
      this.drawLive()
      return
    }

    const shape = this.current
    if (!shape) {
      // The eraser ring follows the cursor even when nothing is being erased.
      if (config.tool === 'eraser') this.drawLive()
      return
    }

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
    if (this.erasing) {
      // One drag is one undo step, however many shapes it took.
      if (this.erasing.items.length > 0) this.record({ kind: 'remove', items: this.erasing.items })
      this.erasing = null
      return
    }

    const shape = this.current
    if (!shape) return
    this.current = null
    this.drawLive()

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
    this.record({ kind: 'add', shape })
    this.baseDirty = true
    this.start()
  }

  addText(x, y, text) {
    if (!text.trim()) return
    const fontSize = fontSizeFor(currentWidth())
    this.commit({
      type: 'text',
      color: currentColor(),
      width: currentWidth(),
      pinned: this.pinMode,
      finishedAt: null,
      at: { x, y },
      text,
      fontSize,
      box: measureText(this.base, text, fontSize) // for the eraser's hit test
    })
  }

  cancel() {
    this.current = null
    this.erasing = null
    this.pointer = null
    this.clearLive()
  }

  // --- eraser --------------------------------------------------------------

  /**
   * Between two pointer events the hand travels 20-40px. Erasing only where the
   * events land leaves islands of ink, so the disc is swept along the path.
   */
  sweepEraser(x, y) {
    const { last } = this.erasing
    const step = eraserRadius() / 2
    const steps = Math.max(1, Math.ceil(Math.hypot(x - last.x, y - last.y) / step))

    for (let i = 1; i <= steps; i++) {
      this.eraseAt(last.x + (x - last.x) * (i / steps), last.y + (y - last.y) * (i / steps))
    }
    this.erasing.last = { x, y }
  }

  eraseAt(x, y) {
    const radius = eraserRadius()
    for (let i = this.shapes.length - 1; i >= 0; i--) {
      if (!hits(this.shapes[i], x, y, radius)) continue
      this.erasing.items.push({ shape: this.shapes[i], index: i })
      this.shapes.splice(i, 1)
      this.baseDirty = true
    }
    if (this.baseDirty) this.start()
  }

  // --- history -------------------------------------------------------------

  record(op) {
    this.undoStack.push(op)
    this.redoStack = []
    this.onActivity()
  }

  remove(items) {
    for (const { shape } of items) {
      const i = this.shapes.indexOf(shape)
      if (i !== -1) this.shapes.splice(i, 1)
    }
  }

  /** Items were removed one by one, so they go back in reverse to land on their old index. */
  restore(items) {
    const now = performance.now()
    for (const { shape, index } of [...items].reverse()) {
      // Restart the fade clock: bringing ink back only to watch it vanish is useless.
      shape.finishedAt = now
      this.shapes.splice(Math.min(index, this.shapes.length), 0, shape)
    }
  }

  undo() {
    const op = this.undoStack.pop()
    if (!op) return
    if (op.kind === 'add') this.remove([{ shape: op.shape }])
    else this.restore(op.items)
    this.redoStack.push(op)
    this.afterHistory()
  }

  redo() {
    const op = this.redoStack.pop()
    if (!op) return
    if (op.kind === 'add') this.restore([{ shape: op.shape, index: this.shapes.length }])
    else this.remove(op.items)
    this.undoStack.push(op)
    this.afterHistory()
  }

  afterHistory() {
    this.baseDirty = true
    this.onActivity()
    this.start()
  }

  // --- commands ------------------------------------------------------------

  /**
   * Pinned is "fade off". Turning it on also rescues whatever is still on
   * screen, so you can save a drawing that was about to fade instead of
   * redrawing it.
   */
  setPin(enabled) {
    if (this.pinMode === enabled) return
    this.pinMode = enabled
    if (enabled) {
      for (const shape of this.shapes) shape.pinned = true
      this.baseDirty = true
      this.start()
    }
  }

  /** Clearing is an operation like any other, so a slip of the hand can be undone. */
  clear() {
    this.current = null
    this.erasing = null
    this.drawLive()
    if (this.shapes.length === 0) return

    // Highest index first, the same order the eraser records them in.
    const items = this.shapes.map((shape, index) => ({ shape, index })).reverse()
    this.shapes = []
    this.record({ kind: 'remove', items })
    this.baseDirty = true
    this.start()
  }

  // --- rendering -----------------------------------------------------------

  clearLive() {
    this.live.clearRect(0, 0, this.liveCanvas.width, this.liveCanvas.height)
  }

  opacityOf(shape, now) {
    if (shape.pinned || shape.finishedAt === null || !config.fade || config.fadeDelay === 0) return 1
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
    this.clearLive()
    if (this.current) this.paint(this.live, this.current, 1)

    if (config.tool === 'eraser' && this.pointer) {
      // A thin continuous ring: a dashed one reads as flicker while it moves.
      const ctx = this.live
      ctx.save()
      ctx.beginPath()
      ctx.arc(this.pointer.x, this.pointer.y, eraserRadius(), 0, Math.PI * 2)
      ctx.lineWidth = 1.5
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)'
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)'
      ctx.shadowBlur = 3
      ctx.stroke()
      ctx.restore()
    }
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
   * The loop only runs while something can still change. Once nothing fades it
   * stops entirely, so an idle overlay costs no CPU.
   */
  needsFrames(now) {
    if (!config.fade || config.fadeDelay === 0) return false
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

  // --- laser ---------------------------------------------------------------

  /** Laser and drawing are exclusive, so the laser borrows the live canvas. */
  setLaser(enabled) {
    if (this.laserOn === enabled) return
    this.laserOn = enabled
    this.laserTrail = []
    this.laserPoint = null
    this.laserDirtyRect = null
    this.clearLive()

    if (enabled) {
      this.laserTick()
    } else if (this.laserFrame !== null) {
      cancelAnimationFrame(this.laserFrame)
      this.laserFrame = null
    }
  }

  /** `point` is null when the cursor is on another monitor. */
  moveLaser(point) {
    if (!this.laserOn) return
    this.laserPoint = point
    if (!point) return

    const last = this.laserTrail[this.laserTrail.length - 1]
    if (last && last.x === point.x && last.y === point.y) return
    this.laserTrail.push({ x: point.x, y: point.y, t: performance.now() })
  }

  laserTick() {
    const now = performance.now()
    while (this.laserTrail.length > 0 && now - this.laserTrail[0].t > LASER_TRAIL_MS) this.laserTrail.shift()

    // Only the rectangle the last frame touched is wiped, never the whole screen.
    if (this.laserDirtyRect) {
      const { x, y, w, h } = this.laserDirtyRect
      this.live.clearRect(x, y, w, h)
      this.laserDirtyRect = null
    }
    if (this.laserPoint) {
      const scale = 0.8 + config.widthIndex * 0.2
      this.laserDirtyRect = paintLaser(this.live, this.laserTrail, this.laserPoint, currentColor(), scale)
    }

    this.laserFrame = this.laserOn ? requestAnimationFrame(() => this.laserTick()) : null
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

const fontFor = (fontSize) => `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`

function paintText(ctx, shape) {
  ctx.font = fontFor(shape.fontSize)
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

function measureText(ctx, text, fontSize) {
  ctx.save()
  ctx.font = fontFor(fontSize)
  const lines = text.split('\n')
  const w = Math.max(...lines.map((line) => ctx.measureText(line).width))
  ctx.restore()
  return { w, h: lines.length * fontSize * 1.25 }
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

// --- eraser hit testing -------------------------------------------------------

function distToSegment(px, py, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2))
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t))
}

function nearPolyline(points, x, y, reach, closed = false) {
  const count = closed ? points.length : points.length - 1
  for (let i = 0; i < count; i++) {
    if (distToSegment(x, y, points[i], points[(i + 1) % points.length]) <= reach) return true
  }
  return false
}

/** Does the eraser disc at (x, y) touch this shape's ink? Outlines only: shapes are not filled. */
export function hits(shape, x, y, radius) {
  const highlighter = shape.type === 'highlighter'
  const reach = radius + (highlighter ? shape.width * HIGHLIGHTER_SCALE : shape.width) / 2

  switch (shape.type) {
    case 'pen':
    case 'highlighter':
      return nearPolyline(shape.points, x, y, reach)
    case 'arrow':
      return distToSegment(x, y, shape.from, shape.to) <= reach + Math.max(12, shape.width * 3.2) / 2
    case 'rect': {
      const { from, to } = shape
      return nearPolyline([from, { x: to.x, y: from.y }, to, { x: from.x, y: to.y }], x, y, reach, true)
    }
    case 'ellipse': {
      const cx = (shape.from.x + shape.to.x) / 2
      const cy = (shape.from.y + shape.to.y) / 2
      const rx = Math.abs(shape.to.x - shape.from.x) / 2
      const ry = Math.abs(shape.to.y - shape.from.y) / 2
      const ring = []
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2
        ring.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry })
      }
      return nearPolyline(ring, x, y, reach, true)
    }
    case 'text':
      return x >= shape.at.x - radius && x <= shape.at.x + shape.box.w + radius &&
        y >= shape.at.y - radius && y <= shape.at.y + shape.box.h + radius
  }
  return false
}

// --- laser painter ------------------------------------------------------------

const rgba = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** Catmull-Rom through the polled cursor points, so fast moves stay round. */
function smoothTrail(points) {
  if (points.length < 3) return points
  const out = []
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    for (let s = 0; s < 4; s++) {
      const t = s / 4
      const t2 = t * t
      const t3 = t2 * t
      out.push({
        x: 0.5 * (2 * p1.x + (p2.x - p0.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (3 * p1.x - p0.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (p2.y - p0.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (3 * p1.y - p0.y - 3 * p2.y + p3.y) * t3)
      })
    }
  }
  out.push(points[points.length - 1])
  return out
}

/**
 * A variable-width trail is a polygon, not a stack of line segments: stroking
 * one segment per sample leaves visible joints where partial alphas overlap.
 * The ribbon is one closed contour that tapers towards the tail, filled once
 * per layer with a single gradient.
 */
function trailContour(center, headWidth) {
  const n = center.length - 1
  const left = []
  const right = []

  for (let i = 0; i <= n; i++) {
    const a = center[Math.max(0, i - 1)]
    const b = center[Math.min(n, i + 1)]
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const nx = -(b.y - a.y) / len
    const ny = (b.x - a.x) / len
    const half = (headWidth / 2) * Math.pow(i / n, 0.7)
    left.push({ x: center[i].x + nx * half, y: center[i].y + ny * half })
    right.push({ x: center[i].x - nx * half, y: center[i].y - ny * half })
  }
  return left.concat(right.reverse())
}

/** Paints trail + dot and returns the rectangle it touched. */
function paintLaser(ctx, trail, point, color, scale) {
  const bloom = 26 * scale
  let minX = point.x - bloom
  let minY = point.y - bloom
  let maxX = point.x + bloom
  let maxY = point.y + bloom

  ctx.save()

  if (trail.length >= 2) {
    const center = smoothTrail(trail)
    const tail = center[0]
    const head = center[center.length - 1]

    for (const p of center) {
      minX = Math.min(minX, p.x - bloom)
      minY = Math.min(minY, p.y - bloom)
      maxX = Math.max(maxX, p.x + bloom)
      maxY = Math.max(maxY, p.y + bloom)
    }

    // Wide glow, body, hot core.
    const layers = [
      { width: 22 * scale, paint: color, alpha: 0.16 },
      { width: 10 * scale, paint: color, alpha: 0.55 },
      { width: 3.5 * scale, paint: '#FFFFFF', alpha: 0.85 }
    ]
    for (const layer of layers) {
      const fade = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y)
      fade.addColorStop(0, rgba(layer.paint, 0))
      fade.addColorStop(1, rgba(layer.paint, layer.alpha))
      ctx.fillStyle = fade

      const contour = trailContour(center, layer.width)
      ctx.beginPath()
      ctx.moveTo(contour[0].x, contour[0].y)
      for (let i = 1; i < contour.length; i++) ctx.lineTo(contour[i].x, contour[i].y)
      ctx.closePath()
      ctx.fill()
    }
  }

  const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, bloom)
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)')
  glow.addColorStop(0.16, 'rgba(255, 255, 255, 0.95)')
  glow.addColorStop(0.3, rgba(color, 0.9))
  glow.addColorStop(0.55, rgba(color, 0.32))
  glow.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(point.x, point.y, bloom, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()

  return { x: Math.floor(minX) - 2, y: Math.floor(minY) - 2, w: Math.ceil(maxX - minX) + 4, h: Math.ceil(maxY - minY) + 4 }
}
