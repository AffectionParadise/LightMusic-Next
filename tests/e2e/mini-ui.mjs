import { checkSurface } from './dialog-surfaces.mjs'
import assert from 'node:assert/strict'
import { checkControls } from '../helpers/browser-ui.mjs'
import { clickGlyph } from '../helpers/icon-target.mjs'

async function checkPlayerSwitch(app, w, player, send, read, transparent) {
  await player.evaluate(() => {
    window.switchSizes = []
    window.switchOpacity = []
    window.watchOpacity = new MutationObserver(() => {
      window.switchOpacity.push(getComputedStyle(document.documentElement).opacity)
    })
    window.watchOpacity.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    window.recordSize = () => window.switchSizes.push([innerWidth, innerHeight])
    window.recordSize()
    window.addEventListener('resize', window.recordSize)
  })
  await w.evaluate(() => {
    const main = document.querySelector('main')
    window.offsets = []
    window.watchOffset = new MutationObserver(() => {
      if (main.style.translate) window.offsets.push(main.style.translate)
    })
    window.watchOffset.observe(main, { attributes: true, attributeFilter: ['style'] })
  })
  await app.evaluate(({ BrowserWindow }) => {
    const mini = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#mini'))
    globalThis.playerFrames = []
    globalThis.recordPlayer = setInterval(() => {
      if (mini.isDestroyed()) return clearInterval(globalThis.recordPlayer)
      if (mini.isVisible()) globalThis.playerFrames.push(mini.getBounds().y)
    }, 10)
  })
  const current = () =>
    app.evaluate(({ BrowserWindow }) => {
      const get = (role) => {
        const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#' + role))
        return { bounds: win.getBounds(), visible: win.isVisible(), opacity: win.getOpacity() }
      }
      return { main: get('main'), mini: get('mini'), frames: globalThis.playerFrames.splice(0) }
    })
  const before = await current()
  for (const type of ['main', 'mini']) {
    await send({ type })
    await w.waitForTimeout(360)
    const { main, mini, frames } = await current()
    const offsets = await w.evaluate(() => window.offsets.splice(0))
    assert.ok(new Set(frames).size >= 3, 'mini Y: ' + frames)
    const direction = type === 'main' ? 1 : -1
    assert.ok(
      frames.every((y, i) => !i || (y - frames[i - 1]) * direction >= 0),
      'unexpected reversal: ' + frames
    )
    assert.ok(new Set(offsets).size >= 3, 'main displacement: ' + offsets)
    assert.deepEqual(main, { ...before.main, visible: type === 'main' })
    assert.deepEqual(mini, { ...before.mini, visible: type === 'mini' })
  }
  await send({ type: 'main' })
  await w.waitForTimeout(80)
  await send({ type: 'mini' })
  await w.waitForTimeout(350)
  const reversed = await current()
  assert.deepEqual(reversed.main, before.main)
  assert.deepEqual(reversed.mini, before.mini)
  const opacity = await player.evaluate(() => {
    window.watchOpacity.disconnect()
    return { steps: window.switchOpacity, final: getComputedStyle(document.documentElement).opacity }
  })
  if (process.platform === 'win32')
    assert.equal(opacity.steps.some((value) => value > 0 && value < 1), transparent)
  assert.equal(opacity.final, '1')
  assert.equal((await read()).prefs.miniPosition, 513)
  await send({ type: 'settings', patch: { reduce: true } })
  await w.evaluate(() => window.offsets.splice(0))
  for (const type of ['main', 'mini']) {
    await send({ type })
    const { main, mini } = await current()
    assert.deepEqual(main, { ...before.main, visible: type === 'main' })
    assert.deepEqual(mini, { ...before.mini, visible: type === 'mini' })
  }
  assert.deepEqual(await w.evaluate(() => window.offsets), [])
  const sizes = await player.evaluate(() => {
    window.removeEventListener('resize', window.recordSize)
    window.recordSize()
    return window.switchSizes
  })
  assert.equal(new Set(sizes.map(String)).size, 1, 'mini changed size: ' + sizes)
  await send({ type: 'settings', patch: { reduce: false } })
  await w.evaluate(() => window.watchOffset.disconnect())
  await app.evaluate(() => clearInterval(globalThis.recordPlayer))
}
async function checkMiniPlayback(w, mini, send, read) {
  const { session, time, prefs } = await read()
  const set = (patch) => send({ type: 'settings', patch })
  await set({ miniLyric: true, backgroundThrottling: true, powerSave: false, followSystemMotion: false })
  await send({ type: 'seek', session, time: 4.1 })
  await send({ type: 'toggle' })
  await mini.locator('.mini-transport .play [data-icon="pauseSolid"]').waitFor()
  await checkControls(mini, 'mini player')
  await mini.waitForFunction(
    () => Number(document.querySelector('.mini-strip .seek-rail input')?.value) > 4.3
  )
  await w.evaluate(() => {
    window.hiddenUpdates = 0
    window.hiddenObserver = new MutationObserver(() => window.hiddenUpdates++)
    window.hiddenObserver.observe(document.querySelector('#audio-system'), {
      attributeFilter: ['data-clock']
    })
  })
  const perf = await mini.evaluate(async () => {
    const rail = document.querySelector('.mini-strip .seek-rail')
    let ticks = 0,
      bins = 0,
      frames = 0,
      moves = 0,
      backwards = 0
    const stop = window.light.onClock((c) => {
      ticks++
      bins += c.bins.length
    })
    const start = performance.now()
    const position = () => Number(rail.style.getPropertyValue('--value'))
    const first = position()
    let last = first
    const open = setTimeout(() => window.light.send({ type: 'miniMenu', panel: 'queue' }), 250)
    const close = setTimeout(() => window.light.send({ type: 'miniMenu', panel: null }), 940)
    await new Promise((resolve) => {
      function frame() {
        const value = position()
        frames++
        if (value > last) moves++
        if (value < last) backwards++
        last = value
        if (performance.now() - start < 1600) requestAnimationFrame(frame)
        else resolve()
      }
      requestAnimationFrame(frame)
    })
    clearTimeout(open)
    clearTimeout(close)
    stop()
    return {
      ticks,
      bins,
      frames,
      moves,
      backwards,
      elapsed: performance.now() - start,
      advance: (last - first) * Number(rail.querySelector('input').max)
    }
  })
  const hidden = await w.evaluate(() => {
    window.hiddenObserver.disconnect()
    return window.hiddenUpdates
  })
  console.log('Mini playback samples', perf, 'hidden main clock updates', hidden)
  assert.equal(hidden, 0)
  assert.equal(perf.bins, 0)
  assert.equal(perf.backwards, 0)
  assert.ok(
    perf.advance > 1 && perf.ticks > 15,
    'Playback did not advance while the main player was hidden'
  )
  // 按实际显示节奏核对可见步进，避免假定固定帧率。
  assert.ok(
    perf.moves >= Math.min(perf.frames * 0.6, perf.ticks * 1.35),
    'Progress is stepping at the media clock rate'
  )
  await send({ type: 'toggle' })
  const slider = mini.locator('.mini-strip .seek-rail input')
  await send({ type: 'seek', session, time: 14.3 })
  await mini.waitForFunction(
    () => Math.abs(Number(document.querySelector('.mini-strip .seek-rail input')?.value) - 14.3) < 0.02
  )
  await mini.locator('.mini-lyric').filter({ hasText: '星光沿着指尖流动' }).waitFor()
  await mini.waitForTimeout(180)
  assert.ok(Math.abs(Number(await slider.inputValue()) - 14.3) < 0.02, 'Paused progress drifted')
  await slider.press('ArrowRight')
  const target = Math.min(60, 14.3 + prefs.seekStep)
  await mini.waitForFunction(async (expected) =>
    Math.abs((await window.light.initial()).time - expected) < 0.05, target)
  const dockY = await mini.evaluate(() => screenY)
  await send({ type: 'main' })
  await w.waitForFunction((expected) =>
    Math.abs(Number(document.getElementById('audio-system').dataset.clock) - expected) < 0.05, target)
  await send({ type: 'mini' })
  await mini.locator('.mini-strip').waitFor()
  // 内容渐隐结束前原生坐标即已取整至最终像素。
  await mini.waitForFunction((y) => screenY === y && getComputedStyle(document.documentElement).opacity === '1', dockY)
  await send({ type: 'seek', session, time })
  await set({
    miniLyric: prefs.miniLyric,
    backgroundThrottling: prefs.backgroundThrottling,
    powerSave: prefs.powerSave,
    followSystemMotion: prefs.followSystemMotion
  })
}

// 渲染帧不含 Windows 在动画区域外的填充。露出播放器下方背景以验证透明度。
async function checkMiniBacking(app, mini, transparent) {
  const clip = await mini.addStyleTag({ content: '.mini { clip-path: inset(0 0 4px 0) }' })
  try {
    await mini.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    )
    const alpha = await app.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#mini'))
      const [width, height] = win.getContentSize()
      const frame = await win.webContents.capturePage({ x: Math.floor(width / 2), y: height - 8, width: 2, height: 8 })
      const pixels = frame.toBitmap()
      return [pixels[3], pixels.at(-1)]
    })
    assert.deepEqual(alpha, transparent ? [255, 0] : [255, 255], 'Unexpected player or backing opacity')
  } finally {
    await clip.evaluate((node) => node.remove())
  }
}

async function checkRoundedFrame(app) {
  const result = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('#mini'))
    if (win.getBackgroundColor().toLowerCase() === '#101927') return null
    const frame = await win.webContents.capturePage()
    const { width, height } = frame.getSize()
    const pixels = frame.toBitmap()
    const alpha = (x, y) => pixels[4 * (y * width + x) + 3]
    const right = width - 1, bottom = height - 1
    return [
      alpha(0, 0), alpha(right, 0), alpha(0, bottom), alpha(right, bottom),
      alpha(0, height >> 1), alpha(right, height >> 1),
      alpha(width >> 1, 0), alpha(width >> 1, bottom)
    ]
  })
  if (result) assert.deepEqual(result, [0, 0, 0, 0, 255, 255, 255, 255])
}

export async function testMini({ app, w, send, read, snap, click }) {
  const set = (patch) => send({ type: 'settings', patch })
  await click('暂停')
  await click('设置')
  await w.locator('.pref-grid nav button').nth(2).click()
  const materials = w.getByRole('group', { name: '系统背景材质' })
  await materials.getByRole('button', { name: process.platform === 'darwin' ? '原生模糊' : 'Acrylic' }).click()
  const transparency = w.getByRole('slider', { name: '材质通透度' })
  assert.equal(await transparency.inputValue(), '87.5')
  await transparency.press('Home')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.glassTint === 1000)
  await transparency.press('End')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.glassTint === 0)
  const material = w.locator('[data-pref="glassTint"]')
  await material.locator('.exact-readout').click()
  const number = material.getByRole('spinbutton')
  await number.fill('9.9')
  await number.press('Enter')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.glassTint === 901)
  await w.waitForFunction(() =>
    getComputedStyle(document.querySelector('main')).getPropertyValue('--material-tint').trim() === '90.1%'
  )
  assert.equal(await transparency.evaluate(el => el.style.getPropertyValue('--origin')), '0')
  await w.locator('.material-note button').click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.glassTint === 125)
  assert(await transparency.evaluate(el => document.activeElement === el))
  await transparency.press('Home')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.glassTint === 1000)
  await transparency.dblclick()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.glassTint === 125)
  assert.equal(await transparency.inputValue(), '87.5')
  await w.mouse.move(10, 10)
  await w.waitForTimeout(220)
  await snap('material', w)
  await w.keyboard.press('Escape')
  // 奇数宽度和偏移可暴露 125% 缩放下的 DIP 往返误差。
  await set({ material: 'none', miniEdge: 'top', miniHide: false, miniWidth: 461, miniPosition: 513 })
  const created = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await created
  mini.setDefaultTimeout(4500)
  const errors = []
  mini.on('pageerror', (e) => errors.push(e.message))
  const select = (name) => mini.getByRole('tab', { name }).click()
  const btn = (name) => mini.getByRole('button', { name, exact: true }).click()
  const shot = async (name) => {
    await mini.waitForTimeout(350)
    await snap('mini-' + name, mini)
    if (process.platform === 'win32') await checkRoundedFrame(app)
    assert.ok(await mini.locator('.mini-strip').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await mini.locator('.mini-strip').waitFor()
  await mini.locator('.mini-transport .play [data-icon="playSolid"]').waitFor()
  await mini.locator('.mini-transport [data-icon="previousSolid"]').waitFor()
  await mini.locator('.mini-transport [data-icon="nextSolid"]').waitFor()
  // 隐藏的渲染进程可能早在原生交接前就挂载条带。
  const { dockTop, transparent } = await app.evaluate(async ({ BrowserWindow, screen, app }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#mini'))
    const main = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
    if (main.isVisible()) await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Mini window did not take over')), 4500)
      main.once('hide', () => {
        clearTimeout(timer)
        resolve()
      })
    })
    if (!win.isVisible()) throw Error('Main window hidden without a visible mini player')
    return {
      dockTop: screen.getDisplayMatching(win.getBounds()).workArea.y,
      transparent: app.isHardwareAccelerationEnabled() && app.getGPUFeatureStatus().gpu_compositing.startsWith('enabled')
    }
  })
  await mini.waitForFunction((top) => Math.abs(screenY - top) <= 1 &&
    getComputedStyle(document.documentElement).opacity === '1', dockTop)
  await shot('strip')
  await checkPlayerSwitch(app, w, mini, send, read, transparent)
  await checkMiniPlayback(w, mini, send, read)
  if (process.platform === 'win32') await checkMiniBacking(app, mini, transparent)
  const base = await mini.evaluate(() => innerHeight)
  await mini.evaluate(() => {
    window.sizes = []
    window.measure = () => {
      const play = document.querySelector('.mini-strip .play').getBoundingClientRect()
      const action = document.querySelector('.mini-actions button:nth-child(2)')?.getBoundingClientRect()
      return [innerWidth, screenX + play.x, screenY + play.y, action?.x, action?.y]
    }
    window.framesSeen = [window.measure()]
    window.addEventListener('resize', () => {
      window.sizes.push(innerHeight)
      window.framesSeen?.push(window.measure())
    })
  })
  // Windows 会显示预设尺寸的表面。同步观察原生区域和渲染视口，此时视口只应增大一次。
  if (process.platform === 'win32' && transparent) await app.evaluate(({ BrowserWindow, screen }) => {
    const win = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('#mini'))
    const shape = win.setShape
    const scale = screen.getDisplayMatching(win.getBounds()).scaleFactor
    const heights = []
    const rounded = []
    const edges = []
    let surface
    function sample() {
      if (!surface || !heights.length) return
      const { pixels, width, height } = surface
      const bottom = heights.at(-1) === null ? height : Math.round(heights.at(-1) * scale)
      if (bottom > height) return
      const row = pixels.subarray(4 * width * (bottom - 1), 4 * width * bottom)
      let white = 0
      for (let i = 0; i < row.length; i += 4)
        if (Math.min(row[i], row[i + 1], row[i + 2]) > 240) white++
      edges.push({ bottom: bottom / scale, white: white / width })
    }
    win.setShape = function (rects) {
      if (rects.length)
        rounded.push(rects[0].x > 0 && rects.some(r => r.x === 0 && r.y > 0))
      shape.call(this, rects)
      heights.push(rects[0]?.height ?? null)
      sample()
    }
    win.webContents.beginFrameSubscription(false, (frame) => {
      surface = { ...frame.getSize(), pixels: frame.toBitmap() }
      sample()
    })
    globalThis.stopMiniCapture = () => {
      win.webContents.endFrameSubscription()
      win.setShape = shape
      delete globalThis.stopMiniCapture
      return { heights, edges, rounded }
    }
  })
  await btn('更多操作')
  await shot('tools')
  assert.equal(await mini.getByText('歌词样式').count(), 0)
  const viewport = await mini.evaluate(() => window.sizes)
  const sizes = [...viewport]
  if (process.platform === 'win32' && transparent) {
    const { heights, edges, rounded } = await app.evaluate(() => globalThis.stopMiniCapture())
    assert.ok(rounded.length && rounded.every(Boolean), 'drawer has square or clipped corners')
    assert.deepEqual([...new Set(viewport)], [viewport.at(-1)], 'exposed intermediate window size')
    assert.equal(heights[0], base)
    assert.equal(heights.at(-1), null, 'native clip still installed')
    sizes.unshift(...heights.slice(0, -1))
    assert.ok(edges.some(edge => edge.bottom > base && edge.bottom < viewport.at(-1) - 1), 'no intermediate edge')
    assert.ok(edges.some(edge => Math.abs(edge.bottom - viewport.at(-1)) <= 1), 'no final edge')
    assert.ok(edges.every(edge => edge.white < 0.9), 'white bottom edge: ' + JSON.stringify(edges))
  }
  assert.ok(
    sizes.some((h) => h > base && h < sizes.at(-1)),
    JSON.stringify(sizes)
  )
  assert.ok(
    sizes.every((height, i) => !i || height >= sizes[i - 1]),
    'opening should never reverse'
  )
  const frames = await mini.evaluate(() => [...window.framesSeen, window.measure()])
  for (const [i, name] of ['width', 'play X', 'play Y', 'menu X', 'menu Y'].entries()) {
    const values = frames.map((row) => row[i]).filter(Number.isFinite)
    assert.ok(
      values.length > 1 && Math.max(...values) - Math.min(...values) < 0.1,
      name + ' moved: ' + values
    )
  }
  // 在 200 毫秒过渡结束前双向中断。
  await mini.evaluate(async () => {
    for (const panel of [null, 'tools', null, 'tools']) {
      await window.light.send({ type: 'miniMenu', panel })
      await new Promise((resolve) => setTimeout(resolve, 70))
    }
  })
  await mini.waitForTimeout(250)
  const settled = await mini.evaluate(() => {
    const stable = window.framesSeen.every((row) => row[0] === innerWidth && row[1] === window.measure()[1])
    window.framesSeen = null
    return stable && document.querySelector('.mini-drawer')?.closest('[inert]') === null
  })
  assert.ok(settled, 'interrupted motion must preserve width and reopen the menu')
  await checkSurface(mini, '.mini-drawer')
  assert.equal(await mini.evaluate(() => innerHeight), sizes.at(-1))
  // 末行与分隔线必须一起排进抽屉，不能依赖滚动才能看到退出操作。
  const layout = await mini.locator('.mini-actions').evaluate(actions => {
    const area = actions.closest('.mini-page').getBoundingClientRect()
    const buttons = Array.from(actions.querySelectorAll('button'))
    return buttons.map((button, index) => {
      const box = button.getBoundingClientRect()
      const pair = index % 2 ? buttons[index - 1].getBoundingClientRect() : box
      return [button.textContent, box.bottom - area.bottom, box.top - pair.top,
        button.scrollWidth - button.clientWidth, button.scrollHeight - button.clientHeight]
    })
  })
  assert.ok(layout.length >= 8 && layout.every(([, bottom, dy, x, y]) =>
    bottom <= 1 && Math.abs(dy) < 1 && x <= 1 && y <= 1), JSON.stringify(layout))
  console.log('PASS mini action rows', layout.length)
  await mini.evaluate(() => {
    window.panelOpacities = []
    const sample = () => {
      if (!window.panelOpacities) return
      const page = document.querySelector('.mini-page')
      window.panelOpacities.push(page ? Number(getComputedStyle(page).opacity) : 0)
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await select('歌词')
  await mini.getByRole('button', { name: '歌词样式' }).waitFor()
  await shot('lyrics')
  const opacities = await mini.evaluate(() => {
    const readings = window.panelOpacities
    window.panelOpacities = null
    return readings
  })
  assert.ok(opacities.length && Math.min(...opacities) >= 0.74 && opacities.at(-1) === 1)
  assert.ok(await mini.locator('.mini-page').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
  await select('播放')
  await shot('speed')
  await btn('1.25×')
  assert.equal((await read()).prefs.speed, 1.25)
  // 仅能修改当前会话已有的本曲速度，不能新建覆盖、清除覆盖或调用其他播放工具。
  const trackRate = { type: 'playbackTools', session: (await read()).session, action: 'speed' }
  const fromMini = patch => mini.evaluate(c => window.light.send(c), { ...trackRate, ...patch })
  assert.equal(await fromMini({ value: 1.5 }), '不可用')
  await send({ ...trackRate, value: 1.1 })
  const rate = mini.getByRole('group', { name: '本曲速度' })
  await rate.waitFor()
  await mini.locator('.mini-label strong').filter({ hasText: '1.1×' }).waitFor()
  assert.equal(await fromMini({ value: 0 }), '不可用')
  assert.equal(await fromMini({ value: 1.5, session: trackRate.session - 1 }), '不可用')
  assert.equal(await fromMini({ action: 'private', value: 1.5 }), '不可用')
  assert.equal(await fromMini({ value: 2.5 }), '不可用')
  assert.equal((await read()).tools.notes.speed, 1.1)
  await btn('1.5×')
  await rate.getByRole('button', { name: '1.5×', pressed: true }).waitFor()
  assert.equal((await read()).tools.notes.speed, 1.5)
  assert.equal((await read()).prefs.speed, 1.25)
  await send({ ...trackRate, value: 0 })
  await mini.getByRole('group', { name: '播放速度' }).getByRole('button', { name: '1.25×', pressed: true }).waitFor()
  await mini.getByRole('tab', { name: '播放' }).focus()
  await mini.keyboard.press('ArrowRight')
  await mini.getByRole('switch', { name: '窗口置顶' }).waitFor()
  await shot('window')
  assert.ok(await mini.locator('.mini-page').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
  await btn('340')
  await shot('compact')
  await btn('底部')
  await shot('bottom')
  assert.ok(await mini.locator('.mini').evaluate((el) => el.classList.contains('above')))
  await mini.keyboard.press('Escape')
  await shot('narrow')
  assert.ok(Math.abs((await mini.evaluate(() => innerHeight)) - base) <= 2)
  await btn('播放队列')
  await mini.locator('.mini-list [data-quality="sq"] img:visible').first().waitFor()
  await shot('queue')
  const expected = (await read()).queueView.next
  const searchQueue = mini.getByRole('searchbox', { name: '查找队列' })
  await mini.keyboard.press('Control+f')
  assert.ok(await searchQueue.evaluate(el => el === document.activeElement))
  await searchQueue.fill('#9999999')
  await mini.getByText('没有匹配的歌曲').waitFor()
  await searchQueue.fill('#2')
  await searchQueue.press('ArrowDown')
  assert.equal(await mini.evaluate(() => document.activeElement.dataset.entry), expected)
  await mini.keyboard.press('ArrowUp')
  assert.ok(await searchQueue.evaluate(el => el === document.activeElement))
  await searchQueue.press('Escape')
  assert.equal(await searchQueue.inputValue(), '')
  assert.ok(await mini.locator('.mini-list').isVisible())
  await mini.locator('.mini-list button').first().focus()
  await mini.keyboard.press('ArrowDown')
  await mini.keyboard.press('Enter')
  await w.waitForFunction(async (key) => (await window.light.initial()).current === key, expected)
  await set({ theme: 'day', miniWidth: 640, language: 'en', miniEdge: 'bottom' })
  await shot('wide')
  await mini.locator('.song').click({ button: 'right' })
  await shot('light')
  await select('Window')
  await shot('wide-window')
  await set({ reduce: true })
  await mini.evaluate(() => (window.sizes = []))
  await mini.keyboard.press('Escape')
  await mini.waitForTimeout(260)
  assert.ok((await mini.evaluate(() => window.sizes)).every((h) => Math.abs(h - base) <= 2))
  await btn('More actions')
  await shot('actions')
  await clickGlyph(mini, mini.locator('.mini-tabs button:has([data-icon=collapseMini])'))
  await mini.locator('.mini-drawer').waitFor({ state: 'hidden' })
  await btn('More actions')
  await btn('Track details')
  await w.locator('[role=dialog]').first().waitFor()
  assert.equal((await read()).mini, false)
  assert.deepEqual(errors, [])
  await w.keyboard.press('Escape')
  await w.locator('[role=dialog]').first().waitFor({ state: 'hidden' })
  const session = (await read()).session
  await send({ type: 'mini' })
  const visible = () => app.evaluate(({ BrowserWindow }) => {
    const shown = (role) => BrowserWindow.getAllWindows().some((win) =>
      win.webContents.getURL().endsWith('#' + role) && win.isVisible() && !win.isMinimized())
    return [shown('main'), shown('mini')]
  })
  assert.deepEqual(await visible(), [false, true])
  // 意外关闭会绕过常规切换命令。
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#mini')).destroy()
  })
  assert.deepEqual(await visible(), [true, false], 'losing the mini window must restore the main player')
  assert.equal((await read()).mini, false)
  await w.getByText('Mini player unavailable. Returned to the main window.', { exact: true }).waitFor()
  const retry = app.waitForEvent('window')
  await send({ type: 'mini' })
  const reopened = await retry
  await reopened.locator('.mini-strip').waitFor()
  await reopened.waitForFunction(() => !document.hidden && getComputedStyle(document.documentElement).opacity === '1')
  assert.deepEqual(await visible(), [false, true])
  assert.equal((await read()).session, session)
  await send({ type: 'main' })
  console.log('PASS material tint, mini player, docking, menus, motion, keyboard, queue, details')
}
