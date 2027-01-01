// 回归检查从真实托盘退出时是否写完曲库、在检查器仍附加时退出并释放 Chromium 资料。
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync, readFileSync, openSync, closeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { observeTrayExit } from '../helpers/tray-exit.mjs'
import { launchDebugApplication } from '../helpers/debug-transport.mjs'

using dir = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-exit-'))
const file = join(dir.path, 'library.json')
const fixture = JSON.stringify({
  version: 1,
  data: {},
  lists: [],
  prefs: {
    language: 'zh',
    appearanceMode: 'dark',
    followOS: false,
    autoCheckUpdates: false,
    hotSearch: false,
    suggest: false,
    close: 'hide'
  }
})
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_TEST_TRAY: 'native' }
delete env.ELECTRON_RUN_AS_NODE
delete env.ELECTRON_RENDERER_URL
function busy() {
  try {
    closeSync(openSync(join(dir.path, 'lockfile'), 'r+'))
    return false
  } catch (err) {
    if (err.code === 'ENOENT') return false
    if (err.code === 'EBUSY') return true
    throw err
  }
}
function running(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    throw error
  }
}
for (const scenario of process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['main', 'minimized', 'hidden', 'floating', 'veto', 'blocked']) {
  // 每次重开同一 Chromium 资料，都以同一模式启动播放器。保存的浮窗可能成为下一次的 firstWindow。
  writeFileSync(file, fixture)
  console.log('start', scenario)
  // 浮窗与主窗共用同一条调试连接，关闭时也会同时发送大量回执。
  const app = await launchDebugApplication(() => electron.launch({ env, args: [resolve('.'), '--mute-audio'] }))
  const proc = app.process()
  let stop = false
  const closed = new Promise((resolve) =>
    proc.once('exit', (code) => {
      stop = true
      resolve(code)
    })
  )
  try {
    const w = await app.firstWindow()
    await w.waitForURL('**#main')
    await w.locator('main').waitFor()
    if (process.platform === 'win32') assert.ok(busy())
    const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
    // Windows 上 Playwright 启动器与 Electron 可能分属不同进程。分别测量资料占用者和应用实际进程号。
    const pid = await app.evaluate(({ Tray }) => {
      const original = Tray.prototype.setToolTip
      Tray.prototype.setToolTip = function (tip) {
        globalThis.triggerTray = () => this.emit('right-click', {})
        Tray.prototype.setToolTip = original
        return original.call(this, tip)
      }
      return process.pid
    })
    assert.ok(running(pid))
    await send({ type: 'settings', patch: { language: 'en' } })
    await send({ type: 'settings', patch: { language: 'zh' } })
    const main = await app.browserWindow(w)
    if (scenario === 'floating') {
      await send({ type: 'desktop' })
      await send({ type: 'mini' })
      await delay(600)
    }
    if (scenario === 'hidden') await send({ type: 'close' })
    if (scenario === 'minimized') await main.evaluate((win) => win.minimize())
    if (scenario === 'veto')
      await w.evaluate(() =>
        window.addEventListener('beforeunload', (e) => {
          e.preventDefault()
          e.returnValue = false
        })
      )
    if (scenario === 'blocked' || scenario === 'veto') await main.evaluate((win) => win.hide())
    const next = app.waitForEvent('window')
    await app.evaluate(() => globalThis.triggerTray())
    const menu = await next
    const button = menu.locator('.tray-quit')
    await button.waitFor()
    const value =
      scenario === 'hidden' ? 0.46 : scenario === 'blocked' ? 0.51 : scenario === 'veto' ? 0.62 : 0.43
    await send({ type: 'settings', patch: { volume: value } })
    if (scenario === 'blocked') {
      const session = await w.context().newCDPSession(w)
      // 无 beforeunload 处理器的页面即使渲染进程暂停也可直接销毁，须验证实际卸载往返。
      await w.evaluate(() => window.addEventListener('beforeunload', () => {}))
      await session.send('Debugger.enable')
      const paused = new Promise((resolve) => session.once('Debugger.paused', resolve))
      await session.send('Debugger.pause')
      await paused
    }
    const trace = await observeTrayExit(app, main)
    const start = performance.now()
    trace.begin()
    try {
      if (scenario === 'minimized' && process.platform === 'win32') assert.equal(trace.windowState.minimized, true)
      let clickError
      const click = button.click({ timeout: 3000 }).then(() => {
        trace.mark('click-return')
      }, error => {
        if (/closed|destroyed/i.test(error.message)) trace.mark('click-closed')
        else clickError = error
      })
      // 点击本身也可能等到连接关闭才返回，从发起点击起采样，仍使用原来的 7800 毫秒时限。
      const deadline = start + 7800
      let locked, alive
      do {
        locked = busy()
        alive = trace.sample(locked, running)
        if (clickError || (!locked && !alive)) break
        await delay(Math.min(40, Math.max(0, deadline - performance.now())))
      } while (performance.now() < deadline)
      const observed = performance.now()
      await click
      if (clickError) throw clickError
      console.log(scenario, 'ms', Math.round(observed - start), 'main alive', alive, 'locked', locked)
      assert.equal(locked, false)
      assert.equal(alive, false)
      assert.ok(observed <= deadline, '观察到进程退出并释放资料锁时已超过时限')
      assert.equal(await closed, 0)
      assert.equal(JSON.parse(readFileSync(file, 'utf8')).prefs.volume, value)
    } finally {
      trace.report(scenario)
    }
  } finally {
    if (!stop) {
      await Promise.race([app.evaluate(({ app }) => app.exit(1)).catch(() => {}), delay(1500)])
      if (!stop && proc.exitCode === null) proc.kill()
      await closed
    }
  }
}
