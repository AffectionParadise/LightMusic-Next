import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { release, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { _electron as electron } from 'playwright'

if (process.platform !== 'win32') process.exit(0)
const { checkRegion } = await import('../helpers/window-region.mjs')
const user = koffi.load('user32.dll')
const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
const region = user.func('int __stdcall GetWindowRgnBox(uintptr_t,void*)')
const place = user.func('int __stdcall SetWindowPos(uintptr_t,uintptr_t,int,int,int,int,uint32)')
const rect = user.func('int __stdcall GetWindowRect(uintptr_t,void*)')
const clear = user.func('int __stdcall SetWindowRgn(uintptr_t,uintptr_t,int)')
const context = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
const style = user.func('uint32 __stdcall GetWindowLongW(uintptr_t,int)')
const attribute = koffi
  .load('dwmapi.dll')
  .func('int32 __stdcall DwmGetWindowAttribute(uintptr_t,uint32,void*,uint32)')
const box = Buffer.alloc(16)
const previous = context(-4n)

async function until(test, reason) {
  for (let i = 0; i < 100; i++) {
    if (await test()) return
    await delay(30)
  }
  assert.fail(reason)
}

// Only move the test HWND. Never change system DPI, cursor, topology or focus.
async function run(mode) {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-cross-corners-'))
  const alpha = mode === 'transparent'
  const prefs = {
    playerMaterial: alpha ? 'transparent' : 'follow',
    mainCornerCompatibility: mode === 'compat',
    autoCheckUpdates: false,
    hotSearch: false,
    suggest: false,
    language: 'zh',
    reduce: true
  }
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({ version: 1, data: {}, lists: [], prefs })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  let entry = resolve('.')
  if (mode === 'win10-policy') {
    // Simulate only the version check. The compositor and windows are real
    // and still belong to the current host operating system.
    const url = pathToFileURL(resolve('out/main/index.js')).href
    entry = join(profile.path, 'version.cjs')
    writeFileSync(
      entry,
      "require('electron').app.setAppPath(" +
        JSON.stringify(resolve('.')) +
        ");process.getSystemVersion=()=> '10.0.19045';import(" +
        JSON.stringify(url) +
        ')'
    )
  }
  const app = await electron.launch({ args: [entry, '--mute-audio'], env })
  try {
    const page = await app.firstWindow()
    await page.locator('main').waitFor()
    const w = await app.browserWindow(page)
    const hwnd = BigInt(
      await w.evaluate((b) => {
        const h = b.getNativeWindowHandle()
        return String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
      })
    )
    const cmd = (type) => page.evaluate((type) => window.light.send({ type }), type)
    const full = () => page.evaluate(async () => (await window.light.initial()).windowing.fullscreen)
    const displays = await app.evaluate(({ screen }) =>
      screen.getAllDisplays().map((d) => {
        const a = d.workArea
        const center = screen.dipToScreenPoint({
          x: Math.round(a.x + a.width / 2),
          y: Math.round(a.y + a.height / 2)
        })
        return { center, scale: d.scaleFactor, area: a, primary: d.id === screen.getPrimaryDisplay().id }
      })
    )
    const home = displays.find((d) => d.primary)
    const other = displays.find((d) => d.scale !== home.scale)
    if (process.argv.includes('--require-cross-screen'))
      assert(other, 'two Windows displays with different DPI required')
    await w.evaluate((b) => {
      b.dpis = []
      b.hookWindowMessage(0x2e0, (p) => b.dpis.push(p.readUInt16LE(0)))
      b.setSize(771, 547)
    })
    await delay(200)
    const clientOnly = alpha || mode === 'win10-policy' || Number(release().split('.')[2]) < 22000
    const native = !clientOnly && mode === 'normal' && !region(hwnd, box)
    const frame = () => {
      assert(rect(hwnd, box))
      const x = box.readInt32LE(),
        y = box.readInt32LE(4)
      return [x, y, box.readInt32LE(8) - x, box.readInt32LE(12) - y]
    }
    let samples = 0
    const check = () => {
      assert.equal(region(hwnd, box), native ? 0 : 3, mode + ' region')
      if (clientOnly) {
        // A custom HTCAPTION alone can move this window but cannot snap it.
        assert(style(hwnd, -16) & 0x40000, 'Windows resize frame missing')
      }
      if (alpha) {
        assert.equal(attribute(hwnd, 1, box, 4), 0, 'DWM non-client state unavailable')
        assert.equal(box.readUInt32LE(), 0, 'DWM is drawing an extra non-client frame')
      }
      try {
        checkRegion(hwnd, dpi(hwnd) / 96, { main: true, native })
      } catch (error) {
        console.error(mode, samples, frame(), dpi(hwnd))
        throw error
      }
      samples++
    }
    const capture = async () => {
      const result = await w.evaluate(async (b) => {
        const img = await b.webContents.capturePage()
        const { width, height } = img.getSize()
        const data = img.toBitmap()
        return [0, width - 1].flatMap((x) =>
          [0, height - 1].map((y) => {
            const row = Array.from({ length: 24 }, (_, i) => data[4 * (y * width + x + (x ? -i : i)) + 3])
            return [row[0], row.some((a) => a > 0 && a < 255), row.at(-1)]
          })
        )
      })
      for (const edge of result) {
        assert.equal(edge[2], 255, JSON.stringify(result))
        if (alpha) assert.deepEqual(edge, [0, true, 255], JSON.stringify(result))
      }
    }
    const sample = await w.evaluateHandle((b) => {
      const stats = { frames: 0, blank: 0, white: 0 }
      b.webContents.beginFrameSubscription(false, (image) => {
        const { width, height } = image.getSize()
        if (width < 100 || height < 100) return
        const data = image.toBitmap()
        if (!data.length) return
        stats.frames++
        let lit = false
        // Check the actual outermost rows and columns of a dark scene,
        // plus a central scanline, without counting rounded transparent pixels.
        for (const [first, step, length] of [
          [0, 1, width],
          [(height - 1) * width, 1, width],
          [0, width, height],
          [width - 1, width, height],
          [(height >> 1) * width, 1, width]
        ]) {
          let white = 0,
            total = 0
          for (let t = 28; t < length - 28; t += 13) {
            const i = 4 * (first + step * t)
            if (data[i + 3] > 0) lit = true
            if (data[i] > 248 && data[i + 1] > 248 && data[i + 2] > 248) white++
            total++
          }
          if (white > total * 0.95) stats.white++
        }
        if (!lit) stats.blank++
      })
      return stats
    })
    // The seam is crossed in physical pixels. Logical display matching
    // can change before the window's actual WM_DPICHANGED notification.
    const move = async (target, steps) => {
      const [x, y, width, height] = frame()
      for (let i = 1; i <= steps; i++) {
        const dx = Math.round(x + ((target.center.x - width / 2 - x) * i) / steps)
        const dy = Math.round(y + ((target.center.y - height / 2 - y) * i) / steps)
        assert(place(hwnd, 0, dx, dy, 0, 0, 0x15))
        await delay(22)
        await w.evaluate(() => new Promise((resolve) => setImmediate(resolve)))
        check()
      }
      await until(() => dpi(hwnd) === Math.round(target.scale * 96), 'native DPI')
      await page.waitForFunction((scale) => Math.abs(devicePixelRatio - scale) < 0.01, target.scale)
      await capture()
    }
    await move(home, 1)
    if (other)
      for (let i = 0; i < 2; i++) {
        await move(other, 42)
        await move(home, 42)
      }
    const notices = await w.evaluate((b) => b.dpis)
    if (other)
      assert.deepEqual(
        notices,
        [other, home, other, home].map((d) => Math.round(d.scale * 96))
      )
    if (!other) {
      // A single monitor cannot deliver a real WM_DPICHANGED. Exercise the
      // handoff where Electron picks another scale first, including negative
      // screen coordinates. All changes are local to the hidden test process.
      const start = frame()
      const left = -Math.floor(start[2] / 3)
      await app.evaluate(({ screen }) => {
        screen.previousMatching = screen.getDisplayMatching
      })
      try {
        for (const scale of [1, 1.5, 2, home.scale]) {
          await app.evaluate(({ screen }, s) => {
            screen.getDisplayMatching = (bounds) => ({
              ...screen.previousMatching(bounds),
              scaleFactor: s
            })
          }, scale)
          assert(place(hwnd, 0, left + Math.round(scale * 10), start[1], 0, 0, 0x15))
          await w.evaluate((b) => {
            b.emit('moved')
            return new Promise((resolve) => setImmediate(resolve))
          })
          check()
        }
      } finally {
        await app.evaluate(({ screen }) => {
          screen.getDisplayMatching = screen.previousMatching
          delete screen.previousMatching
        })
        assert(place(hwnd, 0, start[0], start[1], start[2], start[3], 0x14))
        await delay(80)
      }
      check()
      console.log(mode, 'simulated display mismatch only')
    }
    // Alternate sides while growing and shrinking, including odd pixel widths.
    const [x, y, width, height] = frame()
    if (process.argv.includes('--stress')) {
      // No desktop input or focus. Exercise the real HWND and compositor
      // without treating this as an attended DWM or live mouse test.
      const { startLoad } = await import('../helpers/main-corner-stress.mjs')
      await using load = await startLoad()
      await w.evaluate((b) => b.webContents.setBackgroundThrottling(false))
      const before = (await sample.jsonValue()).frames
      const gpu = await app.evaluate(({ app }) => app.getGPUFeatureStatus().gpu_compositing)
      for (const speed of [5, 9, 14]) {
        for (const direction of [1, -1, 1, -1]) {
          for (let step = 1; step <= 6; step++) {
            const delta = (direction === 1 ? step : 6 - step) * 14
            const target = [x - delta, y - delta, width + delta, height + delta]
            assert(place(hwnd, 0, ...target, 0x14))
            await delay(speed)
            assert.deepEqual(frame(), target, 'fixed edges drifted during a reversal')
          }
          await w.evaluate(() => new Promise((resolve) => setImmediate(resolve)))
          check()
          await capture()
        }
      }
      const frames = (await sample.jsonValue()).frames - before
      assert(frames >= 3, 'Insufficient compositor samples while resizing')
      console.log('reversals', mode, gpu, { frames, ...load.stats() })
    }
    for (let i = 0; i < 24; i++) {
      const dw = (i * 17) % 87,
        dh = (i * 19) % 79
      assert(place(hwnd, 0, x - (i % 2 ? dw : 0), y - (i % 4 < 2 ? dh : 0), width + dw, height + dh, 0x14))
      await delay(20)
      await w.evaluate(() => new Promise((resolve) => setImmediate(resolve)))
      check()
    }
    if (!native) {
      assert(clear(hwnd, 0, 1))
      // The restore listener queues the native update. Wait for that turn
      // before inspecting the HWND from this separate test process.
      await w.evaluate((b) => {
        b.emit('restore')
        return new Promise((resolve) => setImmediate(resolve))
      })
      await until(() => region(hwnd, box) === 3, 'restore missing region')
      check()
    }
    for (const target of other ? [home, other] : [home]) {
      await move(target, 1)
      // Use real half-screen bounds but simulate shell snap state. The
      // window stays hidden, so no system shortcuts reach the user's apps.
      const saved = await w.evaluate((b) => b.getBounds())
      for (const side of [0, 1]) {
        await w.evaluate(
          (b, { area, side }) => {
            b.isSnapped = () => true
            const width = Math.floor(area.width / 2)
            b.setBounds({ ...area, width, x: area.x + side * width })
            b.emit('resized')
          },
          { area: target.area, side }
        )
        await until(() => !region(hwnd, box), 'snapped')
      }
      await w.evaluate((b, saved) => {
        delete b.isSnapped
        b.setBounds(saved)
        b.emit('resized')
      }, saved)
      await delay(170)
      check()
      const start = frame()
      for (let i = 0; i < 2; i++) {
        await cmd('max')
        await until(
          async () => (await w.evaluate((b) => b.isMaximized())) && !region(hwnd, box),
          'maximize'
        )
        await cmd('fullscreen')
        await until(full, 'fullscreen from maximized')
        await cmd('fullscreen')
        await until(async () => !(await full()), 'exit to maximized')
        await cmd('max')
        await until(async () => !(await w.evaluate((b) => b.isMaximized())), 'restore')
        await delay(50)
        check()
        await cmd('fullscreen')
        await until(full, 'fullscreen from normal')
        assert.equal(region(hwnd, box), 0)
        await cmd('fullscreen')
        await until(async () => !(await full()), 'return to normal')
        check()
      }
      assert.deepEqual(frame(), start, 'repeated maximize / full screen changed bounds')
      await capture()
    }
    await w.evaluate((b) => b.webContents.endFrameSubscription())
    const stats = await sample.jsonValue()
    console.log('frames', mode, stats)
    assert(stats.frames > 0 && stats.blank === 0 && stats.white === 0)
    console.log(
      'PASS',
      mode,
      displays.map((d) => [d.area.x, d.scale]),
      notices,
      samples
    )
  } finally {
    await app.close()
  }
}
try {
  for (const mode of ['compat', 'transparent', 'normal', 'win10-policy']) await run(mode)
} finally {
  context(previous)
}
