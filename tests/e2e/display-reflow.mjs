import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

// 只在临时播放器内发送屏幕和电源事件。保持同一个渲染进程，以便复现只切换像素密度时的旧坐标。
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-display-reflow-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const path = join(profile.path, 'sample.wav')
writeFileSync(path, guideWave(10))
const track = { id: 'sample', title: '跨屏显示检查', artist: '合奏', format: 'WAV', path, duration: 10 }
const prefs = {
  autoCheckUpdates: false, followOS: false, onlineLyrics: false, hotSearch: false,
  suggest: false, hideFullscreenButton: false, reduce: false
}
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, prefs, data: { sample: track }, history: ['sample'],
  lists: [{ id: 'local', title: '本地音乐', kind: 'local', ids: ['sample'] }]
}))
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
try {
  const w = await app.firstWindow()
  const win = await app.browserWindow(w)
  const cdp = await w.context().newCDPSession(w)
  const errors = []
  const issues = []
  w.on('pageerror', error => errors.push(error.message))
  w.setDefaultTimeout(8000)
  const button = name => w.getByRole('button', { name, exact: true }).first()
  const menu = w.locator('.main-menu.popup-menu')
  const trigger = button('主菜单')
  const frames = () => w.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok()))))
  const send = command => w.evaluate(cmd => window.light.send(cmd), command)
  const power = (...names) => app.evaluate(({ powerMonitor }, commands) => {
    for (const name of commands) powerMonitor.emit(name)
  }, names)
  const metrics = async (deviceScaleFactor, width = 1040, height = 720) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false })
    await w.waitForFunction(([ratio, x, y]) => Math.abs(devicePixelRatio - ratio) < 0.001 &&
      innerWidth === x && innerHeight === y, [deviceScaleFactor, width, height])
    await frames()
  }
  const flush = async locator => {
    // 列表边缘渐隐由滚动进度驱动，静止时没有结束时刻。只等待随时间完成的过渡。
    await locator.evaluate(el => Promise.allSettled(el.getAnimations({ subtree: true })
      .filter(a => a.timeline === document.timeline && a.playState === 'running' &&
        a.effect.getTiming().iterations !== Infinity).map(a => a.finished)))
    await frames()
  }
  await w.locator('main').waitFor()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.keyboard.press('Escape')
  await metrics(1)
  await trigger.click()
  await menu.waitFor()
  await w.keyboard.press('End')
  await flush(menu)
  const focused = await menu.locator(':focus').elementHandle()
  async function inspect(label) {
    const result = await trigger.evaluate((b, expected) => {
      const panel = document.querySelector('.popup-menu.main-menu')
      const anchor = b.getBoundingClientRect()
      const r = panel.getBoundingClientRect()
      const target = expected.getBoundingClientRect()
      const mark = panel.querySelector('.menu-highlight').getBoundingClientRect()
      const left = Math.max(8, Math.min(innerWidth - r.width - 8, anchor.left + (anchor.width - r.width) / 2))
      const center = document.elementFromPoint(target.left + target.width / 2, target.top + target.height / 2)
      return {
        visible: getComputedStyle(panel.querySelector('.menu-highlight')).opacity === '1',
        offset: Math.abs(r.left - left),
        edge: Math.min(r.left, innerWidth - r.right, r.top, innerHeight - r.bottom),
        itemEdge: Math.min(target.top - r.top, r.bottom - target.bottom),
        highlight: Math.max(Math.abs(target.left - mark.left), Math.abs(target.top - mark.top),
          Math.abs(target.width - mark.width), Math.abs(target.height - mark.height)),
        focus: document.activeElement === expected, clickable: expected.contains(center),
        clipped: [...panel.querySelectorAll('button:enabled')].filter(el => el.offsetWidth &&
          (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)).map(el => el.textContent)
      }
    }, focused)
    console.log(label, JSON.stringify(result))
    if (result.offset > 1 || result.edge < -1 || result.itemEdge < -1 || result.highlight > 1 ||
        !result.focus || !result.visible || !result.clickable || result.clipped.length) issues.push([label, result])
  }
  await inspect('initial')
  // 内容改变触发的过渡可能与第二轮桌面恢复相遇。通知没有改变锚点时，不应打断新动画。
  const continuity = await menu.evaluate(async panel => {
    const width = panel.style.width
    const start = panel.getBoundingClientRect().width
    try {
      panel.style.width = start + 40 + 'px'
      for (let i = 0; i < 8; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve))
        const motion = panel.getAnimations().find(a => a.constructor === Animation &&
          a.effect?.getKeyframes().some(frame => frame.scale && frame.translate))
        if (!motion) continue
        const before = panel.getBoundingClientRect().width
        window.dispatchEvent(new Event('desktop-recovered'))
        return {
          playing: motion.playState === 'running',
          delta: Math.abs(panel.getBoundingClientRect().width - before)
        }
      }
    } finally {
      panel.style.width = width
    }
  })
  console.log('recovery during size transition', continuity)
  if (!continuity?.playing || continuity.delta > 1) issues.push(['interrupted transition', continuity])
  await frames()
  await flush(menu)
  await send({ type: 'settings', patch: { hideFullscreenButton: true } })
  await button('全屏').waitFor({ state: 'hidden' })
  await metrics(1.75)
  await flush(menu)
  await inspect('density-only')
  for (const [ratio, x, y] of [[2, 690, 490], [1.25, 920, 584], [1.5, 580, 380], [1, 1040, 720]]) {
    await metrics(ratio, x, y)
    await flush(menu)
    await inspect('reflow ' + ratio)
  }
  await menu.locator('button:enabled').first().hover()
  await flush(menu)
  const opacity = () => menu.locator('.menu-highlight').evaluate(el => getComputedStyle(el).opacity)
  assert.equal(await opacity(), '1')
  await power('suspend', 'lock-screen', 'resume')
  await w.waitForTimeout(220)
  await power('unlock-screen')
  await w.waitForTimeout(300)
  assert.equal(await menu.count(), 1)
  if (await opacity() !== '0') issues.push('old hover after wake')
  await w.keyboard.press('End')
  await flush(menu)
  await inspect('keyboard after wake')
  await w.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })
  await button('播放历史').click()
  const row = w.locator('.hist-row').first()
  await row.click({ button: 'right' })
  const point = w.locator('.popup-menu:not(.child-menu)')
  await point.waitFor()
  await metrics(2)
  await w.waitForTimeout(180)
  if (await point.count()) {
    issues.push('old cursor menu after density change')
    await w.keyboard.press('Escape')
  }
  await point.waitFor({ state: 'detached' })
  // 在不改视口宽高的情况下调整工具顺序，模拟主窗回到同尺寸工作区后按钮已经换位。
  await metrics(1, 1190, 770)
  const queueButton = w.locator('footer .queue-trigger').first()
  await queueButton.click()
  const queue = w.locator('.queue-panel')
  await flush(queue)
  const oldRight = await queueButton.evaluate(el => el.getBoundingClientRect().right)
  await send({ type: 'settings', patch: { barLayout: 'queue,quality,speed,volume,lyrics,covers,float' } })
  await w.waitForFunction(x => Math.abs(document.querySelector('footer .queue-trigger').getBoundingClientRect().right - x) > 20, oldRight)
  await flush(w.locator('footer').first())
  await app.evaluate(({ screen }) => screen.emit('display-metrics-changed', {}, screen.getPrimaryDisplay(), ['scaleFactor']))
  await w.waitForTimeout(280)
  for (const [ratio, x, y] of [[1, 1190, 770], [1.75, 690, 490], [2, 580, 380], [1.25, 1040, 720]]) {
    await metrics(ratio, x, y)
    await flush(queue)
    const panel = await queue.evaluate(el => {
      const b = [...document.querySelectorAll('.queue-trigger')].find(button => button.offsetWidth)
      const r = el.getBoundingClientRect()
      const host = el.parentElement.getBoundingClientRect()
      const right = b?.getBoundingClientRect().right ?? host.right - 12
      const edge = Math.min(r.left - host.left, host.right - r.right, r.top - host.top, host.bottom - r.bottom)
      const offset = Math.abs(r.right - Math.max(host.left + 12 + r.width, Math.min(host.right - 12, right)))
      return { offset, edge, overflow: el.scrollWidth - el.clientWidth }
    })
    console.log('queue', ratio, JSON.stringify(panel))
    if (panel.edge < 11 || panel.offset > 1 || panel.overflow > 1) issues.push(['queue', ratio, panel])
  }
  await w.keyboard.press('Escape')
  await queue.waitFor({ state: 'detached' })
  await button('设置').click()
  const field = w.getByRole('textbox', { name: '搜索设置' })
  await field.fill('播放页背景')
  await field.evaluate(input => input.setSelectionRange(1, 4))
  const checkField = async label => {
    const state = await field.evaluate(el => {
      const r = el.getBoundingClientRect()
      return {
        focused: document.activeElement === el,
        selection: [el.selectionStart, el.selectionEnd],
        hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el,
        visible: r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        pageFit: document.documentElement.scrollWidth <= innerWidth + 1
      }
    })
    console.log(label, JSON.stringify(state))
    if (!state.focused || !state.visible || !state.hit || !state.pageFit ||
        state.selection[0] !== 1 || state.selection[1] !== 4) issues.push([label, state])
  }
  await flush(w.locator('.pref-grid').first())
  await checkField('settings')
  for (const [ratio, x, y] of [[1.25, 812, 540], [2, 690, 490], [1, 1040, 720]]) {
    await metrics(ratio, x, y)
    await checkField('settings ' + ratio)
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride')
  await cdp.detach()
  await frames()
  const initial = await win.evaluate(b => b.getContentBounds())
  for (const maximized of [true, false, true, false]) {
    await send({ type: 'max' })
    await w.waitForFunction(async expected => (await window.light.initial()).maximized === expected, maximized)
    await frames()
    await checkField(maximized ? 'maximized' : 'restored')
  }
  const restored = await win.evaluate(b => b.getContentBounds())
  for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(initial[key] - restored[key]) <= 2,
    JSON.stringify({ key, initial, restored }))
  await power('suspend', 'lock-screen', 'resume', 'unlock-screen')
  await w.waitForTimeout(350)
  await checkField('settings after wake')
  // 工作区暂时为空时，保留真实 Electron 主屏作为兜底，记录应用本不应提前发起的屏幕查询。
  await app.evaluate(({ screen }) => {
    const saved = { all: screen.getAllDisplays, primary: screen.getPrimaryDisplay, match: screen.getDisplayMatching }
    const original = saved.primary.call(screen)
    const queries = []
    screen.getAllDisplays = () => []
    screen.getPrimaryDisplay = () => { queries.push('primary'); return original }
    screen.getDisplayMatching = () => { queries.push('matching'); return original }
    globalThis.finishDisplayGap = () => {
      screen.getAllDisplays = saved.all
      screen.getPrimaryDisplay = saved.primary
      screen.getDisplayMatching = saved.match
      delete globalThis.finishDisplayGap
      screen.emit('display-added', {}, original)
      return queries
    }
    screen.emit('display-removed', {}, original)
  })
  await w.waitForTimeout(390)
  const lookups = await app.evaluate(() => globalThis.finishDisplayGap())
  if (lookups.length) issues.push(['empty screen lookups', lookups])
  await w.waitForTimeout(350)
  await checkField('settings after reconnect')
  // 模拟工作区已刷新但系统主屏和点选屏幕仍是旧值。仅改测试进程的枚举结果。
  const fallback = await app.evaluate(({ screen }) => {
    const original = screen.getPrimaryDisplay()
    const saved = screen.getAllDisplays
    const workArea = { x: 24, y: 16, width: 780, height: 540 }
    const current = { ...original, id: original.id + 1, bounds: workArea, workArea }
    screen.getAllDisplays = () => [current]
    globalThis.restorePrimary = () => {
      screen.getAllDisplays = saved
      delete globalThis.restorePrimary
      screen.emit('display-added', {}, original)
    }
    screen.emit('display-removed', {}, original)
    return workArea
  })
  try {
    await w.waitForTimeout(350)
    // 分数缩放下原生边框可能向外取整。另测客户区和真实视口，避免用边框容差掩盖内容裁切。
    const { actual, client, zoom } = await win.evaluate(b => ({
      actual: b.getNormalBounds(), client: b.getContentBounds(), zoom: b.webContents.getZoomFactor()
    }))
    const [width, height] = await w.evaluate(() => [innerWidth, innerHeight])
    console.log('stale primary', JSON.stringify({ fallback, actual, client, width, height, zoom }))
    if (client.x < fallback.x - 1 || client.y < fallback.y - 1 ||
        client.x + client.width > fallback.x + fallback.width + 1 ||
        client.y + client.height > fallback.y + fallback.height + 1 ||
        Math.abs(width * zoom - client.width) > 1 || Math.abs(height * zoom - client.height) > 1)
      issues.push(['client clipping', client, width, height, zoom])
    if (actual.x < fallback.x - 2 || actual.y < fallback.y - 2 ||
        actual.x + actual.width > fallback.x + fallback.width + 2 ||
        actual.y + actual.height > fallback.y + fallback.height + 2) issues.push(['unplug', actual])
    await checkField('settings on fallback')
  } finally {
    await app.evaluate(() => globalThis.restorePrimary())
  }
  await w.waitForTimeout(350)
  await checkField('settings on original display')
  const back = await win.evaluate(b => b.getContentBounds())
  for (const key of ['x', 'y', 'width', 'height']) if (Math.abs(initial[key] - back[key]) > 2)
    issues.push(['reconnect', key, initial[key], back[key]])
  console.log('native display', back)
  console.log('issues', JSON.stringify(issues))
  assert.deepEqual(errors, [])
  assert.deepEqual(issues, [])
  console.log('PASS live density changes, keyboard menu, cursor invalidation and wake')
} finally {
  await app.close()
}
