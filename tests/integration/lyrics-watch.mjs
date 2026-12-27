import { createLyricsPages } from '../../scripts/lyrics-pages.mjs'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { Script } from 'node:vm'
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

    const compact = readFileSync(clip(name + '-lite', 'mp4'))
    assert.ok(compact.length < mp4.length / 4, 'compact video must save at least 75%')
    const smallTop = boxes(compact).map(([type]) => type)
    assert.ok(smallTop.includes('mdat') && smallTop.indexOf('moov') < smallTop.indexOf('mdat'))
    const small = findBox(compact, 'moov')
    assert.equal(boxes(small).filter(([tag]) => tag === 'trak').length, 1)
    const track = findBox(findBox(small, 'trak'), 'mdia')
    assert.equal(findBox(track, 'hdlr').toString('ascii', 8, 12), 'vide')
    const table = findBox(findBox(track, 'minf'), 'stbl')
    const desc = findBox(table, 'stsd')
    assert.equal(desc.toString('ascii', 12, 16), 'avc1')
    assert.equal(desc.readUInt16BE(40), 360)
    const mvhd = findBox(small, 'mvhd')
    assert.equal(mvhd[0], 0)
    const ms = (mvhd.readUInt32BE(16) * 1000) / mvhd.readUInt32BE(12)
    assert.ok(Math.abs(ms - length) <= 1000 / 30, 'duration within one 30 fps frame')
    assert.equal(findBox(table, 'stsz').readUInt32BE(8), Math.round((ms * 30) / 1000))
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

test('viewer pins the length and SHA-256 of each distributed clip', () => {
  const html = readFileSync(viewer, 'utf8')
  for (const id of names)
    for (const [suffix, ext] of [
      ['', 'mp4'],
      ['-lite', 'mp4'],
      ['', 'webp'],
      ['-lite', 'webp']
    ]) {
      const b = readFileSync(clip(id + suffix, ext))
      const digest = createHash('sha256').update(b).digest('hex')
      const flat = html.replace(/\s+/g, '')
      assert.ok(
        flat.includes("'" + id + suffix + '.' + ext + "':[" + b.length + ",'" + digest + "'"),
        id + suffix + '.' + ext
      )
    }
})

test('Pages output contains only the viewer, its worker and the twelve verified assets', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'lyrics-pages-'))
  const out = join(dir, 'site')
  const files = createLyricsPages(out)
  t.after(async () => {
    for (const f of files) await unlink(join(out, f))
    await rmdir(join(out, 'clips'))
    await rmdir(out)
    await rmdir(dir)
  })
  const assets = names.flatMap((n) =>
    ['.webp', '-lite.webp', '.mp4', '-lite.mp4'].map((ext) => 'clips/' + n + ext)
  )
  assert.deepEqual(files, [...assets, 'index.html', 'lyrics-watch-sw.js', '.nojekyll'])
  assert.throws(() => createLyricsPages(out), { code: 'EEXIST' })
  const page = readFileSync(join(out, 'index.html'), 'utf8')
  const main = page.match(/<script>([\s\S]+?)<\/script>/)
  assert.ok(main)
  assert.doesNotThrow(() => new Script(main[1], { filename: 'lyrics-watch.html' }))
  const posters = JSON.parse(
    page.match(/<script id="posters" type="application\/json">([^<]+)<\/script>/)[1]
  )
  for (const name of names) {
    const webp = readFileSync(clip(name + '-lite', 'webp'))
    const image = Buffer.from(posters[name], 'base64')
    const start = webp.indexOf('ANMF')
    assert.equal(image.readUInt32LE(4) + 8, image.length)
    assert.ok(
      image.subarray(12).equals(webp.subarray(start + 24, start + 8 + webp.readUInt32LE(start + 4)))
    )
  }
  for (const file of assets)
    assert.ok(readFileSync(join(out, file)).equals(readFileSync(new URL(file, viewer))))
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
    await page.route('https://affectionparadise.github.io/LightMusic-Next/**', (route) => {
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

if (browser)
  test('recovers from throttling and truncated responses, verifies bytes and reuses assets after reload', async (t) => {
    const { chromium, webkit, firefox } = await import('playwright')
    const engine = { edge: chromium, chromium, webkit, firefox }[browser]
    const app = await engine.launch({ headless: true, ...(browser === 'edge' && { channel: 'msedge' }) })
    t.after(() => app.close())
    const requests = new Map()
    const prefix = 128 * 1024
    const server = createServer((req, res) => {
      const file = req.url.slice('/clips/'.length)
      if (req.url === '/')
        return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(readFileSync(viewer))
      if (!req.url.startsWith('/clips/') || !/^(words|line|duet)(-lite)?\.(webp|mp4)$/.test(file))
        return res.writeHead(404).end()
      const hits = requests.get(file) || []
      hits.push({ range: req.headers.range || '', at: Date.now() })
      requests.set(file, hits)
      const data = readFileSync(new URL('clips/' + file, viewer))
      const headers = {
        'Cache-Control': 'no-store',
        'Content-Type': file.endsWith('mp4') ? 'video/mp4' : 'image/webp'
      }
      if (file === 'words.webp') {
        if (hits.length === 1) return res.writeHead(429, { 'Retry-After': '1' }).end()
        if (hits.length === 2) return res.writeHead(503).end()
      }
      if (file === 'duet.webp' && hits.length === 1) data[data.length - 11] ^= 1
      if ((file === 'line.webp' || file.endsWith('.mp4')) && hits.length === 1) {
        res.writeHead(200, headers)
        res.write(data.subarray(0, prefix))
        if (file === 'words.mp4') return
        return res.end()
      }
      if (req.headers.range && file !== 'line.mp4') {
        const from = Number(req.headers.range.slice(6, -1))
        const start = file === 'duet.mp4' ? 0 : from
        return res
          .writeHead(206, {
            ...headers,
            'Content-Range': 'bytes ' + start + '-' + (data.length - 1) + '/' + data.length
          })
          .end(data.subarray(start))
      }
      res.writeHead(200, headers).end(data)
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    t.after(() => {
      server.close()
      server.closeAllConnections()
    })
    const page = await app.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(15000)
    const base = 'http://127.0.0.1:' + server.address().port + '/'
    const wait = () =>
      page.waitForFunction(
        () =>
          document.querySelector('#count').textContent.includes(' / ') &&
          !document.querySelector('#seek').disabled
      )
    await page.goto(base + '#words')
    await wait()
    const hits = requests.get('words.webp')
    assert.equal(hits.length, 3)
    assert.ok(hits[1].at - hits[0].at >= 950)
    for (let i = 0; i < 3; i++) {
      const id = names[i]
      await page.locator('nav button').nth(i).tap()
      await wait()
      assert.ok(page.url().endsWith('#' + id))
      const button = page.locator('#video')
      if (!i) {
        await button.tap()
        await page
          .locator('#saving')
          .filter({ hasText: /[1-9]\d*%/ })
          .waitFor()
        await page.locator('#cancel').tap()
        await page
          .locator('#saving')
          .filter({ hasText: /已取消/ })
          .waitFor()
      }
      const [download] = await Promise.all([page.waitForEvent('download'), button.tap()])
      assert.equal(download.suggestedFilename(), 'LightMusic-' + id + '.mp4')
      assert.ok(readFileSync(await download.path()).equals(readFileSync(clip(id, 'mp4'))))
      await download.delete()
      assert.equal(requests.get(id + '.mp4')[1].range, 'bytes=' + prefix + '-')
      assert.equal(requests.get(id + '.mp4').length, i === 2 ? 3 : 2)
    }
    assert.equal(requests.get('duet.mp4')[2].range, '', 'stop requesting an untrustworthy range')
    assert.equal(requests.get('line.webp')[1].range, 'bytes=' + prefix + '-')
    assert.equal(
      requests.get('duet.webp').length,
      2,
      'a file with the correct size but wrong content must be rejected'
    )
    const total = () => Array.from(requests.values()).reduce((count, list) => count + list.length, 0)
    const before = total()
    await page.reload()
    await wait()
    for (let i = 0; i < 3; i++) {
      await page.locator('nav button').nth(i).tap()
      await wait()
    }
    assert.equal(total(), before, 'a warm visit should not fetch the same files')
    await page.locator('#clear').tap()
    await page.locator('#state').filter({ hasText: '已清除' }).waitFor()
    await page.reload()
    await wait()
    assert.equal(total(), before + 1)
    assert.deepEqual(errors, [])
  })

if (browser)
  test('a slow deep link chooses lite, survives a failed navigation and resumes a stalled MP4', async (t) => {
    const { chromium, webkit, firefox } = await import('playwright')
    const engine = { edge: chromium, chromium, webkit, firefox }[browser]
    const app = await engine.launch({ headless: true, ...(browser === 'edge' && { channel: 'msedge' }) })
    t.after(() => app.close())
    const dir = await mkdtemp(join(tmpdir(), 'lyrics-load-')),
      out = join(dir, 'site')
    const files = createLyricsPages(out)
    t.after(async () => {
      for (const f of files) await unlink(join(out, f))
      await rmdir(join(out, 'clips'))
      await rmdir(out)
      await rmdir(dir)
    })
    let down = false,
      navigations = 0
    const hits = []
    const server = createServer((req, res) => {
      const file = req.url === '/' ? 'index.html' : req.url.slice(1)
      if (!files.includes(file)) return res.writeHead(404).end()
      if (file === 'index.html') navigations++
      if (file.startsWith('clips/')) hits.push([file, req.headers.range])
      if (down) return res.writeHead(503).end()
      const data = readFileSync(join(out, file))
      const prefix = 65536
      if (file === 'clips/line.webp' || (file === 'clips/line.mp4' && !req.headers.range)) {
        res.writeHead(200, {
          'Content-Type': file.endsWith('mp4') ? 'video/mp4' : 'image/webp',
          'Content-Length': data.length
        })
        res.write(data.subarray(0, prefix))
        return
      }
      if (req.headers.range)
        return res
          .writeHead(206, {
            'Content-Type': 'video/mp4',
            'Content-Range': 'bytes ' + prefix + '-' + (data.length - 1) + '/' + data.length
          })
          .end(data.subarray(prefix))
      res
        .writeHead(200, {
          'Content-Type': file.endsWith('html')
            ? 'text/html; charset=utf-8'
            : file.endsWith('.js')
              ? 'text/javascript'
              : 'image/webp',
          'Cache-Control': 'no-store'
        })
        .end(data)
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    t.after(() => {
      server.close()
      server.closeAllConnections()
    })
    const page = await app.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true })
    const wait = () =>
      page.waitForFunction(() => document.querySelector('#count')?.textContent.includes('/ 150 '))
    await page.goto('http://127.0.0.1:' + server.address().port + '/#line')
    await page.waitForFunction(() => {
      const p = document.getElementById('poster')
      return !p.hidden && p.naturalWidth === 212
    })
    await wait()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    assert.deepEqual(
      hits.map((r) => r[0]),
      ['clips/line.webp', 'clips/line-lite.webp']
    )
    assert.equal(navigations, 1, 'install must not fetch the HTML a second time')
    down = true
    assert.equal((await page.reload()).status(), 200)
    await wait()
    assert.equal(hits.length, 2)
    assert.equal(navigations, 2)
    down = false
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#video').tap()])
    assert.ok(readFileSync(await download.path()).equals(readFileSync(clip('line', 'mp4'))))
    assert.deepEqual(hits.slice(2), [
      ['clips/line.mp4', undefined],
      ['clips/line.mp4', 'bytes=65536-']
    ])
    await download.delete()
  })

if (browser)
  test('rapid reselection preserves each playhead and shares compact files with the offline export', async (t) => {
    const { chromium, webkit, firefox } = await import('playwright')
    const engine = { edge: chromium, chromium, webkit, firefox }[browser]
    const app = await engine.launch({ headless: true, ...(browser === 'edge' && { channel: 'msedge' }) })
    t.after(() => app.close())
    const hits = [],
      errors = []
    let releaseLine
    const server = createServer((req, res) => {
      if (req.url === '/')
        return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(readFileSync(viewer))
      if (!/^\/clips\/(words|line|duet)(-lite)?\.(mp4|webp)$/.test(req.url)) return res.writeHead(404).end()
      const file = req.url.slice(7)
      hits.push(file)
      const data = readFileSync(new URL('clips/' + file, viewer))
      res.writeHead(200, {
        'Content-Type': file.endsWith('mp4') ? 'video/mp4' : 'image/webp',
        'Cache-Control': 'no-store'
      })
      if (file === 'line-lite.webp') {
        res.write(data.subarray(0, 98304))
        releaseLine = () => res.end(data.subarray(98304))
      } else res.end(data)
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    t.after(() => {
      server.close()
      server.closeAllConnections()
    })
    const page = await app.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true })
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    const base = 'http://127.0.0.1:' + server.address().port + '/'
    const wait = () =>
      page.waitForFunction(
        () =>
          !document.querySelector('#seek').disabled &&
          parseInt(document.querySelector('#count').textContent) ===
            1 + Number(document.querySelector('#seek').value)
      )
    const quality = async (n) => {
      await page.locator('#quality button').nth(n).tap()
      await wait()
    }
    const tab = (i) => page.locator('nav button').nth(i).tap()
    const seek = (i) =>
      page.locator('#seek').evaluate((el, value) => {
        el.value = value
        el.dispatchEvent(new Event('input'))
      }, i)
    await page.goto(base)
    await wait()
    await quality(2)
    await seek(44)
    await wait()
    const pixels = () => page.locator('canvas').evaluate((c) => c.toDataURL())
    const first = await pixels()
    for (let n = 0; n < 4; n++) {
      await quality(1)
      assert.ok(Math.abs(Number(await page.locator('#time').innerText()) - 2.933) <= 0.05)
      await quality(2)
      assert.equal(await page.locator('#seek').inputValue(), '44')
      assert.ok((await pixels()) === first)
    }
    await quality(1)
    await tab(1)
    await page.locator('#state').filter({ hasText: /\d+%/ }).waitFor()
    await page.evaluate(() => {
      const nav = document.querySelectorAll('nav button'),
        q = document.querySelectorAll('#quality button')
      for (let k = 0; k < 8; k++) {
        nav[2].click()
        q[2].click()
        nav[1].click()
        q[1].click()
      }
    })
    const saving = page.waitForEvent('download')
    await page.locator('#compact').tap()
    await page.locator('#saving').filter({ hasText: /%/ }).waitFor()
    releaseLine()
    const file = await saving
    assert.equal(file.suggestedFilename(), 'LightMusic-Lyrics-lite.html')
    await wait()
    assert.deepEqual(hits.slice().sort(), ['words.webp', ...names.map((n) => n + '-lite.webp')].sort())
    const data = readFileSync(await file.path(), 'utf8')
    const embedded = JSON.parse(
      data.match(/<script id="clips" type="application\/json">([\s\S]*?)<\/script>/)[1]
    )
    for (const name of names)
      assert.ok(
        Buffer.from(embedded[name + '-lite'], 'base64').equals(readFileSync(clip(name + '-lite', 'webp')))
      )
    await file.delete()
    await seek(93)
    await tab(0)
    await wait()
    await quality(2)
    assert.ok((await pixels()) === first)
    await quality(1)
    await tab(1)
    await wait()
    assert.equal(await page.locator('#seek').inputValue(), '93')
    await page.reload()
    await wait()
    assert.equal(
      await page.evaluate(
        () =>
          new DOMParser()
            .parseFromString(template, 'text/html')
            .querySelectorAll('.row button:disabled,#seek:disabled').length
      ),
      4,
      'offline template must start with controls disabled'
    )
    const before = hits.length
    const [second] = await Promise.all([page.waitForEvent('download'), page.locator('#compact').tap()])
    assert.equal(hits.length, before, 'warm export must not request a clip again')
    await second.delete()
    assert.deepEqual(errors, [])
  })

if (browser)
  test('compact MP4 resumes after cancellation, reload and a network outage without changing targets', async (t) => {
    const { chromium, webkit, firefox } = await import('playwright')
    const engine = { edge: chromium, chromium, webkit, firefox }[browser]
    const app = await engine.launch({ headless: true, ...(browser === 'edge' && { channel: 'msedge' }) })
    t.after(() => app.close())
    const hits = [],
      errors = [],
      prefix = 65536
    const source = readFileSync(clip('line-lite', 'mp4'))
    const server = createServer((req, res) => {
      if (req.url === '/')
        return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(readFileSync(viewer))
      if (/^\/clips\/(words|line|duet)(-lite)?\.webp$/.test(req.url))
        return res
          .writeHead(200, { 'Content-Type': 'image/webp' })
          .end(readFileSync(new URL(req.url.slice(1), viewer)))
      if (req.url !== '/clips/line-lite.mp4') return res.writeHead(404).end()
      const start = req.headers.range ? parseInt(req.headers.range.slice(6)) : 0
      hits.push(req.headers.range)
      const headers = {
        'Content-Type': 'video/mp4',
        'Cache-Control': 'no-store',
        'Content-Length': source.length - start
      }
      if (start)
        headers['Content-Range'] = 'bytes ' + start + '-' + (source.length - 1) + '/' + source.length
      res.writeHead(start ? 206 : 200, headers)
      if (hits.length <= 2) return res.write(source.subarray(start, start + prefix))
      res.end(source.subarray(start))
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    t.after(() => {
      server.close()
      server.closeAllConnections()
    })
    const page = await app.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true })
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    const wait = () => page.waitForFunction(() => !document.querySelector('#seek')?.disabled)
    const tap = (selector) => page.locator(selector).tap()
    const status = (text) => page.locator('#saving').filter({ hasText: text }).waitFor()
    await page.goto('http://127.0.0.1:' + server.address().port + '/#line')
    await wait()
    await tap('#quick')
    await status('9%')
    await tap('#cancel')
    await status('已取消')
    await page.reload()
    await wait()
    await tap('#quick')
    await status('19%')
    await page.context().setOffline(true)
    await status('等待恢复联网')
    assert.deepEqual(hits, [undefined, 'bytes=' + prefix + '-'])
    const event = page.waitForEvent('download')
    await page.context().setOffline(false)
    await page.locator('nav button').first().tap()
    const file = await event
    assert.equal(file.suggestedFilename(), 'LightMusic-line-lite.mp4')
    assert.ok(readFileSync(await file.path()).equals(source))
    await file.delete()
    assert.deepEqual(hits, [undefined, 'bytes=' + prefix + '-', 'bytes=' + 2 * prefix + '-'])
    await page.locator('nav button').nth(1).tap()
    await wait()
    await page.reload()
    await wait()
    const [cached] = await Promise.all([page.waitForEvent('download'), tap('#quick')])
    assert.ok(readFileSync(await cached.path()).equals(source))
    await cached.delete()
    assert.equal(hits.length, 3)
    assert.deepEqual(errors, [])
  })

if (browser)
  test('slow hosted video splits without overlap, reload skips received parts and bad ranges fall back', async (t) => {
    const { chromium, webkit, firefox } = await import('playwright')
    const engine = { edge: chromium, chromium, webkit, firefox }[browser]
    const app = await engine.launch({ headless: true, ...(browser === 'edge' && { channel: 'msedge' }) })
    t.after(() => app.close())
    const page = await app.newPage({
      viewport: { width: 390, height: 820 },
      hasTouch: true,
      serviceWorkers: 'block'
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(15000)
    const site = 'https://affectionparadise.github.io/LightMusic-Next/'
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Range',
      'Cache-Control': 'no-store'
    }
    const observed = new Map()
    let outageAt = 0,
      recoveredAt = 0
    let resume
    const recovered = new Promise((resolve) => {
      resume = resolve
    })
    let paused = true,
      release,
      releasePreview
    const hold = new Promise((r) => {
        release = r
      }),
      preview = new Promise((r) => {
        releasePreview = r
      })
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    )
    await page.route('**/*', async (route) => {
      const req = route.request(),
        u = new URL(req.url())
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (req.resourceType() === 'document')
        return route.fulfill({ path: fileURLToPath(viewer), contentType: 'text/html; charset=utf-8' })
      const leaf = u.pathname.split('/').pop()
      if (leaf.endsWith('.webp')) {
        await preview
        return route
          .fulfill({
            body: readFileSync(new URL('clips/' + leaf, viewer)),
            headers,
            contentType: 'image/webp'
          })
          .catch(() => {})
      }
      if (!leaf.endsWith('.mp4')) return route.abort()
      const file = leaf.split('.')[0]
      const raw = readFileSync(clip(file, 'mp4'))
      const list = observed.get(file) || []
      observed.set(file, list)
      const range = req.headers().range
      if (!range) {
        list.push({ full: true })
        return route.fulfill({ body: raw, headers, contentType: 'video/mp4' })
      }
      const [lo, hi] = range.slice(6).split('-').map(Number)
      if (paused && lo === 0) {
        await hold
        return route.abort().catch(() => {})
      }
      const body = raw.subarray(lo, hi + 1)
      const h = { ...headers }
      if (u.hostname !== 'raw.githubusercontent.com')
        h['Content-Range'] = 'bytes ' + lo + '-' + hi + '/' + raw.length
      if (file === 'words' && lo === 0) body[123] ^= 1
      if (file === 'duet') {
        if (u.hostname === 'raw.githubusercontent.com') {
          if (!outageAt) {
            outageAt = Date.now()
            return route.fulfill({ status: 503, headers })
          }
          if (!recoveredAt) {
            recoveredAt = Date.now()
            resume()
          }
        } else if (lo === 0) await recovered
      }
      list.push({ lo, hi, server: u.hostname })
      return route.fulfill({ status: 206, headers: h, body, contentType: 'video/mp4' }).catch(() => {})
    })
    await page.goto(site + '#line')
    await page.locator('#video').tap()
    await page.waitForFunction(
      () => parseInt(document.querySelector('#saving').textContent.match(/(\d+)%/)?.[1] || 0) >= 90
    )
    await page.locator('#cancel').tap()
    await page.locator('#saving').filter({ hasText: '已取消' }).waitFor()
    paused = false
    release()
    await page.reload()
    for (const id of ['line', 'duet', 'words']) {
      await page.locator('nav button').nth(names.indexOf(id)).tap()
      const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#video').tap()])
      const original = readFileSync(clip(id, 'mp4'))
      assert.ok(readFileSync(await file.path()).equals(original), id)
      await file.delete()
      const list = observed.get(id)
      const spans = list.filter((p) => !p.full).sort((a, b) => a.lo - b.lo)
      assert.ok(spans.length >= 2, id)
      let next = 0
      for (const { lo, hi } of spans) {
        assert.equal(lo, next, id + ' overlap or gap')
        next = hi + 1
      }
      assert.equal(next, original.length)
      assert.equal(list.length - spans.length, id === 'words' ? 1 : 0)
      if (id !== 'words') assert.equal(new Set(spans.map((r) => r.server)).size, 2)
      if (id === 'duet')
        assert.ok(
          outageAt > 0 && recoveredAt - outageAt >= 550,
          'wait before readmitting the failed origin'
        )
    }
    releasePreview()
    assert.deepEqual(errors, [])
  })

if (browser)
  test('hosted video reclaims stalled ranges, reopens a failed origin and shares a download across tabs', async (t) => {
    const { chromium, webkit, firefox } = await import('playwright')
    const engine = { edge: chromium, chromium, webkit, firefox }[browser]
    const app = await engine.launch({ headless: true, ...(browser === 'edge' && { channel: 'msedge' }) })
    const stress = process.argv.includes('--stress')
    const input = readFileSync(clip('line', 'mp4'))
    const preview = readFileSync(clip('line-lite', 'webp'))
    const ranges = []
    let previews = 0
    const spans = [],
      attempts = [],
      errors = [],
      servers = []
    let html,
      start = 0,
      inFlight = 0,
      peak = 0
    t.after(async () => {
      await app.close()
      for (const server of servers) {
        server.close()
        server.closeAllConnections()
      }
    })

    // A real HTTP body that stops after a non-aligned prefix reproduces WebKit's
    // stalled read. Keep the rate cap per origin even when a spare slot moves over.
    async function origin(backup) {
      let transfers = 0
      const server = createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Headers', 'Range')
        res.setHeader('Access-Control-Expose-Headers', 'Retry-After')
        res.setHeader('Cache-Control', 'no-store')
        if (req.method === 'OPTIONS') return res.writeHead(204).end()
        if (req.url === '/')
          return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
        if (req.url === '/clips/line-lite.webp') {
          if (!req.headers.range) {
            previews++
            res.writeHead(200, { 'Content-Type': 'image/webp', 'Content-Length': preview.length })
            res.write(preview.subarray(0, 8192))
            const timer = setTimeout(() => res.write(preview.subarray(8192, 16384)), 2800)
            res.once('close', () => clearTimeout(timer))
            return
          }
          const [begin, last] = req.headers.range.slice(6).split('-').map(Number)
          ranges.push({ begin, last, backup })
          return res
            .writeHead(206, {
              'Content-Type': 'image/webp',
              'Content-Range': 'bytes ' + begin + '-' + last + '/' + preview.length
            })
            .end(preview.subarray(begin, last + 1))
        }
        if (/^\/clips\/(line|duet|words)(-lite)?\.webp$/.test(req.url))
          return res
            .writeHead(200, { 'Content-Type': 'image/webp' })
            .end(readFileSync(new URL(req.url.slice(1), viewer)))
        if (req.url !== '/clips/line.mp4') return res.writeHead(404).end()
        if (!req.headers.range) {
          errors.push('unexpected full response')
          return res.writeHead(200).end(input)
        }
        const [begin, last] = req.headers.range.slice(6).split('-').map(Number)
        const now = Date.now()
        start ||= now
        if (backup) attempts.push(now - start)
        if (backup && attempts.length === 2 && !stress)
          return res.writeHead(503, { 'Retry-After': '2' }).end()
        if (backup && attempts.length > 1 && stress && now - start < 25000) return
        const span = { begin, end: begin, backup }
        spans.push(span)
        res.writeHead(206, {
          'Content-Type': 'video/mp4',
          'Content-Length': last + 1 - begin,
          'Content-Range': 'bytes ' + begin + '-' + last + '/' + input.length
        })
        if (backup && attempts.length === 1) {
          span.end += 39565
          res.write(input.subarray(begin, span.end))
          if (!stress) setTimeout(() => res.destroy(), 180)
          return
        }
        transfers++
        peak = Math.max(peak, ++inFlight)
        let prev = now,
          budget = 0
        const timer = setInterval(
          () => {
            const at = Date.now()
            budget += ((at - prev) * (stress ? 18 : 640) * 1024) / (transfers * 1000)
            prev = at
            const next = Math.min(last + 1, begin + Math.floor(budget))
            if (next > span.end) res.write(input.subarray(span.end, next))
            span.end = next
            if (span.end === last + 1) res.end()
          },
          stress ? 65 : 25
        )
        res.once('close', () => {
          transfers--
          inFlight--
          clearInterval(timer)
        })
      })
      servers.push(server)
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      return 'http://127.0.0.1:' + server.address().port + '/'
    }
    const site = await origin(false)
    const mirror = await origin(true)
    html = readFileSync(viewer, 'utf8')
      .replace('https://affectionparadise.github.io/LightMusic-Next/', site)
      .replace(
        /https:\/\/raw\.githubusercontent\.com\/AffectionParadise\/LightMusic-Next\/\w+\/docs\/guides\//,
        mirror
      )
    assert.ok(html.includes(site) && html.includes(mirror))
    const context = await app.newContext({
      viewport: { width: 390, height: 860 },
      hasTouch: true,
      serviceWorkers: 'block'
    })
    await context.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    )
    const [first, other] = await Promise.all([context.newPage(), context.newPage()])
    for (const page of [first, other]) {
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(site + '#line')
      await page.waitForFunction(() => !document.querySelector('#seek').disabled)
    }
    assert.equal(previews, 1, 'second tab reuses the verified preview')
    let offset = 16384
    for (const { begin, last } of ranges.sort((a, b) => a.begin - b.begin)) {
      assert.equal(begin, offset, 'preview must keep the slow response prefix')
      offset = last + 1
    }
    assert.equal(offset, preview.length)
    assert.ok(ranges.some((r) => r.backup))
    // Restoring a sparse pre-upgrade checkpoint must not mistake later bytes for a prefix.
    assert.ok(
      await first.evaluate(() => {
        const old = 384 * 1024
        const parts = [new Uint8Array(39565), new Uint8Array(old).fill(7), new Uint8Array(9)]
        const job = { used: 0, buf: new Uint8Array(2 * old + 10) }
        return (
          restoreParts(job, parts) &&
          job.used === old + 39574 &&
          job.buf[old] === 7 &&
          job.parts.reduce((a, b) => a + b, 0) === job.used &&
          job.parts.at(-1) === 9
        )
      })
    )
    const timeout = stress ? 167000 : 15000
    const download = async (page) => {
      const [file] = await Promise.all([
        page.waitForEvent('download', { timeout }),
        page.locator('#video').tap()
      ])
      assert.ok(readFileSync(await file.path()).equals(input))
      await file.delete()
    }
    const run = download(first)
    const joined = async () => {
      if (await other.evaluate(() => !!navigator.locks?.request)) {
        await first.locator('#saving').filter({ hasText: '%' }).waitFor()
        await other.locator('#video').tap()
        await other.locator('#saving').filter({ hasText: '等待其他页面' }).waitFor()
        await other.locator('#cancel').tap()
        await other.locator('#saving').filter({ hasText: '已取消' }).waitFor()
        await download(other)
      }
    }
    await Promise.all([run, joined()])
    const duration = Date.now() - start
    assert.ok(peak <= 2)
    assert.ok(attempts.length >= 3)
    if (stress) {
      assert.ok(attempts.some((ms) => ms >= 25000))
      assert.ok(duration <= 167000)
      t.diagnostic(browser + ' recovered in ' + duration + ' ms, ' + spans.length + ' payload responses')
    } else {
      assert.ok(attempts[1] - attempts[0] >= 550)
      assert.ok(attempts[2] - attempts[1] >= 1950, 'must respect Retry-After')
    }
    assert.ok(spans.filter((s) => s.backup && s.end > s.begin).length >= 2)
    let next = 0
    for (const { begin, end } of spans.sort((a, b) => a.begin - b.begin)) {
      assert.equal(begin, next, 'range overlap or missing bytes')
      next = end
    }
    assert.equal(next, input.length)
    assert.deepEqual(errors, [])
  })
