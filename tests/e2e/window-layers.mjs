// Probe real Windows layer flags without activating or exposing a test window.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { sample } from '../helpers/hls-sample.mjs'

if (process.platform !== 'win32') process.exit(0)
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-layers-'))
const user = koffi.load('user32.dll')
const style = user.func('int32 __stdcall GetWindowLongW(uintptr_t, int32)')
const entry = join(profile.path, 'layers.cjs')
// The normal hidden-window fixture disables actual topmost behavior. Keep
// the application's layer policy here and isolate only focus, opacity and input.
function isolate(app) {
  globalThis.focuses = []
  app.on('browser-window-created', (_event, win) => {
    win.setOpacity(0)
    win.setFocusable(false)
    win.setIgnoreMouseEvents(true)
    win.setSkipTaskbar(true)
    win.show = win.showInactive.bind(win)
    win.focus = () => {}
    win.setOpacity = win.setFocusable = win.setIgnoreMouseEvents = win.setSkipTaskbar = () => {}
    win.on('focus', () => globalThis.focuses.push(win.id))
  })
}
writeFileSync(
  entry,
  "const {app}=require('electron');app.setAppPath(" +
    JSON.stringify(resolve('.')) +
    ');(' +
    isolate.toString() +
    ')(app);import(' +
    JSON.stringify(pathToFileURL(resolve('out/main/index.js')).href) +
    ')'
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [entry, '--mute-audio', '--disable-audio-output'], env })
try {
  const main = await app.firstWindow()
  await main.locator('main').waitFor()
  const send = (c) => main.evaluate((c) => window.light.send(c), c)
  const set = (patch) => send({ type: 'settings', patch })
  const power = (...events) =>
    app.evaluate(({ powerMonitor }, events) => {
      for (const event of events) powerMonitor.emit(event)
    }, events)
  const pending = []
  const inspect = async (page, name, top, visible = true) => {
    const win = await app.browserWindow(page)
    const info = await win.evaluate((w) => {
      const buf = w.getNativeWindowHandle()
      return {
        hwnd: String(buf.length === 8 ? buf.readBigUInt64LE() : buf.readUInt32LE()),
        visible: w.isVisible(),
        opacity: w.getOpacity(),
        focused: w.isFocused()
      }
    })
    const actual = !!(style(BigInt(info.hwnd), -20) & 8)
    console.log(name, info.visible, actual)
    assert.equal(info.opacity, 0)
    assert.equal(info.focused, false)
    if (info.visible !== visible || actual !== top)
      pending.push({ name, actual, top, visible, shown: info.visible })
  }
  const lose = async (page) => (await app.browserWindow(page)).evaluate((win) => win.setAlwaysOnTop(false))
  const windowFor = async (fn, selector) => {
    const incoming = app.waitForEvent('window', { timeout: 12000 })
    await fn()
    const page = await incoming
    await page.locator(selector).first().waitFor()
    await delay(390)
    return page
  }
  await app.evaluate(({ Tray }) => {
    const old = Tray.prototype.setToolTip
    Tray.prototype.setToolTip = function (...args) {
      globalThis.trayProbe = this
      Tray.prototype.setToolTip = old
      return old.apply(this, args)
    }
  })
  await set({
    language: 'en',
    miniTop: true,
    deskTop: true,
    miniHide: false,
    autoCheckUpdates: false,
    videoMode: 'repeat',
    videoHideMs: 0
  })
  await set({ language: 'zh' })
  const desk = await windowFor(() => send({ type: 'desktop' }), '.desk-reading')
  const strip = await windowFor(() => send({ type: 'island' }), '[data-mode=strip]')
  const card = await windowFor(() => strip.locator('[data-action=expand]').click(), '[data-mode=wide]')
  const mini = await windowFor(() => send({ type: 'mini' }), '.mini-strip')
  for (const [page, name] of [
    [desk, 'desk'],
    [mini, 'mini'],
    [strip, 'island'],
    [card, 'card']
  ])
    await inspect(page, name + ' initial', true)
  await power('lock-screen', 'suspend')
  for (const page of [desk, mini, strip, card]) await lose(page)
  await power('resume')
  await delay(330)
  await inspect(mini, 'mini locked', false)
  await power('unlock-screen')
  await delay(1230)
  for (const [page, name] of [
    [desk, 'desk'],
    [mini, 'mini'],
    [strip, 'island'],
    [card, 'card']
  ])
    await inspect(page, name + ' restored', true)
  await inspect(main, 'hidden main', false, false)
  await set({ deskTop: false, miniTop: false })
  await power('suspend', 'resume')
  await delay(1220)
  await inspect(mini, 'unpinned mini', false)
  await inspect(desk, 'unpinned lyrics', false)
  await send({ type: 'main' })
  await delay(470)
  await send({ type: 'island' })
  await send({ type: 'desktop' })
  const openTray = () => app.evaluate(() => globalThis.trayProbe.emit('right-click', {}))
  const tray = await windowFor(openTray, '.tray-open')
  await inspect(tray, 'tray initial', true)
  await power('lock-screen')
  await lose(tray)
  await openTray()
  await delay(280)
  await inspect(tray, 'tray locked', false, false)
  await power('unlock-screen')
  await delay(350)
  await inspect(tray, 'tray dismissed', false, false)
  await openTray()
  await delay(330)
  await inspect(tray, 'tray reopened', true)
  await openTray()
  await delay(220)
  sample(profile.path)
  await app.evaluate(
    ({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    },
    join(profile.path, 'sample.mp4')
  )
  assert.match(await send({ type: 'files' }), /已添加/)
  await main.locator('[data-track]').first().dblclick({ timeout: 8000 })
  await main.waitForFunction(() => document.querySelector('.video video')?.currentTime > 0.15, undefined, {
    timeout: 10000
  })
  await main.getByRole('button', { name: '暂停', exact: true }).first().click()
  const pip = await windowFor(() => main.locator('.video-pip-trigger').click(), '.pip-player')
  await inspect(pip, 'pip initial', true)
  await power('suspend')
  await lose(pip)
  await (await app.browserWindow(main)).evaluate((win) => win.setAlwaysOnTop(true))
  await power('resume')
  await delay(1230)
  await inspect(pip, 'pip restored', true)
  await inspect(main, 'main', false)
  assert.deepEqual(await app.evaluate(() => globalThis.focuses), [])
  assert.deepEqual(pending, [])
} finally {
  await app.close()
}
