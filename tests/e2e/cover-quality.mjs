// Offline, through the built Electron protocol and the real player. Run after npm run build.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
const profile = mkdtempSync(join(tmpdir(), 'lm-cover-test-'))
const id = 'NC-' + 'a'.repeat(64)
const cdn = 'https://p1.music.126.net/'
const song = {
  id,
  source: 'NC',
  format: 'NC',
  title: 'Cover sample',
  artist: 'Test',
  duration: 60,
  remote: {
    source: 0,
    id: '123',
    name: 'Cover sample',
    artist: 'Test',
    duration: 60,
    albumThumbUrl: cdn + 'cover-fixture.jpg'
  }
}
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { [id]: song },
    lists: [{ id: 'liked', kind: 'collection', title: 'Liked', ids: [id] }],
    queue: [{ id, key: 'entry' }],
    current: 'entry',
    multiSourceFavorites: true,
    favorites: ['good', 'small', 'fail'].map((name, i) => ({
      kind: 'album',
      source: 'NC',
      id: String(10 + i),
      name,
      image: cdn + name + '.jpg'
    })),
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      reduce: true,
      hotSearch: false,
      suggest: false,
      output: 'browser'
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  const highDpi = process.argv.includes('--hidpi')
  const args = [resolve('.'), '--mute-audio']
  if (highDpi) args.push('--force-device-scale-factor=2')
  app = await electron.launch({ args, env })
  const page = await app.firstWindow()
  page.setDefaultTimeout(10000)
  await app.evaluate(({ nativeImage, BrowserWindow }) => {
    const images = new Map()
    for (const n of [1, 320, 500, 1200]) {
      const image = nativeImage.createFromBitmap(Buffer.alloc(n * n * 4, 255), { width: n, height: n })
      images.set(n, image.toPNG())
    }
    globalThis.fetch = async (input) => {
      const u = new URL(input.url || input)
      if (u.hostname !== 'p1.music.126.net') return new Response(null, { status: 404 })
      const size = parseInt(u.searchParams.get('param'))
      if (u.pathname === '/fail.jpg' && size === 1200) return new Response(null, { status: 404 })
      if (u.pathname === '/fail.jpg' && size === 500)
        return new Response('not a png', { headers: { 'content-type': 'image/png' } })
      const bytes = images.get(u.pathname === '/small.jpg' && size === 1200 ? 1 : size)
      return new Response(bytes, { headers: { 'content-type': 'image/png' } })
    }
    const win =
      BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html')) ||
      BrowserWindow.getAllWindows()[0]
    win.setSize(1280, 850)
  })
  await page.waitForSelector('main')
  const dims = await page.evaluate(async () => {
    const width = async (key) => {
      const image = new Image()
      image.src = 'light://art/tile-album-' + key
      await image.decode()
      return image.naturalWidth
    }
    return Promise.all(['10', '10?tile', '10?large', '11?large', '12?large'].map(width))
  })
  assert.deepEqual(dims, [320, 500, 1200, 500, 320])
  const trigger = page.locator('button.open-cover')
  await trigger.click()
  const cover = page.locator('.album img.cover')
  await cover.waitFor()
  await page.waitForFunction(() => document.querySelector('.album img.cover')?.naturalWidth === 1200)
  assert.equal(await cover.getAttribute('src'), 'light://art/' + id + '?large')
  const pixels = await cover.evaluate((img) => ({
    ratio: devicePixelRatio,
    width: img.offsetWidth,
    natural: img.naturalWidth
  }))
  if (highDpi) assert.equal(pixels.ratio, 2)
  assert.ok(pixels.natural >= pixels.width * pixels.ratio)
  console.log('Player cover', pixels)
  await page.keyboard.press('Escape')
  await trigger.waitFor()
  assert.equal(await trigger.locator('img.cover').getAttribute('src'), 'light://art/' + id)
  console.log('Cover protocol, placeholder fallback, player expansion and collapse passed', dims)
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
