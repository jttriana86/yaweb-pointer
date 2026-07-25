'use strict'

const { app } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const FILE = path.join(app.getPath('userData'), 'settings.json')

const DEFAULTS = {
  fadeDelay: 5000, // ms visible before fading; Infinity is not stored, use pin instead
  fadeDuration: 600,
  tool: 'pen',
  colorIndex: 0,
  widthIndex: 1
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
