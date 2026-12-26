import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'

// Query only the test HWND. No physical pointer moves or changes to desktop DPI.
if (process.platform !== 'win32') process.exit(0)
const { checkRegion } = await import('../helpers/window-region.mjs')
for (const scale of [1, 1.25, 1.5, 1.75, 2]) {
  const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-mini-dpi-'))
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {},
      lists: [],
      queue: [],
      prefs: {
        startup: 'mini',
        miniWidth: 461,
        miniHide: false,
        miniEdge: 'top',
        reduce: true,
        autoResume: false,
        hotSearch: false,
        suggest: false,
        autoCheckUpdates: false
      }
    })
  )
  const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: profile.path }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale],
    env
  })
  try {
    // With mini startup the first page can still be blank or already be #mini.
    await app.firstWindow()
    async function waitForPage(hash, selector) {
      const deadline = Date.now() + 30000
      const find = () => app.windows().find((page) => page.url().endsWith(hash))
      let page = find()
      while (!page && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20))
        page = find()
      }
      assert(page, 'missing ' + hash + ' at ' + scale + 'x')
      await page.waitForSelector(selector, { state: 'attached', timeout: Math.max(1, deadline - Date.now()) })
      return page
    }
    const main = await waitForPage('#main', 'main')
    const send = (c) => main.evaluate((c) => window.light.send(c), c)
    for (const compat of [true, false]) {
      {
        await send({ type: 'main' })
        await main.waitForTimeout(550)
        await send({ type: 'settings', patch: { miniCompatibility: compat } })
        await send({ type: 'mini' })
      }

      const wait = (ms) => main.waitForTimeout(ms)
      const mini = await waitForPage('#mini', '.mini-strip')
      await wait(300)
      const set = (patch) => send({ type: 'settings', patch })
      const open = (panel) =>
        mini.evaluate((panel) => window.light.send({ type: 'miniMenu', panel }), panel)

      const read = () =>
        app.evaluate(({ BrowserWindow }) => {
          const m = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#mini'))
          const handle = m.getNativeWindowHandle()
          return {
            ...m.getBounds(),
            compat: m.getBackgroundColor() === '#101927',
            hwnd: String(handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE())
          }
        })
      const check = async (width, height) => {
        const box = await read()
        assert.equal(box.compat, compat)
        assert.equal(await main.evaluate(async () => (await window.light.initial()).prefs.miniWidth), width)
        checkRegion(BigInt(box.hwnd), scale, { compat, expectedWidth: width, expectedHeight: height })
        return box
      }
      await set({ miniEdge: 'free', miniWidth: 461, miniHide: false, reduce: true })
      await wait(180)
      await check(461, 88)
      await app.evaluate(({ BrowserWindow }) => {
        const m = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#mini'))
        const target = { x: 119, y: 133, width: 553, height: 88 }
        m.emit('will-resize', {}, target, { edge: 'right' })
        m.setBounds(target)
        m.emit('resized')
      })
      await open('queue')
      await wait(360)
      const resized = await check(553, 264)
      assert(Math.abs(resized.x - 119) <= 2 && Math.abs(resized.y - 133) <= 2)
      await open(null)
      await set({ miniEdge: 'top', miniHide: true, miniHideDelay: 200, miniPeekSize: 8, reduce: true })
      const cursor = (x, y) =>
        app.evaluate(
          ({ screen }, pos) => {
            screen.getCursorScreenPoint = () => pos
          },
          { x, y }
        )
      await cursor(1, 400)
      await wait(720)
      const peek = await read()
      assert(Math.abs(peek.y + 80) <= 2, JSON.stringify(peek))
      await cursor(peek.x + 1, peek.y + peek.height - 2)
      await wait(350)
      assert.equal((await read()).y, peek.y)
      // A shell position correction need not emit 'will-move' or 'moved'.
      await app.evaluate(({ BrowserWindow }) => {
        const m = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#mini'))
        m.setPosition(m.getBounds().x, 0)
      })
      await wait(180)
      assert.equal((await read()).y, peek.y)
      await cursor(peek.x + 60, peek.y + peek.height - 2)
      await wait(350)
      assert(Math.abs((await read()).y) <= 2)
      await set({ miniHide: false, reduce: false })
      await wait(220)
      await app.evaluate(({ BrowserWindow }) => {
        const m = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#mini'))
        const stats = { frames: 0, blank: 0, white: 0 }
        const empty = []
        m.webContents.beginFrameSubscription(false, (frame) => {
          const { width, height } = frame.getSize()
          const pixels = frame.toBitmap()
          // Electron can deliver an all-zero subscription buffer when retiring
          // a larger compositor surface. Verify that transition independently.
          if (!pixels.some((value) => value !== 0)) {
            empty.push(
              m.webContents
                .capturePage({ x: 50, y: 16, width: 4, height: 4 })
                .then((img) => img.toBitmap()[3])
            )
            return
          }
          stats.frames++
          if (!pixels[((height > 32 ? 16 : 0) * width + (width >> 1)) * 4 + 3]) stats.blank++
          for (const y of [0, height - 1]) {
            let white = 0
            for (let x = 0; x < width; x++) {
              const i = (y * width + x) * 4
              if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]) > 240) white++
            }
            stats.white = Math.max(stats.white, white / width)
          }
        })
        globalThis.endMiniFrames = async () => {
          m.webContents.endFrameSubscription()
          delete globalThis.endMiniFrames
          return { ...stats, readbacks: await Promise.all(empty) }
        }
      })
      for (const panel of ['tools', null, 'queue', null, 'window', 'queue', null]) {
        await open(panel)
        await wait(45)
      }
      await wait(380)
      const stats = await app.evaluate(() => globalThis.endMiniFrames())
      console.log({ scale, compat, ...stats })
      assert(stats.frames > 0 && stats.blank === 0 && stats.white < 0.9)
      assert(stats.readbacks.every((alpha) => alpha === 255))
      await check(553, 88)
      assert.equal(await mini.locator('.mini-drawer').count(), 0)
      for (const width of [340, 640]) {
        await set({ miniWidth: width, miniEdge: 'bottom' })
        await wait(280)
        await open('tools')
        await wait(380)
        await check(width, 268)
        await open(null)
        await wait(360)
        await check(width, 88)
      }
    }
  } finally {
    await app.close()
    profile.remove()
  }
}
