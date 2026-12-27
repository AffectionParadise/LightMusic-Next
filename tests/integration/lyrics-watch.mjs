import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtemp, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const viewer = new URL('../../docs/guides/lyrics-watch.html', import.meta.url)
const names = ['words', 'line', 'duet']
const clip = (name, ext) => new URL('clips/' + name + '.' + ext, viewer)

// Check the actual MP4 sample descriptions and media handlers, not just its extension.
function boxes(buffer) {
  const entries = []
  for (let offset = 0; offset < buffer.length;) {
    const size = buffer.readUInt32BE(offset)
    assert.ok(size >= 8 && size <= buffer.length - offset)
    entries.push([
      buffer.toString('ascii', offset + 4, offset + 8),
      buffer.subarray(offset + 8, offset + size)
    ])
    offset += size
  }
  return entries
}
const findBox = (buf, key) => boxes(buf).find(([type]) => type === key)[1]
for (const name of names)
  test(name + ' is a video-only AVC clip with a complete, seekable WebP preview', () => {
    const mp4 = readFileSync(clip(name, 'mp4'))
    const top = boxes(mp4).map(([type]) => type)
    assert.ok(top.includes('mdat') && top.indexOf('moov') < top.indexOf('mdat'))
    const moov = findBox(mp4, 'moov')
    const tracks = boxes(moov).filter(([type]) => type === 'trak')
    assert.equal(tracks.length, 1)
    const media = findBox(tracks[0][1], 'mdia')
    assert.equal(findBox(media, 'hdlr').toString('ascii', 8, 12), 'vide')
    const stsd = ['minf', 'stbl', 'stsd'].reduce(findBox, media)
    assert.equal(stsd.toString('ascii', 12, 16), 'avc1')
    const header = findBox(moov, 'mvhd')
    assert.equal(header[0], 0)
    const length = (header.readUInt32BE(16) * 1000) / header.readUInt32BE(12)
    for (const [suffix, fps] of [
      ['', 15],
      ['-lite', 10]
    ]) {
      const webp = readFileSync(clip(name + suffix, 'webp'))
      if (suffix) assert.ok(webp.length < 1000000)
      assert.equal(webp.toString('ascii', 0, 4), 'RIFF')
      assert.equal(webp.readUInt32LE(4) + 8, webp.length)
      assert.equal(webp.toString('ascii', 8, 12), 'WEBP')
      let frames = 0,
        time = 0
      for (let p = 12; p < webp.length;) {
        const size = webp.readUInt32LE(p + 4)
        assert.ok(p + size + 8 <= webp.length)
        if (webp.toString('ascii', p, p + 4) === 'ANMF') {
          assert.equal(webp.readUIntLE(p + 8, 6), 0, 'frame must start at the origin')
          assert.deepEqual(webp.subarray(p + 14, p + 20), webp.subarray(24, 30))
          assert.equal(webp.toString('ascii', p + 24, p + 28), 'VP8 ')
          time += webp.readUIntLE(p + 20, 3)
          frames++
        }
        p += size + 8 + (size & 1)
      }
      assert.ok(Math.abs(time - length) <= 1)
      assert.equal(frames, Math.round((length * fps) / 1000))
    }
  })

const browser = process.argv.find((arg) => arg.startsWith('--browser='))?.slice(10)
if (browser)
  test('exports a single offline file and always paints the last requested frame', async (t) => {
    const { chromium, webkit, firefox } = await import('playwright')
    const engine = { edge: chromium, chromium, webkit, firefox }[browser]
    const app = await engine.launch({ headless: true, ...(browser === 'edge' && { channel: 'msedge' }) })
    t.after(() => app.close())
    const page = await app.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    // Export through the real button, with local copies standing in for the public images.
    let attempts = 0
    await page.route('https://raw.githubusercontent.com/**', (route) => {
      const name = names.find((n) =>
        route
          .request()
          .url()
          .endsWith('/clips/' + n + '.webp')
      )
      if (!name) return route.abort()
      if (name === 'words' && ++attempts === 1)
        return route.fulfill({
          status: 503,
          body: 'retry',
          headers: { 'Access-Control-Allow-Origin': '*' }
        })
      return route.fulfill({
        path: fileURLToPath(clip(name, 'webp')),
        headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'image/webp' }
      })
    })
    await page.goto(viewer.href)
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
    const dir = await mkdtemp(join(tmpdir(), 'lyrics-watch-'))
    const path = join(dir, 'offline.html')
    const url = pathToFileURL(path)
    t.after(async () => {
      await unlink(path).catch((e) => {
        if (e.code !== 'ENOENT') throw e
      })
      await rmdir(dir)
    })
    await file.saveAs(path)
    assert.equal(attempts, 2, 'share pending load, retry 503 once')
    await page.unrouteAll()
    await page.context().setOffline(true)
    await page.goto(url.href)
    assert.equal(await page.locator('#save').isVisible(), false)
    const waitForPaint = () =>
      page.waitForFunction(() => {
        const seek = document.querySelector('#seek')
        return (
          !seek.disabled &&
          Number(document.querySelector('#count').textContent.split(' ')[0]) === Number(seek.value) + 1
        )
      })
    for (let i = 0; i < names.length; i++) {
      await page.locator('nav button').nth(i).click()
      await waitForPaint()
      const slider = page.locator('#seek')
      const box = await slider.boundingBox()
      const y = box.y + box.height / 2
      const x = (p) => box.x + 9 + (box.width - 18) * p
      const seen = new Map()
      for (const target of [0.5, 0.1, 0.9, 0.5, 0.1, 0.9]) {
        await page.mouse.move(x(0.36), y)
        await page.mouse.down()
        for (const p of [0.2, 0.95, 0.12, 0.88, target]) await page.mouse.move(x(p), y, { steps: 2 })
        await page.mouse.up()
        await waitForPaint()
        const read = () => page.locator('canvas').evaluate((c) => c.toDataURL())
        const pixels = await read()
        await new Promise((r) => setTimeout(r, 250))
        assert.ok((await read()) === pixels, 'a stale decode replaced the selected frame')
        const ratio = await slider.evaluate((s) => Number(s.value) / Number(s.max))
        assert.ok(Math.abs(ratio - target) < 0.012)
        if (seen.has(target)) assert.ok(pixels === seen.get(target))
        seen.set(target, pixels)
      }
      assert.equal(new Set(seen.values()).size, 3)
    }
    assert.deepEqual(errors, [])
  })
