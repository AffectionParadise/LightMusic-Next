import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { byteRange, createPreview } from '../../scripts/lyrics-preview.mjs'

async function start(t, clips) {
  const { host, server, prefix } = createPreview({ clips })
  assert.equal(host, '127.0.0.1')
  server.listen(0, host)
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  return 'http://' + host + ':' + server.address().port + prefix
}

test('accepts a single closed, open or suffix range; rejects impossible ranges', () => {
  assert.deepEqual(byteRange(undefined, 10), { start: 0, end: 9 })
  assert.deepEqual(byteRange('bytes=0-1', 10), { start: 0, end: 1 })
  assert.deepEqual(byteRange('bytes=3-92', 10), { start: 3, end: 9 })
  assert.deepEqual(byteRange('bytes=8-', 10), { start: 8, end: 9 })
  assert.deepEqual(byteRange('bytes=-4', 10), { start: 6, end: 9 })
  assert.deepEqual(byteRange('bytes=-99', 10), { start: 0, end: 9 })
  for (const range of ['bytes=-', 'bytes=-0', 'bytes=7-5', 'bytes=10-', 'bytes=0-1,4-', 'bytes=a-9'])
    assert.equal(byteRange(range, 10), null)
})

test('serves metadata, initial probe and reverse reads without exposing other files', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'lightmusic-clips-'))
  const path = join(dir, 'words.mp4')
  const privateFile = join(dir, 'private.mp4')
  await writeFile(path, '0123456789')
  await writeFile(privateFile, 'unlisted')
  t.after(async () => {
    await unlink(path)
    await unlink(privateFile)
    await rmdir(dir)
  })
  const base = await start(t, dir)
  const url = base + 'clips/words.mp4'
  const page = await fetch(base)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /<video|createElement\(['"]video['"]\)/)
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
  const head = await fetch(url, { method: 'HEAD' })
  assert.equal(head.headers.get('content-type'), 'video/mp4')
  assert.equal(head.headers.get('accept-ranges'), 'bytes')
  assert.equal(head.headers.get('content-length'), '10')
  assert.equal(await head.text(), '')
  for (const [range, start, end] of [
    ['0-1', 0, 1],
    ['-2', 8, 9],
    ['3-', 3, 9],
    ['0-8', 0, 8]
  ]) {
    const res = await fetch(url, { headers: { Range: 'bytes=' + range } })
    assert.equal(res.status, 206)
    assert.equal(res.headers.get('content-range'), 'bytes ' + start + '-' + end + '/10')
    assert.equal(await res.text(), '0123456789'.slice(start, end + 1))
  }
  const bad = await fetch(url, { headers: { Range: 'bytes=10-' } })
  assert.equal(bad.status, 416)
  assert.equal(bad.headers.get('content-range'), 'bytes */10')
  for (const target of [
    new URL('/', base),
    base + 'clips/',
    base + 'clips/private.mp4',
    base + 'clips/line.mp4',
    base + 'clips/..%2Fprivate.mp4'
  ])
    assert.equal((await fetch(target)).status, 404)
  assert.equal((await fetch(url, { method: 'POST' })).status, 405)
})

test('refuses wildcard, public addresses and arbitrary host names', () => {
  for (const host of ['0.0.0.0', '::', '198.51.100.20', 'example.com', '10.example.com'])
    assert.throws(() => createPreview({ host }), /局域网/)
})

// Optional real playback. These local reference videos must never be part of the source archive.
const option = (name) =>
  process.argv
    .slice(2)
    .find((a) => a.startsWith('--' + name + '='))
    ?.slice(name.length + 3)
const browser = option('browser')
if (browser)
  test('plays to the end and settles on the final pointer position', { timeout: 150000 }, async (t) => {
    const clips = option('clips')
    assert.ok(clips, '请用 --clips= 指定本地样片目录')
    const base = await start(t, clips)
    const { chromium, firefox, webkit } = await import('playwright')
    const engines = { edge: chromium, firefox, webkit, chromium }
    assert.ok(Object.hasOwn(engines, browser), '请选择 edge、chromium、firefox 或 webkit')
    const engine = await engines[browser].launch({
      headless: true,
      ...(browser === 'edge' && { channel: 'msedge' })
    })
    t.after(() => engine.close())
    const page = await engine.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    const video = page.locator('video')
    const slider = page.locator('#seek')
    const nav = page.locator('nav button')
    for (let i = 0; i < 4; i++) {
      await nav.nth(i).click()
      await page.waitForFunction(() => {
        const v = document.querySelector('video')
        return v.readyState >= 2 || !!v.error
      })
      assert.equal(await video.evaluate((v) => v.error?.code), undefined, '样片 ' + (i + 1) + ' 加载失败')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      await page.locator('#test').click()
      await page.waitForFunction(() => document.querySelector('#status').dataset.result !== '', null, {
        timeout: 42000
      })
      assert.equal(await page.locator('#status').getAttribute('data-result'), 'ok')
      await slider.scrollIntoViewIfNeeded()
      const box = await slider.boundingBox()
      const y = box.y + box.height / 2
      const x = (ratio) => box.x + 8.5 + (box.width - 17) * ratio
      for (const end of [0.5, 0.1, 0.9]) {
        await page.mouse.move(x(0.35), y)
        await page.mouse.down()
        for (const position of [0.8, 0.12, 0.78, 0.25, end])
          await page.mouse.move(x(position), y, { steps: 4 })
        await page.mouse.up()
        await page.waitForFunction(() => !document.querySelector('#seeking').textContent)
        const before = await video.evaluate((v) => v.currentTime)
        await new Promise((resolve) => setTimeout(resolve, 450))
        const [at, duration, paused] = await video.evaluate((v) => [v.currentTime, v.duration, v.paused])
        assert.equal(await page.locator('#last').getAttribute('data-result'), 'ok')
        assert.equal(paused, true)
        assert.ok(Math.abs(at - before) < 0.03, '暂停后播放位置回退')
        assert.ok(Math.abs(at / duration - end) < 0.01, '播放位置偏离最后一次松手的目标')
      }
      // Re-enter playback after the last seek, then drag immediately from the end.
      await page.locator('#play').click()
      await page.waitForFunction(() => document.querySelector('video').ended)
      await page.mouse.click(x(0.3), y)
      await page.waitForFunction(() => !document.querySelector('#seeking').textContent)
      assert.ok(await video.evaluate((v) => v.paused && Math.abs(v.currentTime / v.duration - 0.3) < 0.01))
      await page.locator('#play').click()
      await page.waitForFunction(
        () => {
          const v = document.querySelector('video')
          return !v.paused && v.currentTime > v.duration * 0.32
        },
        null,
        { timeout: 4000 }
      )
      await page.locator('#play').click()
      t.diagnostic(
        browser + ' ' + engine.version() + ' · ' + (await nav.nth(i).innerText()) + ' · 片尾与连续定位通过'
      )
    }
    assert.deepEqual(errors, [])
  })
