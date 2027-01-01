import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync } from 'node:fs'
import { deskReserve } from '../../src/core/desktop.ts'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-desk-hover-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'] })
try {
  const page = await app.firstWindow()
  await page.locator('main').waitFor()
  const send = cmd => page.evaluate(c => window.light.send(c), cmd)
  await send({
    type: 'settings',
    patch: {
      reduce: false, deskSize: 32, deskMode: 'next', deskBackground: 'soft', lock: false,
      autoCheckUpdates: false, onlineLyrics: false, hotSearch: false
    }
  })
  const win = app.waitForEvent('window')
  await send({ type: 'desktop' })
  const desk = await win
  const reading = desk.locator('.desk-reading')
  await reading.waitFor()
  desk.setDefaultTimeout(3500)
  const native = await app.browserWindow(desk)
  // 覆盖窗口刚就位、下一帧和过渡中三种进入时机。每轮只移入一次，禁止悬停重试。
  for (const delay of [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 4, 4, 4]) {
    const width = await desk.evaluate(() => innerWidth > 350 ? 320 : 400)
    await desk.mouse.move(-20, -20)
    await native.evaluate((w, width) => w.setContentSize(width, 136), width)
    await desk.waitForFunction(([width, h]) =>
      innerWidth === width && innerHeight === document.querySelector('.desk-reading').offsetHeight + h,
      [width, deskReserve(process.platform)])
    await desk.evaluate(async n => {
      for (let i = 0; i < n; i++) await new Promise(resolve => requestAnimationFrame(resolve))
    }, delay)
    const pos = await reading.boundingBox()
    await desk.mouse.move(pos.x + pos.width / 2, pos.y + pos.height / 2)
    await desk.waitForFunction(() => {
      const tools = document.querySelector('.desktop.editing .desk-tools')
      return tools && getComputedStyle(tools).opacity === '1' && getComputedStyle(tools).pointerEvents === 'auto'
    })
    await desk.mouse.move(-10, -10)
    await desk.locator('.desktop.editing').waitFor({ state: 'hidden' })
    console.log('工具栏首次移入和移出通过', width, delay)
  }
} finally {
  await app.close()
}
