// Regression: quitting from the actual tray must finish writing the library,
// exit while the inspectors are attached and release the Chromium profile.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync, readFileSync, openSync, closeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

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
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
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
  // Reopen the same Chromium profile each time but start the player in
  // the same mode. A saved floating window can be the next firstWindow.
  writeFileSync(file, fixture)
  console.log('start', scenario)
  const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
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
    // On Windows the Playwright launcher and Electron can be different
    // processes. Measure profile ownership and the real app PID separately.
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
      // A page without a beforeunload handler can be destroyed without
      // consulting its paused renderer. Require an actual unload roundtrip.
      await w.evaluate(() => window.addEventListener('beforeunload', () => {}))
      await session.send('Debugger.enable')
      const paused = new Promise((resolve) => session.once('Debugger.paused', resolve))
      await session.send('Debugger.pause')
      await paused
    }
    const start = Date.now()
    try {
      await button.click({ timeout: 3000 })
    } catch (e) {
      if (!/closed|destroyed/i.test(e.message)) throw e
    }
    while ((busy() || running(pid)) && Date.now() - start < 7800) await delay(40)
    console.log(scenario, 'ms', Date.now() - start, 'main alive', running(pid), 'locked', busy())
    assert.equal(busy(), false)
    assert.equal(running(pid), false)
    assert.equal(await closed, 0)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).prefs.volume, value)
  } finally {
    if (!stop) {
      await Promise.race([app.evaluate(({ app }) => app.exit(1)).catch(() => {}), delay(1500)])
      if (!stop && proc.exitCode === null) proc.kill()
      await closed
    }
  }
}
