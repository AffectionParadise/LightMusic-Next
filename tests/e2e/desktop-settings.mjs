import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

const profile = mkdtempSync(join(tmpdir(), 'lm-desktop-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_TEST_TRAY: 'native' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: [] },
      { id: 'liked', title: '我喜欢', kind: 'collection', ids: [] }
    ],
    queue: [],
    prefs: { autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false }
  })
)
const errors = []
let app, page
async function launch() {
  const started = performance.now()
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const check = (w) => w.on('pageerror', (e) => errors.push(e.message))
  for (const window of app.windows()) check(window)
  app.on('window', check)
  // 重启时壁纸窗口也会恢复。首个窗口不保证是主界面，按角色找窗口和等待页头共用原时限。
  const first = await app.firstWindow()
  const firstAt = performance.now()
  const end = firstAt + 7000
  const main = () => app.windows().find(window => window.url().endsWith('#main'))
  let target = main()
  while (!target && performance.now() < end) {
    await delay(16)
    target = main()
  }
  assert.ok(target && performance.now() < end, '未在 7000 毫秒内识别主窗口')
  if (first !== target) console.log('桌面恢复时首个窗口不是主界面')
  page = target
  page.setDefaultTimeout(7000)
  const found = performance.now()
  try {
    await page.locator('header').first().waitFor({ timeout: Math.max(1, end - performance.now()) })
  } finally {
    // 进程启动不计入原有的七秒预算，角色定位与页头可见共用截止时刻。
    console.log('窗口计时', JSON.stringify({
      launchMs: Math.round(firstAt - started),
      mainMs: Math.round(found - firstAt),
      headerMs: Math.round(performance.now() - found)
    }))
  }
}
const read = () => page.evaluate(() => window.light.initial())
const send = (c) => page.evaluate((cmd) => window.light.send(cmd), c)
const patch = (p) => send({ type: 'settings', patch: p })
const native = (role = 'main') =>
  app.evaluate(({ BrowserWindow }, role) => {
    const w = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#' + role))
    return (
      w && {
        visible: w.isVisible(),
        minimized: w.isMinimized(),
        zoom: w.webContents.getZoomFactor(),
        fullscreen: w.isFullScreen(),
        focus: w.isFocusable()
      }
    )
  }, role)
async function until(fn) {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return
    await delay(65)
  }
  throw Error('Timeout ' + fn + ' · ' + JSON.stringify((await read()).windowing) + ' · ' + errors.join(','))
}
async function shot(name) {
  if (!process.env.LIGHTMUSIC_SHOTS) return
  await page.mouse.move(1, 1)
  await delay(400)
  await page
    .locator('.settings .dialog')
    .screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, name + '.png'), scale: 'css' })
}
const resize = (width, height) =>
  app.evaluate(
    ({ BrowserWindow }, size) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().endsWith('#main'))
        .setContentSize(...size),
    [width, height]
  )
const near = (x, y) => Math.abs(x - y) < 0.001
try {
  await launch()
  assert.equal((await read()).wallpaperEnabled, false)
  assert.ok((await read()).windowing.displays.length)
  if (process.platform === 'win32') {
    // Chromium 窗口最小化后客户区可能为零，恢复时又不触发 resize。前后都让待处理的尺寸事件执行完。
    await resize(1110, 790)
    for (const scale of [100, 125, 80]) {
      const prefs = scale === 100 ? { uiZoomEnabled: false } : { uiZoomEnabled: true, uiZoomStep: scale }
      await patch(prefs)
      await until(async () => near((await native()).zoom, scale / 100))
      await send({ type: 'min' })
      await until(async () => (await native()).minimized)
      await delay(300)
      assert.ok(near((await native()).zoom, scale / 100), 'Minimizing changed ' + scale + '% zoom')
      assert.equal((await read()).windowing.zoom, scale)
      await send({ type: 'main' })
      await until(async () => !(await native()).minimized)
      await delay(300)
      assert.ok(near((await native()).zoom, scale / 100), 'Restoring changed ' + scale + '% zoom')
      assert.equal((await read()).windowing.zoom, scale)
    }
    // 即使恢复后尺寸不变，也须应用最小化期间的修改。
    await send({ type: 'min' })
    await until(async () => (await native()).minimized)
    await patch({ uiZoomEnabled: false })
    await send({ type: 'main' })
    await until(async () => !(await native()).minimized && near((await native()).zoom, 1))
  }
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.locator('.pref-grid nav button[data-page=desktop]').click()
  const panel = page.locator('.pref-page[data-page=desktop]')
  await panel.waitFor()
  await shot('desktop-settings')
  if (process.platform === 'win32') {
    const corners = panel.locator('[data-pref=mainCornerCompatibility] input')
    assert.equal(await corners.isChecked(), false)
    await corners.click()
    await until(async () => (await read()).prefs.mainCornerCompatibility)
    await corners.click()
    await until(async () => !(await read()).prefs.mainCornerCompatibility)
  }
  await panel.getByRole('button', { name: '歌词样式与位置' }).click()
  await page.locator('.pref-page[data-page=lyrics]').waitFor()
  await until(async () =>
    page.locator('.pref-page[data-page=lyrics] [data-pref=desktop]').evaluate((el) => {
      const scroll = el.closest('.pref-page').getBoundingClientRect()
      const rect = el.getBoundingClientRect()
      return rect.top >= scroll.top && rect.bottom <= scroll.bottom
    })
  )
  await page.locator('.pref-search input').fill('界面缩放')
  await page.locator('.pref-results button').filter({ hasText: '界面缩放' }).first().click()
  await panel.waitFor()
  if ((await read()).windowing.tray && process.platform !== 'darwin') {
    const task = panel.locator('[data-pref=hideTaskbarIcon] input')
    const min = panel.locator('[data-pref=minimizeToTray] input')
    await task.click()
    await until(async () => (await min.isChecked()) && (await min.isDisabled()))
    await task.click()
    await until(async () => !(await min.isChecked()) && (await min.isEnabled()))
  }
  await panel.locator('.desk-steps button').filter({ hasText: '80%' }).click()
  await until(async () => near((await native()).zoom, 0.8))
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+=' : 'Control+=')
  await until(async () => near((await native()).zoom, 0.9))
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+0' : 'Control+0')
  await until(async () => near((await native()).zoom, 1))
  assert.equal((await read()).prefs.uiZoomStep, 90)
  await patch({ uiZoomStep: 150, uiZoomEnabled: true })
  await resize(690, 490)
  await until(async () => near((await native()).zoom, 1) && (await read()).prefs.uiZoomStep === 150)
  await resize(1110, 790)
  await until(async () => near((await native()).zoom, 1.5))
  await patch({ uiZoomEnabled: false, titlebarSide: 'left', hideFullscreenButton: true })
  await page.locator('header[data-controls=left]').waitFor()
  await page.locator('.pref-anchors button').filter({ hasText: '动态壁纸' }).click()
  await shot('desktop-wallpaper')
  const mode = panel.locator('[data-pref=wallpaperMode] input')
  if ((await read()).windowing.wallpaper === 'unsupported') {
    assert.ok(await mode.isDisabled())
  } else {
    await mode.click()
    await page.locator('.decision-actions [data-answer=cancel]').click()
    assert.equal((await read()).wallpaperEnabled, false)
    await mode.click()
    await page.locator('.decision-actions [data-answer=confirm]').click()
    await until(async () => (await read()).windowing.wallpaper === 'active')
    const stage = app.windows().find((w) => w.url().endsWith('#wallpaper'))
    assert.ok(stage)
    await stage.locator('.desktop-now').waitFor({ state: 'attached', timeout: 6000 })
    assert.equal(await stage.evaluate(() => typeof window.light.send), 'undefined')
    assert.equal((await native('wallpaper')).focus, false)
    if (process.platform === 'win32') {
      // WorkerW 按外框定位，非客户区边框会使桌面露出。
      const bounds = await app.evaluate(({ BrowserWindow, screen }) => {
        const w = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#wallpaper'))
        const outer = w.getBounds()
        return { outer, content: w.getContentBounds(), monitor: screen.getDisplayMatching(outer).bounds }
      })
      assert.deepEqual(bounds.content, bounds.outer)
      for (const key of ['x', 'y', 'width', 'height'])
        assert.ok(Math.abs(bounds.content[key] - bounds.monitor[key]) <= 1, 'Wallpaper ' + key)
    }
    await patch({ wallpaperIdle: 'hide' })
    await until(
      async () => (await read()).windowing.wallpaper === 'hidden' && !(await native('wallpaper')).visible
    )
    // 用本地静音音轨和同步歌词离线验证真实时钟及 Folia 内嵌页。
    const file = join(profile, '晚风.wav')
    const allStyles = process.argv.includes('--styles')
    const wav = Buffer.alloc(44 + 16000 * (allStyles ? 300 : 30))
    wav.write('RIFF')
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(8000, 24)
    wav.writeUInt32LE(16000, 28)
    wav.writeUInt16LE(2, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(wav.length - 44, 40)
    writeFileSync(file, wav)
    writeFileSync(join(profile, '晚风.lrc'), '[00:00.00]晚风轻轻吹过\n[00:15.00]听见远处的歌')
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, file)
    await send({ type: 'files' })
    const ids = Object.keys((await read()).tracks)
    assert.equal(ids.length, 1)
    await send({ type: 'play', ids, index: 0 })
    await until(
      async () =>
        (await read()).windowing.wallpaper === 'active' &&
        (await stage.locator('.wallpaper-line strong').textContent()) === '晚风轻轻吹过'
    )
    await send({ type: 'seek', session: (await read()).session, time: 16 })
    await until(
      async () => (await stage.locator('.wallpaper-line strong').textContent()) === '听见远处的歌'
    )
    await send({ type: 'effectProfile', mode: 'sonnet', payload: JSON.stringify({ opacity: 0.73 }) })
    const frame = stage.locator('iframe.folia')
    const canvas = frame.contentFrame().locator('#stage canvas').first()
    await patch({ style: 'tune' })
    // 切换到动效时先创建沙箱，再在其中绘制画布。两步共用首次展示的七秒预算。
    const start = performance.now()
    let mounted
    try {
      await frame.waitFor({ state: 'attached', timeout: 7000 })
      mounted = performance.now() - start
      assert.ok(mounted < 7000, '壁纸动效窗口创建超时')
      await canvas.waitFor({ timeout: 7000 - mounted })
    } finally {
      console.log('舞台计时', JSON.stringify({
        mountMs: mounted == null ? null : Math.round(mounted),
        elapsedMs: Math.round(performance.now() - start)
      }))
    }
    const sandbox = await frame.elementHandle()
    async function switchStyle(style, opacity) {
      const previous = await canvas.elementHandle()
      await patch({ style })
      await until(() => frame.evaluate((el, value) => Number(el.style.opacity) === value, opacity))
      await until(() => previous.evaluate((el) => !el.isConnected))
      await canvas.waitFor({ timeout: 7000 })
      assert.ok(await sandbox.evaluate((el) => el.isConnected))
    }
    await switchStyle('sonnet', 0.73)
    await send({ type: 'toggle' })
    await until(async () => (await read()).windowing.wallpaper === 'hidden')
    await switchStyle('tune', 1)
    assert.equal((await native('wallpaper')).visible, false)
    await send({ type: 'toggle' })
    await until(async () => (await read()).windowing.wallpaper === 'active')
    await canvas.waitFor({ timeout: 7000 })
    await patch({ wallpaperIdle: 'keep' })
    await send({ type: 'toggle' })
    await until(async () => !(await read()).playing)
    assert.equal((await read()).windowing.wallpaper, 'active')
    // 暂停调暗会创建新的层叠上下文，画面必须在该层与桌面背景合成。
    await patch({ wallpaperIdle: 'dim', style: 'mod:lizi-001-particles:stage' })
    const layer = stage.locator('.desktop-stage-content')
    await layer.locator('iframe[data-blend="screen"]').waitFor({ state: 'attached', timeout: 7000 })
    assert.equal(await layer.getAttribute('data-dim'), 'true')
    assert.equal(await layer.evaluate(el => getComputedStyle(el).mixBlendMode), 'screen')
    assert.equal(await frame.evaluate(el => getComputedStyle(el).mixBlendMode), 'normal')
    await patch({ wallpaperIdle: 'keep', style: 'tune' })
    await stage.locator('iframe[data-stage-mode="tune"]').waitFor({ state: 'attached', timeout: 7000 })
    await switchStyle('sonnet', 0.73)
    assert.equal(await layer.evaluate(el => getComputedStyle(el).mixBlendMode), 'normal')
    await switchStyle('mod:visualizer52hz:rings', 1)
    if (allStyles) {
      const { styles } = (await import('../../src/shared/catalog.json', { with: { type: 'json' } })).default
      const scene = await sandbox.contentFrame()
      const failures = []
      stage.on('console', (msg) => {
        if (msg.type() === 'error') failures.push(msg.text().split('\n')[0].slice(0, 120))
      })
      await send({ type: 'toggle' })
      for (const { id } of styles.filter(({ id }) => id !== 'normal')) {
        await patch({ style: id })
        await scene.waitForFunction((mode) => document.querySelector('#stage')?.dataset.mode === mode, id, { timeout: 7000 })
        await delay(id.includes('go-code') ? 2800 : 850)
        const painted = async () => {
          for (const surface of [scene, ...scene.childFrames()]) {
            if (await surface.evaluate(() => {
              const visible = (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0
              const nodes = [...document.querySelectorAll('*')]
              return !!document.body?.innerText.trim() ||
                nodes.some((el) => (el.matches('canvas,svg,img') || el.shadowRoot?.childElementCount) && visible(el))
            }).catch(() => false)) return true
          }
          return false
        }
        try {
          await until(painted)
        } catch {
          failures.push(id + ' did not render')
        }
        assert.ok(await sandbox.evaluate((el) => el.isConnected && el.clientWidth === innerWidth && el.clientHeight === innerHeight), id)
        assert.equal((await read()).windowing.wallpaper, 'active', id)
        console.log('Wallpaper', id, failures.length, 'failures')
      }
      assert.deepEqual(failures, [])
      await send({ type: 'toggle' })
      await send({ type: 'seek', session: (await read()).session, time: 16 })
    }
    await patch({ style: 'tempera' })
    await patch({ style: 'tune' })
    await patch({ style: 'sonnet' })
    await until(() => frame.evaluate((el) => el.style.opacity === '0.73'))
    await canvas.waitFor({ timeout: 7000 })
    assert.equal((await read()).playing, false)
    await patch({ style: 'normal' })
    await until(
      async () => (await stage.locator('.wallpaper-line strong').textContent()) === '听见远处的歌'
    )
    await patch({ style: 'tune', wallpaperStyle: 'lyrics' })
    assert.equal(await stage.locator('iframe.folia').count(), 0)
    await patch({ wallpaperStyle: 'cover' })
    await until(async () => (await stage.locator('.wallpaper-line strong').textContent()) === '晚风')
    await patch({ wallpaperIdle: 'hide' })
    await until(async () => (await read()).windowing.wallpaper === 'hidden')
    await patch({ wallpaperIdle: 'keep', wallpaperDisplay: '-1@1,2,3,4', wallpaperShade: 48 })
    await until(
      async () => (await read()).windowing.fallback && (await read()).windowing.wallpaper === 'active'
    )
    await panel.locator('.desk-map button').first().click()
    await until(async () => !(await read()).windowing.fallback)
    await patch({ uiZoomStep: 80, uiZoomEnabled: true })
    await until(async () => near((await native()).zoom, 0.8))
    assert.ok(near((await native('wallpaper')).zoom, 1), 'Wallpaper zoom leaked')
    await send({ type: 'desktop' })
    await until(async () => !!(await native('desktop')))
    assert.ok(near((await native('desktop')).zoom, 1), 'Desktop lyrics zoom leaked')
    await send({ type: 'desktop' })
    await send({ type: 'mini' })
    await until(async () => !!(await native('mini')))
    assert.ok(near((await native('mini')).zoom, 1))
    await send({ type: 'main' })
    await until(async () => !(await read()).mini)
    await app.close()
    await launch()
    await until(async () => (await read()).windowing.wallpaper === 'active')
    assert.equal((await read()).prefs.wallpaperShade, 48)
    assert.ok(near((await native()).zoom, 0.8))
    assert.ok(near((await native('wallpaper')).zoom, 1))
    if (process.platform === 'win32' && (await read()).windowing.tray) {
      await app.evaluate(({ Tray }) => {
        const tooltip = Tray.prototype.setToolTip
        Tray.prototype.setToolTip = function (tip) {
          globalThis.desktopTestTray = this
          Tray.prototype.setToolTip = tooltip
          return tooltip.call(this, tip)
        }
      })
      await patch({ language: 'en' })
      const menu = app.waitForEvent('window', { timeout: 6000 })
      await app.evaluate(() => globalThis.desktopTestTray.emit('right-click', {}))
      const tray = await menu
      await tray.waitForURL(/#tray$/)
      const button = tray.getByRole('button', { name: 'Live wallpaper' })
      await button.waitFor({ timeout: 5000 })
      assert.equal(await button.getAttribute('aria-pressed'), 'true')
      assert.ok(near((await native('tray')).zoom, 1))
      await button.click()
      await patch({ language: 'zh' })
    } else await send({ type: 'wallpaperMode' })
    await until(async () => !(await native('wallpaper')) && (await read()).windowing.wallpaper === 'off')
  }
  await patch({ uiZoomEnabled: false, hideFullscreenButton: false })
  await page.keyboard.press('F11')
  // 主进程的窗口快照可能早于渲染器提交，Esc 由当前界面的全屏状态决定。
  // 在原有等待预算内同时核对原生窗口、应用状态和用户看见的切换按钮。
  async function fullscreen(active) {
    const icon = active ? 'toggleFullscreen' : 'fullscreen'
    return (await native()).fullscreen === active && (await read()).windowing.fullscreen === active &&
      page.locator('header [data-icon="' + icon + '"]').first().isVisible()
  }
  await until(() => fullscreen(true))
  await page.keyboard.press('Escape')
  await until(() => fullscreen(false))
  if ((await read()).windowing.tray) {
    await patch({ minimizeToTray: true })
    await send({ type: 'min' })
    await until(async () => !(await native()).visible)
    await send({ type: 'main' })
    await until(async () => (await native()).visible)
  }
  assert.deepEqual(errors, [])
  console.log('Desktop settings, resize, zoom isolation, wallpaper, restart, window controls passed')
} finally {
  await app?.close()
}
