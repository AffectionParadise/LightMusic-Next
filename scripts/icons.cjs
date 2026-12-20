// Render the same artwork used in the title bar. Run npm run icons after changing cover.svg.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const { join } = require('node:path')
const root = join(__dirname, '..', 'resources')
const taskbarOnly = process.argv.includes('--taskbar')
const original = fs.readFileSync(join(root, 'icon/brand/cover.svg'), 'utf8')
const rounded = original.replace(
  /<path fill="([^"]+)" d="M0 0h24v24H0z"\/>/g,
  '<rect width="24" height="24" rx="7.2" fill="$1"/>'
)
if (!taskbarOnly)
  fs.writeFileSync(
    join(root, 'icon/brand/tray.svg'),
    rounded.replace('width="500" height="500"', 'width="32" height="32"')
  )
const artwork = 'data:image/svg+xml;base64,' + Buffer.from(rounded).toString('base64')
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256, 512, 1024]

function icns(type, data) {
  const header = Buffer.alloc(8)
  header.write(type)
  header.writeUInt32BE(data.length + 8, 4)
  return Buffer.concat([header, data])
}

app
  .whenReady()
  .then(async () => {
    const window = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true }
    })
    await window.loadURL('about:blank')
    const render = (source, dimensions) =>
      window.webContents.executeJavaScript(
        '(' +
          (async (url, sizes) => {
            const img = new Image()
            img.src = url
            await img.decode()
            return sizes.map((size) => {
              const canvas = document.createElement('canvas')
              canvas.width = canvas.height = size
              const ctx = canvas.getContext('2d')
              ctx.drawImage(img, 0, 0, size, size)
              return canvas.toDataURL('image/png').split(',')[1]
            })
          }).toString() +
          ')(' +
          JSON.stringify(source) +
          ',' +
          JSON.stringify(dimensions) +
          ')'
      )
    // Windows thumbnail buttons require raster NativeImages. Reuse the exact
    // transport glyphs and keep icon decoding out of the playback clock.
    const folder = join(root, 'taskbar')
    fs.mkdirSync(folder, { recursive: true })
    for (const [name, source] of Object.entries({
      previous: 'action/previousSolid',
      play: 'player/playSolid',
      pause: 'player/pauseSolid',
      next: 'action/nextSolid'
    })) {
      const svg = fs.readFileSync(join(root, 'icon', source + '.svg'), 'utf8')
      // Explorer paints the tiles. Keep the glyph backgrounds transparent
      // and use one blue accent for both states of the center control.
      const center = name === 'play' || name === 'pause'
      for (const [theme, color] of [
        ['dark', center ? '#9cdaff' : '#f4f8ff'],
        ['light', center ? '#0759a5' : '#25364d']
      ]) {
        const filled = svg
          .replaceAll('currentColor', color)
          .replace('<svg ', '<svg width="64" height="64" ')
        const url = 'data:image/svg+xml;base64,' + Buffer.from(filled).toString('base64')
        const [png] = await render(url, [64])
        fs.writeFileSync(join(folder, name + '-' + theme + '.png'), Buffer.from(png, 'base64'))
      }
    }
    if (taskbarOnly) return app.quit()
    const encoded = await render(artwork, sizes)
    const png = new Map(sizes.map((n, i) => [n, Buffer.from(encoded[i], 'base64')]))
    const win = sizes.filter((n) => n <= 256).reverse()
    const header = Buffer.alloc(6 + win.length * 16)
    header.writeUInt16LE(1, 2)
    header.writeUInt16LE(win.length, 4)
    let pos = header.length
    win.forEach((n, i) => {
      const p = 6 + i * 16
      header[p] = header[p + 1] = n % 256
      header.writeUInt16LE(1, p + 4)
      header.writeUInt16LE(32, p + 6)
      header.writeUInt32LE(png.get(n).length, p + 8)
      header.writeUInt32LE(pos, p + 12)
      pos += png.get(n).length
    })
    const mac = {
      icp4: 16,
      icp5: 32,
      icp6: 64,
      ic07: 128,
      ic08: 256,
      ic09: 512,
      ic10: 1024,
      ic11: 32,
      ic12: 64,
      ic13: 256,
      ic14: 512
    }
    fs.writeFileSync(join(root, 'logo.ico'), Buffer.concat([header, ...win.map((n) => png.get(n))]))
    fs.writeFileSync(
      join(root, 'logo.icns'),
      icns('icns', Buffer.concat(Object.entries(mac).map(([key, n]) => icns(key, png.get(n)))))
    )
    fs.writeFileSync(join(root, 'logo.png'), png.get(512))
    app.quit()
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
