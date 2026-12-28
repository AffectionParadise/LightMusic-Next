import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { sample } from '../helpers/hls-sample.mjs'
import { checkControls } from '../helpers/browser-ui.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-hover-windows-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1)
const compact = scale === 1.25 || scale === 2
const en = process.env.LIGHTMUSIC_TEST_LANGUAGE === 'en'
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
sample(profile.path)
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale]
})
const errors = []
const failures = []
function watch(page) {
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(6000)
  return page
}
const w = watch(await app.firstWindow())
const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
const set = (patch) => send({ type: 'settings', patch })
async function open(start, selector, label) {
  const event = app.waitForEvent('window', { timeout: 8000 })
  await start()
  const page = watch(await event)
  await page.locator(selector).waitFor()
  const dimensions = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
  assert.equal(dimensions[2], scale)
  console.log(label, dimensions)
  await checkControls(page, label)
  return page
}
// 在同一个已打开窗口内更新偏好，确保子文档、窗口快照和控件都跟随，且不重建焦点。
async function roundSurfaces(page, selectors) {
  const focused = await page.evaluateHandle(() => document.activeElement)
  for (const corners of ['small', 'large', 'normal']) {
    await set({ corners })
    await page.locator('.corners-' + corners).first().waitFor()
    const results = await page.evaluate((selectors) => selectors.map(([selector, token]) => {
      const el = document.querySelector(selector)
      if (!el) throw Error('Missing ' + selector)
      const css = getComputedStyle(el)
      return [selector, css.borderTopLeftRadius, css.getPropertyValue('--' + token + '-radius').trim()]
    }), selectors)
    for (const [selector, css, expected] of results) {
      assert.equal(css, expected, selector + ' ' + corners + ' ' + css + ' vs ' + expected)
      assert.ok(parseFloat(css) > 0, selector)
    }
    assert.ok(await focused.evaluate((el) => el === document.activeElement), 'focus lost on ' + corners)
    if (shots) {
      // 仅等待有限的入场过渡，避免截到首帧的缩小态或静止前的半透明边缘。
      await page.evaluate(() => Promise.allSettled(document.getAnimations()
        .filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime))
        .map((a) => a.finished)))
      await shot(page, selectors[0][0].split(' ')[0].slice(1) + '-' + corners)
    }
  }
  await focused.dispose()
}
async function shot(page, name) {
  if (!shots) return
  await page.screenshot({ path: join(shots, name + '-' + scale + '.png') })
}
async function resize(page, width, height) {
  const win = await app.browserWindow(page)
  await win.evaluate((b, size) => b.setContentSize(...size), [width, height])
  await page.waitForFunction((w) => Math.abs(innerWidth - w) <= 2, width)
  console.log('resize', await page.evaluate(() => [innerWidth, innerHeight]))
}
async function check(name, run) {
  try {
    await run()
    console.log('PASS', name)
  } catch (err) {
    console.error('FAIL', name, err.message)
    failures.push(name)
  }
}
const exit = (p) => p.mouse.move(-10, -8)
const prop = (item, key) =>
  item.evaluate(async (el, key) => {
    await new Promise(requestAnimationFrame)
    await Promise.allSettled(
      el
        .getAnimations()
        .filter((x) => x instanceof CSSTransition)
        .map((x) => x.finished)
    )
    return getComputedStyle(el)[key]
  }, key)
async function keyboardTakeover(target, part, key, next = 'Tab', park = exit) {
  const page = target.page()
  await park(page)
  const idle = await prop(part, key)
  await target.hover()
  const hot = await prop(part, key)
  assert.notEqual(hot, idle, String(target) + ' hover')
  await target.press(next)
  assert.ok(
    await target.evaluate(
      (el) => el !== document.activeElement && document.activeElement.matches(':focus-visible')
    ),
    String(target) + ' keyboard focus'
  )
  const after = await prop(part, key)
  await exit(page)
  assert.equal(await prop(part, key), idle, String(target) + ' pointer exit')
  assert.equal(after, idle, String(target) + ' keyboard takeover')
}
async function blurAndRestore(page, whileBlurred) {
  // 在隔离 WebView 中验证激活，无需聚焦系统窗口。
  const win = await app.browserWindow(page)
  const session = await page.context().newCDPSession(page)
  try {
    await page.evaluate(() => {
      window.focusLog = []
      for (const type of ['blur', 'focus'])
        window.addEventListener(type, (e) => window.focusLog.push(type + ':' + e.isTrusted), { once: true })
    })
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: false })
    await win.evaluate((b) => b.blurWebView())
    await page.waitForFunction(() => !document.hasFocus())
    await whileBlurred?.()
    await win.evaluate((b) => b.focusOnWebView())
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await page.waitForFunction(() => document.hasFocus())
    const events = await page.evaluate(() => window.focusLog)
    console.log('Focus events', events)
    assert.deepEqual(events, ['blur:true', 'focus:true'])
  } finally {
    await session.detach()
  }
}

async function trayMenu() {
  await app.evaluate(({ Tray }) => {
    const original = Tray.prototype.setToolTip
    Tray.prototype.setToolTip = function (tip) {
      globalThis.testTray = this
      Tray.prototype.setToolTip = original
      return original.call(this, tip)
    }
  })
  await set({ language: 'en' })
  await set({ language: 'zh' })
  const show = () => app.evaluate(() => globalThis.testTray.emit('right-click', {}))
  const page = await open(show, '.tray-menu', 'tray')
  if (compact) await resize(page, 328, 432)
  await roundSurfaces(page, [['.tray-menu', 'dialog'], ['.tray-art .cover', 'row'], ['.tray-modes button', 'panel'], ['.tray-lyrics', 'panel']])
  const record = page.locator('.tray-open')
  const icon = page.locator('.tray-record > .control-icon')
  const tool = page.locator('.tray-modes .tray-tool').first()
  await check('tray title', () =>
    keyboardTakeover(record, icon, 'translate', 'ArrowDown')
  )
  await check('tray mode', () =>
    keyboardTakeover(tool, tool.locator('> .control-icon'), 'translate', 'ArrowRight')
  )
  await check('tray rapid reopen', async () => {
    const root = page.locator('main:not(.closing)')
    await record.press('Home')
    await page.locator('.tray-open:focus-visible').waitFor()
    assert.notEqual(await prop(icon, 'translate'), 'none', 'keyboard focus on the open action')
    await blurAndRestore(page)
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Escape')
      await page.locator('main.closing').waitFor({ state: 'attached' })
      await show()
      await root.waitFor()
      await page.locator('.tray-menu:focus').waitFor()
      await page.mouse.move(4, 5)
      assert.equal(await prop(icon, 'translate'), 'none')
    }
  })
  await shot(page, 'tray')
  await page.keyboard.press('Escape')
}

async function island() {
  const strip = await open(() => send({ type: 'island' }), '.music-island[data-mode="strip"]', 'strip')
  const page = await open(
    () => strip.locator('[data-action="expand"]').click(),
    '.island-browse',
    'music island'
  )
  await roundSurfaces(page, [['.music-island', 'dialog'], ['.island-source', 'compact'], ['.island-browse', 'compact']])
  const cover = page.locator('.island-cover')
  await check('island cover', () => keyboardTakeover(cover, cover.locator('img'), 'scale'))
  const browse = page.locator('.island-browse')
  await check('island browse after keyboard', async () => {
    await exit(page)
    const idle = await prop(browse, 'backgroundColor')
    await browse.hover()
    assert.notEqual(await prop(browse, 'backgroundColor'), idle)
    await browse.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await page.locator('.island-browse:focus-visible').waitFor()
    await exit(page)
    assert.equal(await prop(browse, 'backgroundColor'), idle)
    await shot(page, 'island')
  })
  if (process.platform === 'win32')
    await check('island source dialog', async () => {
      const source = page.locator('[data-action="source"]')
      const dialog = page.locator('.island-picker[open]')
      for (let i = 0; i < 3; i++) {
        await source.click()
        await dialog.waitFor()
        await page.keyboard.press('Tab')
        if (i === 1) await blurAndRestore(page)
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'detached' })
        await exit(page)
      }
    })
  await check('island position menu', async () => {
    const panel = await open(
      () => strip.keyboard.press('Shift+F10'),
      '.island-position-menu',
      'island position'
    )
    try {
      await roundSurfaces(panel, [['.island-position-menu', 'dialog'], ['.island-map', 'card'], ['.island-grid button', 'field']])
      const delta = await panel.locator('.island-position-menu').evaluate(async (menu) => {
        const mark = menu.querySelector('.menu-highlight')
        await Promise.allSettled(menu.getAnimations({ subtree: true }).map((a) => a.finished))
        const a = mark.getBoundingClientRect()
        const b = menu.querySelector('button:focus').getBoundingClientRect()
        return Math.max(...['top', 'left', 'right', 'bottom'].map((edge) => Math.abs(a[edge] - b[edge])))
      })
      assert.ok(delta < 0.1, 'island menu highlight offset ' + delta)
      const move = panel.locator('.island-moves button:enabled').first()
      await panel.mouse.move(1, 1)
      await move.press('End')
      await keyboardTakeover(move, move.locator('.control-icon').first(), 'translate', 'ArrowDown')
      const preset = panel.locator('.island-grid button:enabled:has(.island-slot)').first()
      await keyboardTakeover(preset, preset.locator('.island-slot'), 'width', 'ArrowRight')
    } finally {
      if (!panel.isClosed()) {
        await Promise.all([panel.waitForEvent('close'), panel.keyboard.down('Escape')])
        await strip.keyboard.up('Escape')
      }
    }
  })
  await send({ type: 'island' })
}

async function desktop() {
  const page = await open(() => send({ type: 'desktop' }), '.desk-bar', 'desktop')
  // 指针在外时工具栏会在宽限期后正常关闭，先停在歌词上再移向工具。
  const reading = page.locator('.desk-reading')
  const overReading = async () => {
    await reading.hover()
    await page.locator('.desktop.editing').waitFor()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.desk-tools')).opacity === '1')
  }
  const reset = page.locator('.desk-reset-size')
  const menu = page.locator('[data-tip="显示选项"],[data-tip="Display options"]')
  await check('desktop movement after blur', async () => {
    await overReading()
    await blurAndRestore(page, () =>
      page.waitForFunction(() => getComputedStyle(document.querySelector('.desk-tools')).opacity === '0')
    )
    const bounds = await reading.boundingBox()
    await page.mouse.move(bounds.x + bounds.width / 2 + 5, bounds.y + bounds.height / 2)
    await page.locator('.desktop.editing').waitFor()
  })
  await check('desktop reset', () =>
    keyboardTakeover(reset, reset.locator('span'), 'textDecorationLine', 'Tab', overReading)
  )
  await check('desktop interruption without pointerleave', async () => {
    await overReading()
    await reset.hover()
    await page.locator('.desktop.editing').waitFor()
    await blurAndRestore(page, () =>
      page.waitForFunction(() => getComputedStyle(document.querySelector('.desk-tools')).opacity === '0')
    )
    // 不得模拟退出。恢复后在歌词窗口内的首次真实移动就须唤回控件。
    await overReading()
  })
  await check('desktop options', async () => {
    const restingHeight = await page.evaluate(() => innerHeight)
    for (let i = 0; i < 3; i++) {
      // 菜单先退场，原生窗口随后收回。下一次悬停须在还原的阅读区内命中。
      if (i) await page.waitForFunction(height => Math.abs(innerHeight - height) <= 1, restingHeight)
      await overReading()
      await menu.click()
      await page.locator('.desk-choices').waitFor()
      if (i === 1) await blurAndRestore(page)
      await page.keyboard.press('Escape')
      await page.locator('.desk-choices').waitFor({ state: 'hidden' })
    }
    await exit(page)
    // 按 Esc 后直接退出，期间页面没有 pointermove。
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.desk-tools')).opacity === '0'
    )
    await shot(page, 'desk')
    await page.keyboard.press('Tab')
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.desk-tools')).opacity === '1'
    )
  })
  await check('desktop window boundary after Escape', async () => {
    await overReading()
    await menu.click()
    await page.locator('.desk-choices').waitFor()
    await page.keyboard.press('Escape')
    // 窗口边界在 Esc 后收缩时，Chromium 用 (-1, -1) 报告无位移的离开，之后不再发送移动事件。
    await page.mouse.move(-1, -1)
    await page.locator('.desk-choices').waitFor({ state: 'hidden' })
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.desk-tools')).opacity === '0'
    )
  })
  await check('desktop exit before Escape', async () => {
    for (const inside of [false, true]) {
      await overReading()
      await menu.click()
      await page.locator('.desk-choices').waitFor()
      if (inside) await page.locator('.desk-choice button').first().focus()
      await exit(page)
      await page.keyboard.press('Escape')
      await page.locator('.desk-choices').waitFor({ state: 'hidden' })
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('.desk-tools')).opacity === '0'
      )
    }
    // 即使指针仍在外面，新键盘交互也应接管焦点。
    await menu.press('Enter')
    await page.locator('.desk-choices').waitFor()
    // 原生窗口展开时可能收到指针离开。由键盘保持菜单，截图耗时不占用指针退出宽限期。
    await roundSurfaces(page, [['.desk-bar', 'dialog'], ['.desk-choices', 'card']])
    await page.keyboard.press('Escape')
    await page.locator('.desk-choices').waitFor({ state: 'hidden' })
    // 在外侧停满关闭宽限期和渐隐时间。
    await page.waitForTimeout(600)
    assert.equal(await prop(page.locator('.desk-tools'), 'opacity'), '1')
    assert.ok(await menu.evaluate((node) => node.matches(':focus-visible')))
  })
  await send({ type: 'desktop' })
}
async function mini() {
  const page = await open(() => send({ type: 'mini' }), '.mini-strip', 'mini')
  // 原生滑动结束前条带已挂载。即使调用 locator.hover()，窗口移动也可能让真实指针离开目标。
  const main = await app.browserWindow(w)
  await main.evaluate(async (win) => {
    if (!win.isVisible()) return
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Mini window did not take over')), 4500)
      win.once('hide', () => {
        clearTimeout(timer)
        resolve()
      })
    })
  })
  const miniWindow = await app.browserWindow(page)
  const position = await miniWindow.evaluate((win) => {
    if (!win.isVisible()) throw Error('Mini player is not visible')
    return win.getContentBounds()
  })
  // 隐藏事件早于最终移动和透明度 IPC。等渲染进程在与原生窗口一致的屏幕位置绘制。
  await page.waitForFunction(
    ({ x, y }) => Math.abs(screenX - x) <= 1 && Math.abs(screenY - y) <= 1 &&
      getComputedStyle(document.documentElement).opacity === '1',
    position
  )
  const strip = page.locator('.mini-strip')
  const drawer = page.locator('.mini-drawer')
  const time = page.locator('.progress .time')
  await check('mini time keyboard transfer', async () => {
    // 先穿过条带再进入时间标签，分开观察上次动画移动造成的原生边界退出与本次悬停。
    await keyboardTakeover(time, time, 'color', 'Shift+Tab', () => strip.hover())
  })
  const launcher = page.locator('.mini-launcher:has([data-icon=miniTools])')
  await exit(page)
  const rest = await prop(launcher, 'backgroundColor')
  await check('mini launcher and context menu', async () => {
    for (let i = 0; i < 4; i++) {
      if (i % 2) await strip.click({ button: 'right' })
      else {
        await strip.hover()
        await page.locator('.mini-launcher:has([data-icon=miniTools])').click()
      }
      await drawer.waitFor()
      if (!i) {
        await roundSurfaces(page, [['.mini-art .cover', 'row'], ['.mini-actions button', 'compact']])
        const active = page.locator('.mini-tabs .segments button[aria-selected=true]')
        assert.ok(await active.evaluate((button) =>
          getComputedStyle(button).borderRadius === getComputedStyle(button.closest('.segments'), '::before').borderRadius
        ))
        assert.equal(await launcher.getAttribute('aria-expanded'), 'true')
      }
      await page.keyboard.press('Tab')
      if (i === 2) await blurAndRestore(page)
      await page.keyboard.press('Escape')
      await drawer.waitFor({ state: 'detached' })
      await exit(page)
      await page.locator('.mini-launcher[aria-expanded="false"]').first().waitFor()
      assert.equal(await prop(launcher, 'backgroundColor'), rest)
    }
  })
  await shot(page, 'mini')
  await page.locator('.mini-art').click()
}
async function picture() {
  await app.evaluate(
    ({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    },
    join(profile.path, 'sample.mp4')
  )
  assert.match(await send({ type: 'files' }), /已添加|added/i)
  await w.locator('[data-track="sample"]').first().dblclick()
  await w.waitForFunction(() => document.querySelector('.video video')?.currentTime > 0.15)
  const videoClose = w.locator('.video-close')
  await check('video close', () => keyboardTakeover(videoClose, videoClose, 'backgroundColor', 'Shift+Tab'))
  await check('main video idling', async () => {
    await set({ videoHideMs: 650 })
    const trigger = w.locator('.video-pip-trigger')
    await trigger.press('Tab')
    await w.keyboard.press('Shift+Tab')
    await w.locator('.video-pip-trigger:focus-visible').waitFor()
    await w.mouse.move(290, 180)
    await w.locator('.video.sleep').waitFor()
    assert.equal(await prop(w.locator('.video-chrome').last(), 'opacity'), '0')
  })
  await set({ videoHideMs: 0 })
  await w.mouse.move(334, 220)
  const button = w.locator('.video-pip-trigger')
  const page = await open(() => button.click(), '.pip-player', 'picture')
  if (compact) await resize(page, 384, 230)
  else await resize(page, 550, 330)
  await roundSurfaces(page, [['.pip-metrics', 'field']])
  const close = page.locator('.pip-head .btn').last()
  const play = page.locator('.pip-play')
  await check('picture close button', () => keyboardTakeover(close, close, 'backgroundColor', 'Shift+Tab'))
  await check('picture play button', () => keyboardTakeover(play, play, 'backgroundColor'))
  await check('picture delayed tooltip', async () => {
    // 子文档可能运行在怪异模式。即使指针仍命中 button:hover，单独的 :hover 也可能失效。
    const hint = page.locator('.control-hint:popover-open')
    const late = page.locator('#pip-late-tip')
    await page.evaluate(() => {
      const el = document.createElement('button')
      el.id = 'pip-late-tip'
      el.textContent = 'i'
      el.style.cssText = 'position:fixed;top:45%;left:45%;width:32px;height:32px;z-index:5'
      document.querySelector('.pip-player').append(el)
    })
    try {
      await late.hover()
      await page.locator('#pip-late-tip:hover').waitFor()
      await late.evaluate(el => { el.title = 'Delayed picture help' })
      await hint.filter({ hasText: 'Delayed picture help' }).waitFor()
      await exit(page)
      await hint.waitFor({ state: 'hidden' })
    } finally {
      await late.evaluate(el => el.remove())
    }
  })
  await check('picture idle after keyboard', async () => {
    await set({ videoHideMs: 650 })
    await play.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await page.locator('.pip-play:focus-visible').waitFor()
    await blurAndRestore(page)
    await page.mouse.move(135, 91)
    await page.locator('.pip-player.is-idle').waitFor()
    assert.equal(await prop(page.locator('.pip-foot'), 'opacity'), '0')
    await shot(page, 'picture-idle')
    await page.keyboard.press('Tab')
    await page.locator('.pip-player:not(.is-idle)').waitFor()
  })
  await Promise.all([page.waitForEvent('close'), page.keyboard.down('Escape')])
  await w.keyboard.up('Escape')
  await set({ videoHideMs: 0 })
  await check('picture reopen', async () => {
    const again = await open(() => button.click(), '.pip-player', 'picture reopen')
    const head = again.locator('.pip-head .btn').first()
    await head.click()
    await head.press('Enter')
    await exit(again)
    assert.equal(await again.evaluate(() => document.documentElement.hasAttribute('data-list-keys')), false)
    await Promise.all([again.waitForEvent('close'), again.keyboard.down('Escape')])
    await w.keyboard.up('Escape')
  })
  await check('picture reopen across repeat', async () => {
    // 让旧会话的显示请求与下一轮播放交接，子窗口必须存活并继续出画。
    const session = await w.evaluate(async () => (await window.light.initial()).session)
    await send({ type: 'seek', session, time: 5.4 })
    await button.focus()
    await w.waitForFunction(() => {
      const video = document.querySelector('.video video')
      return video.currentTime >= video.duration - 0.1 && !video.ended
    })
    const next = await open(() => w.keyboard.press('Enter'), '.pip-player', 'picture repeat')
    await w.waitForFunction(() => {
      const video = document.querySelector('.video video')
      return !video.paused && video.currentTime > 0.15 && video.currentTime < 3
    })
    assert.notEqual(await w.evaluate(async () => (await window.light.initial()).session), session)
    await next.waitForFunction(() => document.querySelector('.pip-player > canvas')?.width > 300)
    await Promise.all([next.waitForEvent('close'), next.keyboard.down('Escape')])
    await w.keyboard.up('Escape')
  })
}
try {
  await w.locator('main').waitFor()
  await set({
    autoCheckUpdates: false,
    hotSearch: false,
    onlineLyrics: false,
    followSystemMotion: false,
    miniHide: false,
    miniClickThrough: false,
    miniWidth: compact ? 412 : 540,
    lock: false,
    language: 'zh',
    languageSystem: false,
    videoMode: 'repeat',
    videoHideMs: 0
  })
  if (process.platform === 'win32') await trayMenu()
  await set({ language: en ? 'en' : 'zh', appearanceMode: en ? 'light' : 'dark' })
  await resize(w, compact ? 760 : 1130, compact ? 550 : 780)
  await island()
  await desktop()
  await mini()
  await picture()
  assert.deepEqual(failures, [])
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
