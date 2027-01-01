import { _electron as electron } from 'playwright'
import { resolve } from 'node:path'
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import { deskReserve } from '../../src/core/desktop.ts'

await using profile = await temporaryProfile('lightmusic-desk-hover-')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'] })
// 先确认本实例和子进程均已退出，再释放临时资料，避免文件锁遮住最初的断言。
await using session = ownApplication(app)
{
  const page = await session.firstWindow()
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
  for (const [round, delay] of [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 4, 4, 4].entries()) {
    const width = await desk.evaluate(() => innerWidth > 350 ? 320 : 400)
    await desk.mouse.move(-20, -20)
    // 在原工作区的首轮恢复后、末轮复核前改变宽度。工具栏收起时也不能把它改回旧值。
    if (round === 3) {
      await app.evaluate(({ screen }) => {
        screen.emit('display-metrics-changed', {}, screen.getPrimaryDisplay(), ['workArea'])
      })
      await desk.waitForTimeout(260)
    }
    await native.evaluate((w, width) => w.setContentSize(width, 136), width)
    const reserve = deskReserve(process.platform)
    try {
      await desk.waitForFunction(([width, h]) =>
        innerWidth === width && innerHeight === document.querySelector('.desk-reading').offsetHeight + h,
        [width, reserve])
    } catch (error) {
      const bounds = await native.evaluate(w => w.getContentBounds()).catch(() => null)
      const viewport = await desk.evaluate(() => ({
        innerWidth, innerHeight, reading: document.querySelector('.desk-reading')?.offsetHeight
      })).catch(() => null)
      console.error('桌面歌词尺寸未就位', { width, reserve, delay, bounds, viewport })
      throw error
    }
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
    if (round === 3) {
      await desk.waitForTimeout(800)
      const actual = await native.evaluate(w => w.getContentSize()[0])
      if (actual !== width) throw Error('恢复后桌面歌词宽度回跳 ' + actual + ' / ' + width)
    }
    console.log('工具栏首次移入和移出通过', width, delay)
  }
}
