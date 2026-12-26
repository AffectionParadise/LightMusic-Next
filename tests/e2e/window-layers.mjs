// Probe real Windows layer flags without activating or exposing a test window.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { testWindowStack } from './window-stack.mjs'
import { sample } from '../helpers/hls-sample.mjs'

if (process.platform !== 'win32') process.exit(0)
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-layers-'))
const user = koffi.load('user32.dll')
const style = user.func('int32 __stdcall GetWindowLongW(uintptr_t, int32)')
const entry = join(profile.path, 'layers.cjs')
// The normal hidden-window fixture disables actual topmost behavior. Keep
// the application's layer policy here and isolate only focus, opacity and input.
// Limit the foreground input to our own transparent witness. Every window
// still has a real HWND and participates in the native z-order.
function isolate(app, ffi) {
  globalThis.focuses = []
  globalThis.activations = []
  const load = ffi.load
  ffi.load = (name, ...options) => {
    const lib = load(name, ...options)
    if (/user32/i.test(name)) {
      const func = lib.func
      lib.func = (...args) => {
        const call = func.apply(lib, args)
        // Simulate the display topology and shell classes. Keep real HWNDs, layer
        // operations, visibility and events, including for windows on the left.
        const signature = String(args[0])
        if (signature.includes('GetClassNameW'))
          return (h, buf, n) => {
            if (!globalThis.shellKind || Number(h) !== globalThis.witness?.testHandle) return call(h, buf, n)
            return buf.write(globalThis.shellKind, 'utf16le') / 2
          }
        const second = -23897
        if (signature.includes('MonitorFromWindow'))
          return (h, flags) => (globalThis.leftPanel?.ids.includes(Number(h)) ? second : call(h, flags))
        if (signature.includes('MonitorFromPoint'))
          return (point, flags) => {
            if (globalThis.leftPanel && BigInt.asIntN(32, point) < 0n) return second
            return call(point, flags)
          }
        if (signature.includes('GetMonitorInfoW'))
          return (h, b) => {
            if (Number(h) !== second || !globalThis.leftPanel) return call(h, b)
            globalThis.leftPanel.edges.forEach((v, i) => b.writeInt32LE(v, 4 + i * 4))
            return 1
          }
        if (signature.includes('GetWindowRect'))
          return (h, b) => {
            if (Number(h) !== globalThis.leftPanel?.active) return call(h, b)
            globalThis.leftPanel.full.forEach((v, i) => b.writeInt32LE(v, i * 4))
            return 1
          }
        if (!signature.includes('GetForegroundWindow')) return call
        return () => globalThis.foregroundProbe ?? call()
      }
    }
    return lib
  }
  const handle = (w) => {
    const buf = w.getNativeWindowHandle()
    return Number(buf.length === 8 ? buf.readBigUInt64LE() : buf.readUInt32LE())
  }
  app.on('browser-window-created', (_event, win) => {
    win.testHandle = handle(win)
    if (!globalThis.started) {
      globalThis.started = true
      globalThis.foregroundProbe = win.testHandle
      win.webContents.once('did-start-loading', () => {
        globalThis.foregroundProbe = 0
      })
    }
    win.setOpacity(0)
    win.setFocusable(false)
    win.setIgnoreMouseEvents(true)
    win.setSkipTaskbar(true)
    win.show = () => {
      globalThis.activations.push([win.id, 'show'])
      win.showInactive()
    }
    win.focus = () => globalThis.activations.push([win.id, 'focus'])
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
    ')(app, require("node:module").createRequire(require("node:path").join(app.getAppPath(),"package.json"))("koffi"));import(' +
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
  const launchRequests = await app.evaluate(() => {
    globalThis.foregroundProbe = undefined
    return globalThis.activations.splice(0)
  })
  if (launchRequests.length)
    pending.push({ name: 'startup activated after switching away', launchRequests })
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
  // Switch away after the request, before the first mini frame is ready.
  await app.evaluate(({ app, BrowserWindow }) => {
    const handle = (role) =>
      BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#' + role)).testHandle
    globalThis.activations.length = 0
    globalThis.foregroundProbe = handle('main')
    app.once('browser-window-created', () =>
      setImmediate(() => {
        globalThis.foregroundProbe = handle('desktop')
      })
    )
  })
  const mini = await windowFor(() => send({ type: 'mini' }), '.mini-strip')
  const stale = await app.evaluate(() => {
    globalThis.foregroundProbe = undefined
    return globalThis.activations.splice(0)
  })
  if (stale.length) pending.push({ name: 'delayed mini activation', stale })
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
  await testWindowStack({ app, main, mini, desk, pip, send, set, openTray, windowFor, pending })
  assert.deepEqual(await app.evaluate(() => globalThis.focuses), [])
  assert.deepEqual(pending, [])
} finally {
  await app.close()
}
