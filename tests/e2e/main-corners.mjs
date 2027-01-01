import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { _electron as electron } from 'playwright'

if (process.platform !== 'win32') process.exit(0)
const { checkPendingClip, checkRegion } = await import('../helpers/window-region.mjs')
const user = koffi.load('user32.dll')
const shape = user.func('int __stdcall GetWindowRgnBox(uintptr_t, void *)')
const frame = Buffer.alloc(16)
const preference = koffi
  .load('dwmapi.dll')
  .func('int32 __stdcall DwmGetWindowAttribute(uintptr_t, uint32, void *, uint32)')
const remote = user.func('int __stdcall GetSystemMetrics(int)')(0x1000)

async function until(read, label) {
  for (let i = 0; i < 100; i++) {
    if (await read()) return
    await delay(35)
  }
  assert.fail(label)
}

for (const scale of [1, 1.25, 1.5, 1.75, 2]) {
  for (const playerMaterial of ['follow', 'transparent']) {
    await using profile = await temporaryProfile('lm-main-corners-')
    const prefs = { playerMaterial, autoCheckUpdates: false, hotSearch: false, suggest: false, reduce: true }
    writeFileSync(join(profile.path, 'library.json'), JSON.stringify({ version: 1, data: {}, lists: [], prefs }))
    const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
    delete env.ELECTRON_RUN_AS_NODE
    const app = await electron.launch({
      env, args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale]
    })
    // 原生窗口关闭后 GPU 和网络子进程可能仍持有资料锁，等待本次实例退出后再清理。
    await using session = ownApplication(app)
    {
      const page = await session.firstWindow()
      await page.locator('main').waitFor()
      await using win = await app.browserWindow(page)
      const hwnd = BigInt(await win.evaluate((w) => {
        const h = w.getNativeWindowHandle()
        return String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
      }))
      const send = (cmd) => page.evaluate((cmd) => window.light.send(cmd), cmd)
      const patch = (patch) => send({ type: 'settings', patch })
      const full = () => page.evaluate(async () => (await window.light.initial()).windowing.fullscreen)
      const value = Buffer.alloc(4)
      const system = playerMaterial !== 'transparent' && !remote && preference(hwnd, 33, value, 4) === 0 &&
        [2, 3].includes(value.readInt32LE())
      const check = async (clipped, step) => {
        await until(() => shape(hwnd, frame) === (clipped ? 3 : 0), step)
        if (clipped) checkRegion(hwnd, scale, { main: true })
      }
      await check(!system, 'automatic at startup')
      await patch({ mainCornerCompatibility: true })
      await check(true, 'forced compatibility')
      await win.evaluate((w) => {
        for (const size of [[690, 490], [981, 719], [732, 513], [819, 627]]) w.setSize(...size)
      })
      await win.evaluate(() => new Promise((resolve) => setImmediate(resolve)))
      await check(true, 'resize')
      if (playerMaterial === 'transparent') await checkPendingClip(win, page)
      await patch({ shadow: false, uiZoomEnabled: true, uiZoomStep: 80 })
      await check(true, 'without shadow at 80% zoom')
      await send({ type: 'min' })
      await until(() => win.evaluate((w) => w.isMinimized()), 'minimize')
      await send({ type: 'main' })
      await until(() => win.evaluate((w) => !w.isMinimized()), 'restore from taskbar')
      await check(true, 'restore from taskbar')
      if (scale === 1.25) {
        for (const material of ['mica', 'acrylic', 'none']) {
          await patch({ material })
          await check(true, material)
        }
        // 模拟系统贴靠通知，不改变用户桌面。
        await win.evaluate((w) => {
          w.isSnapped = () => true
          w.emit('resize')
        })
        await check(false, 'snapped')
        await win.evaluate((w) => {
          delete w.isSnapped
          w.emit('resize')
        })
        await check(true, 'unsnapped')
      }
      const before = await win.evaluate((w) => w.getBounds())
      await send({ type: 'max' })
      await check(false, 'maximize')
      await send({ type: 'max' })
      await check(true, 'unmaximize')
      const after = await win.evaluate((w) => w.getBounds())
      for (const dim of ['x', 'y', 'width', 'height']) assert(Math.abs(before[dim] - after[dim]) <= 2)
      assert.equal(await page.evaluate(async () => (await window.light.initial()).maximized), false)
      await send({ type: 'fullscreen' })
      await until(full, 'enter full screen')
      await check(false, 'full screen')
      await send({ type: 'fullscreen' })
      await until(async () => !(await full()), 'exit full screen')
      await check(true, 'restored')
      await patch({ mainCornerCompatibility: false, shadow: true })
      await check(!system, 'return to automatic')
      console.log('PASS', scale, playerMaterial, system ? 'DWM' : 'region')
    }
  }
}
