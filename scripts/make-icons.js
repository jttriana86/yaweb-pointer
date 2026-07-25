'use strict'

/**
 * Rasterizes assets/lion.svg into the PNG sizes the tray and the installer need.
 * Uses Electron's own Chromium so the project needs no image dependencies.
 *
 *   npm run icons
 */

const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const SIZES = [512, 256, 128, 64, 48, 32, 16]
const ROOT = path.join(__dirname, '..')
const ASSETS = path.join(ROOT, 'assets')
const OUT = path.join(ASSETS, 'icons')

// Render at 2x the largest size so downscaling stays sharp.
const CANVAS = 1024

async function main() {
  const svg = fs.readFileSync(path.join(ASSETS, 'lion.svg'), 'utf8')
  fs.mkdirSync(OUT, { recursive: true })

  const page = path.join(OUT, '_render.html')
  fs.writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8">
     <style>
       /* overflow:hidden or Chromium's scrollbars end up baked into the capture */
       html,body{margin:0;padding:0;overflow:hidden;background:transparent}
       body::-webkit-scrollbar{display:none}
       svg{display:block;width:${CANVAS}px;height:${CANVAS}px}
     </style>
     ${svg}`
  )

  const win = new BrowserWindow({
    width: CANVAS,
    height: CANVAS,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    useContentSize: true
  })

  await win.loadFile(page)
  // Give the compositor a couple of frames before grabbing the pixels.
  await win.webContents.executeJavaScript(
    'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
  )

  const shot = await win.capturePage()

  for (const size of SIZES) {
    const image = shot.resize({ width: size, height: size, quality: 'best' })
    fs.writeFileSync(path.join(OUT, `icon-${size}.png`), image.toPNG())
    console.log(`icon-${size}.png`)
  }

  fs.unlinkSync(page)
  win.destroy()
  app.quit()
}

app.whenReady().then(main).catch((err) => {
  console.error(err)
  process.exit(1)
})
