'use strict'

// Timings live here until the settings window exists (phase 6).
export const config = {
  fadeDelay: 5000, // ms a stroke stays fully visible after you lift the pen
  fadeDuration: 600, // ms the fade-out animation takes
  color: '#E63950',
  width: 5
}

/**
 * A stroke is a list of points plus the moment it was finished. Fading is derived
 * from that timestamp on every frame, so there are no per-stroke timers to cancel.
 */
export class Engine {
  constructor(baseCanvas, liveCanvas) {
    this.baseCanvas = baseCanvas
    this.liveCanvas = liveCanvas
    this.base = baseCanvas.getContext('2d')
    this.live = liveCanvas.getContext('2d')

    this.strokes = []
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
      points: [{ x, y }],
      color: config.color,
      width: config.width,
      pinned: this.pinMode,
      finishedAt: null
    }
    this.start()
  }

  extend(x, y) {
    if (!this.current) return
    const points = this.current.points
    const last = points[points.length - 1]
    // Skip sub-pixel jitter: fewer points means a cheaper redraw every frame.
    if (Math.hypot(x - last.x, y - last.y) < 1.2) return
    points.push({ x, y })
    this.drawLive()
  }

  end() {
    if (!this.current) return
    // The fade clock starts when you lift the pen, not when you start drawing —
    // otherwise a slow, careful stroke would begin vanishing mid-draw.
    this.current.finishedAt = performance.now()
    this.strokes.push(this.current)
    this.current = null
    this.live.clearRect(0, 0, this.liveCanvas.width, this.liveCanvas.height)
    this.baseDirty = true
    this.start()
  }

  // --- commands ------------------------------------------------------------

  /**
   * Turning pin on also rescues whatever is still on screen, so you can save a
   * drawing that was about to fade instead of redrawing it.
   */
  togglePin() {
    this.pinMode = !this.pinMode
    if (this.pinMode) {
      for (const stroke of this.strokes) stroke.pinned = true
      this.baseDirty = true
      this.start()
    }
    return this.pinMode
  }

  undo() {
    if (this.strokes.length === 0) return
    this.strokes.pop()
    this.baseDirty = true
    this.start()
  }

  clear() {
    this.strokes = []
    this.current = null
    this.live.clearRect(0, 0, this.liveCanvas.width, this.liveCanvas.height)
    this.baseDirty = true
    this.start()
  }

  get isEmpty() {
    return this.strokes.length === 0 && !this.current
  }

  // --- rendering -----------------------------------------------------------

  opacityOf(stroke, now) {
    if (stroke.pinned || stroke.finishedAt === null) return 1
    const age = now - stroke.finishedAt
    if (age < config.fadeDelay) return 1
    return 1 - (age - config.fadeDelay) / config.fadeDuration
  }

  strokePath(ctx, stroke, alpha) {
    const points = stroke.points
    ctx.globalAlpha = alpha
    ctx.strokeStyle = stroke.color
    ctx.lineWidth = stroke.width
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
        const mid = {
          x: (points[i].x + points[i + 1].x) / 2,
          y: (points[i].y + points[i + 1].y) / 2
        }
        ctx.quadraticCurveTo(points[i].x, points[i].y, mid.x, mid.y)
      }
      const last = points[points.length - 1]
      ctx.lineTo(last.x, last.y)
    }

    ctx.stroke()
    ctx.globalAlpha = 1
  }

  drawLive() {
    if (!this.current) return
    this.live.clearRect(0, 0, this.liveCanvas.width, this.liveCanvas.height)
    this.strokePath(this.live, this.current, 1)
  }

  drawBase(now) {
    this.base.clearRect(0, 0, this.baseCanvas.width, this.baseCanvas.height)
    let animating = false

    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const alpha = this.opacityOf(this.strokes[i], now)
      if (alpha <= 0) {
        this.strokes.splice(i, 1)
        continue
      }
      if (alpha < 1) animating = true
    }

    for (const stroke of this.strokes) {
      this.strokePath(this.base, stroke, this.opacityOf(stroke, now))
    }

    return animating
  }

  /**
   * The loop only runs while something can still change: a stroke fading out or a
   * stroke waiting to start fading. Once everything is pinned it stops entirely,
   * so an idle overlay costs no CPU.
   */
  needsFrames(now) {
    return this.strokes.some((s) => !s.pinned && this.opacityOf(s, now) > 0)
  }

  tick() {
    const now = performance.now()
    if (this.baseDirty || this.needsFrames(now)) {
      this.drawBase(now)
      this.baseDirty = false
    }

    if (this.needsFrames(now)) {
      this.frame = requestAnimationFrame(() => this.tick())
    } else {
      this.frame = null
    }
  }

  start() {
    if (this.frame === null) this.tick()
  }
}
