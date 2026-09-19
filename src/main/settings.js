'use strict'

const { app } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const FILE = path.join(app.getPath('userData'), 'settings.json')

const DEFAULTS = {
  // Ink stays until you clear it. Turn fade on from the palette for demo-style strokes.
  fade: false,
  fadeDelay: 5000, // ms visible before fading, only used while fade is on
  fadeDuration: 600,
  tool: 'pen',
  colorIndex: 0,
  widthIndex: 1,
  paletteVisible: true,
  // Top-left of the floating button in screen DIPs; null means "pick a default".
  palette: null
}

let cache = null

function read() {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }
  } catch {
    // Missing or corrupt file: fall back to defaults rather than failing to boot.
    return { ...DEFAULTS }
  }
}

function get() {
  if (!cache) cache = read()
  return cache
}

function patch(changes) {
  cache = { ...get(), ...changes }
  try {
    fs.writeFileSync(FILE, JSON.stringify(cache, null, 2))
  } catch (err) {
    console.error('settings: could not save', err.message)
  }
  return cache
}

module.exports = { get, patch, DEFAULTS, FILE }
