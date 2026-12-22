import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { _electron as electron } from 'playwright'
import koffi from 'koffi'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'

// Query only the test HWND. No physical pointer moves or changes to desktop DPI.
if (process.platform !== 'win32') process.exit(0)
const u = koffi.load('user32.dll')
const sendHit = u.func('intptr_t __stdcall SendMessageW(uintptr_t, uint32_t, uintptr_t, intptr_t)')
const context = u.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
const clientRect = u.func('bool __stdcall GetClientRect(uintptr_t,void *)')
const map = u.func('bool __stdcall ClientToScreen(uintptr_t,void *)')
const getWindow = u.func('bool __stdcall GetWindowRect(uintptr_t, void *)')
const gdi = koffi.load('gdi32.dll')
const empty = gdi.func('uintptr_t __stdcall CreateRectRgn(int,int,int,int)')
const pt = gdi.func('bool __stdcall PtInRegion(uintptr_t,int,int)')
const free = gdi.func('bool __stdcall DeleteObject(uintptr_t)')
const get = u.func('int __stdcall GetWindowRgn(uintptr_t,uintptr_t)')

function checkRegion(hwnd, scale, compat, expectedWidth, expectedHeight) {
  const previous = context(-4n)
  const region = empty(0, 0, 0, 0)
  try {
    const frame = Buffer.alloc(16),
      client = Buffer.alloc(16),
      point = Buffer.alloc(8)
    assert(getWindow(hwnd, frame) && clientRect(hwnd, client) && map(hwnd, point) && get(hwnd, region))
    const left = point.readInt32LE(0),
      top = point.readInt32LE(4)
    const x = left - frame.readInt32LE(0),
      y = top - frame.readInt32LE(4)
    const width = client.readInt32LE(8),
      height = client.readInt32LE(12)
    // getBounds() includes the invisible resize frame, rounded outward twice.
    assert(
      Math.abs(width / scale - expectedWidth) <= 2 && Math.abs(height / scale - expectedHeight) <= 2,
      JSON.stringify({ width, height, scale, expectedWidth, expectedHeight })
    )
    const outer = frame.readInt32LE(8) - frame.readInt32LE(0)
    // All four diagonals should meet the 20 DIP curve within a physical
    // pixel of the raster edge. The transparent guard leaves one pixel for AA.
    const radius = 20 * scale
    for (const right of [false, true])
      for (const bottom of [false, true]) {
        const inside = (i, j) =>
          pt(region, x + (right ? width - 1 - i : i), y + (bottom ? height - 1 - j : j))
        assert(!inside(0, 0))
        assert(inside(radius, 0) && inside(0, radius))
        for (let j = 0; j < radius; j++) {
          let i = 0
          while (i < radius && !inside(i, j)) i++
          const dist = Math.hypot(radius - i, radius - j - 0.5)
          assert(
            Math.abs(dist - radius) <= (compat ? 1 : 2),
            'offset curve ' + JSON.stringify({ scale, compat, right, bottom, i, j, dist })
          )
        }
      }
    const mid = height >> 1
    for (const [edge, code] of [
      [-x, 10],
      [outer - x - 1, 11]
    ]) {
      let hits = 0
      for (let i = 0; i < 12; i++) {
        const dx = edge + (code === 10 ? i : -i)
        if (
          pt(region, x + dx, y + mid) &&
          Number(sendHit(hwnd, 0x84, 0, ((top + mid) << 16) | ((left + dx) & 65535))) === code
        )
          hits++
      }
      assert(hits >= 4, 'missing resize grip ' + code)
    }
  } finally {
    free(region)
    context(previous)
  }
}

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
    const w = await app.firstWindow()
    const main = app.windows().find((x) => x.url().endsWith('#main')) || w
    await main.waitForSelector('main', { state: 'attached' })
    const send = (c) => main.evaluate((c) => window.light.send(c), c)
    for (const compat of [true, false]) {
      {
        await send({ type: 'main' })
        await main.waitForTimeout(550)
        await send({ type: 'settings', patch: { miniCompatibility: compat } })
        await send({ type: 'mini' })
      }

      const wait = (ms) => main.waitForTimeout(ms)
      await wait(300)
      const mini = app.windows().find((p) => p.url().endsWith('#mini'))
      await mini.waitForSelector('.mini-strip', { state: 'attached' })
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
        checkRegion(BigInt(box.hwnd), scale, compat, width, height)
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
